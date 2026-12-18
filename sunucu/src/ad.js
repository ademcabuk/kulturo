const PARCA = ["siktir", "sikerim", "sikeyim", "sikis", "orospu", "amcik", "aminako", "aminakoy", "yarak", "gavat", "pezevenk", "kahpe", "gotveren", "serefsiz", "fahise", "surtuk", "kaltak", "porno", "hitler", "fuck", "bitch", "nigger", "nigga"];
const KELIME = ["sik", "am", "amk", "amq", "aq", "mk", "oc", "pic", "got", "ibne", "pust", "sex", "seks"];
const BENZER = { ı: "i", ş: "s", ğ: "g", ü: "u", ö: "o", ç: "c", 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", "@": "a", $: "s", "!": "i" };

export function adTemizle(a, yedek = "") {
  if (typeof a !== "string") return yedek;
  const t = a.slice(0, 200).normalize("NFC").replace(/[\u115f\u1160\u3164\uffa0]/g, "").replace(/[^\p{L}\p{N}\p{Extended_Pictographic} ._-]/gu, "").replace(/\s+/g, " ").trim();
  const k = [...t].slice(0, 16).join("").trim();
  return /[\p{L}\p{N}]/u.test(k) ? k : yedek;
}

export function adUygunMu(ad) {
  const duz = [...ad.toLocaleLowerCase("tr")].map((h) => BENZER[h] ?? h).join("").normalize("NFD").replace(/\p{M}/gu, "");
  const tek = (s) => s.replace(/(.)\1+/g, "$1");
  const bitisik = duz.replace(/[^a-z]/g, "");
  if (PARCA.some((p) => bitisik.includes(p) || tek(bitisik).includes(tek(p)))) return false;
  const kelimeler = duz.split(/[^a-z]+/).filter(Boolean);
  return ![bitisik, ...kelimeler].some((k) => KELIME.includes(k) || KELIME.includes(tek(k)));
}
