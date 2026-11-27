# STYLIM — Claude için devir notu

24 Ekim 2026. Öncelik: gerçek bir kişi fotoğrafına gerçek bir kıyafeti, kimlik ve ürün ayrıntıları korunarak giydirilmiş halde göstermek. Kullanıcı altyapı çalışmalarından ziyade bu görünür sonucu bekliyor. Demo görsellerini başarılı kişisel deneme olarak sunma.

## Konum ve çalışma biçimi

Proje: `/Users/salimsevindik/Documents/Codex/2026-09-27/az-x20/outputs/stylim`.
Expo/React Native istemci `apps/mobile`, Nest API `apps/api`, ortak modeller `packages/shared`.
İlk iş salt okunur inceleme ve öneri olsun. Codex ile aynı dosyalara eşzamanlı yazma. Uygulama sırası: Claude inceleme/öneri → Codex uygulama/test → Claude bağımsız inceleme. Bu belge otomatik mesajlaşma veya Claude erişimi kurmaz.

## Mevcut gerçek durum

- Dolap, kombin, hesap, avatar/parça hazırlama kuyruğu, kredi iadesi, önbellek, kaynak fotoğraf karşılaştırması ve demo akışları var.
- Mimari sabit 1024×1536 avatar ve TOP/BOTTOM/SHOES/GLASSES şeffaf katmanları kullanıyor. Hazır kıyafet değiştirmek AI çağrısı yapmıyor.
- OpenAI adaptörü mevcut; `apps/api/src/openai-provider.ts`, `image-model.ts`, `asset-quality.ts`, `jobs.ts` önemli dosyalar.
- Kullanıcının siyah baskılı tişörtünün beyaz görünmesi demo şablonu kullanımına uyuyor. Demo fotoğraf seçimi kaldırıldı, örnek sonuç etiketlendi. Profilde gerçek hesap girişine geçiş eklendi.
- 22 Ekim'de eski anahtar 401 verdi. Kullanıcı anahtarı güncelledi; fotoğraf üretmeyen models GET 200 ve seçili model görünürlüğü doğrulandı. Bu, faturalandırma veya görsel üretim başarısı değildir.
- Sonrasında avatar hazırlığı 429 ile başarısız oldu. Eski hata mesajı kota/hız ayrımını kaybetti; geçmiş hatadan kesin bakiye sonucu çıkarılamaz. `provider-rate-error.ts` yeni 429 yanıtlarında sınırlı gövdeden bilinen hata kodlarını ayırır, ham mesajı saklamaz ve otomatik yeniden deneme yapmaz.
- 24 Ekim salt okunur varsayılan yerel DB kontrolünde hazır avatar yok, bir başarısız avatar var; son iki avatar işi OpenAI/kota-veya-hız hatasıyla FAILED. Bekleyen iş yok. Kişisel bilgiler bu nota alınmadı.
- Henüz başarıyla hazırlanmış kişisel avatar + gerçek kıyafet sonucu görsel olarak doğrulanmadı. Ana ürün vaadi tamamlanmış değildir.

## Claude için ilk görev

Salt okunur olarak sağlayıcı, avatar, katman ve önizleme kodunu incele. Özellikle ürün baskısı, gömlek/tişört dokusu, ellerin önde kalması, uzun kollar ve beden hizalamasını değerlendir. Şu iki yaklaşımın somut artı/eksilerini ve gerekli değişikliklerini raporla:
1. Sabit avatar + şeffaf kıyafet katmanlarını korumak.
2. Ayrı, açıkça başlatılan tam fotoğraf sanal deneme sonucu üretip saklamak; ücretsiz katmanlı kombin değişimini ayrı tutmak.

Önce bir kişi + bir kıyafet için kabul ölçütleri öner. Kullanıcı adına ödeme, satın alma, anahtar oluşturma veya ücretli yeniden deneme yapma. Yeni sağlayıcı/model seçimini güncel birincil belgelerle doğrula; abonelik varlığının API kredisi sağladığını varsayma. Fotoğraf kalitesi kanıtı olmadan “çözüldü” deme.

## Doğrulama ve çalıştırma

Son tam suite: 22 Ekim 550 test, typecheck/lint başarılı; 21 Ekim üç izole PostgreSQL/Redis testi ve web/native export başarılı. Son 429 değişikliği sonrasında ilgili iki dosyada 26 test, lint ve API derlemesi geçti; tam suite o değişiklikten sonra yeniden koşulmadı.
Son audit 21 Ekim: 18 high, 0 moderate, 0 critical. Kök duyurular braces/node-forge; bugün tekrar taranmış değildir.

```sh
npm run typecheck
npm run lint
npm run test:unit
npm run build
npm run build:native
```

Normal geliştirme: `npm run dev`. Metro EMFILE ile durursa, web export sonrası `python3 scripts/serve-preview.py` derlenmiş siteyi 127.0.0.1:8081 üzerinde alt rotalarla sunar; API ayrı `npm run api` ile çalışır. Statik önizleme yeni kodu otomatik derlemez. Kullanıcı sayfayı yenilemeden güncel kodu gördüğünü varsayma.

## Veri ve sırlar

`.env`, API anahtarı, DB kayıtları ve kişisel görselleri yazdırma veya dışarı aktarma. Kullanıcının hesap/dolap/kredi kayıtlarını silme, sıfırlama veya demo ile değiştirme. Testler geçici depolarda çalışmalı. API başlatmadan önce bekleyen iş varlığını değerlendir; üretim maliyeti oluşabilir. Kaynak paylaşımı için yalnız `npm run package:source` kullan; `.data`, `.env`, node_modules veya özel fotoğrafları Claude'a yükleme. Yerel kurtarma rehberi: `docs/BACKUP-RESTORE.md`.

Diğer kaynaklar: `docs/FIRST-PHOTO-TRIAL.md`, `docs/PROGRESS.md`, `docs/VERIFICATION.md`, `docs/DEPENDENCIES.md`.

## 24 Ekim — bakiye yüklemesinden sonraki tek canlı deneme

Kullanıcı ekran görüntüsünde $5 API bakiyesi ve auto-reload OFF gösterdi. Önceden işleme izni verilmiş tek başarısız avatarın kaynak fotoğrafıyla, aynı OpenAIImagesProvider kullanılarak bir doğrudan tanı denemesi yapıldı. Veritabanı, uygulama kredileri ve avatar kayıtları değiştirilmedi. İstek bu kez 429 yerine HTTP 400 döndü; görsel oluşmadı. Mevcut adaptör 400 hata gövdesini okumadığı için kesin alt neden bilinmiyor. İkinci ücretli/görsel çağrısı yapılmadı. API maliyetinin sıfır olduğu iddia edilmemeli; fatura kullanımı ölçülmedi.

Sıradaki teknik iş: 400 yanıtında özel metinleri/anahtarı ifşa etmeden sınırlı gövdeden hata kodu ve izin verilen parametre adını sınıflandırmak; model/istek uyumunu doğrulamak. Sonucu alınmamış kişisel avatarı READY sayma. Yeni canlı denemeyi açık kapsam ve sınırlı sayıyla yap; otomatik tekrar ekleme.


## 24 Ekim — HTTP 400 nedeni doğrulandı

Bir ek kontrollü canlı tanı isteği yapıldı. Kaynak PNG (482×715) geçerli; yanıt `invalid_value`, parametre `background`. Sağlayıcı mesajı transparent seçeneğinin desteklenmediğini belirtiyor. Bu hesap/endpoint üzerinde gpt-image-2 ile şeffaf çıktı isteği reddediliyor; bakiye veya moderasyon hatası değil. Hiçbir görsel oluşmadı, DB ve STYLIM kredileri değiştirilmedi. Ham sağlayıcı mesajı kaydedilmedi.

400 yanıtları artık 16 KiB/1 saniye sınırıyla sınıflandırılıyor; yalnız izin verilen kod/parametreler ve sabit Türkçe açıklamalar kullanıcıya dönüyor. Otomatik yeniden deneme yok. Model değişimi henüz yapılmadı; kullanıcıya gpt-image-1.5 ile tek deneme seçeneği sunuldu. Bu model için kodda 1 Aralık 2026 kullanım sonu kontrolü mevcut; uzun vadeli çözüm sayılmamalı.


## 24 Ekim — onaylı gpt-image-1.5 denemesi

Kullanıcı model değişimini ve mevcut kaynak fotoğrafıyla tek canlı denemeyi açıkça onayladı. Yerel model ayarı gpt-image-1.5 olarak güncellendi, API yeniden başlatıldı ve /capabilities üzerinden doğrulandı. OpenAIImagesProvider.createAvatar bir kez çağrıldı; sağlayıcı HTTP 400 güvenlik/moderasyon reddi döndürdü. Görsel üretilmedi. Ham hata metni ve kişisel kaynak kaydedilmedi; DB, avatar durumu ve STYLIM kredi kayıtları değiştirilmedi. API ücretinin sıfır olduğu doğrulanmadı.

Bu ret sonrasında aynı isteği farklı araç/model/prompt üzerinden yeniden deneme yapılmadı ve yapılmamalı. Reddin hangi görüntü/prompt ayrıntısından kaynaklandığı bilinmiyor; kullanıcıya fotoğrafında belirli bir ihlal olduğu iddia edilmemeli. Önceki background uyumsuzluğundan farklı bir sağlayıcı reddi. gpt-image-1.5 kodda 1 Aralık 2026 sonlandırma kontrolüne tabi. Gerçek avatar/giysi akışı hâlâ başarıyla doğrulanmış değil.


## 24 Ekim — bağımsız tam-fotoğraf kalite deneyi

`npm run tryon:evaluate -- --help` ile yeni araç kullanılabilir. `apps/api/src/tryon-evaluation/` altında FASHN tryon-max adaptörü, özel dosyalarda işlem kaydı, tek POST + GET ile devam ve internetsiz karşılaştırma raporu var. Varsayılan yalnız yerel kontroldür. Uygulama sağlayıcısına, veritabanına, hazırlama kuyruğuna ve dolap katmanlarına bağlanmadı. Gerçek kıyafet kalitesini kanıtlamak için ayrı deneydir; bir katman sağlayıcısı değildir.

FASHN anahtarı bulunmadı. Hiçbir FASHN canlı çağrısı yapılmadı, kişisel fotoğraf aktarılmadı ve yeni ücret oluşturulmadı. Kontrollü testler sentetik geometrik görseller kullanır; bunları gerçek kıyafet başarısı gibi sunmayın. Reddedilmiş önceki OpenAI isteğini buraya taşıyarak yeniden denemeyin. Yeni, kullanım hakkı ve gönderim izni olan referanslarla bağımsız test gerekir. Ayrıntılar: `docs/TRYON-EVALUATION.md`.

Önceki ilerleme yüzdeleri `docs/PROGRESS.md` içinde güncel başarı ölçüsü olmaktan çıkarıldı; gerçek görsel başarı kapısı hâlâ açık. Sıradaki öncelik yeni UI özelliği değil: erişim sağlandığında tek kişi–tişört kalite kanıtı, ardından katman mimarisi kararı.


## 20 Kasım — model geçişi (Claude)

Reset sonrası `npm ci` ile kurulum yenilendi; typecheck, lint ve 590 test geçti. OpenAI resmî belgeleri kontrol edildi: gpt-image-1.5 1 Aralık 2026'da, gpt-image-2 10 Şubat 2027'de kapanıyor. Edit referansı şeffaf arka planı gpt-image-2.5-sunburst/flare için resmî, gpt-image-2 için önizleme olarak belgeliyor; 2.6 ailesi için şeffaflık belgelenmemiş.

Varsayılan ve yerel `.env` modeli `gpt-image-2.5-sunburst` oldu. `gpt-image-2.5-flare` de seçilebilir. gpt-image-2 için kapanış kontrolü eklendi. 2.5 için `input_fidelity` gönderilmiyor (belgelenmemiş). Hiçbir canlı/ücretli istek yapılmadı; 2.5 hesap erişimi ve görsel kalitesi doğrulanmadı. Önceki güvenlik reddi alan fotoğraf yeni modelle tekrar denenmemeli; `moderation=low` kullanılmıyor. Sıradaki adım: kullanıcı onayıyla yeni, izinli kişi + tişört referanslarıyla tek kontrollü deneme.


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
