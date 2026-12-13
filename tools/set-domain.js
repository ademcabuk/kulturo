#!/usr/bin/env node
"use strict";
const fs = require("fs");
const path = require("path");

const alan = (process.argv[2] || "").trim().toLowerCase();
if (!/^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(alan)) {
  console.error("Geçerli bir alan adı verin. Örnek: node tools/set-domain.js kulturo.app");
  process.exit(1);
}
const KOK = path.resolve(__dirname, "..");
const DOSYALAR = ["index.html", "gizlilik.html", "hakkinda.html", "kullanim-kosullari.html", "robots.txt", "sitemap.xml", "CNAME"];
let toplam = 0;
for (const f of DOSYALAR) {
  const yol = path.join(KOK, f);
  if (!fs.existsSync(yol)) continue;
  const eski = fs.readFileSync(yol, "utf8");
  const sayi = eski.split("[DOMAIN]").length - 1;
  if (!sayi) continue;
  fs.writeFileSync(yol, eski.split("[DOMAIN]").join(alan), "utf8");
  console.log(`${f}: ${sayi} yer güncellendi`);
  toplam += sayi;
}
console.log(toplam ? `Tamam: ${toplam} yer "${alan}" olarak güncellendi.` : "Değiştirilecek [DOMAIN] bulunamadı.");
