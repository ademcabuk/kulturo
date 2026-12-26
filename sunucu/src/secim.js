import SORULAR from "./sorular.js";
import { ZORLUK_KISA, karistir } from "./ortak.js";

const ONEKLER = ["tr", "dn", "hd", "ib", "dg"];
const ONEK = { tr: "turkiye", dn: "dunya", hd: "hayvanlar-doga", ib: "insan-bilim", dg: "deniz-gokyuzu" };
const KAT_BAYT = 128;
const DESEN = /^[A-Za-z0-9+/]{850,856}={0,2}$/;
const AGIRLIK = [0, 2, 3, 4];
const ODADA_GORULDU = 1000;
const TABLO = Object.entries(SORULAR).map(([id, [, z]]) => {
  const n = Number(id.slice(3));
  return { id, kategori: ONEK[id.slice(0, 2)], zorluk: ZORLUK_KISA[z], yer: ONEKLER.indexOf(id.slice(0, 2)) * KAT_BAYT + (n >> 2), kayma: (n & 3) * 2 };
});

export const gorulenAl = (v) => (typeof v === "string" && v.length === 856 && DESEN.test(v) ? v : "");

function yukHaritasi(adaylar, paketler, odada) {
  const yuk = new Map();
  for (const p of paketler) {
    if (!p) continue;
    let ham;
    try { ham = atob(p); } catch { continue; }
    for (const q of adaylar) {
      const duzey = (ham.charCodeAt(q.yer) >> q.kayma) & 3;
      if (duzey) yuk.set(q.id, (yuk.get(q.id) || 0) + AGIRLIK[duzey]);
    }
  }
  for (const id of odada) yuk.set(id, (yuk.get(id) || 0) + ODADA_GORULDU);
  return yuk;
}

export function soruSec(kategoriler, zorluk, sayi, { paketler = [], odada = [] } = {}) {
  const adaylar = TABLO.filter((q) => kategoriler.includes(q.kategori) && (zorluk === "karisik" || q.zorluk === zorluk));
  const yuk = yukHaritasi(adaylar, paketler, odada);
  const azGorulenOnce = (liste) => karistir(liste).sort((a, b) => (yuk.get(a) || 0) - (yuk.get(b) || 0));
  const al = (z, n) => {
    const gruplar = kategoriler.map((k) => azGorulenOnce(adaylar.filter((q) => q.zorluk === z && q.kategori === k).map((q) => q.id)));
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
