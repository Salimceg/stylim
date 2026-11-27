# Bağlantı ve oturum kurtarma

17 Ekim 2026 güncellemesi. Bu akış API hesabı içindir; cihazdaki demo alanı bağımsız çalışır.

## Kullanıcı akışı

- Profilde “Şifremi değiştir”, mevcut şifreyi doğrulayıp yeni şifre belirler. Başarıda bütün eski oturumlar iptal edilir; bu cihazın hazır dolabı korunur ve “Yeniden giriş yap” yeni şifreyi ister. Diğer cihazlar bir sonraki sunucu isteğinde yeniden giriş durumuna geçer. Ağ kesintisinde şifre isteği otomatik tekrarlanmaz; sunucu işlemi tamamlamış olabilir. Yeni şifreyle giriş sonucuna göre işlem kontrol edilir. Bu özellik unutulan şifre kurtarma veya e-posta doğrulama sağlamaz.

- Sunucuya ulaşılamazsa dolap silinmez. Bu cihazda önceden hazırlanmış parçalarla kombin değiştirilebilir. Üstte yeniden deneme, profilde son başarılı eşitleme zamanı görünür.
- Oturum yenilenemiyorsa “Yeniden giriş yap” mevcut hesabın e-postasına bağlı bir form açar. Yanlış şifre dolabı değiştirmez. Form kapanınca şifre bileşen belleğinden çıkar; store veya kalıcı depoya yazılmaz.
- Aynı hesaba başarılı giriş, ilk eşitleme başarısız olsa bile mevcut dolabı korur. Başka kullanıcı kimliğiyle girişte önceki hesabın dolabı yeni hesaba taşınmaz.
- Sekmenin oturum bilgisi kaybolduğunda önceden saklanan dolap korunur ve yeniden giriş istenir. Bilinçli “Oturumu kapat” işlemi ise yerel hesap durumunu temizler; sunucudaki kayıtlar kalır.
- Çıkış isteği sunucuya ulaştığında o girişe bağlı access/refresh token'ları hemen iptal edilir. Başka cihazların girişleri korunur. Çevrimdışı çıkış yerel temizlemeyi yine yapar; sunucuya bildirilemeyen iptal için uzaktaki token'ların iptal edildiği varsayılmaz. Eski sürümün oturuma bağlanmamış access token'ı, geçerli refresh token varsa otomatik yenilenir.
- Kayıt, düzenleme ve yeni fotoğraf hazırlama çevrimdışı işlem kuyruğuna alınmaz. Oturum sona ermişken sunucuya yeni işlem gönderilmez. Yeniden bağlanma yalnız güncel durumu okur; yarım kalan fotoğraf gönderimini veya kredi harcayan hazırlamayı kendiliğinden tekrarlamaz.

## Kurtarma davranışı

Aynı hazırlama işi için açık yeniden deneme isteği devam ederken art arda tıklamalar ikinci istek göndermez. Wishlist üzerinden yeniden deneme de bu korumayı kullanır. Bağlantı hatası sonrası kullanıcı tekrar deneyebilir; otomatik ücretli yeniden deneme yapılmaz. Başarısız denemenin uygulama kredisi sunucuda bir kez iade edilir. Uygulama kredisi iadesi, harici sağlayıcının faturasında iade yapıldığı anlamına gelmez.

Sunucu bir değişiklik isteğine başarı yanıtı verdikten sonra dolap eşitlemesi kesilirse **Kaydın alındı, dolabını eşitle** bildirimi gösterilir. Yeni değişiklik göndermeden önce **Şimdi eşitle** kullanılır; bu yalnız güncel durumu indirir. Hazır parçaları denemek serbesttir. Kabul edilmiş işlem işareti aynı hesabın cihaz kaydında korunur; uygulamayı yeniden açmak işlemi tekrar göndermez. Eşitleme başarıyla tamamlanınca yeni değişiklikler açılır. Oturum bitmişse önce yeniden giriş yapılır. Başka hesaba geçiş bu işareti taşımaz.

Bu ayrım yalnız başarı yanıtı gerçekten alınmış işlemler için kesindir. İsteğin kendi yanıtı ağda kaybolursa sunucunun işlemi tamamlayıp tamamlamadığı bu işaretle belirlenemez; uygulama başarı iddiasında bulunmaz ve otomatik tekrar göndermez. Değişiklikten önce başlayan eski bir eşitleme de sonradan gelip kabul edilmiş işlem işaretini silemez.

Geçici ağ, zaman aşımı, 429 veya 5xx hatası refresh token'ı silmez. Refresh endpoint'inin kesin 401/403 yanıtı yeniden giriş durumuna dönüşür. Eş zamanlı istekler tek token yenilemesini paylaşır; hesap değişimi eski yenilemeyi yeni hesaptan ayırır. Normal JSON isteklerinde 15 saniyelik toplam sınır yanıt başlıklarını, yenilemeyi ve gövde okumasını kapsar.

Uygulama açıkken bağlantı sorunu sonrasında okuma denemeleri en sık 30 saniyede bir yapılır. Bağlı hesaptaki aktif hazırlama işleri yaklaşık 1,8 saniyede, diğer hesap durumu 60 saniyede kontrol edilir. Uygulamaya dönüş ve açık “Şimdi eşitle” işlemi de eşitleme başlatır. Eş zamanlı eşitleme tıklamaları birleştirilir. Oturum sona ermişse otomatik okumalar giriş yapılana kadar durur.

`apiOnline` son başarılı hesap eşitlemesini ifade eder; cihazın tüm internet bağlantısının anlık ölçümü değildir. Son eşitleme zamanı kalıcıdır; devam eden işlem ve oturum hatası bayrakları her açılışta yeniden değerlendirilir. Daha yeni başarılı snapshot geldikten sonra geciken eski snapshot veya hata uygulanmaz. Hesap değişimi, eski işlemin yeni hesabın verisini veya bekleme göstergesini değiştirmesini engeller. Kaynak fotoğraf incelemesinde keşfedilen oturum bitişi de aynı giriş yolunu açar.

## Doğrulama sınırı

Sentetik istemci/store testleri; bağlantı geri gelmesi, dolap koruma, yanlış şifre, hesap ayrımı, geciken yanıtlar, zaman aşımı ve tekrar gönderilmeyen işlemleri kapsar. Yerel tarayıcı kontrolü ayrı mock hesap/veri dizininde masaüstü ve 390 × 844 görünümde yapıldı. Yanlış şifre Türkçe gösterildi; form kapanınca şifre temizlendi; başarılı giriş aynı dolabı ve krediyi korudu. Gerçek OpenAI işlemi, fiziksel cihaz depolaması ve üretim ağ yükü bu kontrollerin kapsamı dışındadır. Güncel sonuçlar [VERIFICATION.md](VERIFICATION.md) içindedir.


## Cihazdaki görsel dosyası eksikse

Uygulama yeniden açılırken bulunamayan avatar veya kıyafet dosyası bir hazırlama hatasına çevrilmez. Sunucudaki READY kaydı korunur. Avatar ekranında **Görseli geri yükle**, parça detayında **Hazır görseli indir** kullanılır; bunlar mevcut hesabı eşitleyip hazır görseli indirir. Yeni fotoğraf göndermez, AI hazırlığı başlatmaz ve kredi kullanmaz. Oturum süresi dolduysa önce yeniden giriş gerekir. Eksik kıyafet katmanı indirilene kadar üzerinde deneme ve kaydırma seçimine alınmaz.

Büyük koleksiyonlarda mevcut yerel referanslar ortak bellek önbelleğinin boyutundan bağımsız olarak yeniden kullanılır. Hesap değişimindeki dizin temizliği bitmeden yeni oturum görseli dosyaya yazılmaz.
