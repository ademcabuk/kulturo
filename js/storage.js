const ONEK = "kulturo:";
const SURUM = 1;

let bellekYedek = new Map();
let depoCalisiyor = null;

function depoVarMi() {
  if (depoCalisiyor !== null) return depoCalisiyor;
  try {
    const k = ONEK + "__test";
    window.localStorage.setItem(k, "1");
    window.localStorage.removeItem(k);
    depoCalisiyor = true;
  } catch {
    depoCalisiyor = false;
  }
  return depoCalisiyor;
}

function hamOku(anahtar) {
  try {
    if (depoVarMi()) return window.localStorage.getItem(ONEK + anahtar);
  } catch {}
  return bellekYedek.has(anahtar) ? bellekYedek.get(anahtar) : null;
}

function hamYaz(anahtar, deger) {
  bellekYedek.set(anahtar, deger);
  try {
    if (depoVarMi()) window.localStorage.setItem(ONEK + anahtar, deger);
    return true;
  } catch {
    return false;
  }
}

export function oku(anahtar, varsayilan, dogrula) {
  const ham = hamOku(anahtar);
  if (ham == null) return kopya(varsayilan);
  try {
    const veri = JSON.parse(ham);
    if (!veri || veri.v !== SURUM) return kopya(varsayilan);
    const deger = veri.d;
    if (typeof dogrula === "function") {
      const temiz = dogrula(deger);
      return temiz === undefined ? kopya(varsayilan) : temiz;
    }
    return deger;
  } catch {
    return kopya(varsayilan);
  }
}

export function yaz(anahtar, deger) {
  try {
    return hamYaz(anahtar, JSON.stringify({ v: SURUM, d: deger }));
  } catch {
    return false;
  }
}

export function sil(anahtar) {
  bellekYedek.delete(anahtar);
  try {
    if (depoVarMi()) window.localStorage.removeItem(ONEK + anahtar);
  } catch {}
}

function kopya(x) {
  return x && typeof x === "object" ? JSON.parse(JSON.stringify(x)) : x;
}

const duzObje = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

export const VARSAYILAN_AYARLAR = Object.freeze({
  ses: true,
  sesSeviye: 0.6,
  titresim: true,
  sure: 20,
  tema: "oto",
  aciklama: true,
  duelloCevir: true,
  azHareket: false,
});

const SURE_DEGERLERI = [0, 10, 15, 20, 30];
const TEMALAR = ["oto", "acik", "koyu"];

export function ayarlariDogrula(girdi) {
  const s = { ...VARSAYILAN_AYARLAR };
  if (!duzObje(girdi)) return s;
  for (const k of ["ses", "titresim", "aciklama", "duelloCevir", "azHareket"]) {
    if (typeof girdi[k] === "boolean") s[k] = girdi[k];
  }
  if (typeof girdi.sesSeviye === "number" && girdi.sesSeviye >= 0 && girdi.sesSeviye <= 1) s.sesSeviye = girdi.sesSeviye;
  if (SURE_DEGERLERI.includes(girdi.sure)) s.sure = girdi.sure;
  if (TEMALAR.includes(girdi.tema)) s.tema = girdi.tema;
  return s;
}

export const ayarlariOku = () => oku("ayarlar", VARSAYILAN_AYARLAR, ayarlariDogrula);
export const ayarlariYaz = (a) => yaz("ayarlar", ayarlariDogrula(a));

export const KATEGORILER = ["turkiye", "dunya", "hayvanlar-doga", "insan-bilim", "deniz-gokyuzu"];
const ZORLUKLAR = ["karisik", "kolay", "orta", "zor"];
const SAYILAR = [10, 15, 20, 25];

export function tercihDogrula(g) {
  const s = { mod: "tek", kategoriler: ["turkiye"], sayi: 10, zorluk: "karisik", ad1: "", ad2: "", cad: "", crol: "kur", ckod: "" };
  if (!duzObje(g)) return s;
  if (["tek", "duello", "cevrimici"].includes(g.mod)) s.mod = g.mod;
  if (["grup", "katil"].includes(g.crol)) s.crol = g.crol;
  if (Array.isArray(g.kategoriler)) {
    const k = g.kategoriler.filter((x) => KATEGORILER.includes(x));
    if (k.length) s.kategoriler = [...new Set(k)];
  }
  if (SAYILAR.includes(g.sayi)) s.sayi = g.sayi;
  if (ZORLUKLAR.includes(g.zorluk)) s.zorluk = g.zorluk;
  for (const k of ["ad1", "ad2", "cad"]) if (typeof g[k] === "string") s[k] = g[k].slice(0, 16);
  return s;
}
export const tercihOku = () => oku("tercih", null, tercihDogrula) || tercihDogrula(null);
export const tercihYaz = (t) => yaz("tercih", tercihDogrula(t));

const GECMIS_LIMIT = 500;
const ID_DESENI = /^[a-z]{2}-\d{4}$/;

export function gecmisDogrula(g) {
  const s = {};
  if (!duzObje(g)) return s;
  for (const k of KATEGORILER) {
    if (Array.isArray(g[k])) s[k] = g[k].filter((x) => typeof x === "string" && ID_DESENI.test(x)).slice(-GECMIS_LIMIT);
  }
  return s;
}
export const gecmisOku = () => oku("gecmis", {}, gecmisDogrula);

export function gecmiseEkle(sorular) {
  const g = gecmisOku();
  for (const s of sorular) {
    if (!KATEGORILER.includes(s.kategori)) continue;
    const liste = (g[s.kategori] ||= []);
    const i = liste.indexOf(s.id);
    if (i !== -1) liste.splice(i, 1);
    liste.push(s.id);
    if (liste.length > GECMIS_LIMIT) liste.splice(0, liste.length - GECMIS_LIMIT);
  }
  yaz("gecmis", g);
}

const PAKET_ONEK = ["tr", "dn", "hd", "ib", "dg"];
const PAKET_KAT = 128;

export function gecmisPaketi() {
  const b = new Uint8Array(PAKET_ONEK.length * PAKET_KAT);
  for (const liste of Object.values(gecmisOku())) {
    liste.forEach((id, i) => {
      const k = PAKET_ONEK.indexOf(id.slice(0, 2)), n = Number(id.slice(3));
      if (k < 0 || n >= PAKET_KAT * 4) return;
      b[k * PAKET_KAT + (n >> 2)] |= (1 + Math.floor((i * 3) / liste.length)) << ((n & 3) * 2);
    });
  }
  return btoa(String.fromCharCode(...b));
}

const MAKS_REKOR = 200;

export function skorDogrula(g) {
  const s = { oyun: 0, dogru: 0, soru: 0, duello: 0, rekorlar: Object.create(null) };
  if (!duzObje(g)) return s;
  for (const k of ["oyun", "dogru", "soru", "duello"]) {
    if (Number.isInteger(g[k]) && g[k] >= 0 && g[k] < 1e9) s[k] = g[k];
  }
  if (duzObje(g.rekorlar)) {
    for (const [k, v] of Object.entries(g.rekorlar)) {
      if (Object.keys(s.rekorlar).length >= MAKS_REKOR) break;
      if (typeof k === "string" && k.length < 120 && duzObje(v) && Number.isInteger(v.puan) && v.puan >= 0 && v.puan < 1e7) {
        s.rekorlar[k] = { puan: v.puan, dogru: Number.isInteger(v.dogru) ? v.dogru : 0, tarih: typeof v.tarih === "string" ? v.tarih.slice(0, 10) : "" };
      }
    }
  }
  return s;
}
export const skorOku = () => oku("skor", null, skorDogrula) || skorDogrula(null);

export function tekOyunKaydet(anahtar, puan, dogru, toplam) {
  const s = skorOku();
  s.oyun += 1;
  s.dogru += dogru;
  s.soru += toplam;
  const eski = s.rekorlar[anahtar];
  const rekor = !eski || puan > eski.puan;
  if (rekor && !eski) {
    const anahtarlar = Object.keys(s.rekorlar);
    if (anahtarlar.length >= MAKS_REKOR) {
      anahtarlar.sort((a, b) => (s.rekorlar[a].tarih < s.rekorlar[b].tarih ? -1 : 1));
      anahtarlar.slice(0, anahtarlar.length - MAKS_REKOR + 1).forEach((k) => delete s.rekorlar[k]);
    }
  }
  if (rekor) s.rekorlar[anahtar] = { puan, dogru, tarih: new Date().toISOString().slice(0, 10) };
  yaz("skor", s);
  return { rekor, onceki: eski ? eski.puan : null };
}

export function duelloKaydet() {
  const s = skorOku();
  s.duello += 1;
  yaz("skor", s);
}

export function tumVerileriSil() {
  sil("skor");
  sil("gecmis");
}
