# Fotoğraftan kıyafet bilgisi önerileri

7 Ekim 2026. Deneysel özellik; canlı model doğruluğu henüz doğrulanmadı.

## Kullanım

Sunucunun yerel ayarında `AI_PROVIDER=openai` ve `OPENAI_GARMENT_METADATA=on` seçilir. Varsayılan `off`; mevcut özel ayarlar değiştirilmez. Sunucuyu yeniden başlatıp `npm run preflight` ile çalışan özelliklerin ayarla eşleştiğini kontrol et.

Yeni kıyafet yükleme ekranı ek analizi ve sağlayıcı ücretini açıklar. Fotoğraf işleme iznini alan güncel istemci ayrıca `metadataAnalysisConsent: true` gönderir. Sunucu yalnız özellik açıkken bu izni kaydeder. Eski istemciler, eski kuyruk kayıtları ve avatar hazırlığı kendiliğinden analiz kazanmaz. Wishlist fotoğrafı listeye eklenirken izin kaydedilir; analiz yalnız denemeye hazırlama sırasında yapılır.

Önce şeffaf kıyafet katmanı hazırlanır ve kontrol edilir. Ardından yalnız kıyafet kaynak fotoğrafı, en fazla 1024 piksele küçültülmüş JPEG olarak bir kez Responses API'ye gönderilir; avatar gönderilmez. `gpt-4.1-mini-2025-04-14` sabit model sözleşmesi kullanılır. `store: false`, araçsız istek, JSON Schema, 500 çıktı tokenı, 45 saniye toplam ağ sınırı ve 64 KiB yanıt sınırı vardır. `store: false` tüm sağlayıcı saklama politikalarının kapatıldığı garantisi değildir.

Analiz ayrı bir ücretli sağlayıcı çağrısıdır; uygulamanın bir kıyafet hazırlama kredisine dahildir. Gerçek maliyet, model hesabı erişimi ve doğruluk bu aşamada ölçülmedi. Otomatik yeniden deneme veya model değiştirme yoktur.

## Önerileri kullanma

Ad, kategori, tür, renk, desen, kesim ve boy ayrı öneri olarak saklanır. Mevcut parça bilgileri otomatik değiştirilmez. Düzenle ekranında öneriler incelenir; “Boş bilgileri önerilerle doldur” yalnız boş/belirtilmemiş alanları forma alır. Önceden girilmiş kesim ve diğer alanlar korunur. Ad önerisi ayrı düğmeyle seçilir. Kalıcı kayıt için normal Kaydet düğmesi gerekir; vazgeçmek önerileri uygulamaz.

Kategori farklıysa öneriler forma alınmaz. Hazır katmanın kategorisi değiştirilmez; kullanıcı doğru kategoriyle yeni yükleme yapabilir. Belirsiz bilgiler `unknown`, `null` veya boş renk listesi olarak kalır.

Analiz reddedilir, zaman aşımına uğrar veya geçersiz veri döndürürse hazırlanmış katman kaybolmaz: iş READY olur, bilgi önerisi alınamadığı belirtilir. Sırf bu nedenle görsel yeniden üretilmez veya uygulama kredisi yeniden kesilmez. Ham sağlayıcı hata metni saklanmaz.

## Doğrulama sınırı

Sentetik HTTP yanıtlarıyla istek biçimi, görsel dışındaki veri gönderiminin sınırlandırılması, şema, geçersiz değerler, ret/eksik yanıt, süre/boyut sınırı, izin kapsamı, aynı işi tekrar çağırmama ve mevcut bilgi/kredi koruma test edilir. Bu kontroller gerçek giysi tanıma başarısını kanıtlamaz. Canlı deneme ayrı test hesabı ve açıkça seçilmiş fotoğraflarla yapılmalıdır.

Resmî başvurular: [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [görsel girdiler](https://developers.openai.com/api/docs/guides/images-vision), [GPT-4.1 Mini model sözleşmesi](https://developers.openai.com/api/docs/models/gpt-4.1-mini). Bu model en yeni model olarak sunulmaz; uygulamanın sabit, yapılandırılmış görsel analiz adaptörüdür.
