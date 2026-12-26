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

- Panel: Basic Auth, SHA-256 özetleriyle sabit zamanlı karşılaştırma. IP başına dakikada 30 istek; 5 hatalı denemede 15 dakika kilit.
- Hız sınırları (`Sayac` nesnesinde, bellekte sayılır; `wrangler.toml` içindeki `[[ratelimits]]` canlı testte istekleri durdurmadığı için yalnızca ek katmandır): `/kod` 60, `/oda/*` 120, `/olay` 300, `/panel` 30, `/destek` 5 istek/dakika/IP (okul/iş ağlarında çok kişi aynı IP ile çıktığı için geniş tutuldu).
- IP adresi saklanmaz; tek yönlü özeti kullanılır. Özetin tuzu gizli `IP_TUZ` değişkeninden gelir. Üretimde bir kez `npx wrangler secret put IP_TUZ` ile uzun, rastgele bir değer tanımla; tanımlı değilse koddaki yedek değer kullanılır ve özetler IP listesi denenerek çözülebilir. Özet hatalı panel girişinde en fazla 15 dakika, destek günlük sınırı için en fazla 24 saat, grup odasında oda kapanana kadar durur.
- Her uç noktanın hız sayacı ayrıdır; biri dolarsa en eski kaydı çıkarır, diğerlerini etkilemez. Giriş tablosu dolar ve yer açılamazsa yeni hatalı girişler reddedilir.
- Grup odasında en fazla 60 bağlantı, aynı ağdan en fazla 25 bekleyen bağlantı olur. Atılan oyuncu aynı ağdan geri giremez; odada o ağdan başka oyuncu varsa (okul, ev) engel uygulanmaz, kurucu odayı kilitleyebilir.
- Destek mesajları: en fazla 500 karakter, aynı ağdan günde 15, herkesten günde 200 ve toplamda 1000 kayıt, 90 gün sonra silinir. Panelde HTML kaçışıyla gösterilir. Silme isteği yalnızca `Sec-Fetch-Site: same-origin` ve eşleşen `Origin` ile kabul edilir (CSRF koruması).
- Odaya yalnızca `/kod` ile ayrılmış kodla bağlanılır; düello odasında en fazla 2 bağlantı, grup odasında en fazla 20 oyuncu olur. Alınıp kullanılmayan kod 2 dakikada, kapanan odanın kodu hemen serbest kalır.
- Grup odasında soruları sunucu seçer ve her sorunun kimliğini yalnızca sırası gelince yollar. Başlatma, kilitleme, oyuncu çıkarma ve oyun bitince aynı odada yeni tur açma yetkisi sunucuda denetlenir. Biten oda 5 dakika açık kalır; kurucu ayrılırsa yetki bağlı bir oyuncuya geçer. Geri dönüş anahtarı 128 bit rastgeledir ve yalnızca sahibine gider.
- Soru dosyaları herkese açık olduğundan (`data/*.json`), teknik bilgisi olan biri kendi tarayıcısında cevaba bakabilir. Bu bilinen bir sınırdır; ödüllü yarışma için uygun değildir.
- Bağlantı başına 10 saniyede en fazla 30 mesaj; aşan ya da çok büyük mesaj yollayan bağlantı kapatılır.
- Odalar WebSocket Hibernation ve alarm ile çalışır; oyuncular düşünürken Durable Object çalışma süresi harcamaz. Sayaç, oda kodları ve giriş kilitleri SQLite tablolarında kalıcıdır.
- Doğru cevaplar sunucudaki `src/sorular.js` tablosundan okunur. Soru eklendikten sonra `node tools/sunucu-sorulari.js` çalıştırıp Worker'ı yeniden yükle (`npx wrangler deploy`).
- Yerel geliştirme: `sunucu/.dev.vars` içinde `YEREL=1` varsa `localhost` kökenine izin verilir. Üretimde bu değişken tanımlanmaz.

## Kayıtlar

Workers Logs açık ama `invocation_logs = false`: Cloudflare istek ayrıntılarını (adres, konum, başlıklar) saklamaz, yalnızca kodun kendi yazdığı satırlar kalır.

- `olay: "baglanti"`: istemci oyun bağlantısını açamadığında gönderir. Kapanış kodu, `/oda/KOD` ya da `/grup/KOD` yoklamasının HTTP durumu, deneme sayısı, Cloudflare veri merkezi, ülke, ASN ve sağlayıcı adı yazılır. IP ve tarayıcı bilgisi yazılmaz. Panelde "Bugün bağlantı sorunu" olarak sayılır.
- `olay: "yedek"`: oyuncu yedek bağlantı yoluyla girdi. Veri merkezi, ülke, ASN ve sağlayıcı adı yazılır.
- `baglanti`, `yedek` ve `yedek-ip-farkli` satırları IP başına dakikada toplam 10 ile sınırlıdır.
- `olay: "hata"`: Worker içinde yakalanmayan hata (yolun ilk 12 karakteri ve hata metni).

Yoklama: `/oda/KOD` ve `/grup/KOD` WebSocket olmadan çağrılınca kod yoksa 404, varsa 426 döner. Böylece istemci "oda yok" ile "ağ WebSocket'i engelliyor" durumunu ayırt eder.

Kayıtları görmek için: `npx wrangler tail kulturo --cwd sunucu` ya da Cloudflare panelinde Workers > kulturo > Logs.

## Yedek bağlantı (WebSocket açılamayan cihazlar)

Bazı iPhone'larda WebSocket isteği sunucuya ulaşmıyor, normal HTTPS istekleri ulaşıyor. İstemci bu durumda `js/soket.js` içinde yedek yola geçer:

- `GET /akis/oda/KOD` ya da `/akis/grup/KOD`: sunucudan gelen mesajlar (EventSource). Kod, köken ve `RL_ODA` kontrolleri WebSocket ile aynıdır.
- `POST /kopru/KIMLIK`: oyuncunun mesajı (en çok 4000 karakter, IP başına dakikada 600). Kimlik 64 haneli Durable Object kimliğidir ve yalnızca bağlantının sahibine gönderilir. `Sayac` içinde bu kimlik ve IP özetiyle açık bir bağlantı yoksa 410 döner, nesne hiç çağrılmaz. IP uymadığında `olay: "yedek-ip-farkli"` yazılır.
- `Kopru` nesnesi mesajları odaya WebSocket ile taşır. Odadaki bütün kurallar aynen geçerlidir.
- Yedek bağlantı açıkken nesne uykuya geçemediği için süre kotası harcar. Sınırlar: aynı anda toplam 120, IP başına 10, bağlantı başına 45 dakika, günde toplam 60.000 saniye, IP başına günde 7.200 saniye (dakikada bir denetlenir; 2,5 dakika haber vermeyen kayıt ölü sayılıp silinir). 75 saniye ses çıkmayan bağlantı kapanır.
