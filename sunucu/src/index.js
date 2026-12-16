import { DurableObject } from "cloudflare:workers";

const IZINLI = ["https://kulturo.app", "https://www.kulturo.app", "https://ademcabuk.github.io"];
const TABAN = { kolay: 10, orta: 20, zor: 30 };
const ILK_BONUS = 0.5;
const ARA_MS = 5000;
const KOD_HARF = "ABCDEFGHJKLMNPRSTUVYZ23456789";

function izinliMi(origin) {
  if (!origin) return false;
  if (IZINLI.includes(origin)) return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

function cors(origin) {
  return izinliMi(origin)
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" }
    : {};
}

function json(veri, durum = 200, ek = {}) {
  return new Response(JSON.stringify(veri), { status: durum, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...ek } });
}

function bugun() {
  return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
}

function sayacAl(env) {
  return env.SAYAC.get(env.SAYAC.idFromName("genel"));
}

function sifreDogruMu(istek, env) {
  if (!env.PANEL_SIFRE) return false;
  const h = istek.headers.get("Authorization") || "";
  if (!h.startsWith("Basic ")) return false;
  let cozulen = "";
  try { cozulen = atob(h.slice(6)); } catch { return false; }
  const sifre = cozulen.slice(cozulen.indexOf(":") + 1);
  const a = new TextEncoder().encode(sifre);
  const b = new TextEncoder().encode(env.PANEL_SIFRE);
  if (a.length !== b.length) return false;
  let fark = 0;
  for (let i = 0; i < a.length; i++) fark |= a[i] ^ b[i];
  return fark === 0;
}

export default {
  async fetch(istek, env) {
    const url = new URL(istek.url);
    const origin = istek.headers.get("Origin");
    const yol = url.pathname;

    if (istek.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });

    if (yol.startsWith("/oda/")) {
      if (istek.headers.get("Upgrade") !== "websocket") return json({ hata: "websocket gerekli" }, 426);
      if (!izinliMi(origin)) return json({ hata: "izin yok" }, 403);
      const kod = yol.slice(5).toUpperCase();
      if (!/^[A-Z0-9]{5}$/.test(kod)) return json({ hata: "geçersiz kod" }, 400);
      return env.ODA.get(env.ODA.idFromName(kod)).fetch(istek);
    }

    if (yol === "/kod" && istek.method === "POST") {
      if (!izinliMi(origin)) return json({ hata: "izin yok" }, 403);
      const s = sayacAl(env);
      for (let d = 0; d < 8; d++) {
        let kod = "";
        const r = crypto.getRandomValues(new Uint8Array(5));
        for (const x of r) kod += KOD_HARF[x % KOD_HARF.length];
        if (await s.kodAyir(kod)) return json({ kod }, 200, cors(origin));
      }
      return json({ hata: "kod üretilemedi" }, 503, cors(origin));
    }

    if (yol === "/olay" && istek.method === "POST") {
      if (!izinliMi(origin)) return new Response(null, { status: 204 });
      let veri = {};
      try { veri = JSON.parse(await istek.text()); } catch {}
      await sayacAl(env).olay(veri);
      return new Response(null, { status: 204, headers: cors(origin) });
    }

    if (yol === "/panel" || yol === "/panel/veri") {
      if (!sifreDogruMu(istek, env)) {
        return new Response("Giriş gerekli", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="KultuRo Panel", charset="UTF-8"', "Cache-Control": "no-store" } });
      }
      const veri = await sayacAl(env).ozet();
      if (yol === "/panel/veri") return json(veri);
      return new Response(panelHtml(veri), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'" } });
    }

    if (yol === "/") return new Response("KültüRo sunucusu", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    return json({ hata: "bulunamadı" }, 404);
  },
};

export class Sayac extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS gun (tarih TEXT PRIMARY KEY, ziyaret INTEGER DEFAULT 0, tek INTEGER DEFAULT 0, duello INTEGER DEFAULT 0, cevrimici INTEGER DEFAULT 0, soru INTEGER DEFAULT 0, dogru INTEGER DEFAULT 0, zirve INTEGER DEFAULT 0)`);
    this.aktif = new Map();
    this.kodlar = new Map();
    this.odalar = 0;
  }

  _temizle() {
    const simdi = Date.now();
    for (const [k, t] of this.aktif) if (simdi - t > 90_000) this.aktif.delete(k);
    for (const [k, t] of this.kodlar) if (simdi - t > 3 * 3600_000) this.kodlar.delete(k);
  }

  _artir(alan, n = 1) {
    const t = bugun();
    this.sql.exec(`INSERT INTO gun (tarih, ${alan}) VALUES (?, ?) ON CONFLICT(tarih) DO UPDATE SET ${alan} = ${alan} + excluded.${alan}`, t, n);
  }

  async olay(v) {
    this._temizle();
    const tur = v?.t;
    if (tur === "nabiz") {
      const id = typeof v.id === "string" ? v.id.slice(0, 24) : "";
      if (!id) return;
      if (v.yeni === true) this._artir("ziyaret");
      this.aktif.set(id, Date.now());
      const n = this.aktif.size;
      this.sql.exec(`INSERT INTO gun (tarih, zirve) VALUES (?, ?) ON CONFLICT(tarih) DO UPDATE SET zirve = MAX(zirve, excluded.zirve)`, bugun(), n);
    } else if (tur === "ayril") {
      if (typeof v.id === "string") this.aktif.delete(v.id.slice(0, 24));
    } else if (tur === "tek") {
      const soru = Math.max(0, Math.min(50, Number(v.soru) || 0));
      const dogru = Math.max(0, Math.min(soru, Number(v.dogru) || 0));
      this._artir("tek");
      this._artir("soru", soru);
      this._artir("dogru", dogru);
    } else if (tur === "duello") {
      const soru = Math.max(0, Math.min(50, Number(v.soru) || 0));
      this._artir("duello");
      this._artir("soru", soru);
    }
  }

  async kodAyir(kod) {
    this._temizle();
    if (this.kodlar.has(kod)) return false;
    this.kodlar.set(kod, Date.now());
    return true;
  }

  async soruEkle(n) {
    this._artir("soru", Math.max(0, Math.min(100, Number(n) || 0)));
  }

  async odaDurum(fark) {
    this.odalar = Math.max(0, this.odalar + fark);
    if (fark > 0) this._artir("cevrimici");
  }

  async ozet() {
    this._temizle();
    const gunler = this.sql.exec(`SELECT * FROM gun ORDER BY tarih DESC LIMIT 30`).toArray();
    const toplam = this.sql.exec(`SELECT COALESCE(SUM(ziyaret),0) ziyaret, COALESCE(SUM(tek),0) tek, COALESCE(SUM(duello),0) duello, COALESCE(SUM(cevrimici),0) cevrimici, COALESCE(SUM(soru),0) soru, COALESCE(SUM(dogru),0) dogru, COALESCE(MAX(zirve),0) zirve FROM gun`).one();
    return { simdi: this.aktif.size, odalar: this.odalar, bugun: bugun(), gunler, toplam };
  }
}

export class Oda extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.oyuncular = [];
    this.durum = "bos";
    this.zamanlayici = null;
  }

  async fetch(istek) {
    const [istemci, sunucu] = Object.values(new WebSocketPair());
    sunucu.accept();
    const kod = new URL(istek.url).pathname.slice(5).toUpperCase();
    this.kod = kod;
    sunucu.addEventListener("message", (e) => this._mesaj(sunucu, e.data));
    sunucu.addEventListener("close", () => this._ayril(sunucu));
    sunucu.addEventListener("error", () => this._ayril(sunucu));
    return new Response(null, { status: 101, webSocket: istemci });
  }

  _gonder(ws, veri) {
    try { ws.send(JSON.stringify(veri)); } catch {}
  }

  _herkese(fn) {
    this.oyuncular.forEach((o, i) => this._gonder(o.ws, fn(i)));
  }

  _mesaj(ws, ham) {
    if (typeof ham !== "string" || ham.length > 20000) return;
    let m;
    try { m = JSON.parse(ham); } catch { return; }
    if (m.t === "kur") return this._kur(ws, m);
    if (m.t === "katil") return this._katil(ws, m);
    if (m.t === "cevap") return this._cevap(ws, m);
    if (m.t === "ping") return this._gonder(ws, { t: "pong" });
  }

  _ad(a, yedek) {
    return (typeof a === "string" ? a.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 16) : "") || yedek;
  }

  _kur(ws, m) {
    if (this.durum !== "bos") return this._gonder(ws, { t: "hata", m: "Bu oda kodu kullanımda. Yeni bir oda kur." });
    const sorular = Array.isArray(m.sorular) ? m.sorular.slice(0, 25) : [];
    const gecerli = sorular.every((s) => s && typeof s.id === "string" && s.id.length < 20 && Number.isInteger(s.dogru) && s.dogru >= 0 && s.dogru < 4 && TABAN[s.zorluk]);
    if (sorular.length < 5 || !gecerli) return this._gonder(ws, { t: "hata", m: "Sorular hazırlanamadı." });
    this.sorular = sorular;
    this.ayar = {
      kategoriler: Array.isArray(m.ayar?.kategoriler) ? m.ayar.kategoriler.slice(0, 5).map(String) : [],
      zorluk: String(m.ayar?.zorluk || "karisik").slice(0, 10),
      sure: Math.max(10, Math.min(30, Number(m.ayar?.sure) || 20)),
    };
    this.oyuncular = [{ ws, ad: this._ad(m.ad, "Oyuncu 1"), puan: 0, dogru: 0 }];
    this.durum = "bekliyor";
    this._gonder(ws, { t: "bekle", kod: this.kod });
    this.zamanAsimi = setTimeout(() => { if (this.durum === "bekliyor") this._kapat("Rakip gelmedi, oda kapandı."); }, 15 * 60_000);
  }

  _katil(ws, m) {
    if (this.durum === "bos") return this._gonder(ws, { t: "hata", m: "Böyle bir oda bulunamadı. Kodu kontrol et." });
    if (this.durum !== "bekliyor") return this._gonder(ws, { t: "hata", m: "Bu odada oyun zaten başladı." });
    clearTimeout(this.zamanAsimi);
    this.oyuncular.push({ ws, ad: this._ad(m.ad, "Oyuncu 2"), puan: 0, dogru: 0 });
    this.durum = "oyun";
    sayacAl(this.env).odaDurum(1).catch(() => {});
    this.sayildi = true;
    const adlar = this.oyuncular.map((o) => o.ad);
    this._herkese((i) => ({ t: "basla", sen: i, adlar, ayar: this.ayar, sorular: this.sorular.map((s) => s.id) }));
    this.indeks = -1;
    this.zamanlayici = setTimeout(() => this._sonrakiSoru(), 2500);
  }

  _karisik() {
    const a = [0, 1, 2, 3];
    for (let i = 3; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  _sonrakiSoru() {
    this.indeks += 1;
    if (this.indeks >= this.sorular.length) return this._bitir();
    const s = this.sorular[this.indeks];
    const s0 = this._karisik();
    let s1 = this._karisik();
    while (s1.indexOf(s.dogru) === s0.indexOf(s.dogru)) s1 = this._karisik();
    this.siralar = [s0, s1];
    this.secim = [null, null];
    this.sira = [];
    this.cozuldu = false;
    const sureMs = this.ayar.sure * 1000;
    this._herkese((i) => ({ t: "soru", i: this.indeks, sira: this.siralar[i], sure: sureMs }));
    this.zamanlayici = setTimeout(() => this._coz(), sureMs + 400);
  }

  _cevap(ws, m) {
    if (this.durum !== "oyun" || this.cozuldu) return;
    const o = this.oyuncular.findIndex((x) => x.ws === ws);
    if (o < 0 || m.i !== this.indeks || this.secim[o] !== null) return;
    const secim = Number(m.secim);
    if (!Number.isInteger(secim) || secim < 0 || secim > 3) return;
    this.secim[o] = secim;
    this.sira.push(o);
    this._gonder(this.oyuncular[1 - o]?.ws, { t: "rakip-cevapladi" });
    if (this.secim.every((x) => x !== null)) {
      clearTimeout(this.zamanlayici);
      this._coz();
    }
  }

  _coz() {
    if (this.cozuldu) return;
    this.cozuldu = true;
    const s = this.sorular[this.indeks];
    const taban = TABAN[s.zorluk];
    const ilk = this.sira.find((o) => this.secim[o] === s.dogru);
    const kazanc = [0, 1].map((o) => (this.secim[o] === s.dogru ? (o === ilk ? taban + Math.round(taban * ILK_BONUS) : taban) : 0));
    kazanc.forEach((k, o) => {
      const p = this.oyuncular[o];
      if (!p) return;
      p.puan += k;
      if (k) p.dogru += 1;
    });
    const puan = this.oyuncular.map((p) => p.puan);
    this._herkese((i) => ({ t: "sonuc", i: this.indeks, dogru: s.dogru, secim: this.secim[i], rakipSecim: this.secim[1 - i], kazanc: kazanc[i], rakipKazanc: kazanc[1 - i], ilk: ilk === undefined ? null : ilk === i, puan: [puan[i], puan[1 - i]] }));
    this.zamanlayici = setTimeout(() => this._sonrakiSoru(), ARA_MS);
  }

  _bitir() {
    this.durum = "bitti";
    const p = this.oyuncular;
    sayacAl(this.env).soruEkle(this.sorular.length * 2).catch(() => {});
    this._herkese((i) => ({ t: "bitti", puan: [p[i].puan, p[1 - i].puan], dogru: [p[i].dogru, p[1 - i].dogru], toplam: this.sorular.length }));
    this._kapat();
  }

  _kapat(mesaj) {
    clearTimeout(this.zamanlayici);
    clearTimeout(this.zamanAsimi);
    if (this.sayildi) { sayacAl(this.env).odaDurum(-1).catch(() => {}); this.sayildi = false; }
    for (const o of this.oyuncular) {
      if (mesaj) this._gonder(o.ws, { t: "hata", m: mesaj });
      try { o.ws.close(1000, "bitti"); } catch {}
    }
    this.oyuncular = [];
    this.durum = "bos";
  }

  _ayril(ws) {
    const o = this.oyuncular.findIndex((x) => x.ws === ws);
    if (o < 0) return;
    if (this.durum === "oyun") {
      const kalan = this.oyuncular[1 - o];
      this.oyuncular.splice(o, 1);
      if (kalan) this._gonder(kalan.ws, { t: "rakip-ayrildi" });
      this._kapat();
    } else if (this.durum === "bekliyor") {
      this._kapat();
    }
  }
}

function panelHtml(v) {
  const sayi = (n) => Number(n || 0).toLocaleString("tr-TR");
  const g = v.gunler.find((x) => x.tarih === v.bugun) || {};
  const kart = (baslik, deger, alt = "") => `<div class="k"><small>${baslik}</small><b>${deger}</b>${alt ? `<span>${alt}</span>` : ""}</div>`;
  const enCok = Math.max(1, ...v.gunler.map((x) => x.ziyaret));
  const satirlar = v.gunler.map((x) => `<tr><td>${x.tarih}</td><td class="c"><i style="width:${Math.round((x.ziyaret / enCok) * 100)}%"></i>${sayi(x.ziyaret)}</td><td>${sayi(x.zirve)}</td><td>${sayi(x.tek)}</td><td>${sayi(x.duello)}</td><td>${sayi(x.cevrimici)}</td><td>${sayi(x.soru)}</td></tr>`).join("");
  const t = v.toplam;
  const oran = t.soru ? Math.round((t.dogru / t.soru) * 100) : 0;
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="30"><meta name="robots" content="noindex"><title>KültüRo Panel</title><style>
body{margin:0;font:15px/1.5 system-ui,sans-serif;background:#f6f4ff;color:#1d1b3a}main{max-width:960px;margin:0 auto;padding:20px 16px}h1{font-size:1.4rem;margin:0 0 4px}p{margin:0 0 16px;color:#555}h2{font-size:1.05rem;margin:24px 0 8px}
.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}.k{background:#fff;border-radius:14px;padding:12px 14px;box-shadow:0 2px 8px #0001}.k small{display:block;color:#666}.k b{font-size:1.7rem}.k span{display:block;font-size:.8rem;color:#888}.canli b{color:#e0323c}
table{width:100%;border-collapse:collapse;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 2px 8px #0001;font-size:.9rem}th,td{padding:7px 10px;text-align:right;border-bottom:1px solid #eee}th:first-child,td:first-child{text-align:left}th{background:#1d1b3a;color:#fff;font-weight:600}.c{position:relative}.c i{position:absolute;left:0;top:4px;bottom:4px;background:#ff5c3a33;border-radius:4px}
@media(prefers-color-scheme:dark){body{background:#14122a;color:#f4f1ff}.k,table{background:#221f40}p,.k small{color:#bbb}th,td{border-color:#333}}
</style></head><body><main><h1>KültüRo Panel</h1><p>Sayfa 30 saniyede bir yenilenir. Kişisel veri, IP veya kalıcı kimlik tutulmaz.</p>
<div class="g">${kart("Şu an aktif", sayi(v.simdi), "son 90 sn")}${kart("Süren çevrim içi düello", sayi(v.odalar))}${kart("Bugün ziyaret", sayi(g.ziyaret))}${kart("Bugün en çok aynı anda", sayi(g.zirve))}${kart("Bugün oyun", sayi((g.tek || 0) + (g.duello || 0) + (g.cevrimici || 0)))}${kart("Bugün çözülen soru", sayi(g.soru))}</div>
<h2>Toplam</h2><div class="g">${kart("Ziyaret", sayi(t.ziyaret))}${kart("Tek kişilik oyun", sayi(t.tek))}${kart("Aynı ekran düello", sayi(t.duello))}${kart("Çevrim içi düello", sayi(t.cevrimici))}${kart("Çözülen soru", sayi(t.soru), `%${oran} doğru (tek kişilik)`)}${kart("Rekor eş zamanlı", sayi(t.zirve))}</div>
<h2>Son 30 gün</h2><table><thead><tr><th>Tarih</th><th>Ziyaret</th><th>Zirve</th><th>Tek</th><th>Düello</th><th>Çevrim içi</th><th>Soru</th></tr></thead><tbody>${satirlar || '<tr><td colspan="7">Henüz veri yok.</td></tr>'}</tbody></table>
</main></body></html>`;
}
