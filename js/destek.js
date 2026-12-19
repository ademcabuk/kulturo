import { SUNUCU } from "./sunucu.js";

const $ = (id) => document.getElementById(id);
const SORU_NEDEN = [["cevap", "Doğru cevap yanlış"], ["eski", "Bilgi eskimiş"], ["yazim", "Yazım hatası"], ["belirsiz", "Soru belirsiz ya da birden çok doğru var"]];
const GENEL_NEDEN = [["oneri", "Öneri"], ["hata", "Sitede hata"], ["diger", "Diğer"]];
const MESAJLAR = { 429: "Kısa sürede çok mesaj geldi. Biraz sonra tekrar dene.", 400: "Mesaj gönderilemedi. Yazdıklarını kontrol et." };

const duz = (s) => s.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i");

let soru = null;
let gonderiliyor = false;

function formuKur(yeni) {
  soru = yeni;
  const f = $("destek-form");
  f.reset();
  f.neden.replaceChildren(...(soru ? SORU_NEDEN : GENEL_NEDEN).map(([d, y]) => new Option(y, d)));
  $("destek-baslik").textContent = soru ? "Soruyu bildir" : "Destek";
  $("destek-sss").hidden = !!soru;
  $("destek-form-baslik").hidden = !!soru;
  $("destek-soru").hidden = !soru;
  $("destek-soru").textContent = soru ? soru.soru : "";
  $("destek-metin-ad").textContent = soru ? "Açıklama (isteğe bağlı)" : "Mesajın";
  $("destek-bilgi").textContent = "";
  $("destek-ara").value = "";
  ara();
}

function ara() {
  const kelimeler = duz($("destek-ara").value).split(/\s+/).filter(Boolean);
  let n = 0;
  for (const d of $("destek-liste").children) {
    const metin = duz(d.textContent);
    d.hidden = !kelimeler.every((k) => metin.includes(k));
    if (!d.hidden) n++;
    if (!kelimeler.length) d.open = false;
  }
  $("destek-yok").hidden = n > 0;
}

export function destekAc(yeni = null) {
  formuKur(yeni);
  $("destek").showModal();
}

async function gonder(e) {
  e.preventDefault();
  if (gonderiliyor) return;
  const f = $("destek-form");
  const bilgi = $("destek-bilgi");
  const metin = f.metin.value.trim();
  if (!soru && metin.length < 5) { bilgi.textContent = "Mesajını birkaç kelimeyle yaz."; f.metin.focus(); return; }
  gonderiliyor = true;
  $("destek-gonder").disabled = true;
  bilgi.textContent = "Gönderiliyor…";
  try {
    const r = await fetch(SUNUCU + "/destek", {
      method: "POST", mode: "cors", credentials: "omit",
      body: JSON.stringify({ tur: soru ? "soru" : "genel", neden: f.neden.value, soru: soru?.id, metin }),
    });
    if (r.ok) f.metin.value = "";
    bilgi.textContent = r.ok ? "Teşekkürler, mesajın ulaştı." : MESAJLAR[r.status] || "Mesaj gönderilemedi. Biraz sonra tekrar dene.";
  } catch {
    bilgi.textContent = "Sunucuya ulaşılamadı. İnternetini kontrol edip tekrar dene.";
  } finally {
    gonderiliyor = false;
    $("destek-gonder").disabled = false;
  }
}

export function destekBaslat() {
  const d = $("destek");
  $("destek-ac").addEventListener("click", () => destekAc());
  $("destek-kapat").addEventListener("click", () => d.close());
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  $("destek-ara").addEventListener("input", ara);
  $("destek-form").addEventListener("submit", gonder);
}
