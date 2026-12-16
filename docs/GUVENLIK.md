# Güvenlik notları

## Ön yüz HTTP başlıkları

GitHub Pages özel yanıt başlığı ayarlamaya izin vermez. `<meta>` ile verilen CSP'de `frame-ancestors` yok sayılır, bu yüzden `js/app.js` sayfa bir çerçeve içinde açılırsa içeriği gizler. Tam koruma için `kulturo.app` Cloudflare DNS'e taşınıp proxy açıldığında, **Rules → Transform Rules → Modify Response Header** ile şu başlıkları ekle:

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://kulturo.kulturo-sunucu.workers.dev wss://kulturo.kulturo-sunucu.workers.dev; manifest-src 'self'; worker-src 'self'; media-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()
Strict-Transport-Security: max-age=31536000; includeSubDomains
```

Sunucu adresi `api.kulturo.app` olursa CSP'deki `connect-src` adreslerini de değiştir.

## Sunucu (Worker)

- Panel: Basic Auth, SHA-256 özetleriyle sabit zamanlı karşılaştırma. IP başına dakikada 10 istek; 5 hatalı denemede 15 dakika kilit.
- Hız sınırları (`wrangler.toml` içindeki `[[ratelimits]]`): `/kod` 60, `/oda/*` 120, `/olay` 300, `/panel` 10 istek/dakika/IP (okul/iş ağlarında çok kişi aynı IP ile çıktığı için geniş tutuldu).
- IP adresi saklanmaz; hız sınırı için tek yönlü özet kullanılır. Bu özet yalnızca hatalı panel girişinde en fazla 15 dakika tabloda kalır.
- Odaya yalnızca `/kod` ile ayrılmış kodla bağlanılır; bir odada en fazla 2 bağlantı olur.
- Odalar WebSocket Hibernation ve alarm ile çalışır; oyuncular düşünürken Durable Object çalışma süresi harcamaz. Sayaç, oda kodları ve giriş kilitleri SQLite tablolarında kalıcıdır.
- Doğru cevaplar sunucudaki `src/sorular.js` tablosundan okunur. Soru eklendikten sonra `node tools/sunucu-sorulari.js` çalıştırıp Worker'ı yeniden yükle (`npx wrangler deploy`).
- Yerel geliştirme: `sunucu/.dev.vars` içinde `YEREL=1` varsa `localhost` kökenine izin verilir. Üretimde bu değişken tanımlanmaz.
