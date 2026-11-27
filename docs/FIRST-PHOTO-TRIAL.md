# İlk kişisel fotoğraf denemesi

Bu rehber bir deneme planıdır. Gerçek OpenAI çağrısı ve kişisel fotoğrafta yüz/beden/kıyafet uyumu henüz doğrulanmadı. 3 Ekim'de eklenen karşılaştırma ekranı, yüklenen kaynak fotoğrafı hazır sonuçla elle incelemeyi sağlar; otomatik kalite onayı değildir.

## Hazırlık

1. Yerel sunucunun `.env` dosyasında `AI_PROVIDER=openai`, `OPENAI_IMAGE_MODEL=gpt-image-2.5-sunburst` ve kendi `OPENAI_API_KEY` değerini yapılandır. Anahtarı sohbete, mobil koda, `EXPO_PUBLIC_*` değişkenlerine veya kaynak paketine koyma. Repodaki mevcut sağlayıcı ayarlarının ayrıntıları [PHASE2.md](PHASE2.md) içinde.
2. Sunucuyu yeniden başlat. VS Code'da **STYLIM: Fotoğraf denemesi hazırlık kontrolü** görevini veya proje kökünde `npm run preflight` çalıştır. Ayarları, portu ve çalışan sunucunun sağlayıcı/CORS yanıtını kontrol eder; fotoğraf göndermez veya AI işlemi başlatmaz. Çıkan eksikleri düzelt. [Kontrolün kapsamı ve model geçiş notu](PREFLIGHT.md) burada açıklanır; başarı model erişimi veya canlı servis testi değildir.
3. Boş bir test hesabı kullan. Hazır avatar sabittir; mevcut demo avatarını kişisel avatarla değiştiren bir akış yoktur. Gerçek AI modu açıkken demo koleksiyonu eklemek bu nedenle engellenir. Önceden hazırlanmış hesapları silmeden koru.

## Demodan gerçek hesaba geçiş

Profilin üstündeki **Gerçek fotoğraf denemesine geç** düğmesi giriş/kayıt formunu açar. Demodan önceden çıkış gerekmez. Başarısız giriş demo kayıtlarını değiştirmez; başarılı giriş hesabın dolabına geçer ve demo düzenlemeleri hesaba aktarılmaz. Kıyafet ekleme ekranındaki **Kendi fotoğrafımla denemeye geç** düğmesi de profile gider. Giriş fotoğraf göndermez veya hazırlama başlatmaz.

## Bir avatar ve bir parçayla başla

1. Profilde avatar hazırlamayı aç. Yalnız kendinin bulunduğu, baş ve ayakları tam görünen, önden çekilmiş bir fotoğraf seç. Fotoğrafı ve dış hizmete işleme onayını kontrol ettikten sonra hazırlamayı başlat.
2. Hazır sonucu aç. “Yüklediğim fotoğrafı göster” ile kaynak fotoğraftaki yüz, saç, beden oranları ve duruşu karşılaştır. Kaynak önizlemesi küçültülmüş JPEG'dir; orijinal dosyanın birebir piksel kopyası değildir.
3. Dolaba önce tek kıyafet fotoğrafı ekle. Doğru kategoriyi seçip açık onayla hazırlamayı başlat. İlk denemede 30 fotoğraflık toplu hazırlık yerine tek sonucu değerlendir.
4. Hazır parçayı aç: avatar üzerinde, tek parça detayında ve açık/koyu zeminde incele. Kaynak fotoğrafla renk/desen/kesim ayrıntılarını karşılaştır; kenarlar, el/yüz üzerine taşma ve diğer katmanlarla örtüşmeyi kontrol et.
5. Avatar ve parça incelemesindeki **Sonucu değerlendir** bölümünde **Uygun buldum** veya **Sorun var** seç; gözlemini isteğe bağlı notla kaydet. Notlar hesabında korunur ve düzenlenebilir; son kayıt öncekinin yerini alır. Kaydetmek görseli yeniden hazırlamaz veya kredi kullanmaz.
6. Sonucu uygula, başka hazır parçaya geç ve geri dön. Avatarın aynı kalması ve yeni hazırlama işi oluşmaması gerekir. Sayfayı yeniden açınca hazır varlıklar ve değerlendirme notu korunmalıdır.

## Deneme kaydı

Dosya okunurken 20 saniye aşılırsa uygulama yeniden seçim yapmanı ister; bu aşamadaki hata hazırlama isteği göndermez ve kredi kullanmaz. Toplu seçimde bir dosyanın okunamaması grubun gönderimini durdurur. Fotoğrafı yeniden seçtikten sonra hazırlamayı açıkça yeniden başlat; otomatik tekrar gönderim yoktur.

Her denemede avatar/parça ve iş kimliklerini, seçilen kategoriyi, çalışan sunucunun `imagePreparation.model` / `quality` değerlerini, gözlenen hatayı ve sonucu kaydet. Hazırlık sırasında model değiştirme. Test raporlarına API anahtarı, oturum token'ı veya kişisel fotoğrafın base64 içeriğini ekleme.

| Kontrol | Kabul koşulu |
| --- | --- |
| Kimlik ve vücut | Kullanıcının incelemesinde yüz, saç ve beden oranları kabul edilebilir |
| Kaynak kıyafet | Renk, desen, kesim ve belirgin ayrıntılar korunmuş |
| Katmanlar | Parça kendi bölgesinde; yüzü ve ilgisiz alanları boyamıyor |
| Tekrar kullanım | Hazır parçayı tekrar seçmek veya görüntülemek yeni iş oluşturmuyor |
| Kredi | Başarılı ilk avatar 5, ilk parça 1 uygulama kredisi; inceleme ve hazır kombin değişimi 0 |
| Hata | Başarısız işin uygulama kredisi tek kez iade ediliyor; açık yeniden deneme ayrı işlem |

Uygulama kredileri harici sağlayıcının faturası değildir. Yeniden hazırlama harici hesapta yeniden ücret oluşturabilir; sonuç zayıfsa kendiliğinden tekrar gönderilmez. Karşılaştırma fotoğrafını açmak yalnız STYLIM sunucusundan görüntü alır, OpenAI isteği göndermez.

## Karşılaştırmanın veri sınırı

Kaynak yalnız kullanıcı düğmeye bastığında JWT/sahiplik denetimli `/assets/:id/preview` üzerinden alınır. Sunucu metadata'yı kaldırıp uzun kenarı en fazla 1280 piksel olan, en fazla 2 MiB JPEG üretir. Yanıt `no-store` taşır; istemci kaynak önizlemesini gardırop store'una veya kalıcı hazır görsel önbelleğine yazmaz. Gizle/kapat, hesap veya kaynak değişimi ekran state'ini temizler; geciken yanıt başka incelemede gösterilmez. Kapanmış ekranın devam eden indirmesi en fazla 20 saniyelik sınır içindedir ve sonucu atılır.

Yapılan yerel testler ve henüz yapılmayan canlı/cihaz kontrolleri [VERIFICATION.md](VERIFICATION.md) içinde ayrı tutulur.
