# İkinci aşama: hazırlama adaptörü, kalıcılık ve altyapı

Bu aşamanın amacı, mock Fitting Room'un temel kuralını koruyarak gerçek görsel hazırlama için kontrollü bir sınır kurmaktır: avatar bir kez, her parça bir kez hazırlanır; hazır kombinler yerel katmanlarla gösterilir. Adaptörün varlığı, gerçek kişisel avatar/giyim kalitesinin kanıtlandığı anlamına gelmez.

## Fotoğraf görünümünde demo

1 Ekim güncellemesi, built-in imagegen ile üretilmiş 16 statik PNG ve yerel render hizalaması ekler. Kişisel fotoğraftan avatar oluşturma özelliğinin canlı doğrulaması değildir. Ayrıntılar ve tüm üretim istemleri [REALISTIC-DEMO.md](REALISTIC-DEMO.md) içinde.

## Eklenenler

Avatar hazırlama ekranı artık mevcut duruma göre açılır: hazır sonuç önizlenir, kuyruktaki işin aşaması gösterilir, başarısız işlemde yeniden deneme veya yeni fotoğraf seçimi sunulur. Fotoğraf kadraj rehberi, dosya sınırı kontrolü ve göndermeden önce açık onay vardır. Hazır veya aktif avatar için yinelenen hazırlama isteği istemcide engellenir. Kapanış, hesap/sağlayıcı değişimi ve yeni kabul edilen iş, seçili fotoğrafı ve onayını formdan kaldırır. Bu akışın gerçek kişisel fotoğraf/OpenAI ve fiziksel cihaz kabul testi henüz yapılmadı.

| Alan              | Uygulanan davranış                                                                                            | Doğrulama sınırı                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Provider seçimi   | Mock varsayılanı; açıkça seçilen deneysel OpenAI adaptörü; eksik anahtarda başlangıç hatası                   | Gerçek OpenAI anahtarı veya ücretli istek kullanılmadı              |
| Fotoğraf onayı    | Harici işlem için açık onay; provider/policy/zaman kaydı; job'ın provider'a bağlanması                        | Hukuki/onboarding metinlerinin üretim değerlendirmesi yapılmadı     |
| Sabit katmanlar   | Mevcut avatar korunur; hazırlanan kategori sabittir; başarılı job ve wishlist geçişi asset'i yeniden kullanır | Yeni poz/vücut versiyonuna geçiş ve yeniden hizalama akışı yok      |
| Raster denetimi   | 1024 × 1536 alpha PNG/WebP, boyut/alan/kategori sınırları, thumbnail                                          | Yüz benzerliği, gerçek kıyafet çıkarımı ve estetik kalite ölçülmedi |
| Native cache      | Özel Documents dizininde atomik raster dosyaları, URI kalıcılığı, tekrar açılış/temizleme                     | Driver testleri var; fiziksel cihaz doğrulaması yok                 |
| Prisma            | Transaction içi fark hesaplama, yalnız değişen satırları yazma                                                | Tüm durum hâlâ okunur; global yazıcı kilidi ölçek sınırıdır         |
| PostgreSQL/BullMQ | İzole PostgreSQL 17 + Redis 8 üzerinde canlı migration ve kuyruk testleri                                     | Üretim kümesi, yük ve çoklu worker işletim testi değildir           |
| S3                | SDK adaptöründe boyut/timeout/stream sınırları ve private object erişimi                                      | Loopback fixture ile gerçek bucket doğrulaması ayrı tutulur         |
| Bağımlılıklar/CI  | Düzeltilmiş lock, audit 0, CI ve VS Code kontrol görevleri                                                    | GitHub üzerinde uzak workflow çalıştırılmadı                        |

## Bağlantı kesilmesi ve yeniden giriş

5 Ekim güncellemesi, cihazdaki hazır dolabı ağ kesintisi ve oturum bitişinde korur. Profil son başarılı eşitlemeyi gösterir; oturum bitince aynı hesapla tekrar giriş formu açılır. Geçici token yenileme hatası gereksiz çıkış oluşturmaz. Daha yeni hesap durumu eski yanıtla ezilmez; giriş sırasında demoya geçmek bekleyen kimlik doğrulamayı iptal eder. Otomatik yeniden bağlanma yalnız hesap durumunu okur; yeni hazırlama isteği veya kredi harcaması başlatmaz. Ayrıntılar [RECOVERY.md](RECOVERY.md).

## Kıyafet gözden geçirme ve hazırlama

2 Ekim güncellemesinde fotoğraf seçimi artık hazırlama isteği göndermez. Kullanıcı toplam en fazla 30 fotoğrafı inceler, ad ve kategoriyi parça bazında düzenler, fotoğrafları çıkarabilir ve maliyet üst sınırını görerek hazırlamayı başlatır. Fotoğraf/onay formu pencere kapandığında veya hesap/sağlayıcı değiştiğinde sıfırlanır. Fotoğraf okuması sırasında hesap değişirse eski veri yeni oturumdan gönderilmez; büyük seçimlerde okuma eş zamanlılığı ikiyle sınırlıdır.

Kuyruk tahmini yüzde yerine işlem aşamasını gösterir; yalnız başarısız işler kalmışsa işlem sürüyor göstergesi dönmez. Parça detayında hata, güncel retry sınırı ve yeniden hazırlama maliyeti görünür. Wishlist'e ekleme ücretsizdir; ilk hazırlama/retry 1 kredi kullanır, hazır parçayı dolaba taşıma ücretsizdir. Demo ve API taşıma/yeniden deneme kuralları uyumlu hale getirildi.

Hazır avatar ve parça için detay ekranı artık geçici sonuç incelemesi sunar. Kullanıcı parçayı mevcut kombinin diğer katmanlarıyla birlikte görebilir, yalnız o kategoriyi gizleyebilir veya parçanın detayına geçebilir. Açık/koyu zemin, kenarları incelemeye yardımcı olur. Pencereyi kapatmak mevcut seçimi değiştirmez; yalnız “Üzerimde dene” seçimi uygular. İnceleme yerel hazır görselleri kullanır, kaynak fotoğraf indirmez ve yeni hazırlama/kredi işlemi başlatmaz.

3 Ekim güncellemesi, bu yerel sonucun yanında isteğe bağlı kaynak fotoğraf karşılaştırması ekler. API hesabındaki hazır avatar/parçada “Yüklediğim fotoğrafı göster” düğmesi kimliği doğrulanmış özel önizlemeyi alır; pencereyi açmak tek başına indirme başlatmaz. Sunucu metadata'sız, en fazla 1280 piksel/2 MiB JPEG üretir. Fotoğraf yalnız açık incelemenin belleğinde tutulur; gizle/kapat veya hesap/kaynak değişiminde temizlenir. Bu işlem model çağırmaz, iş açmaz ve kredi tüketmez.

Gerçek AI modu açıkken boş hesaba demo koleksiyonu eklemek engellendi. Aksi halde sabit READY demo avatarı kişisel avatar hazırlama yolunu kapatıyordu. Önceden örnek verili hesaplar korunur; canlı deneme yeni ve boş hesapla yapılır. Adımlar ve kabul koşulları [FIRST-PHOTO-TRIAL.md](FIRST-PHOTO-TRIAL.md) içinde. Canlı kişisel fotoğraf sonucu henüz üretilmedi.

## Harici hazırlama nasıl etkinleşir?

Varsayılan `.env.example` mock modunu açar. Deneysel modu kullanacak geliştirici, sunucudaki `.env` içinde `AI_PROVIDER=openai` ve kendi `OPENAI_API_KEY` değerini tanımlar. Model ve kalite `OPENAI_IMAGE_MODEL` / `OPENAI_IMAGE_QUALITY` alanlarından okunur. Bu değerler projedeki adaptör yapılandırmasıdır; model erişimi ve sağlayıcı hesabının çalışması bu teslimde denenmedi. Anahtar `EXPO_PUBLIC_*` değişkenlerine veya mobil kaynak koduna konulmaz.

Sunucu `/capabilities` ile fotoğraf, onay ve deneysel mod gereksinimini bildirir. Avatar/kıyafet/wishlist yükleme akışları gerekli fotoğraf ve onay olmadan iş oluşturmaz veya credit düşmez. Gerçek sağlayıcı modunda örnek fotoğrafsız hazırlama kabul edilmez.

Onay, sıraya alınmış eski fotoğraflara geriye dönük uygulanmaz. Örneğin mock modunda yüklenen bir fotoğraf, sunucu sonradan OpenAI'ye geçtiğinde otomatik gönderilmez. Provider/onay uyuşmazlığındaki job durur; kullanıcı fotoğrafı geçerli onayla yeniden yükler. Kaynak okunurken parça silinirse veya iş değiştirilirse, dış çağrıdan önce durum yeniden denetlenir. Lease kontrolü, geç gelen eski worker sonucunu da reddeder.

4 Ekim güncellemesi, VS Code ve `npm run preflight` ile ücretsiz yerel hazırlık kontrolü ekler. Açıkça seçilen eski gpt-image-1.5 modelinin duyurulmuş kapanış tarihi ve model geçiş gereksinimi de raporlanır. Ayrıntılar [PREFLIGHT.md](PREFLIGHT.md) içinde.

## Model uyumluluğu (4 Ekim)

OpenAI hazırlamasında belirtilmeyen model artık `gpt-image-2` olur; genel mock varsayılanı korunur. Mevcut özel ortam ayarları değiştirilmez. Açık `gpt-image-1.5` seçimi, kapanış tarihi öncesinde eski fidelity parametresini korur; model 2 için bu alan gönderilmez. `image-model.ts` seçim/kalite/yaşam döngüsü kurallarını provider ve hazırlık kontrolü arasında paylaşır. Bilinmeyen değerler gizlenmiş hata ile reddedilir.

İstek sıralı iki PNG `image[]` dosyası, prompt ve sabit ayar alanları içeren multipart body kullanır. Dosya adları uygulamanın sabit adlarıdır; kişisel dosya adları gönderilmez. Content-Type elle ayarlanmaz, HTTP yönlendirmeleri izlenmez. Her model aynı canonical alanı ve mevcut yapısal çıktı denetimini kullanır. Otomatik model fallback veya yeni ücretli retry yoktur.

`/capabilities.imagePreparation`, seçilmiş model/kaliteyi bildirir; hazırlık kontrolü bunları yapılandırmayla karşılaştırır. Böylece eski süreç yeni model ayarını kullanıyormuş gibi başarılı raporlanmaz. Bu alan anahtar veya fotoğraf içermez. Gerçek model karşılaştırması yapılmadı; şeffaf çıktı desteğinin önizleme sınırı ve model geçiş adımları [PREFLIGHT.md](PREFLIGHT.md) içinde.

## Görsel ve ücret sınırları

Avatar hazırlama isteği canonical poz rehberi ile kişinin fotoğrafını; kıyafet isteği ise mevcut sabit avatar ile tek kıyafet fotoğrafını referans alır. Adaptör bütün kombin oluşturan bir işlem sunmaz. Yanıt boyutu sınırlıdır ve görsel decode edilerek doğrulanır. Kategori alanının belirgin dışına taşan katman reddedilir; çok düşük alpha değerli dış pikseller temizlenir.

2 Ekim kalite güncellemesi, sRGB/RGBA/8-bit normalizasyonu sonrası kategori dışı pikseller temizlendikten kalan alanı denetler. Yeterli opak desteği olmayan çok silik çıktılar reddedilir; şeffaf camlı gözlükte görünür çerçeveye daha düşük eşik uygulanır. Avatar arka planının en az %30'u tam şeffaf olmalıdır; tüm tuvale yayılmış düşük opaklıklı pus kabul edilmez. Bozuk veya kesilmiş çıktı, ham decoder ayrıntıları yerine anlaşılır hazırlama hatası verir.

Bu kurallar, örneğin bir üst katmanının yüz bölgesini değiştirmesini engellemeye yardımcı olur. Ancak kategori alanı içinde kalan yanlış şekil, kumaş, ten parçası veya anatomi hatası geometrik kontrolü geçebilir. Örneğin kategori içinde yanlış konumlanmış 80 × 80 opak bir üst parça alan eşiğini geçebilir; kalibre edilmemiş kategori boyut/şekil eşikleri eklenmedi. Test görselleri kontrollü dikdörtgenler/vektörlerden üretilmiştir. Gerçek kullanıcı fotoğrafları için semantik ve görsel kabul değerlendirmesi yapılmadan sonuç kalitesi hakkında iddia edilemez.

Zaman aşımı veya proses kesintisinde ücretli çağrının sonucu belirsiz kalabilir. Adaptör otomatik tekrar göndermez. İş başarısız/yarıda kesilmiş olarak işaretlenir ve uygulama credit'i iade edilir; açık retry yeni sağlayıcı ücreti doğurabilir. Uygulama içindeki AI Credits ile sağlayıcının faturası ayrı şeylerdir. Sunucu sağlayıcısı üzerinden ücretli çağrı veya gerçek API anahtarı kullanılmadı.

## Asset ve önbellek

Hazır avatarı değiştiren bir swipe işlemi yoktur. İşlenen parçanın kategori geometrisi sonradan metadata düzenlemesiyle değiştirilemez. Başka kategori/poz için yeni hazırlama gerekir. Wishlist'ten dolaba taşıma ve aynı başarılı job'ı tekrar çağırma mevcut asset'i korur.

API asset'leri token ve sahiplik kontrolüyle indirilir. Mobil istemci, hazır katmanı render öncesinde yerelleştirir. Native raster dosyaları uygulamanın Documents alanındaki `stylim-prepared-v1` dizininde saklanır; atomik yayın, eş zamanlı yazım tekilleştirme, hesap değişiminde temizleme ve uygulama konteyneri değişince yol düzeltme bulunur. SVG'ler küçük inline değerler olarak kalır. Web yolu data URI kullanır.

Dosya kaybolduğunda açık sync onu tekrar indirebilir; swipe bunu yapmaz. Bellek cache'inin sınırlı olması tüm koleksiyonun disk/bellek maliyetinin ölçüldüğü anlamına gelmez. Gerçek cihazlarda düşük depolama, uygulama güncellemesi, yedekleme/geri yükleme ve büyük dolap testleri bekler.

## Veritabanı ve kuyruk

Prisma değişen kayıtları upsert eder, kaldırılanları anahtar bazında siler; değişmeyen kayıtların PostgreSQL satır sürümü korunur. İlişki tabloları da fark üzerinden güncellenir. Buna karşılık domain işlemlerinin tüm durumu yüklemesi ve tüm yazıcıların aynı advisory lock'ta sıraya girmesi devam eder.

Canlı altyapı suite'i rastgele bir PostgreSQL schema'sı ve queue adı kullanır. Migration'ı uygular, eş zamanlı yazımların tutarlılığını ve BullMQ işinin kalıcılık/asset reuse/sahiplik davranışını sınar, kendi schema'sını sonunda kaldırır. Yerel doğrulama PostgreSQL 17 + Redis 8 ile yapıldı. Repodaki Docker/CI profili Redis 7 kullanır; bunların aynı ortamda uzaktan çalıştırıldığı iddia edilmez.

Mevcut ilk SQL migration korunur. `202609280001_preserve_wear_history` migration'ı, kombin silinirken giyme geçmişini korumak için WearLog → Outfit foreign key'ini kaldırır; kullanıcı sahipliği ilişkisi sürer. Provider/onay/lease ve `supersededBy` gibi ek metadata, mevcut JSON veri alanları içinde saklanır; bu alanlar için ayrı migration gerekmez.

Yeniden yükleme eski başarısız işi yeni işe kalıcı olarak bağlar. Yeni iş de başarısız olsa bile eski iş üzerinden yeniden kredi düşülemez; yalnız güncel iş yeniden denenir. Kullanıcı ekranı güncel işleri gösterir; geçmiş işler ve kredi hareketleri repository'de korunur. Toplu fotoğraflar en fazla iki eş zamanlı decoder ile doğrulanır; son fotoğraf hatalıysa önceki fotoğraflar için kısmi kayıt veya kredi düşümü yapılmaz.

## S3 ve CI

9 Ekim: yakalanan dosya/transaction hatalarında yeni ve veritabanında referansı olmayan dosyalar temizlenir. S3 adaptörü sınırlandırılmış `DeleteObject` isteği kullanır; bucket kimliğinin ilgili nesneler için silme yetkisi gerekir. Başarılı commit'e ait dosyalar korunur; veri referansı doğrulanamıyorsa silme yapılmaz. Silme hatası özel veri içermeyen uyarı üretir. Süreç çökmesi ve versioned bucket'taki eski sürümler için saklama/temizleme işletimi ayrı kalır.

S3 adaptöründe key ve MIME/boyut kontrolü, sınırlı akış okuma ve timeout vardır. Üretim bucket'ı private yapılandırılmalıdır; API kullanıcı sahipliğini object okumadan önce denetler. Yerel loopback HTTP fixture'ı AWS SDK'nın istek/yanıt davranışını sınamak içindir. AWS veya uyumlu gerçek bir bulut hizmeti, IAM politikası, bucket erişim ayarı ya da faturalanan işlem doğrulaması yerine geçmez. Fixture'ın son çalıştırma sonucu [VERIFICATION.md](VERIFICATION.md) içinde ayrı belirtilir.

CI, PostgreSQL 17/Redis 7 servisleriyle test ve web/native export çalıştıracak şekilde tanımlandı. Workflow ve yerel karşılıkları kontrol edildi; GitHub üzerinde çalıştırılmadı. Yalnız derleme çıktıları artifact olarak seçilir, `.env` ve özel veri dahil edilmez.

## Geliştirme komutları

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run audit:dependencies
npm run build
npm exec --workspace @stylim/mobile -- expo export --platform ios --platform android --output-dir dist-native
```

İzole geliştirme PostgreSQL/Redis adreslerini tanımladıktan sonra:

```sh
node scripts/test-infrastructure.mjs
```

Komut, `TEST_DATABASE_URL` veya `TEST_REDIS_URL` eksikse sessiz skip yerine hata verir. Varsayılan `npm test`, bu değişkenler verilmediğinde canlı suite'i atlar. [CI.md](CI.md), [DEPENDENCIES.md](DEPENDENCIES.md) ve [VERIFICATION.md](VERIFICATION.md) kurulum, audit ve doğrulama sınırlarını ayrıntılandırır.

Adaptör sözleşmesinin resmî referansları: [OpenAI görsel parametreleri](https://developers.openai.com/api/docs/guides/image-prompting) ve [image generation rehberi](https://developers.openai.com/api/docs/guides/image-generation). Entegrasyon, aynı endpoint’e sıralı `image[]` PNG dosyalarını multipart olarak gönderir; model bazında fidelity alanı ve şeffaf çıktı seçeneklerini uygular; canlı hesap/model erişimi ayrıca doğrulanmalıdır.
