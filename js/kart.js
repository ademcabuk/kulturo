const EN = 1080, BOY = 1920, KENAR = 96, BANT = 420;
const MUREKKEP = "#1d1b3a", KREM = "#fbf6ee", BEYAZ = "#ffffff";
const BASLIK = '"Outfit", system-ui, sans-serif', GOVDE = '"Nunito", system-ui, sans-serif';

const renk = (ad) => getComputedStyle(document.documentElement).getPropertyValue(ad).trim();

export function enIyiKategori(kayit) {
  const grup = new Map();
  for (const { soru, dogruMu } of kayit) {
    const g = grup.get(soru.kategori) || { id: soru.kategori, dogru: 0, toplam: 0 };
    g.toplam += 1;
    if (dogruMu) g.dogru += 1;
    grup.set(soru.kategori, g);
  }
  const [ilk] = [...grup.values()].filter((g) => g.dogru).sort((a, b) => b.dogru / b.toplam - a.dogru / a.toplam || b.dogru - a.dogru);
  return ilk ? { ...ilk, tekMi: grup.size === 1 } : null;
}

function yazi(c, metin, x, y, boyut, { font = BASLIK, kalin = 700, hiza = "left", en = EN - KENAR * 2 } = {}) {
  let b = boyut;
  const kur = () => { c.font = `${kalin} ${b}px ${font}`; };
  kur();
  while (b > 24 && c.measureText(metin).width > en) { b -= 4; kur(); }
  c.textAlign = hiza;
  c.fillText(metin, x, y);
  return c.measureText(metin).width;
}

function simge(c, ad, x, y, boyut) {
  const s = document.getElementById("i-" + ad);
  if (!s) return;
  c.save();
  c.translate(x, y);
  c.scale(boyut / 24, boyut / 24);
  c.lineWidth = 2;
  c.lineCap = c.lineJoin = "round";
  c.strokeStyle = c.fillStyle;
  for (const e of s.children) {
    const n = (a) => Number(e.getAttribute(a) || 0);
    const p = new Path2D(e.tagName === "path" ? e.getAttribute("d") : undefined);
    if (e.tagName === "circle") p.arc(n("cx"), n("cy"), n("r"), 0, Math.PI * 2);
    if (e.tagName === "rect") p.roundRect ? p.roundRect(n("x"), n("y"), n("width"), n("height"), n("rx")) : p.rect(n("x"), n("y"), n("width"), n("height"));
    if (e.getAttribute("fill") === "currentColor") c.fill(p);
    if (e.getAttribute("stroke") !== "none") { c.lineWidth = n("stroke-width") || 2; c.stroke(p); }
  }
  c.restore();
}

function kutu(c, x, y, en, boy, r) {
  c.beginPath();
  if (c.roundRect) c.roundRect(x, y, en, boy, r); else c.rect(x, y, en, boy);
}

function bant(c) {
  c.fillStyle = KREM;
  c.fillRect(0, 0, EN, BANT);
  c.save();
  c.translate(KENAR, 278);
  c.scale(1.5, 1.5);
  c.fillStyle = "#ff5d3a"; kutu(c, 0, 0, 64, 64, 16); c.fill();
  c.fillStyle = BEYAZ; c.fill(new Path2D("M21 50V14h7.5v15.2L41.6 14h9L37 29.6 52 50h-9.2L31.9 34.8l-3.4 3.8V50z"));
  c.fillStyle = "#ffc23d"; c.beginPath(); c.arc(50, 50, 6, 0, Math.PI * 2); c.fill();
  c.restore();
  c.fillStyle = MUREKKEP;
  const w = yazi(c, "Kültü", KENAR + 120, 348, 68);
  c.fillStyle = renk("--ikinci");
  yazi(c, "Ro", KENAR + 120 + w, 348, 68);
  c.fillStyle = MUREKKEP;
  yazi(c, "kulturo.app", EN - KENAR, 346, 46, { font: GOVDE, kalin: 600, hiza: "right" });
}

function harita(c, liste, y) {
  const ara = liste.length > 15 ? 8 : 12, boy = 48, en = (EN - KENAR * 2 - ara * (liste.length - 1)) / liste.length;
  liste.forEach((d, i) => {
    const x = KENAR + i * (en + ara);
    if (d) { kutu(c, x, y, en, boy, 10); c.fill(); return; }
    c.lineWidth = 5;
    c.strokeStyle = c.fillStyle;
    kutu(c, x + 2.5, y + 2.5, en - 5, boy - 5, 8);
    c.stroke();
  });
}

function tekli(c, v) {
  const kat = v.kat?.id || v.zemin;
  c.fillStyle = renk(kat ? `--kat-${kat}` : "--kat-karisik");
  c.fillRect(0, BANT, EN, BOY - BANT);
  const ink = !kat || kat === "karisik" ? MUREKKEP : BEYAZ;
  c.fillStyle = ink;
  c.globalAlpha = 0.16;
  simge(c, v.simge === "ay-yildiz" ? "kupa" : v.simge, 400, 1130, 900);
  c.globalAlpha = 1;
  yazi(c, v.ust, KENAR, 560, 46, { font: GOVDE, kalin: 600 });
  yazi(c, v.buyuk, KENAR - 8, 880, 350);
  yazi(c, v.birim, KENAR, 984, 72);
  if (v.harita?.length) harita(c, v.harita, 1056);
  yazi(c, v.orta, KENAR, 1212, 78);
  if (v.kat) {
    yazi(c, v.kat.tekMi ? "Kategori" : "En iyi kategorim", KENAR, 1312, 44, { font: GOVDE, kalin: 600 });
    yazi(c, `${v.kat.ad} ${v.kat.dogru}/${v.kat.toplam}`, KENAR, 1390, 72);
  }
  yazi(c, v.cagri, KENAR, 1530, 58);
}

function ikili(c, v) {
  const SERIT = 96;
  const orta = v.kazanan === 1 ? 1200 : v.kazanan === 0 ? 900 : 1040;
  const yari = (o, y0, y1) => {
    const kazandi = v.kazanan === o;
    c.fillStyle = renk(o === 0 ? "--mavi" : "--turuncu");
    c.fillRect(0, y0, EN, y1 - y0);
    c.fillStyle = o === 0 ? BEYAZ : MUREKKEP;
    if (kazandi) { c.globalAlpha = 0.18; simge(c, "kupa", 500, y0 + 90, 640); c.globalAlpha = 1; }
    const buyuk = kazandi || v.kazanan === -1;
    let y = y0 + (kazandi ? 130 : buyuk ? 160 : 130);
    if (kazandi) { yazi(c, "Kazanan", KENAR, y, 46, { font: GOVDE, kalin: 600 }); y += 100; }
    yazi(c, v.adlar[o], KENAR, y, buyuk ? 92 : 64);
    y += buyuk ? 270 : 130;
    const w = yazi(c, String(v.puan[o]), KENAR - 4, y, buyuk ? 270 : 130);
    if (kazandi) yazi(c, `${v.dogru[o]} doğru`, KENAR, y + 92, 60);
    else yazi(c, `${v.dogru[o]} doğru`, KENAR + w + 32, y, 52);
  };
  c.save(); c.beginPath(); c.rect(0, BANT, EN, orta - BANT); c.clip(); yari(1, BANT, orta); c.restore();
  c.save(); c.beginPath(); c.rect(0, orta + SERIT, EN, BOY - orta - SERIT); c.clip(); yari(0, orta + SERIT, BOY); c.restore();
  c.fillStyle = MUREKKEP;
  c.fillRect(0, orta, EN, SERIT);
  c.fillStyle = KREM;
  yazi(c, `${v.toplam} soruluk düello`, KENAR, orta + 64, 46);
  yazi(c, v.kazanan === -1 ? "Berabere" : "Sıra sende", EN - KENAR, orta + 64, 46, { hiza: "right", en: 380 });
}

export async function kartCiz(v) {
  try { await Promise.all([document.fonts.load(`700 80px ${BASLIK}`, "Kğş0"), document.fonts.load(`600 46px ${GOVDE}`, "Kğş0")]); } catch {}
  const t = document.createElement("canvas");
  t.width = EN;
  t.height = BOY;
  const c = t.getContext("2d");
  bant(c);
  if (v.tur === "duello") ikili(c, v); else tekli(c, v);
  const veri = await new Promise((r, j) => t.toBlob((b) => (b ? r(b) : j(new Error("kart"))), "image/png"));
  return { adres: t.toDataURL("image/png"), dosya: new File([veri], "kulturo-sonuc.png", { type: "image/png" }) };
}
