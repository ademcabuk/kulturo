import { DurableObject } from "cloudflare:workers";
import SORULAR from "./sorular.js";
import { adTemizle, adUygunMu } from "./ad.js";
import { KATEGORILER, ZORLUK_KISA, BOSTA_MS, sayacAl, ekOku, gonder, mesajCoz, karistir } from "./ortak.js";

const MAKS_OYUNCU = 20;
const MAKS_SOKET = 60;
const MAKS_BEKLEYEN = 25;
const MAKS_ATILAN = 50;
const BEKLEME_MS = 30 * 60_000;
const KOPUK_MS = 90_000;
const SONUC_MS = 5 * 60_000;
const KURUCU_MS = 15_000;
const MAKS_GORULEN = 200;
const ARA_MS = 6000;
const GECIKME_MS = 600;
const TABAN = { kolay: 100, orta: 200, zor: 300 };
const ONEK = { tr: "turkiye", dn: "dunya", hd: "hayvanlar-doga", ib: "insan-bilim", dg: "deniz-gokyuzu" };

function soruSec(kategoriler, zorluk, sayi, gorulen = []) {
  const eski = new Set(gorulen);
  const yeniOnce = (liste) => {
    const k = karistir(liste);
    return [...k.filter((id) => !eski.has(id)), ...k.filter((id) => eski.has(id))];
  };
  const havuz = { kolay: [], orta: [], zor: [] };
  for (const [id, [, z]] of Object.entries(SORULAR)) {
    if (kategoriler.includes(ONEK[id.slice(0, 2)])) havuz[ZORLUK_KISA[z]].push(id);
  }
  const al = (z, n) => {
    const gruplar = kategoriler.map((k) => yeniOnce(havuz[z].filter((id) => ONEK[id.slice(0, 2)] === k)));
    const sonuc = [];
    for (let i = 0; sonuc.length < n && gruplar.some((g) => g.length > i); i++) {
      for (const g of karistir(gruplar)) if (g[i] && sonuc.length < n) sonuc.push(g[i]);
    }
    return sonuc;
  };
  if (zorluk !== "karisik") return karistir(al(zorluk, sayi));
  const kolay = Math.round(sayi * 0.4);
  const zor = Math.max(1, Math.round(sayi * 0.2));
  return [...karistir(al("kolay", kolay)), ...karistir(al("orta", sayi - kolay - zor)), ...karistir(al("zor", zor))];
}

export class Grup extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.S = null;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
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
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === 1);
  }

  _soketi(no) {
    return this._soketler().find((ws) => ekOku(ws).o === no);
  }

  _oyuncu(ws) {
    const o = ekOku(ws).o;
    return o > 0 ? this.S.oyuncular?.find((p) => p.no === o) : undefined;
  }

  _bagli() {
    const acik = new Set(this._soketler().map((ws) => ekOku(ws).o));
    return this.S.oyuncular.filter((p) => acik.has(p.no));
  }

  async _alarmKur() {
    const hedef = [];
    const S = this.S;
    if (S.zaman) hedef.push(S.zaman);
    for (const ws of this._soketler()) {
      const ek = ekOku(ws);
      if (!(ek.o > 0)) hedef.push((ek.t || Date.now()) + BOSTA_MS);
    }
    if (S.durum === "bekliyor" && S.oyuncular.length > 1) {
      for (const p of S.oyuncular) if (p.kopuk) hedef.push(p.kopuk + KOPUK_MS);
    }
    if (S.durum === "bitti" && this._bagli().length) {
      const k = S.oyuncular.find((p) => p.no === S.kurucu);
      if (k?.kopuk) hedef.push(k.kopuk + KURUCU_MS);
    }
    const yeni = hedef.length ? Math.min(...hedef) : 0;
    const eski = await this.ctx.storage.getAlarm();
    if (!yeni) { if (eski) await this.ctx.storage.deleteAlarm(); }
    else if (eski !== yeni) await this.ctx.storage.setAlarm(yeni);
  }

  async fetch(istek) {
    await this._yukle();
    const [istemci, sunucu] = Object.values(new WebSocketPair());
    const ip = istek.headers.get("X-Ip-Ozet") || "";
    const simdi = Date.now();
    if (this._soketler().length >= MAKS_SOKET) {
      for (const ws of this._soketler()) {
        const ek = ekOku(ws);
        if (!(ek.o > 0) && simdi - (ek.t || 0) >= BOSTA_MS) this._reddet(ws, "Bağlantı zaman aşımına uğradı.");
      }
    }
    const acik = this._soketler();
    const bekleyen = acik.map(ekOku).filter((ek) => !(ek.o > 0) && ek.ip === ip).length;
    if (acik.length >= MAKS_SOKET || bekleyen >= MAKS_BEKLEYEN) {
      sunucu.accept();
      try { sunucu.close(1008, "oda meşgul"); } catch {}
      return new Response(null, { status: 101, webSocket: istemci });
    }
    this.ctx.acceptWebSocket(sunucu);
    sunucu.serializeAttachment({ o: 0, t: simdi, ip });
    if (this.S.kod) await this._alarmKur();
    else {
      this.S.kod = new URL(istek.url).pathname.slice(6).toUpperCase();
      await this._kaydet();
    }
    return new Response(null, { status: 101, webSocket: istemci });
  }

  async webSocketMessage(ws, ham) {
    await this._yukle();
    if (ws.readyState !== 1) return;
    const m = mesajCoz(ws, ham, 1000);
    if (!m) return;
    const p = this._oyuncu(ws);
    if (!p) {
      if (m.t === "kur") return this._kur(ws, m);
      if (m.t === "katil") return this._katil(ws, m);
      if (m.t === "don") return this._don(ws, m);
      return;
    }
    if (m.t === "cevap") return this._cevap(p, m);
    if (m.t === "cik") return this._cik(ws, p);
    if (p.no !== this.S.kurucu) return;
    if (m.t === "yeniden" && this.S.durum === "bitti") return this._yeniden();
    if (this.S.durum !== "bekliyor") return;
    if (m.t === "baslat") return this._baslat(ws);
    if (m.t === "at") return this._at(p, m);
    if (m.t === "kilit") {
      this.S.kilit = m.k === true;
      await this._kaydet();
      this._odaYayinla();
    }
  }

  async webSocketClose(ws) {
    await this._koptu(ws);
  }

  async webSocketError(ws) {
    await this._koptu(ws);
  }

  async _koptu(ws) {
    await this._yukle();
    try { ws.close(1000, "kapandi"); } catch {}
    if (this.S.durum === "bos" && !this._soketler().some((x) => x !== ws)) return this._bosalt();
    const p = this._oyuncu(ws);
    if (!p || this._soketler().some((x) => x !== ws && ekOku(x).o === p.no)) return this._alarmKur();
    p.kopuk = Date.now();
    if (this.S.durum === "bekliyor") this._odaYayinla(ws);
    if (this.S.durum === "oyun" && this._hepsiCevapladi(ws)) return this._coz();
    await this._kaydet();
  }

  async _bosalt() {
    this.S = { durum: "bos" };
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    await this._yukle();
    const S = this.S;
    const simdi = Date.now();
    for (const ws of this._soketler()) {
      const ek = ekOku(ws);
      if (!(ek.o > 0) && simdi - (ek.t || 0) >= BOSTA_MS - 50) this._reddet(ws, "Bağlantı zaman aşımına uğradı.");
    }
    if (S.durum === "bekliyor") {
      const giden = S.oyuncular.filter((p) => p.kopuk && simdi - p.kopuk >= KOPUK_MS - 50);
      const kalan = S.oyuncular.filter((p) => !giden.includes(p));
      if (giden.length && kalan.length) {
        S.oyuncular = kalan;
        this._kurucuSec();
        this._odaYayinla();
      }
    }
    if (S.durum === "bitti") this._kurucuDevret();
    if (S.zaman && simdi >= S.zaman - 50) {
      const tur = S.tur;
      S.zaman = 0;
      S.tur = "";
      if (tur === "soru") return this._sonrakiSoru();
      if (tur === "coz") return this._coz();
      if (tur === "bekleme") return this._kapat("Oda uzun süre başlatılmadığı için kapandı.");
      if (tur === "sonuc") return this._kapat("Oda kapandı. Yeni bir oda kurabilirsin.");
    }
    await this._kaydet();
  }

  _reddet(ws, mesaj) {
    gonder(ws, { t: "hata", m: mesaj });
    try { ws.close(1008, "reddedildi"); } catch {}
  }

  _yayinla(fn, haric) {
    for (const ws of this._soketler()) {
      if (ws === haric) continue;
      const p = this._oyuncu(ws);
      if (p) gonder(ws, fn(p));
    }
  }

  _odaYayinla(haric) {
    const S = this.S;
    const veri = {
      t: "oda", kod: S.kod, kurucu: S.kurucu, kilit: !!S.kilit, ayar: S.ayar, maks: MAKS_OYUNCU,
      oyuncular: S.oyuncular.map((p) => ({ no: p.no, ad: p.ad, kopuk: !!p.kopuk })),
    };
    this._yayinla(() => veri, haric);
  }

  _kurucuSec() {
    const S = this.S;
    if (S.oyuncular.some((p) => p.no === S.kurucu)) return;
    S.kurucu = (S.oyuncular.find((p) => !p.kopuk) || S.oyuncular[0]).no;
  }

  _kurucuDevret() {
    const S = this.S;
    const k = S.oyuncular.find((p) => p.no === S.kurucu);
    if (k?.anahtar && (!k.kopuk || Date.now() - k.kopuk < KURUCU_MS - 50)) return;
    const yeni = this._bagli()[0];
    if (!yeni || yeni.no === S.kurucu) return;
    S.kurucu = yeni.no;
    this._yayinla(() => ({ t: "kurucu", no: yeni.no }));
  }

  _oyuncuEkle(ws, ad) {
    const S = this.S;
    const kucuk = (x) => x.toLocaleLowerCase("tr");
    let son = ad;
    for (let i = 2; S.oyuncular.some((p) => kucuk(p.ad) === kucuk(son)); i++) son = `${[...ad].slice(0, 13).join("").trim()} ${i}`;
    S.sonNo = (S.sonNo || 0) + 1;
    const anahtar = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join("");
    S.oyuncular.push({ no: S.sonNo, ad: son, anahtar, ip: ekOku(ws).ip || "", puan: 0, dogru: 0, kopuk: 0, secim: null, kazanc: 0 });
    ws.serializeAttachment({ ...ekOku(ws), o: S.sonNo });
    gonder(ws, { t: "hosgeldin", sen: S.sonNo, anahtar });
    return S.sonNo;
  }

  _adAl(ws, m) {
    const ad = adTemizle(m.ad);
    if (!ad) { this._reddet(ws, "Bir takma ad yazmalısın."); return null; }
    if (!adUygunMu(ad)) { this._reddet(ws, "Bu takma ad uygun değil. Başka bir ad seç."); return null; }
    return ad;
  }

  async _kur(ws, m) {
    const S = this.S;
    if (S.durum !== "bos") return this._reddet(ws, "Bu oda kodu kullanımda. Yeni bir oda kur.");
    const ad = this._adAl(ws, m);
    if (!ad) return;
    const a = m.ayar && typeof m.ayar === "object" ? m.ayar : {};
    const kategoriler = Array.isArray(a.kategoriler) ? KATEGORILER.filter((k) => a.kategoriler.includes(k)) : [];
    if (!kategoriler.length) return this._reddet(ws, "En az bir kategori seçmelisin.");
    S.ayar = {
      kategoriler,
      zorluk: ["kolay", "orta", "zor", "karisik"].includes(a.zorluk) ? a.zorluk : "karisik",
      sayi: [10, 15, 20, 25].includes(a.sayi) ? a.sayi : 10,
      sure: [10, 15, 20, 30].includes(a.sure) ? a.sure : 20,
    };
    S.oyuncular = [];
    S.kilit = false;
    S.durum = "bekliyor";
    S.zaman = Date.now() + BEKLEME_MS;
    S.tur = "bekleme";
    S.kurucu = this._oyuncuEkle(ws, ad);
    await this._kaydet();
    this._odaYayinla();
    await sayacAl(this.env).kodKullan(S.kod).catch(() => {});
  }

  async _katil(ws, m) {
    const S = this.S;
    if (S.durum === "bos") return this._reddet(ws, "Böyle bir oda bulunamadı. Kodu kontrol et.");
    if (S.durum !== "bekliyor") return this._reddet(ws, "Bu odada oyun zaten başladı.");
    const ip = ekOku(ws).ip;
    if (ip && S.atilanlar?.includes(ip) && !S.oyuncular.some((p) => p.ip === ip)) return this._reddet(ws, "Bu odadan çıkarıldığın için tekrar giremezsin.");
    if (S.kilit) return this._reddet(ws, "Oda kurucusu odayı kilitledi.");
    if (S.oyuncular.length >= MAKS_OYUNCU) return this._reddet(ws, `Oda dolu (en fazla ${MAKS_OYUNCU} kişi).`);
    const ad = this._adAl(ws, m);
    if (!ad) return;
    this._oyuncuEkle(ws, ad);
    await this._kaydet();
    this._odaYayinla();
  }

  async _don(ws, m) {
    const S = this.S;
    const p = typeof m.anahtar === "string" && m.anahtar.length === 32 ? S.oyuncular?.find((x) => x.anahtar === m.anahtar) : null;
    if (!p) return this._reddet(ws, "Bu odadaki yerin artık yok.");
    for (const eski of this._soketler()) {
      if (eski === ws || ekOku(eski).o !== p.no) continue;
      eski.serializeAttachment({ o: -1, t: Date.now() });
      gonder(eski, { t: "hata", m: "Oyun başka bir sekmede açıldı." });
      try { eski.close(1008, "yeni baglanti"); } catch {}
    }
    ws.serializeAttachment({ ...ekOku(ws), o: p.no });
    p.kopuk = 0;
    gonder(ws, { t: "hosgeldin", sen: p.no, anahtar: p.anahtar });
    await this._kaydet();
    if (S.durum === "bekliyor") this._odaYayinla();
    else {
      gonder(ws, { t: "basla", ayar: S.ayar, puan: p.puan, devam: true });
      if (S.durum === "bitti") gonder(ws, this._bittiMesaji(p));
      else if (S.tur === "coz") gonder(ws, this._soruMesaji(p));
    }
  }

  async _cik(ws, p) {
    const S = this.S;
    ws.serializeAttachment({ o: -1, t: Date.now() });
    try { ws.close(1000, "cikti"); } catch {}
    p.kopuk = Date.now();
    if (S.durum === "bekliyor") {
      S.oyuncular = S.oyuncular.filter((x) => x !== p);
      if (!S.oyuncular.length) return this._kapat();
      this._kurucuSec();
      this._odaYayinla();
    } else {
      p.anahtar = "";
      if (!this._bagli().length) return this._kapat();
      if (S.durum === "oyun" && this._hepsiCevapladi()) return this._coz();
      if (S.durum === "bitti") this._kurucuDevret();
    }
    await this._kaydet();
  }

  async _yeniden() {
    const S = this.S;
    const simdi = Date.now();
    S.oyuncular = S.oyuncular.filter((p) => p.anahtar && !(p.kopuk && simdi - p.kopuk >= KOPUK_MS));
    for (const p of S.oyuncular) Object.assign(p, { puan: 0, dogru: 0, secim: null, kazanc: 0 });
    S.gorulen = [...(S.gorulen || []), ...S.sorular].slice(-MAKS_GORULEN);
    S.sorular = [];
    S.cozuldu = false;
    S.durum = "bekliyor";
    S.zaman = simdi + BEKLEME_MS;
    S.tur = "bekleme";
    await this._kaydet();
    this._odaYayinla();
  }

  async _at(kurucu, m) {
    const S = this.S;
    if (!Number.isInteger(m.no) || m.no === kurucu.no) return;
    const p = S.oyuncular.find((x) => x.no === m.no);
    if (!p) return;
    const ws = this._soketi(p.no);
    S.oyuncular = S.oyuncular.filter((x) => x !== p);
    if (p.ip) S.atilanlar = [...(S.atilanlar || []).filter((x) => x !== p.ip), p.ip].slice(-MAKS_ATILAN);
    if (ws) {
      ws.serializeAttachment({ o: -1, t: Date.now() });
      this._reddet(ws, "Oda kurucusu seni odadan çıkardı.");
    }
    await this._kaydet();
    this._odaYayinla();
  }

  async _baslat(ws) {
    const S = this.S;
    const bagli = this._bagli();
    if (bagli.length < 2) return gonder(ws, { t: "uyari", m: "Başlamak için en az 2 kişi gerekli." });
    S.oyuncular = bagli;
    S.sorular = soruSec(S.ayar.kategoriler, S.ayar.zorluk, S.ayar.sayi, S.gorulen);
    S.durum = "oyun";
    S.sayildi = true;
    S.indeks = -1;
    S.zaman = Date.now() + 3500;
    S.tur = "soru";
    await this._kaydet();
    this._yayinla(() => ({ t: "basla", ayar: S.ayar, puan: 0 }));
    await sayacAl(this.env).odaDurum(1, "grup").catch(() => {});
  }

  _soruMesaji(p) {
    const S = this.S;
    return {
      t: "soru", i: S.indeks, toplam: S.sorular.length, id: S.sorular[S.indeks], sira: karistir([0, 1, 2, 3]),
      sure: S.ayar.sure * 1000, kalan: Math.max(0, Math.min(S.ayar.sure * 1000, S.acildi + S.ayar.sure * 1000 - Date.now())),
      secim: p.secim, cevaplayan: this._cevaplayan(), kisi: this._bagli().length,
    };
  }

  _cevaplayan() {
    return this.S.oyuncular.filter((p) => p.secim !== null).length;
  }

  _hepsiCevapladi(haric) {
    if (this.S.tur !== "coz") return false;
    const acik = new Set(this._soketler().filter((ws) => ws !== haric).map((ws) => ekOku(ws).o));
    const bagli = this.S.oyuncular.filter((p) => acik.has(p.no));
    return bagli.length > 0 && bagli.every((p) => p.secim !== null);
  }

  async _sonrakiSoru() {
    const S = this.S;
    if (!this._bagli().length && S.oyuncular.every((p) => Date.now() - p.kopuk > 60_000)) return this._kapat();
    S.indeks += 1;
    if (S.indeks >= S.sorular.length) return this._bitir();
    for (const p of S.oyuncular) { p.secim = null; p.kazanc = 0; }
    S.cozuldu = false;
    S.acildi = Date.now();
    S.zaman = S.acildi + S.ayar.sure * 1000 + GECIKME_MS;
    S.tur = "coz";
    await this._kaydet();
    this._yayinla((p) => this._soruMesaji(p));
  }

  async _cevap(p, m) {
    const S = this.S;
    if (S.durum !== "oyun" || S.tur !== "coz" || m.i !== S.indeks || p.secim !== null) return;
    if (!Number.isInteger(m.secim) || m.secim < 0 || m.secim > 3) return;
    p.secim = m.secim;
    const [dogru, z] = SORULAR[S.sorular[S.indeks]];
    if (m.secim === dogru) {
      const taban = TABAN[ZORLUK_KISA[z]];
      const oran = Math.max(0, Math.min(1, 1 - (Date.now() - S.acildi) / (S.ayar.sure * 1000)));
      p.kazanc = taban + Math.round(taban * 0.5 * oran);
    }
    if (this._hepsiCevapladi()) return this._coz();
    await this._kaydet();
    if (S.tur !== "coz" || m.i !== S.indeks) return;
    const veri = { t: "sayac", i: S.indeks, cevaplayan: this._cevaplayan(), kisi: this._bagli().length };
    this._yayinla(() => veri);
  }

  _siralama() {
    const sirali = [...this.S.oyuncular].sort((a, b) => b.puan - a.puan || a.no - b.no);
    let sira = 0;
    return sirali.map((p, i) => {
      if (!i || p.puan !== sirali[i - 1].puan) sira = i + 1;
      return { no: p.no, ad: p.ad, puan: p.puan, dogru: p.dogru, sira };
    });
  }

  async _coz() {
    const S = this.S;
    if (S.cozuldu || S.durum !== "oyun") return;
    S.cozuldu = true;
    for (const p of S.oyuncular) {
      p.puan += p.kazanc;
      if (p.kazanc) p.dogru += 1;
    }
    S.zaman = Date.now() + ARA_MS;
    S.tur = "soru";
    await this._kaydet();
    const liste = this._siralama();
    const bilen = S.oyuncular.filter((p) => p.kazanc).length;
    const dogru = SORULAR[S.sorular[S.indeks]][0];
    this._yayinla((p) => ({
      t: "sonuc", i: S.indeks, dogru, secim: p.secim, kazanc: p.kazanc, puan: p.puan, bilen, kisi: S.oyuncular.length,
      sira: liste.find((x) => x.no === p.no).sira, ilk: liste.slice(0, 5), son: S.indeks + 1 >= S.sorular.length,
    }));
  }

  _bittiMesaji() {
    return { t: "bitti", siralama: this._siralama(), toplam: this.S.sorular.length, kurucu: this.S.kurucu };
  }

  async _bitir() {
    const S = this.S;
    S.durum = "bitti";
    S.sayildi = false;
    S.zaman = Date.now() + SONUC_MS;
    S.tur = "sonuc";
    this._kurucuDevret();
    await this._kaydet();
    const veri = this._bittiMesaji();
    this._yayinla(() => veri);
    const sayac = sayacAl(this.env);
    await sayac.odaDurum(-1).catch(() => {});
    await sayac.soruEkle(S.sorular.length * S.oyuncular.length).catch(() => {});
  }

  async _kapat(mesaj) {
    const { kod, sayildi } = this.S;
    for (const ws of this._soketler()) {
      if (mesaj) gonder(ws, { t: "hata", m: mesaj });
      ws.serializeAttachment({ o: -1, t: Date.now() });
      try { ws.close(1000, "bitti"); } catch {}
    }
    await this._bosalt();
    const sayac = sayacAl(this.env);
    if (sayildi) await sayac.odaDurum(-1).catch(() => {});
    if (kod) await sayac.kodBirak(kod).catch(() => {});
  }
}
