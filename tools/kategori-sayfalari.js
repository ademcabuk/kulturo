import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..");
const ALAN = readFileSync(join(KOK, "CNAME"), "utf8").trim();
const TARIH = new Date().toISOString().slice(0, 10);

const KATEGORILER = [
  { id: "turkiye", ad: "Türkiye", baslik: "Türkiye Genel Kültür Soruları", ozet: "Tarih, coğrafya, şehirler, edebiyat, mutfak ve gelenekler üzerine Türkiye genel kültür soruları.", metin: "Cumhuriyet tarihinden Anadolu'nun şehirlerine, Türk edebiyatından yöresel yemeklere kadar Türkiye'yi ne kadar tanıdığını sına." },
  { id: "dunya", ad: "Dünya", baslik: "Dünya, Başkentler ve Coğrafya Soruları", ozet: "Ülkeler, başkentler, dünya tarihi, ünlü yapılar, diller ve buluşlar üzerine sorular.", metin: "Başkentler, bayraklar, kıtalar, ünlü yapılar ve dünya tarihinin dönüm noktalarıyla dünya kültürünü test et." },
  { id: "hayvanlar-doga", ad: "Hayvanlar ve Doğa", baslik: "Hayvanlar ve Doğa Soruları", ozet: "Hayvanlar, bitkiler, ekosistemler ve doğa olayları üzerine genel kültür soruları.", metin: "Hayvanların ilginç özelliklerinden bitkilere, ekosistemlerden doğa olaylarına kadar canlı dünyayı keşfet." },
  { id: "insan-bilim", ad: "İnsan ve Bilim", baslik: "İnsan ve Bilim Soruları", ozet: "İnsan vücudu, bilim insanları ve fizik, kimya, biyolojinin temelleri üzerine sorular.", metin: "İnsan vücudu, ünlü bilim insanları ve fizik, kimya, biyolojinin temel bilgileriyle bilim kültürünü ölç." },
  { id: "deniz-gokyuzu", ad: "Deniz ve Gökyüzü", baslik: "Deniz ve Gökyüzü Soruları", ozet: "Denizler, okyanuslar, hava olayları, iklim, uzay ve gezegenler üzerine sorular.", metin: "Okyanusların derinliklerinden gezegenlere, hava olaylarından iklime kadar mavi ve sonsuz olanı sorguluyoruz." },
];

const kacis = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const harfler = ["A", "B", "C", "D"];

function ornekler(sorular, adet) {
  const sec = [];
  for (const z of ["kolay", "orta", "zor"]) {
    const grup = sorular.filter((s) => s.zorluk === z);
    const n = z === "kolay" ? Math.ceil(adet / 2) : Math.floor(adet / 4);
    const adim = Math.max(1, Math.floor(grup.length / n));
    for (let i = 0; i < n && i * adim < grup.length; i++) sec.push(grup[i * adim]);
  }
  return sec;
}

function sayfa(k, sorular) {
  const url = `https://${ALAN}/${k.id}/`;
  const title = `${k.baslik} (${sorular.length}+ Soru) | KültüRo`;
  const sayim = { kolay: 0, orta: 0, zor: 0 };
  sorular.forEach((s) => sayim[s.zorluk]++);
  const liste = ornekler(sorular, 8);
  const ld = {
    "@context": "https://schema.org",
    "@type": "Quiz",
    name: k.baslik,
    description: k.ozet,
    url,
    inLanguage: "tr",
    isAccessibleForFree: true,
    about: k.ad,
    isPartOf: { "@type": "WebSite", name: "KültüRo", url: `https://${ALAN}/` },
    hasPart: liste.map((s) => ({ "@type": "Question", name: s.soru, acceptedAnswer: { "@type": "Answer", text: s.secenekler[s.dogru] } })),
  };
  const digerleri = KATEGORILER.filter((d) => d.id !== k.id).map((d) => `<a href="../${d.id}/">${d.ad}</a>`).join("");
  const sorularHtml = liste.map((s) => `<li><details><summary>${kacis(s.soru)}</summary><ol class="secenek-liste">${s.secenekler.map((o, i) => `<li${i === s.dogru ? ' class="dogru"' : ""}><b>${harfler[i]}</b> ${kacis(o)}</li>`).join("")}</ol><p>${kacis(s.aciklama || "")}</p></details></li>`).join("");
  return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${kacis(title)}</title>
<meta name="description" content="${kacis(k.ozet)} Reklamsız, üyeliksiz ve ücretsiz; tek başına ya da düelloda oyna.">
<link rel="canonical" href="${url}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta name="theme-color" content="#1d1b3a">
<meta name="color-scheme" content="light dark">
<meta property="og:type" content="website">
<meta property="og:site_name" content="KültüRo">
<meta property="og:locale" content="tr_TR">
<meta property="og:title" content="${kacis(title)}">
<meta property="og:description" content="${kacis(k.ozet)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="https://${ALAN}/assets/og-image.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="preload" href="../fonts/Outfit-700.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="../css/style.css">
<link rel="icon" href="../assets/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="../assets/icon-192.png">
<link rel="manifest" href="../manifest.json">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
</head>
<body>
<a class="atla" href="#ana">İçeriğe geç</a>
<header class="ust-serit">
<a class="logo" href="../" aria-label="KültüRo ana sayfa"><img src="../assets/favicon.svg" width="36" height="36" alt=""><span class="logo-yazi">Kültü<span>Ro</span></span></a>
</header>
<main id="ana">
<article class="sayfa kat-sayfa" data-kat="${k.id}">
<a class="geri-don" href="../">← Ana sayfa</a>
<h1>${kacis(k.baslik)}</h1>
<p>${kacis(k.metin)} Bu kategoride <strong>${sorular.length}</strong> özgün soru var: ${sayim.kolay} kolay, ${sayim.orta} orta, ${sayim.zor} zor.</p>
<p class="kat-cta"><a class="buton buton-ana buton-buyuk" href="../?kategori=${k.id}">${kacis(k.ad)} sorularını çöz</a><a class="buton" href="../?kategori=${k.id}&amp;mod=duello">Arkadaşınla düello yap</a></p>
<h2>Örnek sorular</h2>
<p>Cevabı görmek için soruya dokun.</p>
<ol class="ornek-sorular">${sorularHtml}</ol>
<h2>Nasıl oynanır?</h2>
<p>Zorluk ve soru sayısını seç, süre dolmadan doğru seçeneği işaretle. Jokerlerle iki şıkkı eleyebilir, ek süre alabilir ya da soruyu pas geçebilirsin. Düello modunda ekran ikiye bölünür ve aynı telefonda iki kişi karşılıklı yarışır.</p>
<h2>Diğer kategoriler</h2>
<nav class="kat-diger" aria-label="Diğer kategoriler">${digerleri}</nav>
</article>
</main>
<footer class="alt-serit">
<nav aria-label="Alt bağlantılar"><a href="../">Ana sayfa</a><a href="../hakkinda.html">Hakkında</a><a href="../gizlilik.html">Gizlilik ve KVKK</a><a href="../kullanim-kosullari.html">Kullanım Koşulları</a></nav>
<p>© 2026 KültüRo · Reklamsız, üyeliksiz, takipsiz.</p>
</footer>
</body>
</html>
`;
}

for (const k of KATEGORILER) {
  const sorular = JSON.parse(readFileSync(join(KOK, "data", `${k.id}.json`), "utf8"));
  const hedef = join(KOK, k.id, "index.html");
  mkdirSync(dirname(hedef), { recursive: true });
  writeFileSync(hedef, sayfa(k, sorular));
  console.log(`${k.id}/index.html  ${sorular.length} soru`);
}

const sitemap = readFileSync(join(KOK, "sitemap.xml"), "utf8").replace(/\s*<url><loc>[^<]*\/(?:turkiye|dunya|hayvanlar-doga|insan-bilim|deniz-gokyuzu)\/<\/loc>.*?<\/url>/g, "");
const ekler = KATEGORILER.map((k) => `  <url><loc>https://${ALAN}/${k.id}/</loc><lastmod>${TARIH}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`).join("\n");
writeFileSync(join(KOK, "sitemap.xml"), sitemap.replace(/(<url><loc>https:\/\/[^/]+\/<\/loc>[^\n]*\n)/, `$1${ekler}\n`));
