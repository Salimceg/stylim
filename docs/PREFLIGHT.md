# Fotoğraf denemesi hazırlık kontrolü

VS Code'da **Terminal > Run Task > STYLIM: Fotoğraf denemesi hazırlık kontrolü** görevini çalıştır. Proje kökünden aynı kontrol:

```sh
npm run preflight
```

Sunucuya dahi bağlanmadan yalnız ayarları incelemek için:

```sh
npm run preflight -- --offline
```

`TAMAM` ilgili yerel kontrolün geçtiğini, `EKSİK` denemeden önce düzeltilmesi gereken ayarı, `BİLGİ` doğrulamanın sınırını gösterir. Eksik varsa çıkış kodu 1'dir; VS Code/npm bunu başarısız görev olarak gösterir. Varsayılan mock kurulumu kişisel fotoğraf denemesi olmadığı için bu sonucu verir; demo uygulamasının bozuk olduğu anlamına gelmez. Tüm yerel kontroller geçince çıkış kodu 0'dır. `--offline` başarısı çalışan sunucuyu kapsamaz.

## Kontrol kapsamı

- OpenAI modu, anahtarın yalnız tanımlı olup olmadığı, adaptörün model/kalite ayarları.
- API portu ve veritabanı/kuyruk/depolama sürücü adları. Seçilmişse PostgreSQL/Redis adres biçimi, Redis DB numarası ve S3 bucket varlığı. Bu servislere bağlantı kurulmaz.
- Tanımlı JWT secret uzunluğu; üretimde secret zorunluluğu. Yerel disk anahtarı okunmaz veya oluşturulmaz.
- Web geliştirme adreslerinin CORS listesinde olması; mobil geliştirme adresinin yerel API/port ile eşleşmesi.
- Varsayılan çalışmada `127.0.0.1:PORT/health` ve `/capabilities` için iki GET. Sağlayıcı/onay gereksinimleri, OpenAI model/kalite seçimi, canonical 1024 × 1536 alanı ve iki geliştirme origin'i için çalışan sunucunun CORS yanıtı doğrulanır.

İstekler anahtar, token veya fotoğraf içermez; yönlendirme izlemez. Her istek gövde okuması dahil 2 saniye ve 8 KiB ile sınırlıdır. Ham hata/yanıt ve ayar değerleri yazdırılmaz. Komut API uygulamasını, worker'ı veya provider'ı başlatmaz; iş, kredi hareketi, hesap, veri dosyası veya model isteği oluşturmaz.

## Ayar önceliği

API için **komut ortamı > proje kökündeki `.env` > `apps/api/.env`** geçerlidir. `.env.example` otomatik okunmaz. API başlangıcı ve kontrol aynı yükleyiciyi kullanır. Göreli `DATA_DIR`, başlangıç klasöründen bağımsız olarak API klasörüne göre çözülür; varsayılan mevcut konum `apps/api/.data` korunur. Mutlak yol değişmez. Derlenmiş API'yi doğrudan başlatmadan önce `npm run build -w @stylim/api` gerekir; ardından `node apps/api/dist/main.js` kullanılabilir.

Mobil ayarlar kök sunucu dosyasından alınmaz. Kontrol kurulu Expo ayrıştırıcısını `development` modunda kullanır: komut ortamı önce gelir; ardından `apps/mobile/.env.development.local`, `.env.local`, `.env.development`, `.env` sırası uygulanır. Değişken genişletmesi ve `EXPO_NO_DOTENV` davranışı Expo ile aynıdır. Eksik/boş `EXPO_PUBLIC_API_URL`, istemcide olduğu gibi `http://localhost:4000` kullanır. Çalışan Metro veya eski export farklı ayar taşıyabilir; mobil ayar değişince Metro'yu yeniden başlatıp arayüzü kontrol et.

Kontrol aynı bilgisayardaki **yerel geliştirme denemesi** içindir. LAN/uzak/HTTPS adresini yerel GET sonuçlarıyla onaylamaz; bu hedeflerde açık eksik raporu verir. Telefonda localhost cihazın kendisidir; LAN ayarı ve fiziksel cihaz testi ayrıca gerekir.

## Model ve canlı doğrulama sınırı

OpenAI modu için model belirtilmezse `gpt-image-2.5-sunburst` kullanılır (20 Kasım 2026 geçişi). Uygulamanın genel varsayılanı `AI_PROVIDER=mock` olarak kalır. Açıkça yazılmış eski model adları kapanış tarihlerine kadar seçilebilir.

| Ayar | Gönderilen sözleşme |
| --- | --- |
| `gpt-image-2.5-sunburst` (varsayılan) | 1024 × 1536, şeffaf PNG, tek sonuç; `input_fidelity` gönderilmez. Şeffaf arka plan resmî olarak destekleniyor |
| `gpt-image-2.5-flare` | Aynı sözleşme; daha hızlı/hafif model |
| `gpt-image-2` | Aynı sözleşme; şeffaflık önizleme aşamasında; **10 Şubat 2027**'den itibaren engellenir |
| `gpt-image-1.5` | Aynı boyut/çıktı; `input_fidelity=high`; **1 Aralık 2026**'dan itibaren engellenir |

Kalite seçenekleri `low`, `medium`, `high`; varsayılan `medium`. Boş/bilinmeyen model veya kalite daha istek gönderilmeden reddedilir. `gpt-image-2.6-*`, `auto`/`xhigh`/`max` kalite ve snapshot adları bu adaptörün sözleşmesine dahil değildir. OpenAI 2.6 ailesini öneriyor, ancak edit referansı şeffaf arka plan desteğini 2.6 için belgelemiyor. Bu, sağlayıcının onları desteklemediği iddiası değildir.

OpenAI'ın [kullanımdan kaldırma sayfası](https://developers.openai.com/api/docs/deprecations) gpt-image-1.5 için 1 Aralık 2026, gpt-image-2 için 10 Şubat 2027 kapanışı listeler. Uygulama bu tarihlerden itibaren ilgili modelle başlatmayı ve açık bir süreçten yeni istek göndermeyi engeller. Hata halinde başka modele geçilmez veya istek otomatik tekrarlanmaz. [Edit parametreleri](https://developers.openai.com/api/reference/resources/images/methods/edit). Yerel alpha/boyut/kategori denetimleri her modelde korunur. 2.5 modelleriyle henüz canlı istek yapılmadı; hesap erişimi ve görsel kalitesi doğrulanmış değildir.

Model değiştirmek için sunucu ayarında `OPENAI_IMAGE_MODEL` değerini seçip API'yi yeniden başlat ve hazırlık kontrolünü tekrar çalıştır. Eski süreç farklı model/kalite bildiriyorsa ya da yeni `imagePreparation` alanını yayınlamıyorsa kontrol hata verir. API anahtarı yayınlanmaz. Hazır avatar ve katmanlar yeniden üretilmez; yeni işler başlangıçta seçilen modelle çalışır. Kuyrukta/işlemde fotoğraf varken yapılandırma değiştirme; önce mevcut işlerin tamamlanmasını bekle.

Görseller, düzenleme endpoint'ine sıralı iki PNG dosyası içeren `multipart/form-data` ile iletilir; Content-Type sınırını fetch oluşturur. Yerel HTTP fixture'ı dosya sırası/byte/MIME ve alanları doğrular. Bu test gerçek OpenAI yanıtı değildir. [Resmî görsel düzenleme örneği](https://developers.openai.com/api/docs/guides/image-generation#create-a-new-image-using-image-references).

Başarı; anahtar geçerliliği, bakiye, model erişimi, dış servis bağlantısı veya gerçek kişisel fotoğraftaki yüz/beden/kıyafet kalitesi anlamına gelmez. Gerçek hesap/model erişimi ve iki modelin görsel kalitesi henüz karşılaştırılmadı. Ardından [ilk fotoğraf denemesi](FIRST-PHOTO-TRIAL.md) rehberini uygula.


## Kıyafet hazırlama stratejisi (deneysel)

`OPENAI_GARMENT_STRATEGY=layer` (varsayılan) şeffaf katmanı doğrudan ister. `inpaint`, TOP, BOTTOM ve SHOES için avatarı bölge maskesiyle giydirir ve katmanı avatar farkından yerelde çıkarır; GLASSES her iki modda da doğrudan katman ister; SHOES için tek canlı çıktıda ilk ayıklama krem tabanı kaybetti; kayıtlı görselde düzeltildi, ikinci canlı deneme yapılmadı. İstek sayısı ve ücret değişmez (parça başına bir istek). 20 Kasım tek canlı denemede inpaint, doğrudan katmanın kolları örtme ve aşırı uzunluk sorununu çözdü; daha geniş kabul denemesi yapılmadı. 25 Kasım: beyaz kumaş tek canlı denemede temiz ayrıldı, modelin yeniden çizdiği şort etek ucundan kesiliyor, ayrılamazsa ücretli istekten sonra reddediliyor; açık gri yalnız simülasyonda; ten tonundaki kıyafetler (bej, kahverengi) ücretli istekten sonra reddedilir.

`matte` (25 Kasım, yerel ayarda etkin): TOP/BOTTOM/SHOES için parça başına iki istek; ikincisi yalnız kıyafeti boyayarak maskeyi verir. Renk ten veya zeminle aynı olsa da ayrılır.
