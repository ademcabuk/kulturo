export const KATEGORILER = ["turkiye", "dunya", "hayvanlar-doga", "insan-bilim", "deniz-gokyuzu"];
export const ZORLUK_KISA = { k: "kolay", o: "orta", z: "zor" };
export const BOSTA_MS = 10_000;
const PENCERE_MS = 10_000;
const PENCERE_MESAJ = 30;

export function sayacAl(env) {
  return env.SAYAC.get(env.SAYAC.idFromName("genel"));
}

export function ekOku(ws) {
  try { return ws.deserializeAttachment() || {}; } catch { return {}; }
}

export function gonder(ws, veri) {
  try { ws?.send(JSON.stringify(veri)); } catch {}
}

export function mesajCoz(ws, ham, sinir) {
  const simdi = Date.now();
  const ek = ekOku(ws);
  if (!ek.p || simdi - ek.p > PENCERE_MS) { ek.p = simdi; ek.n = 0; }
  ek.n += 1;
  try { ws.serializeAttachment(ek); } catch {}
  if (ek.n > PENCERE_MESAJ || typeof ham !== "string" || ham.length > sinir) {
    try { ws.close(1008, "kural dışı mesaj"); } catch {}
    return null;
  }
  try {
    const m = JSON.parse(ham);
    return m && typeof m === "object" && !Array.isArray(m) ? m : null;
  } catch {
    return null;
  }
}

export function rastgele(n) {
  return crypto.getRandomValues(new Uint32Array(1))[0] % n;
}

export function karistir(dizi) {
  const a = [...dizi];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rastgele(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
