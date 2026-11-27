# Doğrulama kaydı

Kayıt güncellemesi: 21 Ekim 2026. Yerel ortam: macOS, Node.js 24.16.0, npm 11.13.0. Güncel bağımlılıklarda **46 dosyada 550 unit/HTTP/fixture testi geçti**. Typecheck, lint, shared/API/web build ve iOS/Android JavaScript/Hermes export 21 Ekim'de başarılı. Geçici PostgreSQL 17/Redis ortamındaki **3 entegrasyon testi** de 21 Ekim'de geçti; kullanıcı veritabanı kullanılmadı. Son audit (21 Ekim): **0 critical, 0 moderate, 18 high**; ayrıntılar [DEPENDENCIES.md](DEPENDENCIES.md).

## Tamamlanan yerel kontroller

22 Ekim, gerçek fotoğraf akışına erişim:

- Profilin üstüne demo içinden doğrudan hesap girişi/kayıt eklendi. Önceden çıkış yapma adımı kaldırıldı; mevcut authenticate akışı başarılı olmadan demo dolabı değiştirilmez. Başarılı girişte demo düzenlemelerinin taşınmayacağı formda belirtilir. Form kapanınca parola state'i unmount olur; fotoğraf veya hazırlama isteği gönderilmez.
- Kıyafet ekleme ekranından profile geçiş eklendi. Gerçek AI modunda fotoğraf seçilmeden düğmenin yanlışlıkla “Örnek parça ekle” demesi düzeltildi.
- Typecheck, lint ve mevcut 550 test geçti. Yeni tarayıcı görsel kontrolü, fiziksel cihaz denemesi veya canlı kıyafet üretimi yapılmadı.
- Model değiştirilmedi: [resmî edit referansı](https://developers.openai.com/api/reference/python/resources/images/methods/edit), gpt-image-2 şeffaf PNG desteğini preview olarak belgeliyor. Bu belge hesap erişimi veya gerçek görsel kalitesini doğrulamaz.


21 Ekim, demo fotoğraf yüklemesinin yanlış beklentisi:

- Demo yükleme akışı fotoğrafı işlemek yerine hazır şablon seçiyordu. Fotoğraf seçici artık yalnız dış AI hazırlaması açık gerçek hesapta gösterilir; örnek modun açıklaması fotoğrafın işlenmediğini açıkça söyler. İnceleme ekranı demo/mock modunda sonucun fotoğraftan üretilmediğini belirtir.
- Kullanıcının siyah baskılı tişörtü için canlı üretim yapılmadı; kayıtlar değiştirilmedi. Sunucu OpenAI modunda olsa bile yerel demo modunun ayrı çalıştığı belirlendi. Paylaşılan dosya adıyla varsayılan sunucu deposunda eşleşen parça bulunmadı; tarayıcı oturum modu doğrudan incelenmedi.
- Typecheck ve lint geçti. Bu değişiklik bir görsel kalite düzeltmesi veya kişisel fotoğrafta başarılı giydirme kanıtı değildir.


21 Ekim, bağımlılık yamaları:

- Expo 57.0.30, router 57.0.28, metro-runtime 57.0.17, asset 57.0.20, constants 57.0.22 ve linking 57.0.13 kuruldu. Expo uyum kontrolü geçti.
- İlk izole lock çözümlemesinin eski decoder nedeniyle getirdiği üç moderate uyarı projeye uygulanmadı. Temiz npm çözümlemesi ve gerçek `npm ci`, decoder 0.5.0 güvenlik düzeltmesini ve bridge denetimini korudu. Manifest aralıkları içindeki diğer yamalar nedeniyle tüm 550 test ve üç altyapı testi yeniden koşuldu.
- Web'in yedi rotası ve iOS/Android Hermes çıktıları üretildi. Bunlar fiziksel cihaz veya canlı kişisel fotoğraf kabulü değildir. API `/health` ve Metro `/status` HTTP 200 verdi. Yeni tarayıcı görsel kontrolü yapılmadı.
- `braces` ve `node-forge` kök duyuruları sürüyor; audit 18 high ile temiz değil. Kaynak paketine kullanıcı verileri veya özel anahtarlar eklenmedi.


17 Ekim, yerel yedek ve kurtarma:

- File/local/local kurulumu için ayrı CLI eklendi. Hesap kayıtları ve kayıtlı görseller SHA-256, boyut, dosya listesi ve sahiplik kontrolleriyle yeni özel klasöre yazılır. Mevcut hedef değiştirilmez; kaynak/proje içi hedefler reddedilir. `.env`, anahtar dosyası ve sahipsiz dosyalar kopyalanmaz.
- Geri yükleme eski refresh kayıtlarını kaldırır ve oturum sürümünü artırır. Aynı JWT sırrıyla eski access/refresh token reddi, mevcut parola ile yeni giriş ve kredi korunması gerçek AuthService/FileRepository üzerinde doğrulandı. Sağlayıcı çağrısı yapılmadı.
- 24 yeni geçici veri testi ve toplam 550 test geçti; typecheck, lint ve API derlemesi başarılı. Mobil kod değişmedi; önceki web/native çıktılarının doğrulaması korunuyor. Yeni tarayıcı veya fiziksel cihaz testi yapılmadı.
- Kullanıcının verileriyle yedek/kurtarma çalıştırılmadı. API kapalı olmalıdır; araç canlı yedek kilidi sağlamaz. Yedek şifreli veya imzalı değildir. PostgreSQL/S3/BullMQ kurtarması kapsam dışıdır. Kullanım ve sınırlar [BACKUP-RESTORE.md](BACKUP-RESTORE.md).


17 Ekim, hazırlama yeniden denemeleri:

- Yavaş bağlantıda aynı başarısız işe art arda yeniden deneme iki POST oluşturabiliyordu; doğrudan iş ve wishlist akışlarında hata testle yeniden üretildi. İstemci artık devam eden yeniden denemeyi oturum ve gerçek iş kimliğiyle kilitler. İş kimliği yerine parça kimliği kullanılması da kilidi aşmaz. `finally` temizliği bağlantı hatasından sonra açık yeniden denemeye izin verir. Wishlist içinden tek normal yeniden deneme çalışmaya devam eder.
- Dört istemci testi ve bir sunucu testi eklendi. Sunucu fixture'ında ilk hata sonrası tekrarlı çalıştırma ikinci iade oluşturmadı; eşzamanlı iki yeniden deneme tek kredi ayırdı; ikinci deneme de başarısız olduğunda bakiye 100'e döndü. Aynı iş için toplam iki sağlayıcı fixture çağrısı, bir RETRY ve iki REFUND kaydı oluştu. Gerçek sağlayıcı veya kullanıcının kredileri kullanılmadı.
- Toplam 526 test, typecheck ve lint geçti. Sunucudaki kredi uygulaması değiştirilmedi; mevcut transaction/iade davranışı sınandı. Bu tur fiziksel telefon veya tarayıcı görsel kontrolü yapılmadı.

17 Ekim, kabul edilmiş kayıt ve eşitleme:

- Başarılı değişiklik yanıtından sonraki dolap eşitlemesi başarısız olursa kayıt yeniden gönderilmez. Kalıcı `needsSync` işareti yeni değişiklikleri eşitleme tamamlanana kadar durdurur. Bağlantı kartı kabul edilen kayıt ile indirilemeyen güncel durumu ayırır; yeniden giriş gerekiyorsa bunu gösterir. Hazır katmanlarla yerel kombin değişimi devam eder.
- Değişiklikten önce başlayan eski bir snapshot güncel durumu veya bu işareti geri alamaz. İşaret yalnız ilgili hesapta kalır; yeni hesap/demo alanına taşınmaz. Sunucuya ulaşmış işlemi geri alma veya otomatik yeniden gönderme yoktur.
- Yedi test: kabul sonrası bağlantı kaybı, yinelenen kayıt engeli ve tekrar eşitleme, eski snapshot, kabul sonrası 401, 400 ile reddedilen istek, başarı yanıtı alınmayan ağ hatası, çevrimdışı yeniden açılış ve geciken yanıt sırasında hesap değişimi. Bazı testler birden fazla davranışı denetler. Testlerde yalnız sentetik hesaplar kullanıldı; gerçek sağlayıcı çağrısı yapılmadı.
- Başarı yanıtının kendisi kaybolursa kabul durumu bu değişiklikle kesinleştirilmez. Bu durumda mevcut hata korunur; “kaydedildi” iddiası verilmez. Fiziksel cihaz ve tarayıcı görsel kontrolü bu tur yapılmadı.

14 Ekim, bağımlılık kurulumu:

- Expo 57.0.28, router 57.0.26 ve sharing 57.0.23 yamaları uygulandı. Workspace kurulumunun geri getirdiği eski decoder, temiz lock çözümlemesi ve `npm ci` ile giderildi. Kurulum script'i eski iç içe decoder sürümünü de açık hata ile reddeder; üç yeni fixture testi geçti. Gerçek kurulu query-string Türkçe metin ve tekrarlı parametreleri doğru ayrıştırdı. Ayrıntılar [DEPENDENCIES.md](DEPENDENCIES.md).
- Güncel ağaçta Expo uyumu, typecheck/lint, 514 test, üç canlı PostgreSQL/Redis testi ve web/native export geçti. Geçici servisler kendi veri dizinleriyle çalıştırıldı ve test sonunda kaldırıldı. Audit 0 critical/0 moderate/18 high; iki kök duyuru için registry'de yeni düzeltme sürümü bulunmadı.
- `xcrun simctl` bu Mac'te bulunamadı; simülatör veya fiziksel cihaz doğrulaması yapılmış sayılmaz. Yeni native çıktı yine yalnız JavaScript/Hermes paketidir.

14 Ekim, fotoğraf yükleme ve oturum sınırı:

- Avatar, dolap ve wishlist fotoğrafı okunurken başka bir istek oturumun bittiğini tespit ederse yükleme gönderilmez. Yeniden giriş uyarısı korunur. Önceden korunan hesap/oturum kimliği kontrolüne oturum geçerliliği de eklendi.
- Dolap yüklemesi açık bir başarı sonucu döndürür. İptal, okuma hatası veya hesap değişiminde yükleme penceresi başarı bildirimi üretmez. Wishlist yanıtındaki eski hesaba ait parça kimliği de çağırana verilmez. Önceden sunucuya ulaşmış bir işlemi geri alma iddiası yoktur; koruma gecikmiş sonucun yeni oturuma uygulanmasını önler.
- Dolap/wishlist store eylemleri hızlı tekrarlı gönderimi kilitler. Fotoğraf seçici aynı anda iki kez açılamaz; kapatılan pencerenin geciken seçim/gönderim sonucu kullanılmaz.
- Dokuz yeni test dahil 511 test geçti. İlk beş regresyon kontrolü düzeltme öncesinde başarısızdı; düzeltme sonrası tamamı geçti. Fixture hesaplar ve kontrollü gecikmeler kullanıldı; gerçek fotoğraf/sağlayıcı/ücretli çağrı kullanılmadı. Fiziksel cihaz ve tarayıcı görsel kontrolü bu tur yapılmadı.

13 Ekim, fotoğraf okuma:

- Yerel dosyayı açma, blob alma ve FileReader dönüştürmesi için fotoğraf başına tek bir 20 saniyelik sınır. İptali dikkate almayan gecikmiş sonuç ilerlemez; hata sonrası bekleme durumu kalkar ve kullanıcı yeniden deneyebilir. Okuma hataları özel dosya yolunu göstermez.
- 6 MiB byte sınırı, base64 uzunluğu ve JPEG/PNG/WebP dosya imzası kontrolü. Belirtilen MIME ile dosya imzası uyuşmazsa gönderilmez; genel/boş MIME yalnız tanınan imzadan çıkarılır. Gönderilen dosya adı sabittir. Bu istemci kontrolü tam görüntü decode işlemi değildir; sunucudaki decode/piksel kontrolleri korunur.
- 21 yerel dosya/istemci testi: desteklenen yerel URI'ler, uzak HTTP ve desteklenmeyen format reddi, boyut ve bozuk okuma, fetch/blob/FileReader takılması, iptal, geç sonuç, tekrar deneme, avatar ve toplu yükleme hatasında sıfır hazırlama isteği/kredi değişimi. Toplu yükleme en fazla iki dosyayı eşzamanlı okur; bir dosya takılırsa sonraki grup okunmaz ve kısmi gönderim yapılmaz.
- Ek regresyon testi düzeltme öncesinde hızlı çift tıklamayla iki avatar okumasını yeniden üretti. Store kilidi sonrası tek okuma/tek POST ile geçti. Avatar fotoğraf seçicisinde eşzamanlı açılış ve kapanan pencereye gelen sonuç da engellendi.
- Tüm 502 test, typecheck/lint, web ve native export geçti. API/Metro sağlık uçları yanıt verdi. Bu tur tarayıcı görsel kontrolü, fiziksel cihaz veya gerçek OpenAI çağrısı yapılmadı; kişisel veriler testlerde kullanılmadı. Süre sınırı kullanıcı bekleyişini bitirir; işletim sisteminin iptali dikkate almayan dosya işlemini kesin olarak durdurduğunu garanti etmez.

13 Ekim: Yavaş bağlantıda peş peşe “Kaydet” veya “Bugün giydim” işleminin ikinci kombin oluşturması engellendi. Bekleyen kaydetme sonrasında hesap değişirse eski kombin kimliği/başarı mesajı yeni hesaba verilmez. Dört yeni store testi dahil tam test seti geçti; kullanıcının kayıtları testlerde değiştirilmedi. İlk belgedeki kapsamla karşılaştırılan yaklaşık durum [PROGRESS.md](PROGRESS.md) dosyasında.

10 Ekim ek kapsam:

- Dışa aktarma için 20 test: sahiplik, iç içe alan izin listeleri, soft-delete geçmişi, veri/görsel deposunu değiştirmeme, demo/hesap ayrımı, geciken oturum/pencere değişimi, paylaşım destek/hata/temizleme yolları ve büyük dosya sınırı. Yalıtılmış mock hesapta gerçek tarayıcı indirmesi açıldı; 9.888 baytlık JSON 15 parça/100 kredi içerdi, görsel ve oturum alanı içermedi. 390 × 844 görünümde pencere ve indirme sonucu incelendi. Native paylaşım fiziksel cihazda denenmedi. [DATA-EXPORT.md](DATA-EXPORT.md).
- Takvim için 10 test: UTC'nin iki yönünde gece yarısı, yıl/ay geçişi, 45 dakikalık offset, cihazın yerel gün varsayılanı, eski kayıtlar, eş zamanlı günlük tekilleştirme, geçersiz offset ve gelecekteki kayıt reddi. Yeni `wornOn` alanının PostgreSQL JSON'unda korunması canlı entegrasyon testinde doğrulandı. Migration gerekmedi.
- `shell-quote` 1.12.0 ve `source-map-js` 1.2.2 ile ilgili uyarılar giderildi. Expo 57'nin önerdiği yamalar uygulandı; uyum kontrolü geçti. `braces` ve `node-forge` duyuruları açık; 18 high uyarı bastırılmadı. [DEPENDENCIES.md](DEPENDENCIES.md).
- Ana uygulama yeniden açıldığında mevcut demo 16 parça, 2 kombin ve 99 krediyle korundu. API/Metro birlikte başlatıldı; ücretli iş beklemediği salt okunur sayımla kontrol edildi. Online/offline preflight geçti; gerçek sağlayıcı çağrısı yapılmadı.

| Kontrol                                                       | Kayıtlı sonuç                                                                                  |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Temiz lock çözümlemesi + `npm ci`                             | 14 Ekim'de geçti; decoder sürüm kapısı/bridge, Prisma client ve shared build hazırlandı |
| `npm run audit:dependencies`                                  | 0 critical, 18 high; iki kök duyuru için henüz düzeltme yok, CI audit kapısı başarısız         |
| `npm exec --workspace @stylim/mobile -- expo install --check` | Paket uyumu kontrolü geçti                                                                     |
| `npm run typecheck`                                           | API, mobile ve shared başarılı                                                                 |
| `npm run lint`                                                | Başarılı                                                                                       |
| Otomatik unit/HTTP/fixture testleri                           | 526 test geçti                                                                                 |
| İzole PostgreSQL 17 + Redis 8 testleri                        | Migration, transaction farkları ve BullMQ akışı canlı servislerle geçti                        |
| `npm run build`                                               | Shared/API derlendi; Expo web statik export başarılı                                           |
| `npm run build:native`                                        | Güncel JavaScript/Hermes paketleri üretildi (iOS 5.2 MB, Android 5.5 MB)                         |
| CI tanımı/VS Code görevleri                                   | YAML/JSON parse, script lint/format ve env guard hata senaryoları yerelde geçti                |
| Tarayıcı kontrolü                                             | Mock akışlar masaüstü ve 390 × 844 görünümde incelendi                                         |

Audit sonucu denetim anına aittir. Registry/ağ hatası, temiz audit sonucu sayılmaz. Bağımlılıkların sürümleri, workspace override çözümlemesi ve decoder bridge [DEPENDENCIES.md](DEPENDENCIES.md) içindedir.

VS Code'da görülen eski `moduleResolution=node10` tanıları, API/shared için `module: Node20` ve `moduleResolution: Node16` kullanılarak giderildi. Editörde “No problems have been detected in the workspace” görüldü. Derlenmiş API ayrı geçici veri dizini ve loopback portunda çalıştırıldı; health, kayıt ve JWT ile korunan state akışı başarılıydı. Bu geçici hesap/veri dizini kontrol sonunda temizlendi.

## Yerel hazırlık kontrolü (4 Ekim)

- 10 sentetik ortam testi: komut/kök/API ayar önceliği, boş/eksik değerler, Node env ayrıştırması, process.env değiştirmeme, çalışma klasöründen bağımsızlık, göreli/mutlak veri dizini ve gizlenmiş dosya okuma hataları.
- 49 hazırlık testi: mock/eksik anahtar, sürücü/model/kalite/port/JWT/adres/CORS hataları, duyurulmuş model kapanış tarihi, Redis DB/credential biçimi, Expo geliştirme dosyası önceliği/genişletmesi ve NODE_ENV uyumu, LAN hedefini yanlış onaylamama.
- Sahte anahtar/adres/yanıt canary değerleri raporda görünmedi. Yanlış provider/capabilities ve eski CORS reddedildi. JSON/MIME, büyük gövde, sahte Content-Length, redirect, transport hatası ve body timeout senaryoları geçti. Gerçek loopback HTTP fixture'ı yalnız iki anonim GET aldı; provider veya uygulama worker'ı başlatılmadı.
- Mevcut yerel kurulumda komut API/mobil port, sürücü, web CORS ve iki çalışan endpoint kontrolünü geçti. Kişisel fotoğraf için `AI_PROVIDER=mock` eksik raporu ve beklenen çıkış kodu 1 verdi. Canlı model çağrısı veya kişisel fotoğraf gönderimi yapılmadı.
- Komutun çevrimdışı seçeneği ve derlenmiş kontrolün farklı çalışma klasöründen başlatılması da aynı mock sonucunu verdi. Tarayıcıdaki mevcut 16 parça ve 99 kredi korundu.
- İlk hazırlık kontrolü adımında varsayılan model değiştirilmemişti. Duyurulmuş kullanım sonu ve geçiş ihtiyacı [hazırlık rehberine](PREFLIGHT.md) kaydedildi; yeni modelde kalite onayı verilmedi.

## Görsel model uyumluluğu ve dosya gönderimi (4 Ekim)

- OpenAI modunun belirtilmeyen model ayarı `gpt-image-2` oldu; genel uygulama varsayılanı mock. Mevcut özel `.env` ve kullanıcı varlıkları değiştirilmedi. Açık legacy `gpt-image-1.5` seçimi kapanış tarihi öncesinde desteklenir.
- 18 model/istek testi: iki modelde avatar ve kıyafet, sıralı PNG referansları, aynı kaynak byte'ları, şeffaf canonical çıktı, model 2 için fidelity alanının yokluğu, legacy için high değeri, bilinmeyen/boş ayarlar, başlangıçta sabitlenen model/kalite, 400/401/429/500 sonrası tek istek ve fallback olmaması. Legacy kapanış sınırı başlangıçta ve uzun çalışan süreçte istek öncesinde kontrol edildi.
- Model testinin gerçek loopback HTTP fixture'ı otomatik multipart boundary'yi, iki `image[]` dosyasının ad/MIME/sırasını, ikinci görselin byte'larını ve metin alanlarını ayrıştırdı. Sentetik anahtar ve geometrik PNG'ler kullanıldı; OpenAI'ye istek gitmedi.
- Preflight suite'i 61 teste çıktı: model 2 için preview notu; legacy tarih sınırı; model/kalite/metadata uyuşmazlığında eski sunucuyu reddetme; ayar değerlerini gizleme. Public `/capabilities` model/kaliteyi bildirir; anahtar içermez.
- Mevcut raster HTTP/job/cache akışı yeni multipart istekle geçti. Avatar + parça hazırlığında iki fixture çağrısı; tekrarlanan hazır iş ve 100 swipe yeni çağrı oluşturmadı, uygulama kredisi 94 kaldı.
- Gerçek yerel preflight, çalışan mock API ve CORS kontrolünü geçti; kişisel deneme için beklenen mock eksik sonucu verdi. Tarayıcıdaki 16 parça ve 99 kredi korundu. API derlemesi, tüm workspace typecheck ve lint başarılı.
- Bu aşama gerçek iki modelin fotoğraf kalitesi, maliyeti veya süresi karşılaştırması değildir. Fiziksel cihaz, web/native export ve dış altyapı testleri bu aşamada yeniden çalıştırılmadı.

## Gerçekçi demo kontrolü (1 Ekim)

- 16 generated PNG, 1024 × 1536 alpha tuval; uygulama kaynaklarına dahil.
- Built-in imagegen ile hayali yetişkin model ve 15 ayrı ürün görseli üretildi. Sunucu sağlayıcısının canlı API denemesi yapılmadı.
- Kaynak/hedef dikdörtgenleriyle sabit demo hizalaması; görüntülerin orijinal alpha kanalı korunuyor.
- Katman provenansı 3 test: yalnız işaretli demo katalog öğeleri yeni görselleri kullanır; kişisel varlıklar değiştirilmez.
- Açılış hazırlığı 3 test: eş zamanlı istek tekilleştirme, en fazla 3 indirme, başarısız hazırlığı yeniden deneme, web data URI/native file URI ve hazır olduktan sonra yeni indirme olmaması.
- 390 × 844 tarayıcı görünümünde model, tişört, hoodie, denim, şort ve gözlük hizası incelendi; seçimlerde 99 kredi korundu.
- 15 katalog görselinin fiziksel cihazda bellek/performans ölçümü henüz yapılmadı.

## Otomatik testlerin kapsamı

### Avatar hazırlama ekranı (1 Ekim)

- Hazır avatarın önizlemesi, fotoğraf kadraj rehberi, rehberi açma/kapatma ve pencereyi kapatma masaüstü ve 390 × 844 tarayıcı görünümünde kontrol edildi. Mevcut 16 parça, 2 kayıtlı kombin ve 99 kredi korundu.
- 14 fotoğraf doğrulama testi: desteklenen çıktı MIME'ı, isteğe bağlı metadata, 6 MB, 8000 piksel kenar ve 25 megapiksel sınırları. Fotoğraftaki kişi, poz ve ışık bu kontrollerle tespit edilmez.
- 7 store testi: hazır avatarın korunması, aktif hazırlığın ikinci kez gönderilmemesi, başarısız avatar için yeni fotoğraf, ilgisiz işlerin engel olmaması ve backend aşamasının korunması.
- 10 durum sunumu testi: avatarın esas alınması, en yeni ilgili işin seçimi, işlem aşamaları, bilinmeyen aşama, deneme sınırı ve yeniden fotoğraf/onay gerektiren işte doğrudan retry gösterilmemesi.
- Yeni iş ilk senkronizasyonda zaten başarısız olsa da eski fotoğraf/onay formu sıfırlanır. Bekleyen, başarısız ve gerçek fotoğraf seçimli akışlar kod incelemesi ve saf/store testleriyle kontrol edildi; canlı OpenAI veya fiziksel fotoğraf seçiciyle uçtan uca test edilmedi.

### Kıyafet seçimi ve hazırlama (2 Ekim)

- 4 taslak testi: yeni seçimleri mevcut incelemeye ekleme, yinelenen URI, hatalı yeni seçimi kısmen eklememe, toplam 30 sınırı, düzenlenen kategori/ad ve güncel onayla payload oluşturma.
- 13 durum testi: en yeni ilgili iş, silinmiş/ilgisiz/tamamlanmış işlerin kuyruktan çıkarılması, wishlist ilk hazırlama durumu, iş aşaması, retry sınırı ve izin gereksinimi.
- 20 store testi: hesap değişirken bekleyen avatar/kıyafet/wishlist fotoğrafının yeni hesaptan gönderilmemesi, en fazla iki eş zamanlı fotoğraf okuma, başarısız wishlist işinin retry yolu, hata sonrası bekleyen deneme seçiminin temizlenmesi, demo retry kredisi/sınırı, fotoğraf+kategori tekilleştirme ve eski kayıt uyumu, yalnız READY wishlist taşıması.
- Ayrı yerel tarayıcı oturumunda iki üretilmiş demo PNG seçildi; ad/kategori düzenlendi, biri kaldırıldı. Göndermeden önce bakiye 100 kaldı; açık gönderimden sonra 99 oldu. Sırada → Hazır geçişi, önizlemeden giyinme odasına dönüş ve seçili alt parçanın adı doğrulandı.
- İstek listesine örnek gözlük eklenirken 99 kredi korundu; açık hazırlamada 98 oldu, READY sonrası dolaba taşıma ek kredi kullanmadı. Gönderilmeden kapatılan fotoğraf taslağı tekrar açılışta temizdi. Test sekmesinde console error kaydı yoktu.
- 390 × 844 görünümde fotoğraf kartı, kategori kontrolleri, maliyet özeti ve gönderim düğmesi incelendi. Asıl geliştirme oturumunun dolabı değiştirilmedi.
- Bu testler fotoğrafın gerçek kişiye doğru giydirildiğini veya fiziksel iOS/Android dosya seçicisini doğrulamaz. Ücretli harici çağrı yapılmadı.

### Hazır parça incelemesi ve piksel denetimi (2 Ekim)

- 6 geçici seçim testi: dört kategoride yalnız hedef alanın değişmesi/gizlenmesi, girdilerin korunması, eksik/hazır olmayan/kullanılamayan katmanın reddi ve hazır wishlist parçasını store/kredi/job/network değişmeden inceleme.
- 11 raster kalite testi: çok silik avatar/kıyafet, birkaç opak pikselle görünürlük kontrolünü aşma girişimi, yarı şeffaf gözlük camı ve görünür çerçeve, tam tuval arka plan pusu, yumuşak kenarların korunması, kategori temizliği sonrası alan eşiği, grayscale alpha, WebP normalizasyonu, format/boyut/bozuk ve kesilmiş görsel hataları.
- Masaüstü ve 390 × 844 tarayıcı görünümünde Siyah Oversize Tişört'ün geçici avatar görünümü, açık/koyu zemin, gizle/göster ve parça detayı incelendi. Pencere kapatılıp giyinme odasına dönüldüğünde Ekru Essential Tişört seçimi ve 99 kredi korundu.
- Bu denetimler yapısaldır; kategori içinde yanlış yerde duran küçük bir şekil hâlâ geçebilir. Gerçek kişisel fotoğrafta kimlik, doku ve beden uyumu değerlendirilmedi. Harici sağlayıcı çağrısı yapılmadı.

### Kaynak fotoğraf karşılaştırması (3 Ekim)

- 9 sunucu testi: JWT/sahiplik kontrolünden önce disk okuması olmaması; metadata/yön düzeltme, 1280 piksel ve 2 MiB sınırı, küçük fotoğrafı büyütmeme; PNG/JPEG/WebP desteği, bozuk/yanlış etiketli/SVG/animasyon/>25 MP reddi. Tekrarlı GET yeni kayıt/dosya/iş/kredi oluşturmaz. Harici modda demo seed transaction öncesi reddedilir.
- 27 istemci/store testi: özel yol allowlist'i, token'ın yalnız başlıkta olması, cache/disk yazmama, tek ortak refresh ve tek retry, eksik/yanlış Content-Length altında stream sınırı, tam üst sınır, stream olmayan transport reddi, tür/imza ve body zaman aşımı. Fotoğraf okuması sırasında oturum/nesne/sahip/kaynak yolu değişimleri eski sonucu reddeder; aynı hesaba yeniden giriş de eski isteği canlandırmaz.
- Ayrı geçici API/veri dizini ve tarayıcı oturumunda üretilmiş demo PNG kaynakları kullanıldı; sağlayıcı mock'tu. Avatar ve parça kaynakları yalnız düğmeye tıklayınca açıldı. Gizleme ve kaynak açıkken pencereyi kapatıp yeniden açma kontrol edildi; fotoğraf kapalı başladı. Masaüstü ve 390 × 844 görünüm incelendi; console error yoktu.
- İki başarılı önizleme GET'i ve CORS ön kontrollerinde bakiye 94, tamamlanan iş sayısı 2 ve mock hazırlama çağrısı sayısı 2 kaldı. Karşılaştırma yeni hazırlama çağrısı üretmedi. Asıl geliştirme dolabı kullanılmadı. Gerçek OpenAI çağrısı, kullanıcı fotoğrafı ve fiziksel cihaz testi yapılmadı.

### Bağlantı ve oturum kurtarma (5 Ekim)

- API istemcisi geçici ağ, zaman aşımı, 429 ve 5xx refresh hatalarında refresh token'ı korur; kesin refresh 401/403 yanıtı yeniden giriş gereksinimine dönüşür. JSON yanıtının tamamı tek 15 saniyelik zaman sınırıyla okunur; mutasyonlar otomatik tekrar gönderilmez.
- Mobil store, bağlantı kesilince önceden hazırlanmış dolabı ve son başarılı eşitleme zamanını korur. Aynı hesapla yeniden giriş ilk eşitleme başarısız olsa da yerel katmanları korur; farklı hesapta önceki dolap taşınmaz. Açık çıkış yerel durumu temizler.
- Eşitleme istekleri birleştirilir; uygulamaya dönüşte ve sınırlı aralıklarla yalnız hesap durumu okunur. Eski snapshot, gecikmiş hata veya kaynak fotoğraf incelemesinden gelen oturum hatası yeni durumu ezemez. Giriş/demoya geçiş yarışları ayrı oturum ve kurtarma testleriyle doğrulandı.
- Üst bant ve Profilim ekranında Türkçe bağlantı durumu, yeniden deneme, son eşitleme ve e-postası sabit yeniden giriş formu bulunur. Şifre store'a veya kalıcı depoya yazılmaz.
- Ayrıntılı davranış [RECOVERY.md](RECOVERY.md) içindedir. Yerel tarayıcı için ayrı geçici mock hesap fikstürü kullanıldı; mevcut demo verisine dokunulmadı.

### Kurtarma ekranı ve paketleme denetimi (6 Ekim)

- Ayrı mock API (4012) ve web önizlemesinde (8183) 503 bağlantı hatası, kesin oturum bitişi, sayfa yenileme, yanlış şifre ve başarılı yeniden giriş denendi. Hazır üst parça bağlantı hatası sürerken değiştirilebildi; sayfa yenilendiğinde seçim korundu. E-posta salt okunurdu; form kapanıp yeniden açılınca şifre alanı boş ve giriş düğmesi devre dışıydı.
- Masaüstü ve 390 × 844 görünüm incelendi. Yanlış şifre hatası Türkçe gösterildi; başarılı giriş formu ve bağlantı uyarısını kapattı, profilde son başarılı eşitleme yenilendi. Test hesabı 15 parça ve 100 kredide kaldı; mutasyon, yeni hazırlama işi ve sağlayıcı çağrısı sayıları sıfırdı. Fiziksel cihaz veya gerçek AI testi yapılmadı.
- Geçici 503 hatası kaldırıldıktan sonra “Yeniden dene” aynı oturumla çalıştı; şifre formu açılmadı, Ekru Essential Tişört seçimi korundu. Tarayıcı console error kaydı yoktu. Son fikstür özeti: 11 state GET, 7 giriş (kurulum kontrolleri dahil), 2 refresh; 0 mutasyon, 0 sağlayıcı çağrısı, 0 iş ve değişmeyen 100 kredi.
- Eski export'un 4012 yerine önceki 4011 test adresini taşıdığı bulundu. Metro cacheVersion'a yalnız public API adresinden türetilen hash eklendi. Ardışık iki export, elle cache temizlemeden sırasıyla 4021 ve 4022 adresini içerdi; güncel kurtarma export'u 4012 ile üretildi. Bu kontroller paket dosyasındaki gerçek ApiClient adresini okudu.
- Normal web export'una dönüşte paket içindeki adres `http://localhost:4000` olarak doğrulandı. Aynı son kaynakla shared/API/web derlemesi ve iOS/Android Hermes export'u geçti; mobil paketler 5,1/5,4 MB idi. Bunlar fiziksel cihaz veya imzalı IPA/APK kontrolü değildir.
- Kaynak paketleme için 6 sentetik test: her seviyede özel/üretilen yol dışlama, sembolik bağlantılar, tam giriş listesi ve dosya baytlarının korunması, aynı kaynakla aynı ZIP, ZIP ortam seçeneklerinin etkisiz kalması ve hata halinde önceki arşivin korunması. Giriş hatalarına eklenen 2 test, reddedilen giriş/kayıt sonrasında mevcut token'ların değiştirilmediğini ve otomatik tekrar gönderim yapılmadığını denetler.

### Diğer alanlar

- Shared: kategori döngüsü, doğru katman sırası, sabit demo koleksiyonu, eksik/silinmiş seçim temizleme, shuffle, packing tekilleştirme, analitik ve öneriler.
- Mobil store/HTTP: yerel swipe sırasında network/credit olmaması, kalıcı iş durumu, wishlist reuse, kayıt/plan/valiz, silinen referanslar, kullanım kaydı ve eş zamanlı token refresh. Geciken sync, giriş veya token refresh yanıtı çıkıştan sonra eski oturumu geri getirmez; eski hesabın hatası yeni hesabı silmez.
- Asset doğrulama: güvenilir SVG/raster ayrımı, desteklenen MIME ve boyut sınırları, güvenli yerel URI ve eksik görsel davranışı.
- Native dosya cache'i: fake dosya driver'ıyla atomik yazım, tekrar kullanım, store yeniden açılışı, eksik dosyanın açık sync'te onarılması ve oturum/temizleme sınırları. Bunlar fiziksel cihaz testi değildir.
- API: kayıt/giriş/hash, refresh replay reddi, hesaplar arası kaynak/asset erişimi, toplu yükleme, idempotans, credit iadesi ve retry, wishlist reuse ve mobil client ile HTTP akışı.
- Deneysel provider: gerçek servise çıkmayan fake fetch ile canonical referans + tek parça sözleşmesi, eksik fotoğraf/onay reddi, alpha/boyut/kategori sınırı kontrolü, özel PNG saklama ve offline render.
- İş yarışları: provider değişimi, eski onay, işlenirken silme/kategori değişimi, explicit re-upload, superseded işin retry reddi ve güncel başarısız işin retry'ı. Varsayılan kategori ve açık TOP aynı fotoğraf için ikinci ücret üretmez.
- Canlı altyapı: PostgreSQL migration, eş zamanlı yazma tutarlılığı, değişmeyen satırın korunması, BullMQ worker, özel asset erişimi, asset reuse ve silinen kombinin giyme geçmişinin korunması.

Provider testleri sahte anahtarlar ve yerel olarak üretilen geometrik görseller kullanır. “Gerçek provider sözleşmesi” test adı, OpenAI hizmetine canlı istek yapıldığı anlamına gelmez. Ücretli çağrı ve gerçek API anahtarı kullanılmadı; yüz benzerliği veya gerçek giyim kalitesi ölçülmedi.

## S3 doğrulama durumu

Gerçek AWS SDK S3Client ve loopback HTTP fixture ile **10 test geçti**. Fixture, sahte test kimlik bilgileriyle AWS SigV4 HMAC imzasını yeniden hesaplayıp doğrular. PUT/GET byte ve MIME korunması, public ACL gönderilmemesi, sahiplik kontrolü, bozuk key/MIME, boyut sınırları, chunked yanıt, gövde akışı zaman aşımı ve NoSuchKey davranışı kapsanır. 9 Ekim'de belirli nesnenin imzalı DELETE ile silinmesi, eksik nesne silmenin idempotent olması ve geçersiz anahtarda hiç istek gönderilmemesi eklendi. Timeout testi, SDK ilk isteğinin gecikmesini ölçüme katmamak için bağlantıyı önce ısıtır ve header/ilk chunk'ın geldiğini doğrular.

## Şifre değiştirme ve dosya kurtarma (9 Ekim)

- 7 ek oturum testi: logout sonrası anında access iptali, başka girişin korunması, normal refresh ile access devamlılığı, eski refresh tekrarında ailenin iptali, idempotent logout, geçmiş/bozuk bitiş tarihi, yanlış kullanıcı/ailenin reddi ve gerçek HTTP üzerinde eski istemci oturumunun tek refresh ile yükselmesi. Yeniden başlatılan repository de logout iptalini korur. Ana tarayıcıdaki demo hesabında 16 parça, 2 kayıtlı kombin ve 99 kredi korundu.

- 18 yeni API/store testi: mevcut şifre, minimum/UTF-8 sınırı, aynı şifre, strict body, tüm eski access/refresh oturumlarının iptali, başka hesabın korunması, eski token uyumu, yeniden başlama, eş zamanlı login/değişim, çift gönderim, kalıcı depoda şifre bulunmaması, geç yanıt/hesap değişimi ve cihazdaki token temizleme hatası. Büyük/küçük harfli auth yolları aynı hız sınırına tabidir.
- İzole PostgreSQL 17 + Redis ortamında 3 test: önceki transaction/BullMQ senaryolarına ek olarak yeni authVersion alanının mevcut JSON payload ile saklanması, başka repository bağlantısından yeni şifreyle giriş ve eski token iptali. SQL migration gerekmedi. Servisler ve yalnız teste ait dizinler kontrol sonunda kapatılıp temizlendi.
- 10 yeni dosya kurtarma testi: kısmi toplu kaynaklar, avatar/wishlist kaynağı, demo koleksiyonu, thumbnail yazım hatası, kredi iadesi ve açık retry, commit hatası, kayıp commit onayı, okunamayan referanslar, silme hatası, atomik dosya yayınlama, 0600 dosya izni ve geçersiz silme yolu. Mevcut kullanıcı/başka hesap dosyaları korundu. Depolama hata ayrıntıları hazırlama mesajına sızmadı.
- Ayrı mock API ve tarayıcı origin'inde 15 parçalı test hesabı kullanıldı. Profil formu, üç şifre alanı, boş gönderimin kapalı olması ve Vazgeç davranışı kontrol edildi; 390 × 844 görünüm incelendi. Tarayıcıdan şifre değişimi gönderilmedi; başarılı/başarısız değişim ve yeniden giriş API/store/gerçek PostgreSQL testleriyle doğrulandı. Görsel: `outputs/STYLIM-password-settings.png`.
- Web ve iOS/Android export geçti; native export kesinti sonrası `--max-workers 2` ile tamamlandı. Bunlar fiziksel cihaz veya mağaza paketi testleri değildir.
- Yerel çevrimdışı preflight, OpenAI sağlayıcısı ve anahtarın yapılandırıldığını bildirdi. Ana sunucu, bekleyen iş bulunmadığı kontrol edilerek yeniden açıldı; çevrimiçi preflight `/health`, `/capabilities`, sağlayıcı/model ve CORS uyumunu geçti. Anahtar değeri gösterilmedi ve ücretli sağlayıcı çağrısı yapılmadı. Gerçek erişim, bakiye ve fotoğraf kalitesi doğrulanmadı.

Bu testler gerçek AWS/S3 uyumlu bucket, IAM, Block Public Access, bölge/ağ veya üretim işletimini doğrulamaz.

## Yerelde tekrar çalıştırma

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run audit:dependencies
```

Canlı servisleri istemeyen suite:

```sh
npm test -- --exclude apps/api/test/infrastructure.test.ts
```

Ayrı geliştirme/test PostgreSQL ve Redis servisleri hazırken:

```sh
export TEST_DATABASE_URL='postgresql://stylim:stylim_local_only@localhost:5432/stylim?schema=public'
export TEST_REDIS_URL='redis://localhost:6379/0'
node scripts/test-infrastructure.mjs
```

Suite kendi rastgele schema'sını oluşturup kaldırır; hesapta schema oluşturma izni gerekir. Bu komut env eksikse açık hata verir. Varsayılan `npm test`, bu iki değişken yoksa altyapı suite'ini atlar. Örnek adresler repodaki yerel Docker profiline aittir; canlı doğrulamada kullanılan izole servis adresleriyle karıştırılmamalıdır.

Mevcut native export komutu:

```sh
cd apps/mobile
npx expo export --platform ios --platform android --output-dir dist-native
```

## Tarayıcıda görülen mock akışlar

- Demo giriş, sabit avatar ve dört bağımsız katman.
- Kategori düğmesi ve avatar üst gövdesinde yatay sürükleme ile kıyafet değişimi.
- Kombin kaydetme ve kayıtlar ekranında görünmesi.
- Örnek parça ekleme, hazırlama sonrası kullanılabilir olması ve credit'in bir kez azalması.
- Sayfa yenilemesinde demo verisinin korunması.
- Dar ekranda avatar/aksiyonlar ve iki sütun dolap; masaüstünde yan navigasyon.
- İkinci aşama sonrası giyinme odası, dolap ekleme penceresi ve profil tekrar incelendi; seçili üst değiştiğinde 99 kredi sabit kaldı. Son önizleme kontrolünde tarayıcı console error kaydı yoktu.

Bu gözlemler, deneysel sağlayıcıdan üretilmiş gerçek kişisel fotoğraf sonuçlarının kabul testi değildir.

## Henüz yapılmayanlar

- Gerçek OpenAI API çağrısı, gerçek kullanıcı fotoğrafından kimlik/segmentasyon/hizalama ve görsel kalite değerlendirmesi.
- Gerçek S3 bucket/IAM bağlantısı ve üretim depolama güvenlik yapılandırması.
- Fiziksel iOS/Android cihazında fotoğraf seçme, SecureStore, dosya cache'i, gesture/FPS ve büyük koleksiyon bellek/disk profili.
- İmzalı IPA/APK/AAB, App Store/Play Store dağıtımı.
- Yük, failover, geniş ölçekli çoklu worker, yedekleme/geri yükleme ve üretim gözlemleme.
- GitHub Actions üzerinde ilk uzak koşu, container/runner/cache/artifact uçtan uca doğrulaması. Workflow yerelde kontrol edildi; uzak başarı sonucu yok.

Kaynak paketi gerçek `.env`, oturumlar, özel fotoğraflar, `.data`, `node_modules` ve üretilen derleme dosyalarını içermez. Native export, cihazda çalışan imzalı uygulama olduğu anlamına gelmez. Sınırlı geometri testleri de semantik try-on kalitesinin kanıtı değildir.

## Parça bilgileri ve hazırlama bağlantısı (6–7 Ekim)

- Tür, desen, kesim ve boy Türkçe seçeneklerle düzenlenir. En fazla beş renk ve özel hex kodu desteklenir; bilinmeyen renk listesi boş olabilir. Yalnız değişen alanlar gönderilir; eski özel değerler ilgisiz düzenlemelerde korunur. Yeni gerçek fotoğraf kayıtlarına varsayılan yeşil/tişört/standart bilgileri yazılmaz. Bu aşama otomatik görsel sınıflandırma değildir.
- Arama ad, kategori, tür, desen, kesim, boy ve renk alanlarında bütün sözcükleri arar. Türkçe ve ASCII klavye yazımı desteklenir. Sonuç bulunamayınca filtre temizleme sunulur.
- Dokuz ortak katalog testi, üç istemci düzenleme testi ve dört raster HTTP/iş/cache testi geçti. Gerçek sağlayıcı yerine sentetik yanıt kullanıldı: metadata düzenlemesi varlıkları, seçimi, kayıtlı kombinleri, hazırlama işlerini veya krediyi değiştirmedi; yeniden açılışta korundu. API geçersiz renkleri reddetti ve boş renk listesini kabul etti.
- On dokuz bağlantı testi; toplam 180 saniye sınırı, iptali dikkate almayan fetch/stream, geç gelen yanıt, askıda kalan temizlik, HTTP hata gövdesini okumama, 24 MiB yanıt sınırı, geçersiz JSON/base64 ve ham bağlantı hatalarının gizlenmesini kapsadı. Otomatik ücretli yeniden deneme yoktur.
- Ayrı 8184 demo oturumunda kaydetme, vazgeçme, yeniden açılış, çoklu alan araması, geçersiz özel renk reddi ve doğrudan Kaydet ile #abc → #aabbcc normalizasyonu doğrulandı. 390 × 844 görünümde düzenleme bölümü baştan açılıyor. Ana kullanıcı dolabı değiştirilmedi.
- Tüm workspace typecheck/lint, 363 test ve güncel web/iOS/Android export başarılı. Gerçek OpenAI fotoğraf kalitesi, fiziksel telefon ve üretim altyapısı bu aşamada test edilmedi.

### Hazırlık sırasında düzenleme (7 Ekim)

Demo kuyruğunda bekleyen parçanın tür veya rengi değiştirildiğinde hazırlık sonunda başka bir şablona geçebildiği regresyon testiyle yeniden üretildi. Hazırlık artık yükleme sırasında belirlenen küçük görselin katalog eşleşmesini kullanır; eski eşleşmesi olmayan kayıtlarda mevcut geri dönüş davranışı korunur. Uygulama yeniden açıldıktan sonra da ilk görsel, düzenlenen bilgiler ve tek kredi kesintisi korunur. İkinci kontrollü sunucu testi, hazırlık devam ederken yapılan bilgi düzenlemesinin iş tamamlandığında kaybolmadığını doğrular. Toplam 365 test, typecheck/lint ve web/iOS/Android export geçti. Gerçek sağlayıcı çağrısı yapılmadı.

## Fotoğraftan bilgi önerileri (7 Ekim)

- İsteğe bağlı Responses analiz adaptörü: sabit model, kaynak fotoğrafı küçültme, store:false, araçsız tek istek, sınırlı JSON şeması, 45 saniye ve 64 KiB yanıt sınırı. 12 analiz testi; izinli yeni kıyafette önerinin ayrı saklanması ve analiz hatasında geçerli katmanın korunması için iki ek raster entegrasyon testi geçti. Yeni izin aktarımı ve hazırlık kontrolü testleri eklendi.
- Eski kuyruk kayıtları metadata izni olmadan ek çağrı oluşturmadı. Elle düzenlenen ad, renk ve kesim korundu; avatar + kıyafet için 94 uygulama kredisi kaldı. İşin tekrar çalıştırılması yeni çağrı oluşturmadı. Hiçbir test gerçek OpenAI hesabına çağrı yapmadı.
- Ayrı 4013/8185 yerel fixture hesabında bilgi önerisi kartı masaüstü ve 390 × 844 görünümde incelendi. Boş alan doldurma, mevcut Dar kesimini koruma, adı ayrı seçme, vazgeçme ve açık Kaydet başarılı. Sunucu bir metadata PATCH aldı; 15 parça, 100 kredi ve 0 hazırlama işi korundu; provider çağrısı 0. Konsol hatası görülmedi.
- Güncel toplam: 381 test; tüm workspace typecheck/lint başarılı. Gerçek fotoğraf doğruluğu ve sağlayıcı maliyeti bu kontrollerle doğrulanmaz. Özellik mevcut özel ayarlarda etkinleştirilmedi. Ayrıntılar [GARMENT-ANALYSIS.md](GARMENT-ANALYSIS.md).

Son hazırlık kontrolü çalışan mock API, adres ve CORS kontrollerini geçti; gerçek deneme için beklenen “AI_PROVIDER=mock” eksik sonucunu verdi. Anahtar varlığı/geçerliliği veya canlı model sonucu hakkında çıkarım yapılmadı. Düzenleme formu alan farklarını artık açılıştaki kayıtla karşılaştırır; sonradan gelen eşitlemedeki dokunulmamış alanları eski değerlerle geri göndermez.


## Kişisel sonuç değerlendirmesi ve dolap filtreleri (7–8 Ekim)

- Hazır avatar ve kıyafette uygun/sorun var seçimi, isteğe bağlı 600 karakterlik not ve sunucu tarihi saklanır. Son değerlendirme öncekinin yerini alır; varsa READY iş kimliğiyle ilişkilidir. Bu kişisel bir kayıttır; kalite kanıtı, görsel düzeltme veya yeniden üretim değildir.
- API sahiplik, giriş zorunluluğu, hazır/silinmiş kayıt sınırı ve istemcinin tarih/ek alan gönderimini denetler. Avatar/parça, kredi, seçim ve işler değerlendirmeden etkilenmez; fixture sağlayıcısı sıfır çağrı aldı.
- Demo değerlendirmesi uygulama yeniden açılınca korunur; hazır olmayan/eksik hedef ve uzun not reddedilir. Avatar ve parça notları ayrıdır.
- Dolap ve wishlist içinde favori, kategori, Türkçe arama ve değerlendirme filtresi birlikte çalışır. Bekleyen/başarısız hazırlıklar kişisel değerlendirme sayılmaz; eski READY kayıtlar değerlendirilmemiş sayılır. Kartlar yalnız kullanıcının bıraktığı uygun/sorun bilgisini gösterir.
- İzole `8184` demo kökeninde kaydetme, iptal, yeniden açma, düzenleme, boş sonuç ve filtre temizleme incelendi. 390 × 844 ekranda taşma görülmedi; konsolda hata yoktu. Deneme hesabı 15 parça/100 kredi olarak kaldı. Kullanıcının `8081` verisi test için değiştirilmedi.
- İlgili 7 yeni unit/HTTP testi geçti. Web/iOS/Android export başarılı; fiziksel cihaz veya canlı kişisel fotoğraf denemesi yapılmadı.

## Büyük koleksiyon ve hesap geçişi önbelleği (8 Ekim)

- 70 parçalık sentetik koleksiyonda 141 yerel görsel referansı, 120 kayıtlık ortak bellek önbelleğini aşıyordu. Düzeltme öncesi hem web hem native sınır testinde 21 gereksiz görsel isteği yeniden üretildi.
- Eşitleme artık mevcut dolaptaki doğrulanmış yerel referansları o eşitlemeye ait haritada korur. Ortak bellek sınırı büyütülmedi. Aynı 70 parçalık test yeniden açılış ve tekrar eşitlemede sıfır asset isteğiyle geçti; 100 kaydırma ağ isteği oluşturmadı, kredi ve işler değişmedi.
- Eski hesabın dizin temizliği yeni dosya yazımını silebiliyordu. Yeni yazım artık bekleyen temizliğin bitmesini bekler; temizlik sırasında devam eden eski dosya okuma/yazma sonucu geçersiz olur. Örtüşen işlemler kontrollü promise fixture'larıyla test edildi.
- Beş yeni test, hata üreten önceki davranışı ve düzeltmeyi kapsar. Native testler Node dosya sürücüsü sınırındadır; gerçek iOS/Android depolama testi değildir. Tüm 393 test, typecheck/lint ve web/native export geçti.


## Eksik cihaz görselini yeniden indirme (8 Ekim)

- Yerel avatar dosyası bulunamadığında sunucunun READY durumu artık FAILED olarak değiştirilmez. Avatar ve parça ekranları dosyanın cihazda bulunmadığını söyler; mevcut sonucu eşitlemeyle indirmeyi sunar. Bu durumda ücretli yeniden hazırlama önerilmez.
- Giyinme odası eksik avatar üzerinde boş bir model göstermeyi bırakır; eksik kıyafet katmanı seçim listesinden çıkarılır ve indirme sonrası yeniden kullanılabilir. Oturumu bitmiş hesap yeniden girişe yönlendirilir.
- Üç yeni test önceki hatayı yeniden üretti ve düzeltmeden sonra geçti. Native dosya fixture'ında çevrimdışı yeniden açılış READY durumunu korudu; tekrar eşitleme tek asset GET ile sonucu geri getirdi. Kredi ve işler değişmedi.
- İzole `4013/8186` fixture hesabıyla 390 × 844 tarayıcı kontrolü: eksik avatar ekranı, parça uyarısı, devre dışı deneme düğmesi ve eşitlemeden sonra geri gelen önizleme doğrulandı. İki state GET, sıfır veri değişikliği, sıfır provider çağrısı; 15 parça/100 kredi/0 iş korundu. Konsol hatası yoktu. Test hesabı ve geçici servisler temizlendi.
- Tam suite 396 test; typecheck/lint, web ve iOS/Android export başarılı. Tarayıcı fixture'ı eksik kopya durumunu simüle eder; fiziksel cihaz depolama testi değildir.


## Yükleme gövdesi ve kredi ön kontrolü (8 Ekim)

- Fotoğraf yükleme dışındaki JSON istekleri 64 KiB ile sınırlı. Avatar/wishlist için 9 MiB, 30 fotoğraflı bulk için 260 MiB taşıma sınırı korunur. Yükleme yollarında geçerli oturum JSON ayrıştırmasından önce denetlenir; küçük/büyük harf ve son eğik çizgi varyantları da kapsanır.
- 10 HTTP testi: üç yükleme yolunda anonim bozuk gövdeye önce 401; geçersiz token; olağan istek için 413 + CORS/nosniff; üç yolun 64 KiB üstünde hâlâ domain doğrulamasına ulaşması; tek fotoğrafın 9 MiB sınırı ve bozuk JSON içeriğinin yanıtta görünmemesi. Ücretli sağlayıcı çağrısı yapılmadı.
- Kredi yetersizliğinde avatarın yeni/başarısız kaynak fotoğrafının ve bulk fotoğraflarının transaction geri alınmasına rağmen diskte bırakılabildiği üç testle yeniden üretildi. Kredi rezervasyonu bütün grup için dosya yazımından önceye taşındı. Dört yeni test: yeni avatar, başarısız avatar, yetersiz bulk, aynı batch içindeki tekrarlı fotoğrafın tek kredi/tek kaynak olarak korunması.
- Düzeltme sonrası yetersiz kredi senaryoları sıfır storage put ile reddedildi; hesap kayıtları önceki durumla aynı kaldı. Testlerin tamamı geçici depolar kullandı. Bu kontroller genel disk/S3 kesinti temizliği veya canlı bulut testi değildir.
- Tüm 410 test, workspace typecheck/lint ve API derlemesi başarılı. Mobil kod son doğrulanan web/native export’tan sonra değişmedi.

## 24 Ekim — bakiye yüklemesinden sonraki tek canlı deneme

Kullanıcı ekran görüntüsünde $5 API bakiyesi ve auto-reload OFF gösterdi. Önceden işleme izni verilmiş tek başarısız avatarın kaynak fotoğrafıyla, aynı OpenAIImagesProvider kullanılarak bir doğrudan tanı denemesi yapıldı. Veritabanı, uygulama kredileri ve avatar kayıtları değiştirilmedi. İstek bu kez 429 yerine HTTP 400 döndü; görsel oluşmadı. Mevcut adaptör 400 hata gövdesini okumadığı için kesin alt neden bilinmiyor. İkinci ücretli/görsel çağrısı yapılmadı. API maliyetinin sıfır olduğu iddia edilmemeli; fatura kullanımı ölçülmedi.

Sıradaki teknik iş: 400 yanıtında özel metinleri/anahtarı ifşa etmeden sınırlı gövdeden hata kodu ve izin verilen parametre adını sınıflandırmak; model/istek uyumunu doğrulamak. Sonucu alınmamış kişisel avatarı READY sayma. Yeni canlı denemeyi açık kapsam ve sınırlı sayıyla yap; otomatik tekrar ekleme.


## 24 Ekim — HTTP 400 nedeni doğrulandı

Bir ek kontrollü canlı tanı isteği yapıldı. Kaynak PNG (482×715) geçerli; yanıt `invalid_value`, parametre `background`. Sağlayıcı mesajı transparent seçeneğinin desteklenmediğini belirtiyor. Bu hesap/endpoint üzerinde gpt-image-2 ile şeffaf çıktı isteği reddediliyor; bakiye veya moderasyon hatası değil. Hiçbir görsel oluşmadı, DB ve STYLIM kredileri değiştirilmedi. Ham sağlayıcı mesajı kaydedilmedi.

400 yanıtları artık 16 KiB/1 saniye sınırıyla sınıflandırılıyor; yalnız izin verilen kod/parametreler ve sabit Türkçe açıklamalar kullanıcıya dönüyor. Otomatik yeniden deneme yok. Model değişimi henüz yapılmadı; kullanıcıya gpt-image-1.5 ile tek deneme seçeneği sunuldu. Bu model için kodda 1 Aralık 2026 kullanım sonu kontrolü mevcut; uzun vadeli çözüm sayılmamalı.


## 24 Ekim — onaylı gpt-image-1.5 denemesi

Kullanıcı model değişimini ve mevcut kaynak fotoğrafıyla tek canlı denemeyi açıkça onayladı. Yerel model ayarı gpt-image-1.5 olarak güncellendi, API yeniden başlatıldı ve /capabilities üzerinden doğrulandı. OpenAIImagesProvider.createAvatar bir kez çağrıldı; sağlayıcı HTTP 400 güvenlik/moderasyon reddi döndürdü. Görsel üretilmedi. Ham hata metni ve kişisel kaynak kaydedilmedi; DB, avatar durumu ve STYLIM kredi kayıtları değiştirilmedi. API ücretinin sıfır olduğu doğrulanmadı.

Bu ret sonrasında aynı isteği farklı araç/model/prompt üzerinden yeniden deneme yapılmadı ve yapılmamalı. Reddin hangi görüntü/prompt ayrıntısından kaynaklandığı bilinmiyor; kullanıcıya fotoğrafında belirli bir ihlal olduğu iddia edilmemeli. Önceki background uyumsuzluğundan farklı bir sağlayıcı reddi. gpt-image-1.5 kodda 1 Aralık 2026 sonlandırma kontrolüne tabi. Gerçek avatar/giysi akışı hâlâ başarıyla doğrulanmış değil.


## 24 Ekim — bağımsız try-on değerlendirme aracı

- `npm run test:unit`: **48 dosya, 590 test geçti**. Bu koşu PostgreSQL/Redis infrastructure testlerini hariç tutar; yeni uzak servis çağrısı içermez.
- Yeni `tryon-evaluation.test.ts`: 27 kontrollü test. Tek POST + GET sorgusu, maliyet parametreleri, kota/kimlik/güvenlik hataları, süre/boyut sınırı, yanlış işlem ID'si/URL/çoklu çıktı reddi, EXIF temizliği, yerel kontrol, özel dosya izinleri, kalıcı ID ile devam, eşzamanlı devam kilidi ve değişmiş kaynak reddi.
- `npm run typecheck`, API derlemesi ve lint geçti. Mobil kaynaklarda değişiklik yapılmadı; bu tur yeni mobil export veya fiziksel cihaz testi yok.
- CLI `--help` ve gerçek dosyalarla varsayılan yerel kontrol çalıştırıldı. Girdiler yalnız geometrik fixture PNG'leridir; ağ isteği 0. Offline HTML fixture raporu proje dışında `work/tryon-evaluation-fixtures/review-fixture.html` altında oluşturuldu; AI sonucu olmadığı açıkça işaretlenir. Gerçek görsel kalite kanıtı değildir.
- Kaynak paketleme testlerine `.data/tryon-evaluations/.../person.jpg` ve `review.html` dışlamaları eklendi. Özel görseller kaynak dağıtımına alınmaz.
- FASHN anahtarı bulunmadı, canlı çağrı yapılmadı. Önceki reddedilmiş kişisel fotoğraf okunmadı veya başka servise aktarılmadı. Mevcut OpenAI model ayarı değiştirilmedi.

Açık kapı: yeni uygun ve izinli kişi/ürün referanslarıyla, ayrı servis erişimi sağlandıktan sonra tek canlı kalite denemesi. Tam-fotoğraf sonucu kabul edilse bile sabit avatar katmanları ayrı teknik doğrulama gerektirir.


## 20 Kasım — ilk gpt-image-2.5-sunburst canlı denemesi (Claude)

Kullanıcı onayıyla 3 ücretli istek (orta kalite) gönderildi; veritabanı, krediler ve kullanıcı kayıtları değiştirilmedi. Referanslar: Pexels lisanslı kişi fotoğrafı (MART PRODUCTION, 8217535) ve kullanıcının seçtiği siyah baskılı tişörtün ürün görseli. Önceki reddedilen fotoğraf kullanılmadı. Özel çıktılar proje dışında `~/Stylm/test-fotograflari/sonuc/`.

- Avatar 1: görsel döndü, şeffaflık geçti, poz kontrolü reddetti; ham çıktı kaydedilmediği için kayboldu.
- Avatar 2: kimlik (yüz, sakal, ten, oranlar) çok iyi korundu; şeffaf, ortalı ama şablondan büyük (y 31–1495). Yeni `fitAvatarToCanonical` (asset-quality.ts) avatarı şablon kutusuna (y 122–1426, x merkez 512) yerelde ölçekliyor; 0.7–1.3 dışı ölçek, opak arka plan veya yanlış tuval değiştirilmeden doğrulamaya bırakılır. `createAvatar` bunu doğrulamadan önce uygular. Düzeltilmiş avatar tüm kontrolleri geçti.
- Tişört katmanı: baskı, yazılar ve siyah renk birebir korundu. Ancak model düz ürün kesiği çizdi: kolları örtüyor, etek uyluk ortasına iniyor (y 1106; TOP alanı y 350–910). Hizalama kontrolü doğru biçimde reddetti. Giyim gerçekçiliği kanıtlanmadı.

Sonuç: gpt-image-2.5 şeffaflık, kimlik ve ürün baskısı sorunlarını çözüyor; açık sorun katman mimarisinde giysinin bedene oturması (kollar, boy, genişlik). Sıradaki karar: katman prompt'unu (kollar dışarıda, etek kalça hizasında, gövde kolların arasında) tek denemeyle iyileştirmek ve/veya ayrı tam-fotoğraf deneme yaklaşımı. Toplam maliyet platformdan ölçülmeli.

Ek (aynı gün, 4. istek): Katman prompt'u yeniden yazıldı (giyilmiş görünüm, kategoriye özel uyum yönergesi, kollar görünür, etek y≈850–900, baskı yazılarının korunacağı açıkça belirtildi; eski "text yok" çelişkisi giderildi). Tek deneme: baskı yine birebir, fakat tişört daha geniş (x 149–874, y 262–1100), kollar yine örtülü, etek yine uyluk ortasında; hizalama reddi. Model metin koordinatlarını ve kol talimatını izlemiyor, ürün silüetini kopyalıyor. Sonuç: yalnız prompt ile katman uyumu çözülmüyor. Önerilen sonraki yollar: (a) giydirilmiş tam avatarı maskeli düzenleme (inpainting) ile üretip katmanı avatarla piksel farkından çıkarmak; (b) ayrı, açıkça başlatılan tam-fotoğraf deneme özelliği. Yeni prompt kodda kaldı (daha kötü değil, çelişkiyi gideriyor).

Ek (aynı gün, 5. istek — maskeli düzenleme): Yeni `OPENAI_GARMENT_STRATEGY=inpaint` (varsayılan `layer`, değişmedi). TOP/BOTTOM için avatar açık gri zemine düzleştirilip bölge maskesiyle (`mask`, saydam = düzenle) tek opak düzenleme isteği gönderilir; giydirilmiş görselden katman yerelde `extractGarmentLayer` ile avatar farkından çıkarılır (bölge dışı kırpılır, zemin rengi ve kromatiklik bazlı ten pikselleri atılır, medyan/blur temizliği). TOP bölgesi y 350 → 310 (yaka kesilmesin). Tek canlı deneme kalite kontrolünü ilk kez geçti: tişört giyilmiş görünüyor, kollar görünür, etek kalça hizasında, baskı/renk birebir. Kalan kusurlar: etek ucu ve el çevresinde küçük koyu ten lekeleri; model maske içindeki şortu silip bacak çiziyor (katmandan ayıklanıyor); omuzlarda modelin çizdiği iki küçük iz. Tasarım sınırları: avatarla aynı renkteki giysi pikselleri delik bırakabilir; açık gri veya ten rengi giysilerde ayıklama riskli. 611 test geçti. Sonraki: farklı tişört/renk/kol boyuyla birkaç onaylı deneme; BOTTOM için canlı deneme; başarılıysa varsayılanı inpaint yapmak.

### 25 Kasım düzeltmesi (Claude) — 20 Kasım 5. istek notunu günceller

20 Kasım notundaki “baskı/renk birebir” ifadesi ham model çıktısı için doğru, ayıklanan katman için YANLIŞTI: açık renkli baskı piksellerinin %75–87'si şeffaftı; alttaki gri atlet göründüğü için fark edilmedi. “Omuzlarda modelin çizdiği iki iz” de modelin değil, ayıklamanın deliğiydi. Kalite kontrolü bu delikleri yakalamadı. (Yeni inpaint test sayısı da 7 değil 6 idi.)

Düzeltme: `solidGarmentMask` kapalı delikleri doldurur, en büyük parçayı tutar, iç kısmı opak yapar; ten ayıklaması renk tonuna (hue) geçti. Aynı ham görselde (yeni istek yok) şeffaf açık baskı pikseli 0; etek/el lekeleri gitti. 612 test geçti.

Aynı tişörtün yapay yeniden boyanmasıyla ücretsiz dayanıklılık ölçümü (korunan alan): siyah, kırmızı, lacivert, yeşil %100; beyaz %73,5 ve kalite kontrolü bunu YAKALAMIYOR; açık gri, bej, kahverengi %1,4 (kontrol reddediyor). Referans maske aynı katmandan geldiği için bu ölçüm gerçek görsel kalitesini kanıtlamaz. Nedenler: gri zemin rengi ve ten tonu ayıklaması. Bu yüzden inpaint varsayılan yapılmamalı. Öneri: zemini kıyafetten uzak doygun bir renge çevirmek, ten ayıklamasını renkten bağımsız kılmak ve kırpılmış katmanı reddeden kontrol eklemek; ardından onaylı canlı deneme. `.env` içinde strateji ayarı yok, uygulama hâlâ `layer` kullanıyor.

### 25 Kasım — açık renk düzeltmesi (Claude, yeni ücretli istek yok)

Zemin artık gri değil: `chooseInpaintBackdrop` kıyafet fotoğrafına en uzak doygun rengi seçer (yeşil/magenta/mavi); ayıklama zemini görselin kenarından ölçer, belirgin değişmişse reddeder. Kenar pikselleri en yakın iç kumaş rengini alır (zemin rengi sızmasın). Kumaş tonu ten tonuyla aynıysa katman reddedilir. `assertCompleteTop` boşluklu veya asimetrik TOP katmanını reddeder (asimetrik kesimler de reddedilebilir). Inpaint yolu artık kıyafet bilgisi analizini atlamıyor (bu yol için ayrı test yok). Prompt'a şortun görünür kalması ve zemine gölge/renk düşmemesi eklendi. 622 test geçti.

Aynı tişörtün simülasyonla boyanması: siyah, kırmızı, lacivert, yeşil, beyaz, pembe, mavi %100; açık gri %99,9; bej ve kahverengi bilinçli ret. Simülasyon zemini yerelde boyar; gpt-image-2.5'in doygun zemini koruyup kumaşa/tene renk yansıtmayacağı CANLI DOĞRULANMADI. Ret, ücretli istekten sonra oluşur; bej/kahverengi için çözüm yok. Varsayılan hâlâ `layer`.

25 Kasım, 6. istek denemesi (beyaz tişört, Pexels 12025472, onaylı): HTTP 401, görsel oluşmadı. Ücretsiz models GET tanısı: `expired_secret_key` — API anahtarının süresi dolmuş. Anahtar yazdırılmadı, istek tekrarlanmadı; renkli zemin hâlâ canlı doğrulanmadı. Kullanıcının yeni anahtar oluşturup `apps/api/.env` içine koyması gerekiyor.

25 Kasım, yeni anahtarla tek canlı istek (beyaz tişört, inpaint, yeşil zemin, orta kalite): 200, görsel oluştu. Zemin korundu (kenar medyanı 2,186,87; istenen 0,190,90). Beyaz kumaşta gövde deliği 0, yeşil tonlu katman pikseli %0,02, düzenleme bölgesi dışında değişen piksel %0,15. Tişört giyilmiş görünüyor, kollar görünür, etek kalçada. KUSUR: model gri şortu siyah şort olarak yeniden çizdi ve şort TOP katmanına girdi; validatePreparedPng ve assertCompleteTop bunu yakalamadı. Bu katman kabul edilmiş sayılmamalı. Prompt'taki “şort görünür kalsın” yetmedi (siyah tişörtte şort silinmişti).

Yanıttaki kullanım: 2486 görsel + 313 metin giriş, 343 görsel çıkış token. Belgelenen fiyatla (8/5/30 USD/1M) hesap yaklaşık 0,03 USD; faturadan doğrulanmadı.

25 Kasım — alt giysi düzeltmesi (yeni ücretli istek yok): `removeBelowHem` TOP katmanında belirgin yatay kenarın altındaki rengi, kıyafet fotoğrafında yoksa (<%0,3) keser; `assertNoLegs` art arda 10 satır bacak arası boşluğu görürse reddeder. Kayıtlı beyaz tişörtte siyah şort tamamen çıktı (koyu piksel %0), kayıtlı siyah tişört kabul edildi. İki renkli etek, uzun düz tişört ve yatay çizgili test fixture'ları korunuyor; aynı renk şort reddediliyor. 626 test geçti.

Sınırlar: şort rengi fotoğrafta da varsa (örn. gri zeminde çekilmiş ürün) kesilmez; bacak boşluğu görünmüyorsa kontrol de yakalamayabilir. Aynı renkli şort ücretli istekten sonra reddedilir. Etek ve kol kenarlarında ve siyah tişörtün alt köşelerinde küçük pürüz var. Yalnız iki gerçek çıktı üzerinde denendi; varsayılan hâlâ `layer`.

25 Kasım — BOTTOM hazırlığı (yeni ücretli istek yok): inpaint BOTTOM için ten ayıklama (referans ön kollar), kumaş-ten tonu reddi, `assertCompleteBottom` (bel, simetri, boşluk) ve `assertOnlyGarmentColours` (katmanın %2'sinden büyük olup kıyafet fotoğrafında bulunmayan renk → ret; ör. ayakkabı/üst giysi) eklendi. Yalnız yapay fixture ve kuru çalışmayla sınandı; canlı BOTTOM çıktısı yok, eşikler gerçek çıktıyla ayarlanmadı. 630 test geçti. Uygun tek parça pantolon referansı bekleniyor.

25 Kasım — ilk canlı BOTTOM denemesi (siyah kot, Pexels 65676, inpaint, yeşil zemin, orta kalite; tek istek): görsel oluştu ve kontroller kabul etti. Yeşil tonlu piksel %0, ten tonlu piksel %0,08, düzenleme bölgesi dışında değişen piksel %0,58. Eller katmana girmedi, bacak boşluğu açık, beyaz tişörtle yerel birleştirme inandırıcı. KUSURLAR (kontroller yakalamadı): bel kemeri y=710 bölge sınırında düz kesiliyor ve düğme hizasında çentik var; model bacak/ayakları biraz kaydırdığı için sağ baldırda avatarın teni pantolonun dışında görünüyor; paça uçları ve kenarlar pürüzlü. Kaynak fotoğraf çaprazdı: ön detaylar (düğme, fermuar, ön cep) model yorumu, ürün sadakati kanıtı değil.

Kullanım: 2616 görsel + 254 metin giriş, 343 görsel çıkış token; belgelenen fiyatla yaklaşık 0,03 USD (faturadan doğrulanmadı). Görsel döndüren istek toplamı 7.

25 Kasım — BOTTOM düzeltmesi (yeni ücretli istek yok; kayıtlı siyah kot, beyaz ve siyah tişört): BOTTOM bölgesi y 710 → 660 (bel kemeri). `coverExposedLegs` avatar bacağının pantolon dışında kalan ≤16 px şeridini kumaşla örter, fazlasını reddeder. `smoothOutline` kenar tırtıklarını yumuşatır; `despillEdge` kenar ve doldurulan pikselleri en yakın gerçek kumaştan renklendirir. Belin bölge sınırında kesilmesi artık reddediliyor. Test, renk kontrolünün doldurulan pikselleri yabancı parça sandığını yakaladı; düzeltildi. Sonuç: yeşil piksel %0, açıkta kalan bacak pikseli 0; iki tişörtün gövdesinde delik 0, rengi değişen piksel 0. 632 test geçti.

Sınırlar: örtülen şerit model çıktısı değil yerel dolgudur. Paça altı pürüzlü, siyah tişörtün alt köşeleri kesik. BOTTOM bölgesi/maskesi değişti; yeni maske canlı denenmedi. Eşikler üç gerçek çıktıya göre ayarlandı; farklı kişi/poz denenmedi. Varsayılan hâlâ `layer`.

25 Kasım — SHOES hazırlığı (yeni ücretli istek yok): inpaint artık SHOES'u da kapsıyor. Bölge x 290–733, y 1240–1499 (önce x 330–693, y 1260–1484). İki parça korunur; `assertCompleteShoes` (iki tek, benzer alan, kesilmemiş), `coverExposedFeet` (≤16 px parmak şeridini kaplar, fazlasını reddeder), ten tonu ve yabancı renk kontrolleri eklendi. Prompt giyim cümlesi kategoriye göre ayrıldı (`WEAR_GUIDANCE`); TOP cümlelerinin sırası değişti, yeni sıra canlı denenmedi. Yalnız yapay fixture ve kuru çalışma; canlı SHOES çıktısı yok. Ayağı açıkta bırakan sandalet/terlik reddedilir. 637 test geçti.

25 Kasım — ilk canlı SHOES denemesi (krem-gri spor ayakkabı, Pexels 14212621, inpaint, yeşil zemin, orta kalite; tek istek): görsel oluştu, kontroller kabul etti. Ham görselde ayakkabı önden, giyilmiş ve kaynağa yakın; düzenleme bölgesi dışında değişen piksel %0,13; katmanda yeşil tonlu piksel %0,04; iki tek de var (10.624 / 11.171 piksel). KUSURLAR (kontroller yakalamadı): krem taban ten sanılıp kısmen atıldı, taban kenarı yumru yumru ve parmak izi gibi (bir kısmı `coverExposedFeet` dolgusu); sol ayakkabının iç topuk parçası eksik; sağ tabanda kahverengi leke. Katman kabul edilmiş sayılmamalı.

Kullanım: 3040 görsel + 219 metin giriş, 343 görsel çıkış token; belgelenen fiyatla yaklaşık 0,04 USD (faturadan doğrulanmadı). Görsel döndüren istek toplamı 8.

25 Kasım — SHOES düzeltmesi (yeni ücretli istek yok; kayıtlı krem ayakkabı): SHOES artık çıplak ayak farkıyla değil zemine göre ayrılıyor (`shoeMask`); yalnız bölgenin üstünden bacağa bağlı belirgin ten atılıyor, temas gölgesi zemin sayılıyor. Parmakları boyayan `coverExposedFeet` kaldırıldı; `fitShoesToFeet` her teki en fazla 18 px esnetip ayağın üstüne oturtuyor, yetmezse reddediyor. `assertShoesKept` çizilen ayakkabının %4'ünden fazlası kaybolursa, açık ayakkabı kontrolü çıplak ten kalırsa reddediyor. Sonuç: 11.733 / 11.777 piksel, yeşil 0, y≥1345 altında açıkta kalan ayak pikseli 4; topuk ve taban tam. Diğer üç kayıtlı katman aynı. 639 test geçti.

Sınırlar: esnetme yerel işlemdir, ayakkabıyı birkaç piksel uzatır/genişletir. Kot paçası ayakkabının üstüne tam oturmuyor (kot çıplak ayakla çizildi; paça ile dil arasında doğal kıvrım yok). Yalnız bir ayakkabı, bir kişi; eşikler bu çıktıya göre ayarlandı. Sandalet, terlik ve kahverengi deri reddedilir. Varsayılan hâlâ `layer`.

25 Kasım — ilk farklı kişi denemesi (Pexels 26125921, iri yapılı, açık tenli, dönük poz; 2 onaylı istek): AVATAR başarılı — yüz, yaş, saç ve iri yapı gözle tutarlı, poz karşıya çevrildi, kontroller geçti. BEYAZ TİŞÖRT KATMANI BAŞARISIZ ama kontroller KABUL ETTİ: model kıyafeti giydirirken bedeni inceltip kolları içeri aldı; katman sağ yanda büyük parça kaybetti, omuz ve kol üstleri açıkta, altındaki gri atlet görünüyor. Önceki ölçümler (delik 0, yeşil %0, ten %0, bölge dışı %0,06) bu kusuru göstermedi; hiçbiri avatarın örtülüp örtülmediğini ölçmüyor. Sonuç: inpaint ayıklaması ilk kişiye göre ayarlanmış, genellenmiyor; varsayılan yapılmamalı. Gereken: atletin/omuzun örtülmesini ölçen ret kontrolü, TOP için zemine göre ayıklama, modelin bedeni değiştirmesine karşı hizalama veya ret. Bu kişide argo baskılı tişört kullanılmadı.

Kullanım: avatar 3072+192 giriş, 343 çıkış; tişört 2486+312 giriş, 343 çıkış token; belgelenen fiyatla toplam yaklaşık 0,07 USD (faturadan doğrulanmadı). Görsel döndüren istek toplamı 10.

25 Kasım — farklı kişi düzeltmesi (yeni ücretli istek yok; kayıtlı iki kişi, beş çıktı): `assertTopCovers` atlet, omuz veya kollu üstte kol üstü açıktaysa katmanı reddeder. TOP artık zemine göre ayrılıyor (atlet rengindeki kumaş kaybolmaz); modelin değiştirmediği şort etek ucundan kesilir. `fitTopToBody` omuzları, kolları ve yanları en fazla 34 px dışa çeker; daha fazlası gerekirse reddedilir. BOTTOM ten tonu artık avatarın bacağından alınır (geniş kollu bedende ön kol bölgesi boşa denk geliyordu; canlı denenmedi). Sonuç: ikinci kişide açıkta kalan atlet 2.417 → 0, omuz/kol üstü 1.446 → 0; ilk kişide iki tişörtün orta bölgesi değişmedi, kot ve ayakkabı kabul. 646 test geçti.

Sınırlar: ikinci kişide orta gövde piksellerinin %7,5'i omuz çekmesiyle değişti; yakaya yakın baskı biraz kayabilir. Sağ kol ucu eğik. Çekme yerel işlemdir; modelin bedeni inceltmesi sürüyor (prompt değişmedi). Avatar atletinden daha derin yakalı (V yaka) üst ve asimetrik kesim reddedilebilir. Kurallar yine bu iki kişiye bakılarak ayarlandı; üçüncü bir kişide sınanmadan genellendiği söylenemez. Varsayılan hâlâ `layer`.

## 25 Kasım — demo mankenleri (Claude)

Kullanıcı demo avatarındaki kusurların giderilmesini ve denemelerdeki kişilerin demoya eklenmesini istedi; API harcamasına genel izin verdi.

- Eski demo, katmanları `DEMO_LAYOUT` dikdörtgenleriyle geriyordu. Yeni demo üç manken (`DEMO_MODELS`) ve manken başına ayrı hazırlanmış katman kullanır: `apps/mobile/assets/demo-realistic/model-{1,2,3}/` (90 WebP, 2,6 MiB), seçim `demoModelLayers`.
- Bilinçli mimari fark (YALNIZ DEMO): üst giysi katmanı baş, kol ve elleri de içerir; yüz ve bacaklar sabit, kollar giysiye göre birkaç piksel oynayabilir. Kişisel avatar akışındaki “poz sabit” kuralı ve sağlayıcı yolu değişmedi; kişisel hazırlama hâlâ `layer`.
- Pantolonun üstlü/üstsüz (`-waist`), ayakkabının uzun paçalı (`-low`) sürümleri var. Hazır parçalarda solma animasyonu kapalı.
- Üretim: `gpt-image-2.5-sunburst`, orta kalite; giydirilmiş görsel + “yalnız kıyafeti düz renge boya” maske isteği. Maske yöntemi renk sezgilerinden belirgin biçimde güvenilir çıktı; ürün yoluna alınması için sonraki aday (parça başına 2 istek).
- Güvenlik filtresi üç isteği reddetti (Manken 1 ekru ve beyaz tişört, Manken 3 court sneaker). Yeniden gönderilmedi; birinci kişide zaten üretilmiş parça yerelde oturtuldu.
- Argo baskılı tişört demoya KONMADI (Pexels kişi şartı). Manken 2–3 Pexels kaynaklıdır (8217535 MART PRODUCTION, 26125921 Bruno Curly); ürün yayınlanmadan kişi/marka izinleri ayrıca değerlendirilmeli. Demo kıyafetleri örnektir, satış ürünü değildir.
- Eski 16 PNG'nin asılları `~/Stylm/test-fotograflari/betikler/yedek/demo-png/` altında; uygulama WebP kullanır (16,8 → 1,0 MB).
- Üç yeni parça: Beyaz Basic Tişört, Siyah Yıkamalı Kot, Krem Koşu Sneaker. Mevcut demo dolaplarına bir kez eklenir (`demoCatalog`).
- TOP bölgesi x 205–818 oldu; inpaint prompt'una bedeni inceltmeme ifadesi eklendi ama uzun kolluda etkisi sınırlı kaldı.

Doğrulama: 653 test, typecheck, lint, API derlemesi, web/iOS/Android export. 432 kombin bel boşluğu, gövdede ten, zemin rengi ve parmak için tarandı: şüpheli 0 (eşikli tarama; görsel kaliteyi kanıtlamaz). Uygulamada üç manken, mobil genişlik, dolap ve kayıtlılar gözle görüldü. Fiziksel cihazda denenmedi.

## 25 Kasım — demo kalitesi kişisel akışa taşındı (Claude)

Kullanıcı onayıyla kişisel kıyafet hazırlama `OPENAI_GARMENT_STRATEGY=matte` yöntemine geçti (yerel `.env` ve `.env.example`; kod varsayılanı `layer`). TOP/BOTTOM/SHOES için parça başına İKİ istek: (1) maskeli giydirme, (2) yalnız kıyafeti düz renge boyama. Gözlük eski doğrudan katman yolunda.

- `apps/api/src/garment-matte.ts`: maske hizası, zemin, ten, el, bel, paça ve sızıntı kontrolleri; uymayan sonuç reddedilir. İkinci istek başarısızsa ödenmiş ilk görsel renkle ayrıştırılır (`inpaint` yolu), otomatik tekrar yok.
- MİMARİ DEĞİŞİKLİK: kişisel TOP katmanı artık baş, kol ve elleri içerir (`layer.kind = upper-body`). Yüz pikselleri avatardan kilitli, bacaklar sabit; kollar giysiye göre birkaç piksel oynayabilir. “Poz sabit” kuralının bu esnemesini kullanıcı demoda görüp kişisel akışa taşınmasını istedi.
- Ek görsel saklanmaz: parça `layer` ölçülerini taşır (JSON, göç yok), istemci `planLayers` ile SVG kırpma yolu çizer. `layer.avatarId` başka avatara ait parçayı gizler. `layer` verisi olmayan eski parçalar aynen çizilir.
- Küçük resim yalnız kıyafettir (yüz yok). Kredi maliyeti değişmedi; sağlayıcı maliyeti parça başına yaklaşık 0,05–0,06 USD (hesap, faturadan değil). Ön kontrol yöntemi ve istek sayısını bildirir.

Doğrulama (yeni ücretli istek YOK): üç kişinin 45 gerçek kayıtlı çıktısı sunucu kodundan 45/45 geçti ve gözle incelendi; geçici veri klasöründe gerçek API + sahte OpenAI ile 1 avatar + 8 parça (17 çağrı, kredi 100→87), ayrı web paketiyle ekranda üç kombin ve üstsüz pantolon görüldü. 675 test, typecheck, lint, API derlemesi, web/iOS/Android export. Yeni yolla CANLI istek gönderilmedi; kayıtlı çıktılar aynı prompt ailesinden. Kurallar bu üç kişiye bakılarak ayarlandı (hepsi erkek, kısa saçlı). Elleri kalçaya değen avatar, saçın omzu örtmesi, elbise/uzun mont ve ayak açıkta bırakan ayakkabı reddedilebilir veya sınanmadı. Eski yedekler `~/Stylm/test-fotograflari/betikler/yedek/kisisel/`.
