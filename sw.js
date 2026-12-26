const SURUM = "kulturo-v18";
const KABUK = `${SURUM}-kabuk`;
const VERI = `${SURUM}-veri`;

const KOD_BEKLE_MS = 3000;

const KABUK_DOSYALARI = [
  "./",
  "index.html",
  "gizlilik.html",
  "hakkinda.html",
  "kullanim-kosullari.html",
  "manifest.json",
  "css/style.css",
  "js/app.js",
  "js/game.js",
  "js/duel.js",
  "js/storage.js",
  "js/settings.js",
  "js/cevrimici.js",
  "js/grup.js",
  "js/destek.js",
  "js/sunucu.js",
  "js/soket.js",
  "js/ikon.js",
  "js/hareket.js",
  "js/kart.js",
  "fonts/Outfit-700.woff2",
  "fonts/Nunito-400.woff2",
  "fonts/Nunito-600.woff2",
  "assets/favicon.svg",
  "assets/icon-192.png",
  "assets/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(KABUK)
      .then((c) => Promise.allSettled(KABUK_DOSYALARI.map((u) => c.add(new Request(u, { cache: "reload" })))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((anahtarlar) => Promise.all(anahtarlar.filter((k) => !k.startsWith(SURUM)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const istek = e.request;
  if (istek.method !== "GET") return;
  const url = new URL(istek.url);
  if (url.origin !== self.location.origin) return;

  if (istek.mode === "navigate") {
    e.respondWith(
      fetch(istek)
        .then((yanit) => {
          if (yanit.ok) {
            const kopya = yanit.clone();
            caches.open(KABUK).then((c) => c.put(url.pathname, kopya));
          }
          return yanit;
        })
        .catch(() =>
          caches.match(url.pathname, { ignoreSearch: true })
            .then((r) => r || caches.match("index.html"))
            .then((r) => r || caches.match("./")),
        ),
    );
    return;
  }

  if (url.pathname.includes("/data/") && url.pathname.endsWith(".json")) {
    e.respondWith(
      caches.open(VERI).then(async (c) => {
        const onbellekte = await c.match(istek);
        const ag = fetch(istek)
          .then((yanit) => {
            if (yanit.ok) c.put(istek, yanit.clone());
            return yanit;
          })
          .catch(() => onbellekte);
        if (onbellekte) {
          e.waitUntil(ag.catch(() => {}));
          return onbellekte;
        }
        return ag;
      }),
    );
    return;
  }

  if (url.pathname.startsWith("/js/") || url.pathname.startsWith("/css/")) {
    const ag = fetch(istek, { cache: "no-cache" }).then(async (yanit) => {
      if (yanit.ok) await (await caches.open(KABUK)).put(istek, yanit.clone());
      return yanit;
    });
    e.waitUntil(ag.catch(() => {}));
    e.respondWith((async () => {
      const gec = new Promise((r) => setTimeout(r, KOD_BEKLE_MS));
      const yanit = await Promise.race([ag.catch(() => null), gec]);
      if (yanit?.ok) return yanit;
      return (await (await caches.open(KABUK)).match(istek, { ignoreSearch: true })) || ag;
    })());
    return;
  }

  e.respondWith(
    caches.open(KABUK).then(async (c) => {
      const onbellekte = await c.match(istek, { ignoreSearch: true });
      const ag = fetch(istek)
        .then((yanit) => {
          if (yanit.ok && yanit.type === "basic") c.put(istek, yanit.clone());
          return yanit;
        })
        .catch(() => onbellekte);
      if (onbellekte) {
        e.waitUntil(ag.catch(() => {}));
        return onbellekte;
      }
      return ag;
    }),
  );
});
