import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..");
const KATEGORILER = ["turkiye", "dunya", "hayvanlar-doga", "insan-bilim", "deniz-gokyuzu"];
const tablo = {};
for (const k of KATEGORILER) {
  for (const s of JSON.parse(readFileSync(join(KOK, "data", `${k}.json`), "utf8"))) {
    tablo[s.id] = [s.dogru, s.zorluk[0]];
  }
}
writeFileSync(join(KOK, "sunucu", "src", "sorular.js"), `export default ${JSON.stringify(tablo)};\n`);
console.log(`sunucu/src/sorular.js: ${Object.keys(tablo).length} soru`);
