import { ayarlar_ } from "./settings.js";
import { ikon } from "./ikon.js";

const YUMUSAK = "cubic-bezier(.2, .8, .3, 1)";
const SAYMA_MS = 450;
const PAY = 10;
const sayanlar = new WeakMap();
const azalt = matchMedia("(prefers-reduced-motion: reduce)");

export const hareketAz = () => ayarlar_().azHareket || azalt.matches;

export function puanYaz(el, hedef, anlik = false) {
  cancelAnimationFrame(sayanlar.get(el));
  const bas = Number(el.textContent) || 0;
  if (anlik || hedef <= bas || hareketAz()) { el.textContent = String(hedef); return; }
  const t0 = performance.now();
  const adim = (t) => {
    const p = Math.max(0, Math.min(1, (t - t0) / SAYMA_MS));
    el.textContent = String(Math.round(bas + (hedef - bas) * (1 - (1 - p) ** 3)));
    if (p < 1) sayanlar.set(el, requestAnimationFrame(adim));
  };
  sayanlar.set(el, requestAnimationFrame(adim));
  (el.closest(".puan-kutu") || el).animate(
    [{ transform: "scale(1)" }, { transform: "scale(1.1)", offset: 0.35 }, { transform: "scale(1)" }],
    { duration: SAYMA_MS, easing: "ease-out" },
  );
}

export function saniyeVur(el) {
  if (hareketAz()) return;
  el.animate([{ transform: "scale(1.22)" }, { transform: "scale(1)" }], { duration: 320, easing: YUMUSAK });
}

export function soruGecisi(eski, ekler = []) {
  const az = hareketAz();
  if (!az) {
    for (const el of eski) {
      const h = el.cloneNode(true);
      h.removeAttribute("id");
      h.removeAttribute("tabindex");
      h.setAttribute("aria-hidden", "true");
      h.inert = true;
      h.classList.add("hayalet");
      Object.assign(h.style, { left: `${el.offsetLeft}px`, top: `${el.offsetTop}px`, width: `${el.offsetWidth}px`, height: `${el.offsetHeight}px` });
      el.after(h);
      const sil = () => h.remove();
      h.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(-16px)" }], { duration: 90, easing: "ease-out", fill: "forwards" }).finished.then(sil, sil);
      setTimeout(sil, 250);
    }
  }
  const kareler = az ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "translateX(20px)" }, { opacity: 1, transform: "none" }];
  for (const el of [...eski, ...ekler]) el.animate(kareler, { duration: az ? 120 : 200, delay: az ? 0 : 50, fill: "backwards", easing: YUMUSAK });
}

let basili = null;
const birak = () => { basili?.classList.remove("basili"); basili = null; };

export function dokunusBaslat() {
  document.addEventListener("pointerdown", (e) => {
    birak();
    const b = e.target.closest?.(".secenek, .joker, .buton");
    if (!b || b.disabled || (e.pointerType === "mouse" && e.button !== 0)) return;
    basili = b;
    b.classList.add("basili");
  }, true);
  document.addEventListener("pointermove", (e) => {
    if (!basili) return;
    const r = basili.getBoundingClientRect();
    const icinde = e.clientX > r.left - PAY && e.clientX < r.right + PAY && e.clientY > r.top - PAY && e.clientY < r.bottom + PAY;
    basili.classList.toggle("basili", icinde);
  }, { passive: true });
  for (const t of ["pointerup", "pointercancel", "blur"]) addEventListener(t, birak);
}

export function kazananiKutla({ ad, renkSinifi, alttan, ters, hedef }) {
  if (hareketAz()) return;
  const p = document.createElement("div");
  p.className = `kutlama ${renkSinifi}`;
  p.setAttribute("aria-hidden", "true");
  const y = document.createElement("div");
  y.className = "kutlama-yazi";
  y.append(ikon("kupa"), ad);
  if (ters) y.style.rotate = "180deg";
  p.append(y);
  document.body.append(p);
  const yarim = alttan ? "inset(50% 0 0 0)" : "inset(0 0 50% 0)";
  p.animate([
    { clipPath: yarim, opacity: 1, easing: YUMUSAK },
    { clipPath: "inset(0)", opacity: 1, offset: 0.3 },
    { clipPath: "inset(0)", opacity: 1, offset: 0.75 },
    { clipPath: "inset(0)", opacity: 0 },
  ], { duration: 950, fill: "forwards" });
  y.animate([{ transform: "scale(.8)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 280, delay: 60, fill: "backwards", easing: YUMUSAK });
  let bitti = false;
  const kapat = () => {
    if (bitti) return;
    bitti = true;
    removeEventListener("pointerdown", kapat, true);
    removeEventListener("keydown", kapat, true);
    p.remove();
  };
  addEventListener("pointerdown", kapat, true);
  addEventListener("keydown", kapat, true);
  setTimeout(() => { if (!bitti && hedef.isConnected && hedef.offsetParent) sikSac(hedef); }, 720);
  setTimeout(kapat, 960);
}

function sikSac(hedef) {
  const kap = document.createElement("div");
  kap.className = "siklar";
  kap.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 16; i++) {
    const s = document.createElement("span");
    s.textContent = "ABCD"[i % 4];
    kap.append(s);
    const yon = (i / 15 - 0.5) * 2;
    const x = yon * (110 + Math.random() * 70), tepe = -(50 + Math.random() * 80), don = yon * (120 + Math.random() * 160);
    s.animate([
      { transform: "translate(0, 0) scale(.4)", opacity: 0 },
      { transform: `translate(${x * 0.55}px, ${tepe}px) rotate(${don * 0.5}deg)`, opacity: 1, offset: 0.35, easing: "ease-in" },
      { transform: `translate(${x}px, 170px) rotate(${don}deg)`, opacity: 0 },
    ], { duration: 1100 + Math.random() * 300, easing: "ease-out", fill: "both" });
  }
  hedef.append(kap);
  setTimeout(() => kap.remove(), 1450);
}
