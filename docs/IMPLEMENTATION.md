# STYLIM uygulama ve mimari notları

Uygulama çalışan mock MVP'yi ve deneysel gerçek sağlayıcı adaptörünü içerir. Varsayılan demo ücretli servis gerektirmez. İkinci aşama provider, iş güvenliği, raster katmanlar, cihaz önbelleği ve PostgreSQL yazımlarını genişletir; gerçek fotoğraf sonuçlarının kalitesi henüz doğrulanmamıştır.

## Bağlantı ve oturum

Profildeki kayıt dışa aktarma, hesap modunda `GET /account/export` üzerinden tek snapshot okur; demo modunda yerel kayıtlardan aynı sürümlü JSON biçimini üretir. Ortak açık alan listeleri görsel ve oturum bilgilerini dışarıda bırakır. Oturum/pencere değişimi geciken teslimatı iptal eder; çıktı dolaba geri yazılmaz. Web indirmesi ve native dosya paylaşımı ayrı sürücülerdir. Kapsam, cache yaşam süresi ve test sınırları [DATA-EXPORT.md](DATA-EXPORT.md) içindedir.

Profildeki şifre değiştirme, mevcut şifreyi bcrypt ile doğrular ve hash değişimini, oturum sürümünü ve refresh iptalini aynı transaction içinde kaydeder. JWT `ver` alanı kullanıcıdaki `authVersion` ile karşılaştırılır; eski kullanıcı kaydı için eksik değer sıfırdır. JWT `sid` alanı ayrıca aynı kullanıcıya ait, iptal edilmemiş ve süresi dolmamış refresh ailesine bağlı olmalıdır. Çıkış veya eski refresh token tekrar kullanımı bu ailedeki access token'ları da iptal eder; başka giriş aileleri etkilenmez. `sid` içermeyen eski access token 401 alır; mevcut istemci geçerli refresh token'ıyla bir kez yeni token alarak otomatik devam eder. `authVersion` yalnız mevcut JSON payload içinde saklanır, Prisma scalar yazımına veya public user yanıtına eklenmez; SQL migration gerekmez. Giriş sırasında doğrulanan hash transaction anında tekrar karşılaştırılır; şifre değişiminden önceki snapshot ile yeni oturum açılamaz. Başarılı değişim sonrasında istemci token'ı temizler, eski async sonuçları geçersiz kılar ve yerel dolabı koruyarak yeniden giriş ister. Parolalar yalnız açık formda tutulur, uygulama state'ine kaydedilmez. Bu akış unutulan şifreyi kurtarmaz ve daha önce yetkilendirilmiş, yürümekte olan domain işlemlerini geri almaz.

HTTP JSON sınırı olağan işlemlerde 64 KiB, tek fotoğrafta 9 MiB, toplu fotoğrafta 260 MiB olarak ayrılır. Yükleme yollarında JWT/sahip kullanıcı doğrulaması büyük gövde ayrıştırılmadan önce yapılır; endpoint guard’ı yine çalışır. JSON boyut/biçim hataları istek içeriğini yansıtmayan sabit mesajlarla döner. CORS ve güvenlik başlıkları bu hata yanıtlarında da bulunur.

5 Ekim güncellemesinde store, kalıcı `lastSyncedAt` ile geçici `syncing`/`sessionExpired` durumlarını ayırır. Eksik token dolabı temizlemez; açık çıkış temizler. Aynı kullanıcıyla yeniden giriş yerel katmanları korur. Session epoch işlem/sync bekleme göstergelerini de sınırlar; daha yeni başarılı snapshot sonrasında eski yanıt uygulanmaz. İstemci geçici refresh hatasında token korur, kesin 401/403 sonucunu giriş gereksinimine çevirir ve tüm JSON yanıtını tek zaman sınırıyla okur. UI, bağlantı uyarısı ile e-postası sabit yeniden giriş formunu ortak bileşende kullanır. Polling yalnız okuma yapar; fotoğraf/mutasyon otomatik tekrar kuyruğu yoktur. Ayrıntılar [RECOVERY.md](RECOVERY.md).

## Outfit ve render modeli

“Bugün giydim” cihazın o andaki UTC farkını gönderir; sunucu takvim gününü `wornOn` olarak hesaplayıp aynı kombin/gün tekrarını transaction içinde tekilleştirir. UTC anı `wornAt` korunur. Demo aynı ortak tarih yardımcısını kullanır; hızlı planlama ve takvim de cihazın yerel gününü varsayılan alır. Yeni kayıtların takvim günü seyahatte saat dilimi değişince kaymaz. Offset bilgisi bulunmayan eski kayıtlar güncel offset ile yorumlanır, yeniden yazılmaz. Gün alanı mevcut JSON payload'ında tutulur, migration yoktur.

Kombin kaydetme ve “Bugün giydim”, devam eden bir store işlemi sırasında tekrar başlatılmaz; hızlı iki dokunuş yeni iki kombin oluşturmaz. Planlama/giyme düğmeleri beklerken kapalıdır. Hesap değişirse gecikmiş kaydetme kimliği ve giyme başarı sonucu arayüze teslim edilmez; önceki işlem yeni hesapta plan penceresi veya başarı bildirimi açmaz. Sunucuya zaten ulaşmış yazım geri alınmaz. Kural bütün istemciler için genel bir idempotency anahtarı değildir.

`OutfitSelection`, `topId / bottomId / shoesId / glassesId` alanlarını tutar. Kayıtlı kombin, planner, lookbook, seyahat ve giyme geçmişi bu parça kimliklerini kullanır. Ekran görüntüsü veri kaynağı değildir.

Avatar ve katmanlar aynı 1024 × 1536 koordinat alanını paylaşır. Renderer, sabit avatar üzerine zIndex sıralı hazır asset'leri yerleştirir. İşaretli demo kataloğu paketlenmiş fotoğraf görünümündeki PNG katmanlara çözülür; eski SVG mock ve kişisel şeffaf raster katmanlar da desteklenir. Demo fotoğraflarına sabit kaynak/hedef dikdörtgenleriyle ekran üzerinde hizalama uygulanır. Kategori değişimi yalnız ilgili katmanı değiştirir; avatar yeniden üretilmez. Reduced Motion ve bölgesel kaydırmaya alternatif düğmeler bulunur.

Hazır avatar tekrar hazırlama isteğinde korunur. İşleme alınmış parçanın kategorisi sonradan değiştirilmez; yeni geometri için yeni parça yüklenir. Metadata düzenlemek hazırlanmış görseli yeniden çizmez. Başarılı job'ı tekrar işlemek veya wishlist parçasını dolaba taşımak mevcut asset'i korur.

`GarmentReview`, `garmentPreviewSelection` saf fonksiyonuyla mevcut seçimin geçici kopyasını oluşturur. Hazır parça yalnız kendi kategori alanına yazılır; gizleme aynı alanı boşaltır. Store, kredi, iş veya asset değiştirilmez. Avatar görünümü ve tek parça detayı aynı yerel renderer'ları kullanır; açık/koyu zemin yalnız bileşen state'idir. Pencere kapanınca veya parça değişince inceleme kontrolleri sıfırlanır. Seçimi uygulama mevcut “Üzerimde dene” işlemiyle yapılır.

`PreparationFeedback`, hazır avatar/parça için kişisel uygun/sorun kaydı tutar. API tarihi ve varsa READY iş kimliğini atar; son not öncekinin yerini alır. Değerlendirme sağlayıcı çağırmaz, katman veya kredi değiştirmez. Dolap filtreleri arama, kategori ve favoriyle bu notları birlikte süzer; hazırlama hatalarını değerlendirme olarak saymaz.

`OriginalPhotoReview`, hazır sonuç incelemesinde ayrı ve açık istekle kaynak fotoğrafı gösterir. `readOriginalPhoto`, güncel kullanıcı/nesne/originalImage yolunu doğrular; indirme sonrasında oturum ve kaynak tekrar denetlenir. Store'a hiçbir alan yazılmaz. `requestPhotoPreview` yalnız özel asset yoluna JWT başlığıyla istek atar; ortak refresh'i bir kez kullanabilir. Web standart fetch, native `expo/fetch` kullanır. Stream toplamı Content-Length eksik/yanlış olsa da 2 MiB ile sınırlıdır; 20 saniyelik süre fetch/refresh/body boyunca sürer. JPEG türü ve başlangıç/bitiş imzası kontrol edilir. Kalıcı dosya/asset cache'ine girmez; ekran kapanınca geciken sonuç atılır.

Sunucudaki `photo-preview.ts` JWT/sahiplik denetiminden sonra raster içeriği en fazla 25 MP ile decode eder, metadata'yı kaldırır, yönü düzeltir ve beyaz zeminli JPEG üretir. Üst sınır 1280 × 1280 ve 2 MiB'dır; küçük görüntü büyütülmez. Geçici önizleme depoya yazılmaz. `demo/seed`, dış sağlayıcı modunda transaction başlamadan reddedilir; hazır avatar değiştirme kuralı korunur.

## Yerel deneme hazırlığı

`environment.ts`, servis veya worker başlatmadan ayarları okur. `preflight.ts` aynı yükleyiciyle API ayarlarını, Expo geliştirme ortamını ve yalnız loopback `/health` + `/capabilities` GET yanıtlarını denetler. İstekler 2 saniye/8 KiB ile sınırlıdır; yönlendirme izlenmez, ham ayar veya yanıt yazdırılmaz. Çalışan API için CORS da sınanır. Model erişimi, harici altyapı bağlantısı ve gerçek fotoğraf kalitesi bu kontrolde doğrulanmaz. Komut ve sınırlar [PREFLIGHT.md](PREFLIGHT.md) içinde.

## Paketler ve sorumluluklar

| Konum                               | Sorumluluk                                                           |
| ----------------------------------- | -------------------------------------------------------------------- |
| `packages/shared/src`               | Ortak modeller, demo SVG'ler, saf kombin/öneri/analitik mantığı      |
| `apps/mobile/app`                   | Fitting Room, dolap, kayıtlar, planner ve profil rotaları            |
| `apps/mobile/src/components`        | SVG/raster renderer ve kullanıcı akışları                            |
| `apps/mobile/src/state`             | Zustand işlemleri, kalıcılık, hazırlama durumu ve API sync           |
| `apps/mobile/src/services`          | HTTP/refresh, token, asset doğrulama ve platforma göre yerelleştirme |
| `apps/api/src/controllers.ts`       | HTTP controller sınırı                                               |
| `apps/api/src/domain.ts`            | Sahiplik, fotoğraf onayı, CRUD ve ortak outfit akışları              |
| `apps/api/src/jobs.ts`              | Kalıcı işler, provider bağlama, lease, retry, refund ve worker       |
| `apps/api/src/openai-provider.ts`   | Deneysel, tek avatar/tek kıyafet hazırlama adaptörü                  |
| `apps/api/src/asset-quality.ts`     | Raster boyut, alpha, görünür alan ve kategori sınırı kontrolleri     |
| `apps/api/src/storage.ts`           | Görsel doğrulama, metadata temizleme, özel yerel/S3 depolama         |
| `apps/api/src/prisma-repository.ts` | Transaction içinde fark hesaplama ve değişen satırları yazma         |
| `apps/api/prisma`                   | PostgreSQL modelleri ve SQL migration                                |

## Fotoğraf ve hazırlama akışı

Yüklenen PNG/JPEG/WebP, yalnız MIME etiketine bakılmadan decode edilir. Girdi en fazla 6 MB'dır; piksel/çözünürlük sınırı ve animasyon reddi uygulanır. Görsel PNG'ye normalize edilir ve metadata temizlenir. Toplu yükleme en fazla 30 parça kabul eder. Avatar/kategori bağlamıyla içerik hash'i, aynı dolap fotoğrafının tekrarlı hazırlanmasını azaltır.

Avatar ve toplu yüklemede kredi rezervasyonu transaction taslağında kaynak dosya yazımından önce tamamlanır. Toplu istekte aynı fotoğraf/avatar/kategori tekrarları aynı parçaya bağlı kalır; kredi yetersizliği hiçbir yeni kaynak dosya yazmadan tüm taslağı geri alır.

Avatar, toplu yükleme, wishlist, demo seed ve hazır iş çıktıları `withAssetTransaction` üzerinden yeni dosya anahtarlarını izler. Yazım/commit hatasında repository tekrar okunur; yalnız kaydı bulunmayan yeni anahtarlar en fazla üç eş zamanlı silme isteğiyle temizlenir. Commit başarılı olup yanıtı kaybolmuşsa kayıtlı dosya korunur. Repository okunamıyorsa hiçbir dosya silinmez; silme başarısızlığı ilk hatayı örtmez ve özel yol/anahtar içermeyen uyarı bırakır. Bu, yakalanan hatalar için telafi işlemidir; süreç çökmesi, çok geç tamamlanan S3 yazımı, eski yetim dosyalar ve bucket sürüm saklama politikası için genel çöp toplama değildir. Yerel yazım aynı dizinde özel izinli geçici dosyadan atomik rename ile yayınlanır. S3 rollback silmesi için uygulama kimliğinde ilgili nesnelere `s3:DeleteObject` yetkisi gerekir; yetki otomatik değiştirilmez.

Durumlar `QUEUED → PROCESSING → READY`, hatada `FAILED` şeklindedir. Provider aşamaları ve iş durumu kalıcıdır. Başarılı iş yeniden çağrıldığında sağlayıcı tekrar çalışmaz. Başarısız işte uygulama credit'i bir kez iade edilir; açık retry yeniden ücretlendirir ve deneme sayısı sınırlıdır. Avatar 5, kıyafet 1 AI Credits kullanır; hazır kombin işlemleri 0'dır. Bunlar uygulama ekonomisidir; harici sağlayıcının faturası veya ödeme iadesi değildir.

Mobil avatar ekranı, avatar durumunu ve en yeni ilgili işi esas alır. Hazır sonuç eski bir hata yüzünden yeniden hazırlama formuna dönmez. Job aşaması senkronizasyonda korunur; ekranda tahmini yüzde yerine bilinen aşama adı gösterilir. Fotoğraf formu geçici state kullanır; kapanış, hesap/sağlayıcı veya job kimliği değişimi seçim/onayı sıfırlar. Böylece yeni job ilk yanıt anında FAILED olsa bile hata kurtarma paneli açılır. `CONSENT_REQUIRED` işinde aynı fotoğrafla doğrudan retry sunulmaz; yeni fotoğraf ve onay akışı kullanılır.

Yerel kuyruk diskteki işi API yeniden başladığında sürdürebilir. BullMQ aynı job kimliğini kullanır; repository lease kontrolü eski worker sonucunun yeni durumun üzerine yazmasını önler. Harici sağlayıcı çağrısı sırasında kesilmiş işler otomatik yeniden gönderilmez; belirsiz sonucun sağlayıcıda ikinci ücret doğurabilmesi nedeniyle açık retry gerekir.

Kıyafet seçimleri `GarmentUpload` içinde geçici taslak olarak tutulur. Dosya metadata kontrolü sunucudaki byte doğrulamasının yerine geçmez. Açık gönderimde ad/kategori/onay anlık payload'a alınır; gönderim sürerken alanlar kilitlenir. API fotoğraf dönüşümleri en fazla iki eş zamanlı çalışır ve dönüşüm sonrası oturum kimliği yeniden kontrol edilir. Aynı koruma avatar ve wishlist gönderiminde de uygulanır.

Demo tekilleştirmesi URI ve kategoriye bağlıdır; eski URI-only anahtarlar kayıtlı kategoriyle yorumlanır, kayıtlar yeniden yazılmaz. Sunucunun normalized byte + avatar + kategori tekilleştirmesi ayrıdır. Maliyet bu nedenle üst sınır olarak sunulur. Başarısız wishlist denemesi, başarısız işi tekrar kullanan try-on endpoint'i yerine açık retry yoluna yönlenir. READY parçanın taşınması mevcut kimlik/katmanı korur.

## Provider ve consent sınırı

`AI_PROVIDER=mock` varsayılandır. `AI_PROVIDER=openai`, yalnız sunucuda tanımlanan anahtar ile etkinleşir; geçersiz sağlayıcı veya eksik anahtar başlangıcı durdurur. `/capabilities`, arayüze fotoğraf/onay gereksinimi ve deneysel mod bilgisini verir.

Harici fotoğraf işleme onayı provider adı, policy sürümü ve zamanıyla kaydedilir. İş de oluşturulduğu provider'a bağlanır. Mock modunda sıraya alınan fotoğraf, config sonradan değişti diye harici servise gönderilmez. İş yürütme ve retry, provider/onay uyumunu denetler. Depodan fotoğraf okunduktan sonra ve çağrıdan hemen önce hedefin silinmediği, işin geçerli olduğu ve onayın sürdüğü tekrar kontrol edilir. Geçmiş işi yeni sağlayıcıya geçirmek için açık onaylı yeniden yükleme gerekir.

OpenAI adaptörü tek avatar veya tek kategori katmanı ister. `image-model.ts` doğrulanmış model/kaliteyi başlangıçta sabitler; model 2 varsayılanı ve açık legacy 1.5 seçimi aynı PNG/koordinat sözleşmesini kullanır. İki referans `image[]` dosyası olarak multipart gönderilir; model 2’ye legacy `input_fidelity` eklenmez. `capabilities.imagePreparation` anahtarsız model/kaliteyi yayınlar ve preflight çalışan süreçle karşılaştırır. Legacy kapanışı başlangıçta ve her istek öncesinde denetlenir; model fallback yoktur. Çıktı decode edilerek boyut/alpha/sınır denetiminden geçer; kategori dışındaki çok sönük pikseller temizlenir, belirgin taşma reddedilir. Bu kontrol geometriktir: kıyafetin aynılığı, doğru anatomi, yüz benzerliği ve gerçekçi görünüm ayrı değerlendirme gerektirir. Burada gerçek anahtar veya ücretli çağrı kullanılmadı.

Piksel denetimi sRGB, RGBA ve unsigned 8-bit olarak normalize edilir. Kategori temizliği sonrası alpha >24 alan en az 6.292 piksel (gözlükte 787) olmalıdır. Alpha ≥128 desteği en az 6.292 piksel; şeffaf camı korumak için gözlükte 197 pikseldir. Avatarın en az %30'u tam sıfır alpha içerir. Decoder hataları `AssetQualityError` olarak kullanıcıya uygun metne çevrilir. Bu eşikler iç bölgede yanlış konum/şekli tespit etmez; yeni kategori boyutları için gerçek örneklerle kalibrasyon gerekir.

## Mobil asset yaşam döngüsü

Özel asset'ler giriş/senkronizasyon sırasında JWT ile indirilir. Dosya türü, boyut ve desteklenen SVG/raster içerik kontrolünden sonra seçilebilir hale gelir. Render, swipe, shuffle ve kayıtlı kombin yükleme sırasında indirme veya provider çağrısı yapılmaz. API hesabında kayıt/plan gibi işlemler metadata isteği yapabilir; görsel üretmez.

Native raster verisi `expo-file-system` üzerinden uygulamanın Documents alanındaki `stylim-prepared-v1` dizinine yazılır. Geçici dosya tamamlandıktan sonra hedef ada taşınır. Store, büyük base64 değerleri yerine yerel dosya URI'sini ve uzak kaynağı tutar. Aynı dosyanın eş zamanlı yazımı birleştirilir; hesap değişimi/temizleme sırasında eski yazımın cache'i geri getirmesi engellenir. Yeni oturum yazımları tamamlanmamış dizin temizliğini bekler; temizliğin geçersiz kıldığı okuma veya eski hazır dosya dönüşü reddedilir. Uygulama konteyner yolu değişirse dosya adı yeni köke göre çözümlenir.

Hazır fotoğraf görünümündeki demo katalog `Frame` açılışında en fazla 3 eş zamanlı indirmeyle hazırlanır. Web render kaynakları bellekte data URI, native kaynaklar Expo Asset yerel dosya URI olur. Hazırlık bitmeden gardırop açılmaz; hata durumunda kullanıcı yeniden deneyebilir. Bu PNG verileri Zustand/AsyncStorage içine kopyalanmaz.

Eşitlemede doğrulanan mevcut yerel referanslar o snapshot için ayrı haritada tutulur; 120 kayıtlık ortak bellek cache sınırı büyük koleksiyonda gereksiz yeniden indirmeye yol açmaz. Web için kişisel asset data URI deposu devam eder; küçük SVG demo katmanları native'de de inline kalır. Eksik native dosya açık senkronizasyonda yeniden alınabilir; swipe indirme başlatmaz. Bellek önbellekleri sınırlıdır, fakat büyük koleksiyonlar için toplam disk kullanımına dayalı eviction ve fiziksel cihaz bellek performansı henüz doğrulanmadı. Dosya driver'ı ve tekrar açılış davranışları Node tabanlı testlerle kontrol edilir; bu gerçek iOS/Android dosya sistemi testi yerine geçmez.

## Repository ve harici servisler

Varsayılan `FileRepository`, atomik dosya değişimiyle tek API sürecinde çalışır. `.data` kullanıcı/veri/özel görsel içerir ve kaynak pakete dahil edilmez.

`PrismaRepository`, aynı transaction içindeki önce/sonra durumunu karşılaştırır. Yalnız değişen veya eklenen satırları upsert eder, yalnız kaldırılan kimlikleri siler; lookbook/trip/packing ilişkileri de fark üzerinden güncellenir. Değişmeyen satırlar yeniden yazılmaz. Yazıcılar PostgreSQL advisory lock ile sıraya alınır; okumalar repeatable-read snapshot kullanır.

Bu, tüm tabloyu yeniden yazma maliyetini kaldırır; tüm veri kümesini yükleme ve global yazıcı kilidi maliyetini kaldırmaz. Okuma ve yazma hâlâ tüm domain durumunu belleğe alır. Yüksek hacimli, çok kiracılı kullanım için kullanıcı/alan bazlı sorgu ve transaction tasarımı gerekir.

İzole PostgreSQL 17 ve Redis 8 üzerinde migration, eş zamanlı yazımlar, BullMQ hazırlama, asset sahipliği ve reuse testleri çalıştırıldı. Docker Compose ve GitHub CI tanımı Redis 7 kullanır. S3 adaptörü private object erişimi, timeout ve sınırlı streaming içerir; gerçek bulut bucket/IAM doğrulaması yapılmadı. Yerel S3 HTTP fixture'ının sonucu [doğrulama kaydında](VERIFICATION.md) ayrı tutulur.

İlk migration: `apps/api/prisma/migrations/202609270001_initial/migration.sql`. İkinci migration `202609280001_preserve_wear_history`, kombin silinirken giyme geçmişinin korunmasını sağlar. README'deki PostgreSQL profili komutları ikisini de uygular. API başlatıcısı ayarları çalışma klasöründen bağımsız okur: komut ortamı > kök `.env` > `apps/api/.env`. Göreli `DATA_DIR`, API klasörüne göre çözülür; mevcut `apps/api/.data` konumu korunur. Consent ve job metadata alanları mevcut JSON payload'ında saklanır; bunlara özel SQL migration gerekmez.

## Belgedeki aşamalar

| Aşama | Uygulanan sonuç                                                                                |
| ----- | ---------------------------------------------------------------------------------------------- |
| 1–2   | Monorepo, strict TypeScript, shared paket, Prisma schema, auth ve sahiplik                     |
| 3     | Avatar yönergeleri, mock avatar ve deneysel hazırlama adaptörü                                 |
| 4–5   | Dolap CRUD, toplu yükleme, kalıcı kuyruk, retry ve provider sınırı                             |
| 6     | Sabit avatar, bağımsız SVG/raster katmanlar, bölgesel swipe                                    |
| 7–8   | Kombin kaydet/aç/favori ve hazır parçalardan shuffle                                           |
| 9–10  | Lookbook ve takvim planı                                                                       |
| 11    | Wishlist, deneme ve asset reuse                                                                |
| 12    | Mock hava durumu ve kurala dayalı öneri                                                        |
| 13    | Seyahat/günlük kombin ve tekilleştirilmiş valiz                                                |
| 14–15 | Giyme kaydı, analitik, öneri arayüzleri ve feedback verisi                                     |
| 16    | Hazır asset kalıcılığı, disk cache sınırı, hata/boş durumlar, otomatik kontroller ve CI tanımı |

## Kalan doğrulamalar

- Gerçek fotoğraflarla yüz/vücut kimliği, segmentasyon, kıyafet ayrıntıları, hizalama ve katman örtüşmesi.
- Fiziksel iOS/Android cihazında fotoğraf seçme, SecureStore, dosya yaşam döngüsü, gesture/FPS ve bellek/disk profili.
- Gerçek S3 bucket/IAM, dağıtım ortamında worker kesintisi/ölçekleme, yük, yedekleme ve gözlemleme.
- Hesap kurtarma, e-posta doğrulama, hesap silme ve veri saklama politikası.
- GitHub üzerinde workflow'un ilk uzak çalıştırılması; yerel CI eşdeğerleri ayrı doğrulanmıştır.

Bağımlılık düzeltmesi sonrası audit 0'dır; sürüm/bridge ayrıntıları [DEPENDENCIES.md](DEPENDENCIES.md) içindedir. Bu kapsam, uygulamanın üretime hazır olduğu iddiası değildir.
