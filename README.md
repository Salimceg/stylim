# STYLIM

**24 Ekim:** Gerçek kişi–kıyafet sonucu henüz doğrulanmadı. Yeni [bağımsız görsel kalite denemesi](docs/TRYON-EVALUATION.md) varsayılan olarak yalnız yerel kontrol yapar; tam-fotoğraf sonucunu dolap katmanı saymaz. Canlı FASHN denemesi için ayrı erişim ve uygun yeni referanslar bekleniyor.

Güncel kapsam ve kalan kritik işler: [İlerleme durumu](docs/PROGRESS.md). 24 Ekim kontrolünde 590 unit/HTTP/fixture testi, typecheck ve lint geçti; görsel kalite kabulü hâlâ açık. Sunucunun kabul ettiği işlemden sonra eşitleme kesilirse kayıt tekrar gönderilmez; uygulama güncel durumu indirmeyi ister. Son canlı PostgreSQL/Redis kontrolündeki üç test 21 Ekim'de geçti.

Yerel sunucu için doğrulanan kayıt + görsel yedeği ve yeni klasöre kurtarma: [Yedekleme rehberi](docs/BACKUP-RESTORE.md).

10 Ekim: Profilde görselsiz JSON kayıt aktarımı eklendi ([kapsam ve kullanım](docs/DATA-EXPORT.md)); “Bugün giydim” ve hızlı planlama cihazın takvim gününü kullanır. Güncel doğrulama ve açık bağımlılık uyarıları [VERIFICATION.md](docs/VERIFICATION.md) içindedir.

Kendi avatarının üzerinde kıyafetleri anında değiştirebildiğin kişisel giyinme odası. Bu depo, fotoğraf görünümündeki hazır demo koleksiyonunu ve ikinci aşamada eklenen deneysel kişisel görsel hazırlama, kalıcı önbellek ve altyapı kontrollerini içerir.

**Ana prensip:** AI yalnız avatar veya kıyafet hazırlanırken kullanılır. Kaydırma, kayıtlı kombin yükleme, karıştırma ve planlama hazır asset kimlikleriyle çalışır. Kombin başına görsel üretimi yapılmaz.

## Hemen aç

Node.js 22.13+ ve npm gerekir; yerel doğrulama Node 24.16.0 / npm 11.13.0 ile yapıldı. Varsayılan mock modunda ücretli API anahtarı gerekmez.

```sh
npm ci
npm run dev
```

Mevcut `npm install` komutu da kullanılabilir; tekrarlanabilir kurulum için repodaki lock ile `npm ci` tercih edilir. Kurulum, gerekli compatibility bridge'i uygular, Prisma client'ı üretir ve shared paketini derler.

- Uygulama: http://localhost:8081
- API sağlık kontrolü: http://localhost:4000/health
- “Demo dolabını keşfet” çevrimdışı örnek koleksiyonu açar.
- “Hesap oluştur” yerel API üzerinde kayıt açar. Yeni hesapta avatar hazırlayabilir veya Profilim > Demo koleksiyonunu ekle ile hesabı örnek koleksiyonla doldurabilirsin.

VS Code'da **Terminal > Run Task > STYLIM: Başlat** aynı komutu çalıştırır. Typecheck/lint/test, web build, native bundle ve canlı altyapı testi görevleri de hazırdır. Sunucu zaten çalışıyorsa ikinci bir örnek başlatma.

Kaynakları paylaşmak için **STYLIM: Kaynak ZIP oluştur** veya `npm run package:source` kullan. Projenin bir üst klasöründeki `STYLIM-source.zip` güncellenir. Komut tüm seviyelerde `.env` dosyalarını (örnek şablon hariç), özel veri depolarını, bağımlılıkları, derleme çıktılarını ve sembolik bağlantıları dışlar; ZIP bütünlüğünü ve dosyaların kaynakla bayt eşitliğini kontrol eder. Başarısızlıkta önceki paket korunur. Yerel `zip` ve `unzip` araçları gerekir.

Sunucu adresi değişince yeni export al ve çalışan geliştirme sunucusunu yeniden başlat. Metro önbelleği artık `EXPO_PUBLIC_API_URL` değerine göre ayrılır; başka test sunucusu için derlenmiş adres yeni pakete taşınmaz.

Gerçek fotoğraf denemesine geçerken **STYLIM: Fotoğraf denemesi hazırlık kontrolü** veya `npm run preflight`, eksik ayarları ve çalışan yerel API'yi ücretli işlem başlatmadan kontrol eder. Mock modunda “eksik” sonucu beklenir. [Hazırlık kontrolü rehberi](docs/PREFLIGHT.md).

## Telefonda

```sh
npm run mobile
```

Expo'nun verdiği QR kodunu uygun Expo Go sürümüyle aç. Geliştirme derlemesi gerekiyorsa `npx expo run:ios` veya `npx expo run:android` komutunu `apps/mobile` içinden kullan. Telefon ile bilgisayar aynı yerel ağda olmalı. API hesabını telefonda kullanmak için `apps/mobile/.env.example` dosyasını `.env` olarak kopyala ve `EXPO_PUBLIC_API_URL` içindeki localhost yerine bilgisayarın LAN IP'sini yaz. Metro'yu yeniden başlat. Çevrimdışı demo API adresi gerektirmez.

iOS/Android JavaScript/Hermes export kontrolü, fiziksel cihaz veya imzalı uygulama testi değildir. Bu çalışmada fiziksel cihaz ve App Store/Play Store dağıtımı yapılmadı.

Fotoğraftan otomatik bilgi önerileri için isteğe bağlı analiz adaptörü eklendi. Varsayılan kapalıdır; yeni yüklemelerde ayrıca bildirilen izin ve ek sağlayıcı işlemi gerektirir. Öneriler mevcut bilgilerin üzerine yazılmaz. [Kurulum ve doğrulama sınırları](docs/GARMENT-ANALYSIS.md).

## Uygulanan akışlar

- Sabit 1024 × 1536 fotoğraf görünümünde demo avatarı; 5 üst, 5 alt, 3 ayakkabı ve 2 gözlük. 16 şeffaf PNG uygulamayla paketlenir; eski demo kayıtları da yeni görünüme geçer.
- Avatar önizlemesi, fotoğraf kadraj rehberi, dosya kontrolü, açık işleme onayı, hazırlık aşaması ve hata sonrası aynı/yeni fotoğrafla yeniden deneme ekranı.
- Vücut bölgesinde sağ/sol kaydırma; kategori ve önceki/sonraki düğmeleri; gözlüksüz seçenek.
- Bağımsız SVG veya hazırlanmış şeffaf PNG/WebP katmanları, yerel asset önbelleği, reduced motion desteği.
- Dolapta kategori, favori ve kişisel değerlendirme filtreleri; ad, renk, tür, desen ve kesimle Türkçe arama; silme ve üzerinde deneme.
- Türkçe tür/desen/kesim/boy seçenekleri, beş renge kadar seçim ve özel renk koduyla parça düzenleme. Düzenleme görseli yeniden üretmez, kredi kullanmaz. Gerçek fotoğraftan henüz çıkarılmamış bilgiler belirtilmemiş olarak kalır.
- Hazır parçayı kombini değiştirmeden avatar üzerinde inceleme; parçayı gizle/göster, tek parça detayı ve açık/koyu zemin. İnceleme kredi kullanmaz.
- API hesabında avatar/kıyafet sonucunu yüklenen kaynak fotoğrafla karşılaştırma; fotoğraf yalnız açık istekle gösterilir, kapatılınca ekrandan temizlenir ve kalıcı istemci önbelleğine yazılmaz.
- Hazır avatar ve parçalar için kişisel sonuç değerlendirmesi: uygun/sorun var seçimi, isteğe bağlı not ve son değerlendirme tarihi. Kayıt hesapta veya demoda korunur; görseli değiştirmez ve kredi kullanmaz. Bu kayıt otomatik kalite onayı değildir.
- Tekli/toplu fotoğraf seçimi (toplam en fazla 30), göndermeden önce önizleme ve her parça için ad/kategori düzenleme, kredi üst sınırı, açık gönderim, kalıcı hazırlama kuyruğu ve başarısız işi yeniden deneme.
- Kombin kaydetme/açma/favori, karıştırma ve beğeni geri bildirimi.
- Lookbook, takvim, wishlist denemesi ve mevcut asset'i koruyarak dolaba taşıma.
- Örnek hava durumu, kurala dayalı öneri, seyahat/günlük kombin ve tekilleştirilmiş valiz listesi.
- Bugün giydim kaydı, kullanım analitiği ve AI Credits hareketleri.
- E-posta/şifre, bcrypt, JWT, dönen refresh token ve kullanıcı sahipliği denetimi.
- Bağlantı kesilince dolabı koruma, son eşitleme zamanı, aynı hesapla yeniden giriş ve eski isteklerin hesap değişiminde iptali. [Kurtarma davranışı](docs/RECOVERY.md).

## Mock ve deneysel AI kapsamı

Hazır demo koleksiyonu built-in imagegen ile oluşturulmuş hayali bir yetişkin model ve ayrı kıyafet fotoğraflarından oluşur. Kişisel fotoğraflar kullanılmadı. Görseller açılışta yerelleştirilir; kaydırma sırasında yeni görsel isteği yapılmaz. Kaynak/hedef koordinatları render sırasında sabit hizalama uygular; bu katalog, kişisel fotoğraftan doğru beden/kimlik eşleştirmenin kanıtı değildir. İstemler ve sınırlar [gerçekçi demo notlarında](docs/REALISTIC-DEMO.md).

Varsayılan `AI_PROVIDER=mock`, yüklenen kişiyi yeniden oluşturmayan moda illüstrasyonu ve kıyafet şablonları üretir. Fotoğraf doğrulanıp saklanır; mock sonuç gerçek fotoğrafın segmentasyonu gibi sunulmaz.

İkinci aşamada `OpenAIImagesProvider` eklendi. Sunucuda açıkça etkinleştirildiğinde, kullanıcının fotoğraf işleme onayını ve gerekli kaynak fotoğrafı ister; tek avatar veya tek şeffaf kıyafet katmanı hazırlar. OpenAI modu için belirtilmeyen model `gpt-image-2.5-sunburst`; `gpt-image-2.5-flare` ve kapanış tarihlerine kadar eski `gpt-image-2` / `gpt-image-1.5` açıkça seçilebilir. Anahtar eksikse veya sağlayıcı/model/kalite geçersizse sessizce başka moda geçmez. Model ve istek biçimi ayrıntıları [hazırlık rehberinde](docs/PREFLIGHT.md). Hazır avatar, kombin değişiminde yeniden üretilmez. Boyut, görünürlük, şeffaf arka plan ve kategori sınırı kontrolleri vardır; çok silik sonuçlar ve avatarın tüm arka planını kaplayan pus reddedilir. Bu kontroller yüz benzerliği, doğru kıyafet çıkarımı veya gerçekçi giyim kalitesini kanıtlamaz.

**24 Ekim canlı OpenAI denemeleri başarılı görsel üretmedi.** gpt-image-2 isteği şeffaf arka plan parametresinde; onaylı tek gpt-image-1.5 denemesi güvenlik filtresinde reddedildi. Sağlayıcı sözleşmesi ayrıca yapay yanıtlar ve kontrollü görsel fixture'larıyla test edildi. Gerçek fotoğraflarla semantik/görsel kalite henüz doğrulanmadı. Otomatik kategori/renk/fit çıkarımı da tamamlanmış bir ürün özelliği değildir. Hava durumu mock'tur; ödeme ve sosyal özellikler yoktur. Ayrıntılar [ikinci aşama notlarında](docs/PHASE2.md).

[İlk kişisel fotoğraf denemesi](docs/FIRST-PHOTO-TRIAL.md), boş hesapla tek avatar + tek parça denemesini ve kaynak/sonuç karşılaştırmasını anlatır. Gerçek AI modu açıkken demo koleksiyonu eklenemez; hazır demo avatarı mevcut hesapta kişisel avatara dönüştürülmez.

## Kalıcılık ve gizlilik

Varsayılan backend, atomik dosya deposu ve kalıcı yerel kuyruk kullanır. Dosya deposu tek API süreci içindir. PostgreSQL/Prisma ve BullMQ/Redis profili, izole PostgreSQL 17 + Redis 8 servisleriyle canlı olarak doğrulandı. Repodaki Docker Compose ve CI ise Redis 7 tanımlar; GitHub CI henüz uzaktan çalıştırılmadı.

Prisma artık yalnız eklenen/değişen/silinen satırları yazar. Ancak her işlem hâlâ tüm veri kümesini yükler ve yazıcılar ortak advisory lock kullanır; yüksek hacimli üretim için alan/kullanıcı bazlı sorgulara ayrılması gerekir. S3 adaptörü vardır; gerçek bucket, IAM ve bulut işletimi doğrulanmadı.

API fotoğrafları varsayılan olarak `apps/api/.data/assets` altında özeldir; `/assets/:id` JWT ve sahiplik ister. Native raster katmanlar uygulamanın özel Documents alanında dosyaya alınır; büyük base64 değerleri store'a yazılmaz. Web, data URI saklamaya devam eder. Native token'lar SecureStore'da, web token'ları sessionStorage'da tutulur. Sekme kapanınca tekrar giriş gerekebilir. Yerel disk cache'i fiziksel cihazda henüz doğrulanmadı.

## Yapı

```text
apps/mobile/      Expo Router + React Native + Zustand
apps/api/         NestJS + auth + domain + providers + jobs + storage
packages/shared/  Modeller, demo asset'leri ve saf kombin mantığı
apps/api/prisma/  PostgreSQL schema ve SQL migration
docs/             Mimari, API, kapsam ve doğrulama notları
.vscode/          Başlatma ve kontrol görevleri
.github/          GitHub CI workflow
```

## Doğrulama

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run audit:dependencies
```

Native bundle kontrolü:

```sh
cd apps/mobile
npx expo export --platform ios --platform android --output-dir dist-native
```

Test kapsamı; auth/ownership, toplu yükleme, kalıcı işler, consent, tek sefer hazırlama, raster kalite kontrolleri, offline swipe, native dosya cache'i, kombin/plan/valiz akışlarını içerir. Canlı PostgreSQL/Redis testleri için iki `TEST_*` değişkeni gerekir; komutlar ve sınırlar [doğrulama kaydında](docs/VERIFICATION.md) ve [CI rehberinde](docs/CI.md).

## PostgreSQL ve Redis profili

Docker kurulu bir bilgisayarda:

```sh
cp .env.example .env
docker compose up -d
npm run db:generate
npm run db:migrate
```

`.env` içinde `DATABASE_DRIVER=prisma` ve `QUEUE_DRIVER=bullmq` seçip API'yi yeniden başlat. Docker kimlik bilgileri yalnızca yerel geliştirme içindir. Gerçek dağıtım; ayrı JWT secret, özel depolama, ağ/origin sınırları ve operasyonel doğrulama gerektirir.

[API sözleşmesi](docs/API.md) · [Mimari](docs/IMPLEMENTATION.md) · [İkinci aşama](docs/PHASE2.md) · [Bağımlılık kaydı](docs/DEPENDENCIES.md)
