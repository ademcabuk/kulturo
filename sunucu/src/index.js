import { DurableObject } from "cloudflare:workers";
import SORULAR from "./sorular.js";
import { adTemizle, adUygunMu } from "./ad.js";
import { KATEGORILER, ZORLUK_KISA, BOSTA_MS, sayacAl, mesajCoz } from "./ortak.js";
import { soruSec, gorulenAl } from "./secim.js";

import { KOPRU_MS } from "./kopru.js";

export { Grup } from "./grup.js";
export { Kopru } from "./kopru.js";

const IZINLI = ["https://kulturo.app", "https://www.kulturo.app"];
const OLAY_MAKS = 512;
const MAKS_AKTIF = 20000;
const AKTIF_PENCERE_MS = 200_000;
const MAKS_KOD = 5000;
const KOD_TALEP_MS = 2 * 60_000;
const SINIR = { RL_KOD: 60, RL_ODA: 120, RL_OLAY: 300, RL_PANEL: 30, RL_DESTEK: 5, RL_KOPRU: 600, RL_BAGLANTI: 10 };
const SINIR_MS = 60_000;
const MAKS_SINIR = 20000;
const KOPRU_MESAJ = 4000;
const KOPRU_TOPLAM = 120;
const KOPRU_IP = 10;
const KOPRU_OLU_MS = 150_000;
const KOPRU_GUN_SN = 60_000;
const KOPRU_IP_GUN_SN = 7200;
const DESTEK_MAKS = 4000;
const DESTEK_GUN = 200;
const DESTEK_IP_GUN = 15;
const DESTEK_TOPLAM = 1000;
const DESTEK_SAKLA_MS = 90 * 86400_000;
const NEDENLER = {
  soru: { cevap: "Doğru cevap yanlış", eski: "Bilgi eskimiş", yazim: "Yazım hatası", belirsiz: "Soru belirsiz" },
  genel: { oneri: "Öneri", hata: "Sitede hata", diger: "Diğer" },
};
const GIRIS_HAK = 5;
const MAKS_GIRIS = 5000;
const GIRIS_KILIT_MS = 15 * 60_000;
const GUVENLIK = { "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer" };
const TABAN = { kolay: 10, orta: 20, zor: 30 };
const ILK_BONUS = 0.5;
const ARA_MS = 5000;
const KOD_HARF = "ABCDEFGHJKLMNPRSTUVYZ23456789";

function izinliMi(origin, env) {
  if (!origin) return false;
  if (IZINLI.includes(origin)) return true;
  return env?.YEREL === "1" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

function cors(origin, env) {
  return izinliMi(origin, env)
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" }
    : {};
}

function json(veri, durum = 200, ek = {}) {
  return new Response(JSON.stringify(veri), { status: durum, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...ek } });
}

function bugun() {
  return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
}

async function ozet(metin) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(metin)));
}

async function sifreDogruMu(istek, env) {
  const h = istek.headers.get("Authorization") || "";
  let sifre = null;
  if (h.startsWith("Basic ")) {
    try {
      const cozulen = new TextDecoder().decode(Uint8Array.from(atob(h.slice(6)), (c) => c.charCodeAt(0)));
      const ayrac = cozulen.indexOf(":");
      if (ayrac >= 0) sifre = cozulen.slice(ayrac + 1);
    } catch {}
  }
  const a = await ozet("kulturo-panel:" + (sifre ?? ""));
  const b = await ozet("kulturo-panel:" + (env.PANEL_SIFRE || ""));
  let fark = sifre === null || !env.PANEL_SIFRE ? 1 : 0;
  for (let i = 0; i < 32; i++) fark |= a[i] ^ b[i];
  return fark === 0;
}

async function ipAnahtari(istek, env) {
  const ip = istek.headers.get("CF-Connecting-IP") || "yerel";
  const h = await ozet(`kulturo-ip:${env.IP_TUZ || "yerel"}:${ip}`);
  return [...h.slice(0, 12)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

async function sinirIcinde(env, ad, anahtar) {
  try { if (env[ad] && !(await env[ad].limit({ key: anahtar })).success) return false; } catch {}
  return sayacAl(env).sinirIcinde(ad, anahtar);
}

function guvenli(yanit) {
  if (yanit.status === 101 || yanit.webSocket) return yanit;
  const y = new Response(yanit.body, yanit);
  for (const [k, v] of Object.entries(GUVENLIK)) if (!y.headers.has(k)) y.headers.set(k, v);
  return y;
}

const tamSayi = (v, en, enCok) => Math.max(en, Math.min(enCok, Math.trunc(Number(v)) || 0));

function agBilgisi(istek) {
  const cf = istek.cf || {};
  return {
    colo: String(cf.colo || "").slice(0, 4),
    ulke: String(cf.country || "").slice(0, 2),
    asn: tamSayi(cf.asn, 0, 4294967295),
    ag: String(cf.asOrganization || "").slice(0, 60),
  };
}

function baglantiYaz(v, istek) {
  console.log(JSON.stringify({
    olay: "baglanti",
    tur: v.tur === "grup" ? "grup" : "oda",
    acildi: v.acildi === true,
    kapanis: tamSayi(v.kapanis, 0, 4999),
    durum: tamSayi(v.durum, 0, 599),
    deneme: tamSayi(v.deneme, 0, 9),
    ...agBilgisi(istek),
  }));
}

const cokFazla = (origin, env) => json({ hata: "çok fazla istek" }, 429, { "Retry-After": "60", ...cors(origin, env) });

export default {
  async fetch(istek, env) {
    try {
      return guvenli(await isle(istek, env));
    } catch (e) {
      console.error(JSON.stringify({ olay: "hata", yol: new URL(istek.url).pathname.slice(0, 12), mesaj: String(e?.message || e).slice(0, 200) }));
      return guvenli(json({ hata: "sunucu hatası" }, 500, cors(istek.headers.get("Origin"), env)));
    }
  },
};

const panelKilitli = () => new Response("Çok fazla deneme. Biraz sonra tekrar dene.", { status: 429, headers: { "Retry-After": "900", "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" } });

async function isle(istek, env) {
    const url = new URL(istek.url);
    const origin = istek.headers.get("Origin");
    const yol = url.pathname;

    if (istek.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin, env) });

    const akis = yol.startsWith("/akis/") && istek.method === "GET";
    const oyun = akis ? yol.slice(5) : yol;
    if (oyun.startsWith("/oda/") || oyun.startsWith("/grup/")) {
      const grup = oyun.startsWith("/grup/");
      if (!izinliMi(origin, env)) return json({ hata: "izin yok" }, 403);
      const ek = { ...cors(origin, env), "Cache-Control": "no-store" };
      const kod = oyun.slice(grup ? 6 : 5).toUpperCase();
      if (!(grup ? /^[A-Z0-9]{6}$/ : /^[A-Z0-9]{5}$/).test(kod)) return json({ hata: "geçersiz kod" }, 400, ek);
      const ip = await ipAnahtari(istek, env);
      if (!(await sinirIcinde(env, "RL_ODA", ip))) return cokFazla(origin, env);
      if (!(await sayacAl(env).kodVarMi(kod))) return json({ hata: "oda bulunamadı" }, 404, ek);
      if (akis) {
        const kimlik = env.KOPRU.newUniqueId();
        if (!(await sayacAl(env).kopruAl(kimlik.toString(), ip))) return cokFazla(origin, env);
        const yanit = await env.KOPRU.get(kimlik).fetch(`https://kopru/${grup ? "grup" : "oda"}/${kod}`, { headers: { "X-Ip-Ozet": ip } });
        if (await sinirIcinde(env, "RL_BAGLANTI", ip)) console.log(JSON.stringify({ olay: "yedek", tur: grup ? "grup" : "oda", ...agBilgisi(istek) }));
        const y = new Response(yanit.body, yanit);
        for (const [k, v] of Object.entries(cors(origin, env))) y.headers.set(k, v);
        return y;
      }
      if (istek.headers.get("Upgrade")?.toLowerCase() !== "websocket") return json({ hata: "websocket gerekli" }, 426, ek);
      const ad = grup ? env.GRUP : env.ODA;
      const ic = new Request(istek);
      ic.headers.set("X-Ip-Ozet", ip);
      return ad.get(ad.idFromName(kod)).fetch(ic);
    }

    if (yol.startsWith("/kopru/") && istek.method === "POST") {
      const ek = cors(origin, env);
      if (!izinliMi(origin, env)) return json({ hata: "izin yok" }, 403);
      if (Number(istek.headers.get("Content-Length") || 0) > KOPRU_MESAJ * 3) return json({ hata: "çok uzun" }, 413, ek);
      const ip = await ipAnahtari(istek, env);
      if (!(await sinirIcinde(env, "RL_KOPRU", ip))) return cokFazla(origin, env);
      const metin = await istek.text();
      if (metin.length > KOPRU_MESAJ) return json({ hata: "çok uzun" }, 413, ek);
      let kimlik;
      try { kimlik = env.KOPRU.idFromString(yol.slice(7)); } catch { return json({ hata: "geçersiz bağlantı" }, 400, ek); }
      const durum = await sayacAl(env).kopruVarMi(kimlik.toString(), ip);
      if (durum === "baska" && (await sinirIcinde(env, "RL_BAGLANTI", ip))) console.log(JSON.stringify({ olay: "yedek-ip-farkli", ...agBilgisi(istek) }));
      if (durum !== "var") return new Response(null, { status: 410, headers: ek });
      return new Response(null, { status: (await env.KOPRU.get(kimlik).gonder(metin)) ? 204 : 410, headers: ek });
    }

    if (yol === "/kod" && istek.method === "POST") {
      if (!izinliMi(origin, env)) return json({ hata: "izin yok" }, 403);
      if (!(await sinirIcinde(env, "RL_KOD", await ipAnahtari(istek, env)))) return cokFazla(origin, env);
      const s = sayacAl(env);
      for (let d = 0; d < 8; d++) {
        let kod = "";
        const r = crypto.getRandomValues(new Uint8Array(url.searchParams.get("tur") === "grup" ? 6 : 5));
        for (const x of r) kod += KOD_HARF[x % KOD_HARF.length];
        if (await s.kodAyir(kod)) return json({ kod }, 200, cors(origin, env));
      }
      return json({ hata: "kod üretilemedi" }, 503, cors(origin, env));
    }

    if (yol === "/olay" && istek.method === "POST") {
      if (!izinliMi(origin, env)) return new Response(null, { status: 204 });
      if (Number(istek.headers.get("Content-Length") || 0) > OLAY_MAKS) return new Response(null, { status: 413, headers: cors(origin, env) });
      const ip = await ipAnahtari(istek, env);
      if (!(await sinirIcinde(env, "RL_OLAY", ip))) return cokFazla(origin, env);
      const govde = await istek.text();
      if (govde.length > OLAY_MAKS) return new Response(null, { status: 413, headers: cors(origin, env) });
      let veri = {};
      try { veri = JSON.parse(govde); } catch {}
      const baglanti = veri?.t === "baglanti";
      if (baglanti && !(await sinirIcinde(env, "RL_BAGLANTI", ip))) return new Response(null, { status: 204, headers: cors(origin, env) });
      if (baglanti) baglantiYaz(veri, istek);
      await sayacAl(env).olay(veri);
      return new Response(null, { status: 204, headers: cors(origin, env) });
    }

    if (yol === "/destek" && istek.method === "POST") {
      const ek = cors(origin, env);
      if (!izinliMi(origin, env)) return json({ hata: "izin yok" }, 403);
      if (Number(istek.headers.get("Content-Length") || 0) > DESTEK_MAKS) return json({ hata: "çok uzun" }, 413, ek);
      const ip = await ipAnahtari(istek, env);
      if (!(await sinirIcinde(env, "RL_DESTEK", ip))) return cokFazla(origin, env);
      const govde = await istek.text();
      if (govde.length > DESTEK_MAKS) return json({ hata: "çok uzun" }, 413, ek);
      const kayit = destekCoz(govde);
      if (!kayit) return json({ hata: "geçersiz mesaj" }, 400, ek);
      return (await sayacAl(env).destekEkle(kayit, ip)) ? json({ tamam: true }, 200, ek) : cokFazla(origin, env);
    }

    if (yol === "/panel" || yol === "/panel/veri" || yol === "/panel/sil") {
      const ip = await ipAnahtari(istek, env);
      const sayac = sayacAl(env);
      if (!(await sinirIcinde(env, "RL_PANEL", ip)) || (await sayac.girisKilitli(ip))) {
        return panelKilitli();
      }
      if (!(await sifreDogruMu(istek, env))) {
        if (istek.headers.has("Authorization") && !(await sayac.girisHatasi(ip))) return panelKilitli();
        return new Response("Giriş gerekli", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="KultuRo Panel", charset="UTF-8"', "Cache-Control": "no-store" } });
      }
      await sayac.girisBasarili(ip);
      if (yol === "/panel/sil") {
        if (istek.method !== "POST" || istek.headers.get("Sec-Fetch-Site") !== "same-origin" || origin !== url.origin) return json({ hata: "izin yok" }, 403);
        if (Number(istek.headers.get("Content-Length") || 0) > 200) return json({ hata: "çok uzun" }, 413);
        const no = Number(new URLSearchParams((await istek.text()).slice(0, 200)).get("no"));
        if (Number.isSafeInteger(no) && no > 0) await sayac.destekSil(no);
        return new Response(null, { status: 303, headers: { Location: "/panel", "Cache-Control": "no-store" } });
      }
      const veri = await sayacAl(env).ozet();
      if (yol === "/panel/veri") return json(veri);
      return new Response(panelHtml(veri), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "same-origin", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" } });
    }

    if (yol === "/") return new Response("KültüRo sunucusu", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    return json({ hata: "bulunamadı" }, 404);
}

function destekCoz(govde) {
  let m;
  try { m = JSON.parse(govde); } catch { return null; }
  if (!m || typeof m !== "object" || typeof m.neden !== "string") return null;
  const tur = m.tur === "soru" ? "soru" : "genel";
  if (!Object.hasOwn(NEDENLER[tur], m.neden)) return null;
  if (tur === "soru" && (typeof m.soru !== "string" || !Object.hasOwn(SORULAR, m.soru))) return null;
  const metin = (typeof m.metin === "string" ? m.metin : "").normalize("NFC").replace(/[\p{Cf}\p{Co}\p{Cn}]/gu, "").replace(/[^\P{Cc}\n]/gu, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, 500);
  if (tur === "genel" && metin.length < 5) return null;
  return { tur, neden: m.neden, soru: tur === "soru" ? m.soru : "", metin };
}

export class Sayac extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS gun (tarih TEXT PRIMARY KEY, ziyaret INTEGER DEFAULT 0, tek INTEGER DEFAULT 0, duello INTEGER DEFAULT 0, cevrimici INTEGER DEFAULT 0, soru INTEGER DEFAULT 0, dogru INTEGER DEFAULT 0, zirve INTEGER DEFAULT 0)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS aktif (id TEXT PRIMARY KEY, son INTEGER NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS kod (kod TEXT PRIMARY KEY, zaman INTEGER NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS giris (ip TEXT PRIMARY KEY, n INTEGER NOT NULL, kilit INTEGER NOT NULL, son INTEGER NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS durum (ad TEXT PRIMARY KEY, deger INTEGER NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS destek (no INTEGER PRIMARY KEY AUTOINCREMENT, zaman INTEGER NOT NULL, tur TEXT NOT NULL, neden TEXT NOT NULL, soru TEXT NOT NULL, metin TEXT NOT NULL)`);
    this._sutunEkle("gun", "grup", "INTEGER DEFAULT 0");
    this._sutunEkle("gun", "kopuk", "INTEGER DEFAULT 0");
    this._sutunEkle("gun", "kopru", "INTEGER DEFAULT 0");
    this.sql.exec(`CREATE TABLE IF NOT EXISTS kopru (id TEXT PRIMARY KEY, ip TEXT NOT NULL, bas INTEGER NOT NULL)`);
    this._sutunEkle("kopru", "son", "INTEGER DEFAULT 0");
    this.sql.exec(`CREATE TABLE IF NOT EXISTS kopru_ip (ip TEXT NOT NULL, tarih TEXT NOT NULL, sn INTEGER NOT NULL, PRIMARY KEY (ip, tarih))`);
    this._sutunEkle("kod", "kullan", "INTEGER DEFAULT 1");
    this.sonTemizlik = 0;
    this.sayim = Object.fromEntries(Object.keys(SINIR).map((ad) => [ad, new Map()]));
    this.sql.exec(`CREATE TABLE IF NOT EXISTS destek_ip (ip TEXT PRIMARY KEY, n INTEGER NOT NULL, ilk INTEGER NOT NULL)`);
  }

  _sutunEkle(tablo, ad, tip) {
    const var_ = this.sql.exec(`SELECT 1 FROM pragma_table_info('${tablo}') WHERE name = ?`, ad).toArray().length;
    if (!var_) this.sql.exec(`ALTER TABLE ${tablo} ADD COLUMN ${ad} ${tip}`);
  }

  _temizle(zorla = false) {
    const simdi = Date.now();
    if (!zorla && simdi - this.sonTemizlik < 15_000) return;
    this.sonTemizlik = simdi;
    Object.values(this.sayim).forEach((s) => this._sayimTemizle(s));
    this.sql.exec(`DELETE FROM kopru_ip WHERE tarih < ?`, bugun());
    this.sql.exec(`DELETE FROM destek_ip WHERE ilk < ?`, simdi - 86400_000);
    this.sql.exec(`DELETE FROM aktif WHERE son < ?`, simdi - AKTIF_PENCERE_MS);
    this.sql.exec(`DELETE FROM kod WHERE zaman < ?`, simdi - 3 * 3600_000);
    this.sql.exec(`DELETE FROM kod WHERE kullan = 0 AND zaman < ?`, simdi - KOD_TALEP_MS);
    this.sql.exec(`DELETE FROM destek WHERE zaman < ?`, simdi - DESTEK_SAKLA_MS);
    this.sql.exec(`DELETE FROM giris WHERE kilit < ? AND son < ?`, simdi, simdi - GIRIS_KILIT_MS);
  }

  _say(tablo) {
    return this.sql.exec(`SELECT COUNT(*) n FROM ${tablo}`).one().n;
  }

  _artir(alan, n = 1) {
    this.sql.exec(`INSERT INTO gun (tarih, ${alan}) VALUES (?, ?) ON CONFLICT(tarih) DO UPDATE SET ${alan} = ${alan} + excluded.${alan}`, bugun(), n);
  }

  async sinirIcinde(ad, ip) {
    const simdi = Date.now();
    const sayim = this.sayim[ad];
    let k = sayim.get(ip);
    if (!k || simdi - k.t >= SINIR_MS) {
      sayim.delete(ip);
      if (sayim.size >= MAKS_SINIR) this._sayimTemizle(sayim);
      if (sayim.size >= MAKS_SINIR) sayim.delete(sayim.keys().next().value);
      k = { t: simdi, n: 0 };
      sayim.set(ip, k);
    }
    k.n += 1;
    return k.n <= SINIR[ad];
  }

  _sayimTemizle(sayim) {
    const simdi = Date.now();
    for (const [a, k] of sayim) {
      if (simdi - k.t < SINIR_MS) break;
      sayim.delete(a);
    }
  }

  async girisKilitli(ip) {
    const g = this.sql.exec(`SELECT kilit FROM giris WHERE ip = ?`, ip).toArray()[0];
    return !!g && g.kilit > Date.now();
  }

  async girisHatasi(ip) {
    this._temizle();
    const simdi = Date.now();
    const eski = this.sql.exec(`SELECT n, son FROM giris WHERE ip = ?`, ip).toArray()[0];
    if (!eski && this._say("giris") >= MAKS_GIRIS) {
      this._temizle(true);
      const fazla = this._say("giris") - MAKS_GIRIS + 1;
      if (fazla > 0) this.sql.exec(`DELETE FROM giris WHERE ip IN (SELECT ip FROM giris WHERE kilit < ? ORDER BY son LIMIT ?)`, simdi, fazla);
      if (this._say("giris") >= MAKS_GIRIS) return false;
    }
    const g = eski || { n: 0, son: 0 };
    let n = simdi - g.son > GIRIS_KILIT_MS ? 1 : g.n + 1;
    let kilit = 0;
    if (n >= GIRIS_HAK) { kilit = simdi + GIRIS_KILIT_MS; n = 0; }
    this.sql.exec(`INSERT OR REPLACE INTO giris (ip, n, kilit, son) VALUES (?, ?, ?, ?)`, ip, n, kilit, simdi);
    return true;
  }

  async girisBasarili(ip) {
    this.sql.exec(`DELETE FROM giris WHERE ip = ?`, ip);
  }

  async olay(v) {
    this._temizle();
    const tur = v?.t;
    if (tur === "nabiz") {
      const id = typeof v.id === "string" ? v.id.slice(0, 24) : "";
      if (!id) return;
      const var_ = this.sql.exec(`SELECT 1 FROM aktif WHERE id = ?`, id).toArray().length > 0;
      if (!var_ && this._say("aktif") >= MAKS_AKTIF) return;
      if (v.yeni === true) this._artir("ziyaret");
      this.sql.exec(`INSERT OR REPLACE INTO aktif (id, son) VALUES (?, ?)`, id, Date.now());
      const n = this._say("aktif");
      this.sql.exec(`INSERT INTO gun (tarih, zirve) VALUES (?, ?) ON CONFLICT(tarih) DO UPDATE SET zirve = MAX(zirve, excluded.zirve)`, bugun(), n);
    } else if (tur === "ayril") {
      if (typeof v.id === "string") this.sql.exec(`DELETE FROM aktif WHERE id = ?`, v.id.slice(0, 24));
    } else if (tur === "tek") {
      const soru = Math.max(0, Math.min(50, Math.trunc(Number(v.soru)) || 0));
      const dogru = Math.max(0, Math.min(soru, Math.trunc(Number(v.dogru)) || 0));
      this._artir("tek");
      this._artir("soru", soru);
      this._artir("dogru", dogru);
    } else if (tur === "baglanti") {
      this._artir("kopuk");
    } else if (tur === "duello") {
      const soru = Math.max(0, Math.min(50, Math.trunc(Number(v.soru)) || 0));
      this._artir("duello");
      this._artir("soru", soru);
    }
  }

  async kodAyir(kod) {
    this._temizle();
    if (this._say("kod") >= MAKS_KOD) { this._temizle(true); if (this._say("kod") >= MAKS_KOD) return false; }
    if (this.sql.exec(`SELECT 1 FROM kod WHERE kod = ?`, kod).toArray().length) return false;
    this.sql.exec(`INSERT INTO kod (kod, zaman, kullan) VALUES (?, ?, 0)`, kod, Date.now());
    return true;
  }

  async kodVarMi(kod) {
    return this.sql.exec(`SELECT 1 FROM kod WHERE kod = ? AND zaman > ?`, kod, Date.now() - 3 * 3600_000).toArray().length > 0;
  }

  async destekEkle(k, ip) {
    this._temizle();
    const simdi = Date.now();
    const bugunku = this.sql.exec(`SELECT COUNT(*) n FROM destek WHERE zaman > ?`, simdi - 86400_000).one().n;
    if (bugunku >= DESTEK_GUN || this._say("destek") >= DESTEK_TOPLAM) return false;
    const kisi = this.sql.exec(`SELECT n, ilk FROM destek_ip WHERE ip = ?`, ip).toArray()[0];
    const gecerli = kisi && simdi - kisi.ilk < 86400_000;
    if (gecerli && kisi.n >= DESTEK_IP_GUN) return false;
    this.sql.exec(`INSERT OR REPLACE INTO destek_ip (ip, n, ilk) VALUES (?, ?, ?)`, ip, gecerli ? kisi.n + 1 : 1, gecerli ? kisi.ilk : simdi);
    this.sql.exec(`INSERT INTO destek (zaman, tur, neden, soru, metin) VALUES (?, ?, ?, ?, ?)`, simdi, k.tur, k.neden, k.soru, k.metin);
    return true;
  }

  async destekSil(no) {
    this.sql.exec(`DELETE FROM destek WHERE no = ?`, no);
  }

  _kopruSuresi(ip) {
    const simdi = Date.now();
    const acik = this.sql.exec(`SELECT COALESCE(SUM(? - bas), 0) toplam, COALESCE(SUM(CASE WHEN ip = ? THEN ? - bas ELSE 0 END), 0) kisi FROM kopru`, simdi, ip, simdi).one();
    const gun = this.sql.exec(`SELECT kopru FROM gun WHERE tarih = ?`, bugun()).toArray()[0]?.kopru || 0;
    const kisi = this.sql.exec(`SELECT sn FROM kopru_ip WHERE ip = ? AND tarih = ?`, ip, bugun()).toArray()[0]?.sn || 0;
    return gun + acik.toplam / 1000 < KOPRU_GUN_SN && kisi + acik.kisi / 1000 < KOPRU_IP_GUN_SN;
  }

  async kopruAl(id, ip) {
    this._temizle();
    const simdi = Date.now();
    for (const k of this.sql.exec(`SELECT id, MAX(son, bas) son FROM kopru WHERE MAX(son, bas) < ? OR bas < ?`, simdi - KOPRU_OLU_MS, simdi - KOPRU_MS - 60_000).toArray()) await this.kopruBirak(k.id, k.son + 60_000);
    const { n, kisi } = this.sql.exec(`SELECT COUNT(*) n, COALESCE(SUM(ip = ?), 0) kisi FROM kopru`, ip).one();
    if (n >= KOPRU_TOPLAM || kisi >= KOPRU_IP || !this._kopruSuresi(ip)) return false;
    this.sql.exec(`INSERT INTO kopru (id, ip, bas, son) VALUES (?, ?, ?, ?)`, id, ip, simdi, simdi);
    return true;
  }

  async kopruVarMi(id, ip) {
    const k = this.sql.exec(`SELECT ip FROM kopru WHERE id = ?`, id).toArray()[0];
    return !k ? "yok" : k.ip === ip ? "var" : "baska";
  }

  async kopruSurer(id) {
    const k = this.sql.exec(`SELECT ip FROM kopru WHERE id = ?`, id).toArray()[0];
    if (!k) return false;
    this.sql.exec(`UPDATE kopru SET son = ? WHERE id = ?`, Date.now(), id);
    return this._kopruSuresi(k.ip);
  }

  async kopruBirak(id, bitis = Date.now()) {
    const k = this.sql.exec(`SELECT ip, bas FROM kopru WHERE id = ?`, id).toArray()[0];
    if (!k) return;
    const sn = Math.max(0, Math.ceil((bitis - k.bas) / 1000));
    this.sql.exec(`DELETE FROM kopru WHERE id = ?`, id);
    this._artir("kopru", sn);
    this.sql.exec(`INSERT INTO kopru_ip (ip, tarih, sn) VALUES (?, ?, ?) ON CONFLICT(ip, tarih) DO UPDATE SET sn = sn + excluded.sn`, k.ip, bugun(), sn);
  }

  async kodKullan(kod) {
    this.sql.exec(`UPDATE kod SET kullan = 1 WHERE kod = ?`, kod);
  }

  async kodBirak(kod) {
    this.sql.exec(`DELETE FROM kod WHERE kod = ?`, kod);
  }

  async soruEkle(n) {
    this._artir("soru", Math.max(0, Math.min(500, Math.trunc(Number(n)) || 0)));
  }

  async odaDurum(fark, tur = "cevrimici") {
    this.sql.exec(`INSERT INTO durum (ad, deger) VALUES ('odalar', ?) ON CONFLICT(ad) DO UPDATE SET deger = MAX(0, deger + excluded.deger)`, fark);
    this.sql.exec(`UPDATE durum SET deger = MAX(0, deger) WHERE ad = 'odalar'`);
    if (fark > 0) this._artir(tur === "grup" ? "grup" : "cevrimici");
  }

  async ozet() {
    this._temizle(true);
    const gunler = this.sql.exec(`SELECT * FROM gun ORDER BY tarih DESC LIMIT 30`).toArray();
    const toplam = this.sql.exec(`SELECT COALESCE(SUM(ziyaret),0) ziyaret, COALESCE(SUM(tek),0) tek, COALESCE(SUM(duello),0) duello, COALESCE(SUM(cevrimici),0) cevrimici, COALESCE(SUM(grup),0) grup, COALESCE(SUM(soru),0) soru, COALESCE(SUM(dogru),0) dogru, COALESCE(MAX(zirve),0) zirve FROM gun`).one();
    const odalar = this.sql.exec(`SELECT deger FROM durum WHERE ad = 'odalar'`).toArray()[0]?.deger || 0;
    return { simdi: this._say("aktif"), odalar, bugun: bugun(), gunler, toplam, destek: this.sql.exec(`SELECT * FROM destek ORDER BY no DESC LIMIT 100`).toArray(), destekSayi: this._say("destek") };
  }
}

const BEKLEME_MS = 15 * 60_000;

export class Oda extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.S = null;
  }

  async _yukle() {
    if (!this.S) this.S = (await this.ctx.storage.get("S")) || { durum: "bos" };
    return this.S;
  }

  async _kaydet() {
    await this.ctx.storage.put("S", this.S);
    await this._alarmKur();
  }

  _soketler() {
    return this.ctx.getWebSockets();
  }

  _ek(ws) {
    try { return ws.deserializeAttachment() || {}; } catch { return {}; }
  }

  _oyuncuSoketi(o) {
    return this._soketler().find((ws) => this._ek(ws).o === o);
  }

  async _alarmKur() {
    const hedefler = [];
    if (this.S?.zaman) hedefler.push(this.S.zaman);
    for (const ws of this._soketler()) {
      const ek = this._ek(ws);
      if (ek.o === undefined || ek.o < 0) hedefler.push((ek.t || Date.now()) + BOSTA_MS);
    }
    if (hedefler.length) await this.ctx.storage.setAlarm(Math.min(...hedefler));
    else await this.ctx.storage.deleteAlarm();
  }

  async fetch(istek) {
    await this._yukle();
    const [istemci, sunucu] = Object.values(new WebSocketPair());
    if (this._soketler().length >= 2) {
      sunucu.accept();
      try { sunucu.close(1008, "oda dolu"); } catch {}
      return new Response(null, { status: 101, webSocket: istemci });
    }
    this.ctx.acceptWebSocket(sunucu);
    sunucu.serializeAttachment({ o: -1, t: Date.now() });
    if (!this.S.kod) this.S.kod = new URL(istek.url).pathname.slice(5).toUpperCase();
    await this._kaydet();
    return new Response(null, { status: 101, webSocket: istemci });
  }

  async webSocketMessage(ws, ham) {
    await this._yukle();
    const m = mesajCoz(ws, ham, 4000);
    if (!m) return;
    if (m.t === "kur") return this._kur(ws, m);
    if (m.t === "katil") return this._katil(ws, m);
    if (m.t === "cevap") return this._cevap(ws, m);
    if (m.t === "ping") return this._gonder(ws, { t: "pong" });
  }

  async webSocketClose(ws) {
    await this._yukle();
    await this._ayril(ws);
  }

  async webSocketError(ws) {
    await this._yukle();
    await this._ayril(ws);
  }

  async alarm() {
    await this._yukle();
    const simdi = Date.now();
    for (const ws of this._soketler()) {
      const ek = this._ek(ws);
      if ((ek.o === undefined || ek.o < 0) && simdi - (ek.t || 0) >= BOSTA_MS - 50) this._reddet(ws, "Bağlantı zaman aşımına uğradı.");
    }
    const S = this.S;
    if (S.zaman && simdi >= S.zaman - 50) {
      const tur = S.tur;
      S.zaman = 0;
      S.tur = "";
      if (tur === "soru") return this._sonrakiSoru();
      if (tur === "coz") return this._coz();
      if (tur === "bekleme" && S.durum === "bekliyor") return this._kapat("Rakip gelmedi, oda kapandı.");
    }
    await this._kaydet();
  }

  _gonder(ws, veri) {
    try { ws?.send(JSON.stringify(veri)); } catch {}
  }

  _herkese(fn) {
    for (const ws of this._soketler()) {
      const o = this._ek(ws).o;
      if (o === 0 || o === 1) this._gonder(ws, fn(o));
    }
  }

  _reddet(ws, mesaj) {
    this._gonder(ws, { t: "hata", m: mesaj });
    try { ws.close(1008, "reddedildi"); } catch {}
  }

  _ad(a, yedek) {
    const ad = adTemizle(a, yedek);
    return adUygunMu(ad) ? ad : yedek;
  }

  async _kur(ws, m) {
    const S = this.S;
    if (S.durum !== "bos") return this._reddet(ws, "Bu oda kodu kullanımda. Yeni bir oda kur.");
    const idler = Array.isArray(m.sorular) ? m.sorular.slice(0, 25).map((s) => (typeof s === "string" ? s : s?.id)) : [];
    const gecerli = idler.every((id) => typeof id === "string" && Object.hasOwn(SORULAR, id)) && new Set(idler).size === idler.length;
    if (idler.length < 5 || !gecerli) return this._reddet(ws, "Sorular hazırlanamadı.");
    S.sorular = idler.map((id) => ({ id, dogru: SORULAR[id][0], zorluk: ZORLUK_KISA[SORULAR[id][1]] }));
    S.ayar = {
      kategoriler: Array.isArray(m.ayar?.kategoriler) ? [...new Set(m.ayar.kategoriler.filter((k) => KATEGORILER.includes(k)))] : [],
      zorluk: ["kolay", "orta", "zor", "karisik"].includes(m.ayar?.zorluk) ? m.ayar.zorluk : "karisik",
      sure: Math.max(10, Math.min(30, Math.trunc(Number(m.ayar?.sure)) || 20)),
    };
    S.gor = gorulenAl(m.gor);
    S.oyuncular = [{ ad: this._ad(m.ad, "Oyuncu 1"), puan: 0, dogru: 0 }];
    S.durum = "bekliyor";
    S.zaman = Date.now() + BEKLEME_MS;
    S.tur = "bekleme";
    ws.serializeAttachment({ ...this._ek(ws), o: 0 });
    this._gonder(ws, { t: "bekle", kod: S.kod });
    await this._kaydet();
    await sayacAl(this.env).kodKullan(S.kod).catch(() => {});
  }

  async _katil(ws, m) {
    const S = this.S;
    if (this._ek(ws).o === 0) return;
    if (S.durum === "bos") return this._reddet(ws, "Böyle bir oda bulunamadı. Kodu kontrol et.");
    if (S.durum !== "bekliyor") return this._reddet(ws, "Bu odada oyun zaten başladı.");
    ws.serializeAttachment({ ...this._ek(ws), o: 1 });
    S.oyuncular.push({ ad: this._ad(m.ad, "Oyuncu 2"), puan: 0, dogru: 0 });
    if (S.gor && S.ayar.kategoriler.length) {
      const yeni = soruSec(S.ayar.kategoriler, S.ayar.zorluk, S.sorular.length, { paketler: [S.gor, gorulenAl(m.gor)] });
      if (yeni.length === S.sorular.length) S.sorular = yeni.map((id) => ({ id, dogru: SORULAR[id][0], zorluk: ZORLUK_KISA[SORULAR[id][1]] }));
    }
    S.gor = "";
    S.durum = "oyun";
    S.sayildi = true;
    sayacAl(this.env).odaDurum(1).catch(() => {});
    const adlar = S.oyuncular.map((o) => o.ad);
    this._herkese((i) => ({ t: "basla", sen: i, adlar, ayar: S.ayar, sorular: S.sorular.map((s) => s.id) }));
    S.indeks = -1;
    S.zaman = Date.now() + 2500;
    S.tur = "soru";
    await this._kaydet();
  }

  _karisik() {
    const a = [0, 1, 2, 3];
    for (let i = 3; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  async _sonrakiSoru() {
    const S = this.S;
    S.indeks += 1;
    if (S.indeks >= S.sorular.length) return this._bitir();
    const s = S.sorular[S.indeks];
    const s0 = this._karisik();
    let s1 = this._karisik();
    while (s1.indexOf(s.dogru) === s0.indexOf(s.dogru)) s1 = this._karisik();
    S.siralar = [s0, s1];
    S.secim = [null, null];
    S.sira = [];
    S.cozuldu = false;
    const sureMs = S.ayar.sure * 1000;
    this._herkese((i) => ({ t: "soru", i: S.indeks, sira: S.siralar[i], sure: sureMs }));
    S.zaman = Date.now() + sureMs + 400;
    S.tur = "coz";
    await this._kaydet();
  }

  async _cevap(ws, m) {
    const S = this.S;
    if (S.durum !== "oyun" || S.cozuldu) return;
    const o = this._ek(ws).o;
    if ((o !== 0 && o !== 1) || m.i !== S.indeks || S.secim[o] !== null) return;
    const secim = m.secim;
    if (!Number.isInteger(secim) || secim < 0 || secim > 3) return;
    S.secim[o] = secim;
    S.sira.push(o);
    this._gonder(this._oyuncuSoketi(1 - o), { t: "rakip-cevapladi" });
    if (S.secim.every((x) => x !== null)) return this._coz();
    await this._kaydet();
  }

  async _coz() {
    const S = this.S;
    if (S.cozuldu || S.durum !== "oyun") return;
    S.cozuldu = true;
    const s = S.sorular[S.indeks];
    const taban = TABAN[s.zorluk];
    const ilk = S.sira.find((o) => S.secim[o] === s.dogru);
    const kazanc = [0, 1].map((o) => (S.secim[o] === s.dogru ? (o === ilk ? taban + Math.round(taban * ILK_BONUS) : taban) : 0));
    kazanc.forEach((k, o) => {
      const p = S.oyuncular[o];
      if (!p) return;
      p.puan += k;
      if (k) p.dogru += 1;
    });
    const puan = S.oyuncular.map((p) => p.puan);
    this._herkese((i) => ({ t: "sonuc", i: S.indeks, dogru: s.dogru, secim: S.secim[i], rakipSecim: S.secim[1 - i], kazanc: kazanc[i], rakipKazanc: kazanc[1 - i], ilk: ilk === undefined ? null : ilk === i, puan: [puan[i], puan[1 - i]] }));
    S.zaman = Date.now() + ARA_MS;
    S.tur = "soru";
    await this._kaydet();
  }

  async _bitir() {
    const S = this.S;
    const p = S.oyuncular;
    sayacAl(this.env).soruEkle(S.sorular.length * 2).catch(() => {});
    this._herkese((i) => ({ t: "bitti", puan: [p[i].puan, p[1 - i].puan], dogru: [p[i].dogru, p[1 - i].dogru], toplam: S.sorular.length }));
    await this._kapat();
  }

  async _kapat(mesaj) {
    if (this.S?.sayildi) sayacAl(this.env).odaDurum(-1).catch(() => {});
    for (const ws of this._soketler()) {
      if (mesaj) this._gonder(ws, { t: "hata", m: mesaj });
      try { ws.close(1000, "bitti"); } catch {}
    }
    if (this.S?.kod) sayacAl(this.env).kodBirak(this.S.kod).catch(() => {});
    this.S = { durum: "bos" };
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.deleteAlarm();
  }

  async _bosalt() {
    this.S = { durum: "bos" };
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.deleteAlarm();
  }

  async _ayril(ws) {
    const S = this.S;
    const o = this._ek(ws).o;
    try { ws.close(1000, "ayrildi"); } catch {}
    if (S.durum === "bos" && !this._soketler().some((x) => x !== ws && x.readyState === 1)) return this._bosalt();
    if (o !== 0 && o !== 1) return this._alarmKur();
    if (S.durum === "oyun") {
      this._gonder(this._oyuncuSoketi(1 - o), { t: "rakip-ayrildi" });
      return this._kapat();
    }
    if (S.durum === "bekliyor") return this._kapat();
  }
}

const kacis = (s) => String(s).replace(/[&<>"']/g, (h) => `&#${h.charCodeAt(0)};`);

function destekHtml(v) {
  const satir = v.destek.map((d) => `<li><div><b>${kacis(NEDENLER[d.tur]?.[d.neden] || d.neden)}</b>${d.soru ? ` <code>${kacis(d.soru)}</code>` : ""} <small>${new Date(d.zaman + 3 * 3600_000).toISOString().slice(0, 16).replace("T", " ")}</small><p class="m">${kacis(d.metin) || "(açıklama yok)"}</p></div><form method="post" action="/panel/sil"><input type="hidden" name="no" value="${Number(d.no)}"><button>Sil</button></form></li>`).join("");
  return `<h2>Destek mesajları (${Number(v.destekSayi)})</h2><ul class="d">${satir || "<li>Mesaj yok.</li>"}</ul>`;
}

function panelHtml(v) {
  const sayi = (n) => Number(n || 0).toLocaleString("tr-TR");
  const g = v.gunler.find((x) => x.tarih === v.bugun) || {};
  const kart = (baslik, deger, alt = "") => `<div class="k"><small>${baslik}</small><b>${deger}</b>${alt ? `<span>${alt}</span>` : ""}</div>`;
  const enCok = Math.max(1, ...v.gunler.map((x) => x.ziyaret));
  const satirlar = v.gunler.map((x) => `<tr><td>${x.tarih}</td><td class="c"><i style="width:${Math.round((x.ziyaret / enCok) * 100)}%"></i>${sayi(x.ziyaret)}</td><td>${sayi(x.zirve)}</td><td>${sayi(x.tek)}</td><td>${sayi(x.duello)}</td><td>${sayi(x.cevrimici)}</td><td>${sayi(x.grup)}</td><td>${sayi(x.soru)}</td></tr>`).join("");
  const t = v.toplam;
  const oran = t.soru ? Math.round((t.dogru / t.soru) * 100) : 0;
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="60"><meta name="robots" content="noindex"><title>KültüRo Panel</title><style>
body{margin:0;font:15px/1.5 system-ui,sans-serif;background:#f6f4ff;color:#1d1b3a}main{max-width:960px;margin:0 auto;padding:20px 16px}h1{font-size:1.4rem;margin:0 0 4px}p{margin:0 0 16px;color:#555}h2{font-size:1.05rem;margin:24px 0 8px}
.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}.k{background:#fff;border-radius:14px;padding:12px 14px;box-shadow:0 2px 8px #0001}.k small{display:block;color:#666}.k b{font-size:1.7rem}.k span{display:block;font-size:.8rem;color:#888}.canli b{color:#e0323c}
.t{overflow-x:auto}.d{list-style:none;margin:0;padding:0;background:#fff;border-radius:14px;box-shadow:0 2px 8px #0001}.d li{display:flex;justify-content:space-between;gap:12px;padding:10px 14px;border-bottom:1px solid #eee}.d .m{margin:4px 0 0;white-space:pre-wrap;overflow-wrap:anywhere;color:inherit}.d button{min-height:36px;padding:0 14px;border:1px solid #bbb;border-radius:8px;background:none;color:inherit;cursor:pointer}
table{width:100%;border-collapse:collapse;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 2px 8px #0001;font-size:.9rem}th,td{padding:7px 10px;text-align:right;border-bottom:1px solid #eee}th:first-child,td:first-child{text-align:left}th{background:#1d1b3a;color:#fff;font-weight:600}.c{position:relative}.c i{position:absolute;left:0;top:4px;bottom:4px;background:#ff5c3a33;border-radius:4px}
@media(prefers-color-scheme:dark){body{background:#14122a;color:#f4f1ff}.k,table,.d{background:#221f40}p,.k small{color:#bbb}th,td,.d li{border-color:#333}}
</style></head><body><main><h1>KültüRo Panel</h1><p>Sayfa 60 saniyede bir yenilenir. IP veya kalıcı kimlik tutulmaz.</p>
<div class="g">${kart("Şu an aktif", sayi(v.simdi), "son 3 dk")}${kart("Süren çevrim içi oyun", sayi(v.odalar))}${kart("Bugün ziyaret", sayi(g.ziyaret))}${kart("Bugün en çok aynı anda", sayi(g.zirve))}${kart("Bugün oyun", sayi((g.tek || 0) + (g.duello || 0) + (g.cevrimici || 0) + (g.grup || 0)))}${kart("Bugün çözülen soru", sayi(g.soru))}${kart("Bugün bağlantı sorunu", sayi(g.kopuk), "oyuna bağlanamayan")}</div>
${destekHtml(v)}
<h2>Toplam</h2><div class="g">${kart("Ziyaret", sayi(t.ziyaret))}${kart("Tek kişilik oyun", sayi(t.tek))}${kart("Aynı ekran düello", sayi(t.duello))}${kart("Çevrim içi düello", sayi(t.cevrimici))}${kart("Grup oyunu", sayi(t.grup))}${kart("Çözülen soru", sayi(t.soru), `%${oran} doğru (tek kişilik)`)}${kart("Rekor eş zamanlı", sayi(t.zirve))}</div>
<h2>Son 30 gün</h2><div class="t"><table><thead><tr><th>Tarih</th><th>Ziyaret</th><th>Zirve</th><th>Tek</th><th>Düello</th><th>Çevrim içi</th><th>Grup</th><th>Soru</th></tr></thead><tbody>${satirlar || '<tr><td colspan="8">Henüz veri yok.</td></tr>'}</tbody></table></div>
</main></body></html>`;
}
