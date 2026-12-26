import { saniyeVur } from "./hareket.js";

const NS = "http://www.w3.org/2000/svg";

export function ikon(ad) {
  const s = document.createElementNS(NS, "svg");
  s.setAttribute("class", "ikon");
  s.setAttribute("width", "24");
  s.setAttribute("height", "24");
  s.setAttribute("aria-hidden", "true");
  const u = document.createElementNS(NS, "use");
  u.setAttribute("href", "#i-" + ad);
  s.append(u);
  return s;
}

export function adimCiz(el, simdiki, toplam) {
  if (el.children.length !== toplam) el.replaceChildren(...Array.from({ length: toplam }, () => document.createElement("span")));
  [...el.children].forEach((a, i) => { a.className = i < simdiki ? "gecti" : i === simdiki ? "simdi" : ""; });
}

export function sureYaz(dolu, yazilar, kalan, oran) {
  const az = kalan <= 5;
  dolu.style.transform = `scaleX(${Math.max(0, Math.min(1, oran))})`;
  dolu.classList.toggle("az", az);
  const sn = String(Math.max(0, Math.ceil(kalan)));
  for (const y of yazilar) {
    if (y.textContent !== sn) {
      y.textContent = sn;
      if (az && kalan > 0) saniyeVur(y);
    }
    y.parentElement.classList.toggle("az", az);
  }
}
