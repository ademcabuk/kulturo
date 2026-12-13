import { ayarlariOku, ayarlariYaz, tumVerileriSil } from "./storage.js";

let ayarlar = ayarlariOku();
const dinleyiciler = new Set();

export const ayarlar_ = () => ayarlar;
export function ayarDegisince(fn) { dinleyiciler.add(fn); }

function uygula() {
  const kok = document.documentElement;
  if (ayarlar.tema === "oto") kok.removeAttribute("data-tema");
  else kok.setAttribute("data-tema", ayarlar.tema === "koyu" ? "koyu" : "acik");
  kok.classList.toggle("az-hareket", ayarlar.azHareket);
  const koyu = ayarlar.tema === "koyu" || (ayarlar.tema === "oto" && matchMedia("(prefers-color-scheme: dark)").matches);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", koyu ? "#14132a" : "#fbf6ee");
}

export function ayarGuncelle(degisiklik) {
  ayarlar = { ...ayarlar, ...degisiklik };
  ayarlariYaz(ayarlar);
  ayarlar = ayarlariOku();
  uygula();
  dinleyiciler.forEach((fn) => fn(ayarlar));
}

let ctx = null;
let anaKazanc = null;

function baglam() {
  if (!ayarlar.ses) return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      anaKazanc = ctx.createGain();
      anaKazanc.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    anaKazanc.gain.value = ayarlar.sesSeviye * 0.5;
    return ctx;
  } catch {
    return null;
  }
}

function nota(frekans, baslangic, sure, { tip = "sine", hacim = 1, kayma = 0 } = {}) {
  const c = baglam();
  if (!c) return;
  const t = c.currentTime + baslangic;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = tip;
  osc.frequency.setValueAtTime(frekans, t);
  if (kayma) osc.frequency.exponentialRampToValueAtTime(Math.max(30, frekans + kayma), t + sure);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(hacim, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + sure);
  osc.connect(g).connect(anaKazanc);
  osc.start(t);
  osc.stop(t + sure + 0.02);
}

export const Ses = {
  hazirla() { baglam(); },
  dogru() {
    nota(659.25, 0, 0.14, { tip: "triangle", hacim: 0.8 });
    nota(987.77, 0.09, 0.22, { tip: "triangle", hacim: 0.8 });
  },
  yanlis() {
    nota(220, 0, 0.28, { tip: "sawtooth", hacim: 0.35, kayma: -90 });
    nota(165, 0.06, 0.3, { tip: "square", hacim: 0.15, kayma: -50 });
  },
  tik() { nota(1400, 0, 0.04, { tip: "square", hacim: 0.12 }); },
  joker() {
    [523.25, 659.25, 783.99].forEach((f, i) => nota(f, i * 0.05, 0.12, { tip: "sine", hacim: 0.5 }));
  },
  sureBitti() { nota(330, 0, 0.18, { tip: "square", hacim: 0.25 }); nota(247, 0.16, 0.3, { tip: "square", hacim: 0.25 }); },
  bitis() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => nota(f, i * 0.11, 0.3, { tip: "triangle", hacim: 0.7 }));
  },
  tikla() { nota(880, 0, 0.03, { tip: "sine", hacim: 0.2 }); },
};

export function titret(desen) {
  if (!ayarlar.titresim) return;
  try { navigator.vibrate?.(desen); } catch {}
}

export function ayarlariBaslat() {
  uygula();
  matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", uygula);

  const dialog = document.getElementById("ayarlar");
  const form = document.getElementById("ayarlar-form");
  const ac = document.getElementById("ayarlar-ac");
  if (!dialog || !form || !ac) return;

  const doldur = () => {
    form.ses.checked = ayarlar.ses;
    form.sesSeviye.value = String(ayarlar.sesSeviye);
    form.titresim.checked = ayarlar.titresim;
    form.sure.value = String(ayarlar.sure);
    form.tema.value = ayarlar.tema;
    form.aciklama.checked = ayarlar.aciklama;
    form.duelloCevir.checked = ayarlar.duelloCevir;
    form.azHareket.checked = ayarlar.azHareket;
    form.sesSeviye.disabled = !ayarlar.ses;
    document.getElementById("sil-bilgi").textContent = "";
  };

  ac.addEventListener("click", () => {
    doldur();
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  });

  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });

  form.addEventListener("change", (e) => {
    const el = e.target;
    const d = {};
    if (el.name === "sesSeviye") d.sesSeviye = Number(el.value);
    else if (el.name === "sure") d.sure = Number(el.value);
    else if (el.name === "tema") d.tema = el.value;
    else if (el.type === "checkbox") d[el.name] = el.checked;
    ayarGuncelle(d);
    form.sesSeviye.disabled = !ayarlar.ses;
    if (el.name === "ses" || el.name === "sesSeviye") Ses.dogru();
    if (el.name === "titresim" && el.checked) titret(40);
  });

  const silBtn = document.getElementById("verileri-sil");
  let onay = false;
  silBtn.addEventListener("click", () => {
    const bilgi = document.getElementById("sil-bilgi");
    if (!onay) {
      onay = true;
      silBtn.textContent = "Emin misin? Tekrar dokun";
      bilgi.textContent = "Rekorlar ve görülen soru listesi silinecek; ayarların kalır.";
      setTimeout(() => { onay = false; silBtn.textContent = "Rekorları ve geçmişi sil"; }, 4000);
      return;
    }
    tumVerileriSil();
    onay = false;
    silBtn.textContent = "Rekorları ve geçmişi sil";
    bilgi.textContent = "Silindi.";
    dinleyiciler.forEach((fn) => fn(ayarlar));
  });
}
