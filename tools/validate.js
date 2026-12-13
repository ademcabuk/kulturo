#!/usr/bin/env node
"use strict";
const fs = require("fs");
const path = require("path");

const KOK = path.resolve(__dirname, "..");
const VERI = path.join(KOK, "data");
const SESSIZ = process.argv.includes("--sessiz");

const KATEGORILER = {
  turkiye: "tr",
  dunya: "dn",
  "hayvanlar-doga": "hd",
  "insan-bilim": "ib",
  "deniz-gokyuzu": "dg",
};
const ZORLUKLAR = ["kolay", "orta", "zor"];
const ALANLAR = ["id", "kategori", "zorluk", "soru", "secenekler", "dogru", "aciklama"];
const MIN_SORU = 200;
const MAX_SORU = 250;
const SORU_MAX_UZUNLUK = 200;
const SECENEK_MAX_UZUNLUK = 60;
const ACIKLAMA_MAX_UZUNLUK = 260;

const hatalar = [];
const uyarilar = [];
const hata = (yer, m) => hatalar.push(`✗ ${yer}: ${m}`);
const uyari = (yer, m) => uyarilar.push(`! ${yer}: ${m}`);

const kucuk = (s) => s.toLocaleLowerCase("tr-TR");
const normal = (s) => kucuk(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function yasakliOku() {
  const dosya = path.join(__dirname, "yasakli.txt");
  if (!fs.existsSync(dosya)) return [];
  return fs.readFileSync(dosya, "utf8")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith("#"))
    .map((s) => kucuk(s));
}
const YASAKLI = yasakliOku();
const yasakliDesenler = YASAKLI.map((k) => ({
  kelime: k,
  desen: new RegExp(`(^|[^\\p{L}])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u"),
}));

function yasakliAra(metin) {
  const m = kucuk(metin);
  return yasakliDesenler.filter((y) => y.desen.test(m)).map((y) => y.kelime);
}

const tumSorular = new Map();
const tumIdler = new Set();
const ozet = [];

for (const [kategori, onek] of Object.entries(KATEGORILER)) {
  const dosya = path.join(VERI, `${kategori}.json`);
  const yerDosya = `data/${kategori}.json`;
  if (!fs.existsSync(dosya)) { hata(yerDosya, "dosya bulunamadı"); continue; }

  let liste;
  try {
    liste = JSON.parse(fs.readFileSync(dosya, "utf8"));
  } catch (e) {
    hata(yerDosya, "geçersiz JSON — " + e.message);
    continue;
  }
  if (!Array.isArray(liste)) { hata(yerDosya, "kök öğe bir dizi olmalı"); continue; }

  if (liste.length < MIN_SORU || liste.length > MAX_SORU) {
    hata(yerDosya, `soru sayısı ${liste.length}; ${MIN_SORU}–${MAX_SORU} arasında olmalı`);
  }

  const zorlukSay = { kolay: 0, orta: 0, zor: 0 };
  const dogruKonum = [0, 0, 0, 0];
  const idDeseni = new RegExp(`^${onek}-\\d{4}$`);

  liste.forEach((s, i) => {
    const yer = `${yerDosya}#${i + 1}${s && s.id ? ` (${s.id})` : ""}`;
    if (!s || typeof s !== "object" || Array.isArray(s)) { hata(yer, "soru bir nesne olmalı"); return; }

    for (const a of ALANLAR) if (!(a in s)) hata(yer, `"${a}" alanı eksik`);
    for (const a of Object.keys(s)) if (!ALANLAR.includes(a)) uyari(yer, `bilinmeyen alan "${a}"`);

    if (typeof s.id !== "string" || !idDeseni.test(s.id)) hata(yer, `id "${s.id}" biçimi ${onek}-0000 olmalı`);
    else if (tumIdler.has(s.id)) hata(yer, `id "${s.id}" tekrar ediyor`);
    else tumIdler.add(s.id);

    if (s.kategori !== kategori) hata(yer, `kategori "${s.kategori}" dosya adıyla (${kategori}) uyuşmuyor`);
    if (!ZORLUKLAR.includes(s.zorluk)) hata(yer, `zorluk "${s.zorluk}" geçersiz`);
    else zorlukSay[s.zorluk]++;

    if (typeof s.soru !== "string" || s.soru.trim().length < 8) hata(yer, "soru metni çok kısa veya yok");
    else {
      if (s.soru !== s.soru.trim()) uyari(yer, "soru metninin başında/sonunda boşluk var");
      if (!/[?.:]$/.test(s.soru.trim())) uyari(yer, "soru metni soru işareti ile bitmiyor");
      if (s.soru.length > SORU_MAX_UZUNLUK) uyari(yer, `soru ${s.soru.length} karakter (önerilen en fazla ${SORU_MAX_UZUNLUK})`);
      if (/\s{2,}/.test(s.soru)) uyari(yer, "soru metninde çift boşluk var");
      const n = normal(s.soru);
      if (tumSorular.has(n)) hata(yer, `aynı soru ${tumSorular.get(n)} kimliğinde de var`);
      else tumSorular.set(n, s.id);
    }

    if (!Array.isArray(s.secenekler) || s.secenekler.length !== 4) {
      hata(yer, "tam olarak 4 seçenek olmalı");
    } else {
      const bos = s.secenekler.some((x) => typeof x !== "string" || !x.trim());
      if (bos) hata(yer, "boş seçenek var");
      const normaller = s.secenekler.map((x) => kucuk(String(x)).replace(/\s+/g, " ").trim());
      if (new Set(normaller).size !== 4) hata(yer, "seçenekler birbirinden farklı olmalı");
      s.secenekler.forEach((x, j) => {
        if (typeof x === "string" && x.length > SECENEK_MAX_UZUNLUK) uyari(yer, `${j + 1}. seçenek ${x.length} karakter`);
      });
      const yasakSecenek = normaller.filter((x) => /^(hiçbiri|hepsi|tümü|yukarıdakilerin hepsi)$/.test(x));
      if (yasakSecenek.length) uyari(yer, `"hepsi/hiçbiri" tarzı seçenek önerilmez`);
    }

    if (!Number.isInteger(s.dogru) || s.dogru < 0 || s.dogru > 3) hata(yer, `dogru alanı 0–3 arası tam sayı olmalı (${s.dogru})`);
    else dogruKonum[s.dogru]++;

    if (typeof s.aciklama !== "string" || s.aciklama.trim().length < 10) hata(yer, "açıklama eksik veya çok kısa");
    else if (s.aciklama.length > ACIKLAMA_MAX_UZUNLUK) uyari(yer, `açıklama ${s.aciklama.length} karakter`);

    const tumMetin = [s.soru, ...(Array.isArray(s.secenekler) ? s.secenekler : []), s.aciklama].filter((x) => typeof x === "string").join(" ");
    const bulunan = yasakliAra(tumMetin);
    if (bulunan.length) hata(yer, `yasaklı ifade: ${bulunan.join(", ")}`);

    if (Array.isArray(s.secenekler) && Number.isInteger(s.dogru) && typeof s.soru === "string") {
      const cevap = normal(String(s.secenekler[s.dogru] || ""));
      if (cevap.length > 4 && (" " + normal(s.soru) + " ").includes(" " + cevap + " ")) uyari(yer, "doğru cevap soru metninde geçiyor");
    }
  });

  const t = liste.length || 1;
  const oran = (x) => Math.round((x / t) * 100);
  if (zorlukSay.kolay / t < 0.2 || zorlukSay.orta / t < 0.2 || zorlukSay.zor / t < 0.1) {
    uyari(yerDosya, `zorluk dağılımı dengesiz (kolay %${oran(zorlukSay.kolay)}, orta %${oran(zorlukSay.orta)}, zor %${oran(zorlukSay.zor)})`);
  }
  const maxKonum = Math.max(...dogruKonum);
  if (maxKonum / t > 0.4) uyari(yerDosya, `doğru cevaplar bir şıkta yığılmış (${dogruKonum.join("/")})`);
  ozet.push({ kategori, toplam: liste.length, ...zorlukSay, konum: dogruKonum.join("/") });
}

if (!SESSIZ) {
  console.log("\nKültüRo soru havuzu denetimi\n");
  console.table(ozet);
  const toplam = ozet.reduce((a, b) => a + b.toplam, 0);
  console.log(`Toplam soru: ${toplam}  ·  Yasaklı kelime listesi: ${YASAKLI.length} ifade\n`);
}
if (toplamKontrol() < 1000) hata("havuz", `toplam soru sayısı ${toplamKontrol()}; en az 1000 olmalı`);
function toplamKontrol() { return ozet.reduce((a, b) => a + b.toplam, 0); }

uyarilar.forEach((u) => console.log(u));
hatalar.forEach((h) => console.error(h));
console.log(`\n${hatalar.length} hata, ${uyarilar.length} uyarı.`);
process.exit(hatalar.length ? 1 : 0);
