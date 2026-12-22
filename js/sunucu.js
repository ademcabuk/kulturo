const YEREL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
export const SUNUCU = YEREL ? "http://127.0.0.1:8787" : "https://kulturo.kulturo-sunucu.workers.dev";
export const SUNUCU_WS = SUNUCU.replace(/^http/, "ws");

const OTURUM = "kulturo:oturum";

function oturumId() {
  try {
    let id = sessionStorage.getItem(OTURUM);
    if (id) return { id, yeni: false };
    id = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
    sessionStorage.setItem(OTURUM, id);
    return { id, yeni: true };
  } catch {
    oturumId.yedek ??= crypto.randomUUID().replace(/-/g, "").slice(0, 20);
    return { id: oturumId.yedek, yeni: false };
  }
}

export function olay(veri) {
  try {
    const govde = JSON.stringify(veri);
    if (navigator.sendBeacon && navigator.sendBeacon(SUNUCU + "/olay", govde)) return;
    fetch(SUNUCU + "/olay", { method: "POST", body: govde, keepalive: true, mode: "cors", credentials: "omit" }).catch(() => {});
  } catch {}
}

export const BAGLANTI_MESAJ = {
  yok: "Bu kodla açık bir oda yok. Kodu kontrol et ya da kurucudan yeni kod iste.",
  engel: "Sunucuya ulaşıldı ama oyun bağlantısı açılamadı. Bunu genelde VPN, reklam engelleyici, antivirüs ya da ağ filtresi yapar. Onları kapatıp ya da mobil veriyle tekrar dene.",
  yogun: "Çok fazla deneme yapıldı. Bir dakika bekleyip tekrar dene.",
  internet: "Sunucuya ulaşılamadı. İnternet bağlantını kontrol edip tekrar dene.",
};

export async function baglantiYoklat(yol) {
  try {
    const r = await fetch(SUNUCU + yol, { mode: "cors", credentials: "omit", cache: "no-store" });
    return { durum: r.status, sonuc: r.status === 404 ? "yok" : r.status === 429 ? "yogun" : r.status === 426 ? "engel" : "internet" };
  } catch {
    return { durum: 0, sonuc: "internet" };
  }
}

export function sayaciBaslat() {
  if (location.protocol === "file:") return;
  const o = oturumId();
  let ilk = o.yeni;
  const nabiz = () => {
    if (document.visibilityState !== "visible") return;
    olay({ t: "nabiz", id: o.id, yeni: ilk });
    ilk = false;
  };
  nabiz();
  setInterval(nabiz, 150_000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") nabiz();
    else olay({ t: "ayril", id: o.id });
  });
}
