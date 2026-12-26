import { gecmisOku, KATEGORILER } from "./storage.js";

export const KATEGORI_ADLARI = {
  turkiye: "Türkiye",
  dunya: "Dünya",
  "hayvanlar-doga": "Hayvanlar ve Doğa",
  "insan-bilim": "İnsan ve Bilim",
  "deniz-gokyuzu": "Deniz ve Gökyüzü",
};
export const ZORLUK_ADLARI = { kolay: "Kolay", orta: "Orta", zor: "Zor", karisik: "Karma" };
export const TABAN_PUAN = { kolay: 10, orta: 20, zor: 30 };
export const SERI_BONUS = 5;
export const JOKER_SURE = 10;

const onbellek = new Map();

function soruGecerli(s, kategori) {
  return s && typeof s === "object"
    && typeof s.id === "string"
    && s.kategori === kategori
    && ["kolay", "orta", "zor"].includes(s.zorluk)
    && typeof s.soru === "string" && s.soru.length > 3
    && Array.isArray(s.secenekler) && s.secenekler.length === 4
    && s.secenekler.every((x) => typeof x === "string" && x.length > 0)
    && Number.isInteger(s.dogru) && s.dogru >= 0 && s.dogru < 4;
}

export async function kategoriYukle(kategori) {
  if (!KATEGORILER.includes(kategori)) throw new Error("Bilinmeyen kategori: " + kategori);
  if (onbellek.has(kategori)) return onbellek.get(kategori);
  const istek = fetch(`data/${kategori}.json`, { credentials: "same-origin" })
    .then((r) => {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
    .then((veri) => {
      const liste = Array.isArray(veri) ? veri : veri.sorular;
      if (!Array.isArray(liste)) throw new Error("Biçim hatası");
      return liste.filter((s) => soruGecerli(s, kategori));
    })
    .catch((e) => {
      onbellek.delete(kategori);
      throw e;
    });
  onbellek.set(kategori, istek);
  return istek;
}

export function onYukle(kategoriler) {
  const bosta = window.requestIdleCallback || ((fn) => setTimeout(fn, 1200));
  bosta(() => kategoriler.forEach((k) => kategoriYukle(k).catch(() => {})));
}

function rastgele(n) {
  if (window.crypto?.getRandomValues) {
    const a = new Uint32Array(1);
    window.crypto.getRandomValues(a);
    return a[0] % n;
  }
  return Math.floor(Math.random() * n);
}

export function karistir(dizi) {
  const a = dizi.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rastgele(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function hazirla(s) {
  const sira = karistir([0, 1, 2, 3]);
  return {
    id: s.id,
    kategori: s.kategori,
    zorluk: s.zorluk,
    soru: s.soru,
    aciklama: typeof s.aciklama === "string" ? s.aciklama : "",
    secenekler: sira.map((i) => s.secenekler[i]),
    dogru: sira.indexOf(s.dogru),
  };
}

export async function sorulariSec({ kategoriler, zorluk, sayi, yedekSayi = 4 }) {
  const listeler = await Promise.all(kategoriler.map((k) => kategoriYukle(k)));
  const gecmis = gecmisOku();

  const havuzlar = listeler.map((liste, i) => {
    const kat = kategoriler[i];
    const gorulen = gecmis[kat] || [];
    const gorulenSira = new Map(gorulen.map((id, j) => [id, j]));
    const uygun = zorluk === "karisik" ? liste : liste.filter((s) => s.zorluk === zorluk);
    const yeni = karistir(uygun.filter((s) => !gorulenSira.has(s.id)));
    const eski = uygun.filter((s) => gorulenSira.has(s.id)).sort((a, b) => gorulenSira.get(a.id) - gorulenSira.get(b.id));
    const yarim = Math.ceil(eski.length / 2);
    return [...yeni, ...karistir(eski.slice(0, yarim)), ...karistir(eski.slice(yarim))];
  });

  let asil = [];
  if (zorluk === "karisik") {
    const hedef = { kolay: Math.round(sayi * 0.4), zor: Math.max(1, Math.round(sayi * 0.2)) };
    hedef.orta = sayi - hedef.kolay - hedef.zor;
    for (const z of ["kolay", "orta", "zor"]) {
      const alt = havuzlar.map((h) => h.filter((s) => s.zorluk === z));
      asil.push(...dengeliAl(alt, hedef[z], new Set(asil.map((s) => s.id))));
    }
    if (asil.length < sayi) {
      asil.push(...dengeliAl(havuzlar, sayi - asil.length, new Set(asil.map((s) => s.id))));
    }
  } else {
    asil = dengeliAl(havuzlar, sayi, new Set());
  }
  const yedek = yedekSayi > 0 ? dengeliAl(havuzlar, yedekSayi, new Set(asil.map((s) => s.id))) : [];

  const sirali = zorluk === "karisik"
    ? karistir(asil).sort((a, b) => TABAN_PUAN[a.zorluk] - TABAN_PUAN[b.zorluk])
    : karistir(asil);
  return { sorular: sirali.map(hazirla), yedek: yedek.map(hazirla) };
}

function dengeliAl(havuzlar, adet, alinan) {
  const sonuc = [];
  const imlec = havuzlar.map(() => 0);
  const sira = karistir(havuzlar.map((_, i) => i));
  let ilerledi = true;
  while (sonuc.length < adet && ilerledi) {
    ilerledi = false;
    for (const i of sira) {
      const h = havuzlar[i];
      while (imlec[i] < h.length && alinan.has(h[imlec[i]].id)) imlec[i]++;
      if (imlec[i] < h.length) {
        const s = h[imlec[i]++];
        alinan.add(s.id);
        sonuc.push(s);
        ilerledi = true;
        if (sonuc.length >= adet) break;
      }
    }
  }
  return sonuc;
}

export class Zamanlayici {
  constructor(saniye, tikFn, bittiFn) {
    this.toplam = saniye * 1000;
    this.kalan = this.toplam;
    this.tikFn = tikFn;
    this.bittiFn = bittiFn;
    this.calisiyor = false;
    this.son = 0;
    this.raf = 0;
    this.sonSaniye = Math.ceil(saniye);
    this._dongu = this._dongu.bind(this);
  }
  get aktif() { return this.toplam > 0; }
  baslat() {
    if (!this.aktif || this.calisiyor) return;
    this.calisiyor = true;
    this.son = performance.now();
    this.raf = requestAnimationFrame(this._dongu);
  }
  durdur() {
    this.calisiyor = false;
    cancelAnimationFrame(this.raf);
  }
  ekle(saniye) {
    if (!this.aktif) return;
    this.kalan += saniye * 1000;
    this.toplam = Math.max(this.toplam, this.kalan);
    this.tikFn?.(this.kalan / 1000, this.kalan / this.toplam);
  }
  _dongu(simdi) {
    if (!this.calisiyor) return;
    this.kalan -= simdi - this.son;
    this.son = simdi;
    if (this.kalan <= 0) {
      this.kalan = 0;
      this.tikFn?.(0, 0);
      this.durdur();
      this.bittiFn?.();
      return;
    }
    this.tikFn?.(this.kalan / 1000, this.kalan / this.toplam);
    this.raf = requestAnimationFrame(this._dongu);
  }
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) aktifZamanlayicilar.forEach((z) => { z.son = performance.now(); });
});
const aktifZamanlayicilar = new Set();
export function zamanlayiciKaydet(z) { aktifZamanlayicilar.clear(); aktifZamanlayicilar.add(z); }

export class TekOyun {
  constructor({ sorular, yedek, sure }) {
    this.sorular = sorular;
    this.yedek = yedek;
    this.sure = sure;
    this.indeks = 0;
    this.puan = 0;
    this.dogruSayisi = 0;
    this.seri = 0;
    this.enUzunSeri = 0;
    this.jokerler = { yari: true, pas: true, sure: sure > 0 };
    this.kayit = [];
    this.cevaplandi = false;
    this.elenenler = [];
  }
  get mevcut() { return this.sorular[this.indeks]; }
  get bitti() { return this.indeks >= this.sorular.length; }

  cevapla(secim, kalanOran = 0) {
    if (this.cevaplandi) return null;
    this.cevaplandi = true;
    const s = this.mevcut;
    const dogruMu = secim === s.dogru;
    let kazanc = 0;
    if (dogruMu) {
      const taban = TABAN_PUAN[s.zorluk];
      const hiz = this.sure > 0 ? Math.round(taban * 0.5 * Math.max(0, Math.min(1, kalanOran))) : 0;
      this.seri += 1;
      this.enUzunSeri = Math.max(this.enUzunSeri, this.seri);
      const seri = this.seri >= 3 ? SERI_BONUS : 0;
      kazanc = taban + hiz + seri;
      this.puan += kazanc;
      this.dogruSayisi += 1;
    } else {
      this.seri = 0;
    }
    this.kayit.push({ soru: s, secilen: secim, dogruMu });
    return { dogruMu, kazanc, seri: this.seri, dogruIndeks: s.dogru };
  }

  sonraki() {
    this.indeks += 1;
    this.cevaplandi = false;
    this.elenenler = [];
  }

  yariYariya() {
    if (!this.jokerler.yari || this.cevaplandi) return null;
    this.jokerler.yari = false;
    const s = this.mevcut;
    const yanlislar = karistir([0, 1, 2, 3].filter((i) => i !== s.dogru));
    this.elenenler = yanlislar.slice(0, 2);
    return this.elenenler;
  }

  pas() {
    if (!this.jokerler.pas || this.cevaplandi || !this.yedek.length) return null;
    this.jokerler.pas = false;
    const eski = this.mevcut;
    let i = this.yedek.findIndex((y) => y.zorluk === eski.zorluk);
    if (i === -1) i = 0;
    const [yeni] = this.yedek.splice(i, 1);
    this.sorular[this.indeks] = yeni;
    this.elenenler = [];
    return yeni;
  }

  ekSure() {
    if (!this.jokerler.sure || this.cevaplandi) return false;
    this.jokerler.sure = false;
    return true;
  }
}

export function rekorAnahtari(kategoriler, zorluk, sayi) {
  return [...kategoriler].sort().join("+") + "|" + zorluk + "|" + sayi;
}
