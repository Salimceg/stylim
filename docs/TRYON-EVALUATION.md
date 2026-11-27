# Gerçekçi kıyafet denemesi: ayrı kalite değerlendirmesi

24 Ekim 2026. Bu araç geliştirici denemesidir; kullanıcıların dolap hazırlama işlerine bağlanmadı. Canlı FASHN sonucu henüz üretilmedi. Kod ve kontrollü yanıt testleri görsel kaliteyi kanıtlamaz.

## Neden ayrı?

STYLIM brifi değişmeyen avatar, bağımsız kıyafet katmanları ve ücretsiz anlık kombin değişimi istiyor. Kişi ve kıyafet fotoğrafından **tam fotoğraf** üreten bir try-on servisi bu sözleşmenin doğrudan yerine geçmez. Özellikle yüzün piksellerini değiştirebilir; iki ayrı çıktıyı üst üste koymak katman kombinasyonu değildir. Tam çıktıyı `processedAsset` alanına kaydetmek veya `READY` saymak hatalı olur.

Önce tek uygun kişi–tişört örneğinde görsel yeterlilik ölçülecek. Yüz, baskı, kesim ve duruş başarısızsa entegrasyon genişletilmeyecek. Başarılıysa ikinci ayrı karar: sabit avatar için kıyafet maskesi/örtüşme çıkarımı araştırmak veya kullanıcının onayıyla ücretli tam-fotoğraf deneme özelliği eklemek. Hiçbiri bu deneyin otomatik sonucu değildir.

## Hazırlanan sözleşme

- Servis: FASHN `tryon-max`, `balanced`, `1k`, tek çıktı. Belgelenen tahmin: **2 FASHN kredisi**; dolar tutarı değil. OpenAI bakiyesi kullanılamaz.
- Kaynaklar: komutta açıkça verilen iki yerel dosya. Uygulama veritabanı ve daha önce yüklenmiş fotoğraflar okunmaz.
- Gönderim öncesi: tek kare PNG/JPEG/WebP doğrulaması, yön düzeltme, EXIF/GPS kaldırma, en fazla 2048 piksel kenar ve 6 MiB. Görseller JPEG data URI olarak gönderilir.
- Çıktı: tek inline PNG. Servisin döndürdüğü URL'ler takip edilmez. Gerçek tüketim varsa `x-fashn-credits-used` başlığından kaydedilir; yoksa `null` kalır, sıfır varsayılmaz.
- Bir `POST /v1/run`; ardından yalnız `GET /v1/status/{id}`. Otomatik ücretli tekrar veya model değişimi yok. Güvenlik filtresini düşüren ayar ve özel prompt yok.
- Bağlantı koptuğunda kayıtlı prediction ID ile devam edilebilir. ID alınmadan kesildiyse kabul durumu belirsizdir; yeniden gönderilmez. Servis panelinden kontrol gerekir.
- Çıktı HTML raporu internet bağlantısı istemez. Kişi/kıyafet/sonuç, büyük sonuç görünümü ve insan değerlendirmesi için beş madde içerir. İnsan incelemesi otomatik olarak başarılı sayılmaz.

## Kullanım

Komutları proje kökünden çalıştır. Kullanım yardımı:

```sh
npm run tryon:evaluate -- --help
```

Önce yalnız yerel kontrol; anahtar, ağ ve ödeme gerekmez:

```sh
npm run tryon:evaluate -- --person /tam/yol/yeni-kisi.jpg --garment /tam/yol/tisort.jpg
```

Canlı deneme için ayrı FASHN erişimi ve bu servise gönderilmesine izin verilmiş uygun yeni referanslar gerekir. API anahtarını `apps/api/.env` içine `FASHN_API_KEY` olarak yerel editörde ekle; sohbete veya komut satırına yapıştırma. Anahtar mobil uygulamaya gitmez. Başka bir sağlayıcının güvenlik nedeniyle reddettiği isteği bu araç üzerinden tekrar göndermeyin. İlk deneyde kullanma hakkı olan, açıkça giyinik yetişkin katalog referansı ve ayrı ürün fotoğrafı seçilmeli; henüz böyle bir canlı deneme yapılmadı.

```sh
npm run tryon:evaluate -- --person /tam/yol/yeni-kisi.jpg --garment /tam/yol/tisort.jpg --live --allow-upload
```

`--live` ve `--allow-upload` birlikte gereklidir. Yeni bir çalıştırma yeni ücretli deneme demektir. Uygulamanın STYLIM kredi bakiyesi değişmez. Bu komut bu görev sırasında çalıştırılmadı.

Kayıtlı, kabul edilmiş bir denemeyi yeni üretim başlatmadan sürdür:

```sh
npm run tryon:evaluate -- --resume DENEME_KIMLIGI
```

Kayıtlar yalnız `apps/api/.data/tryon-evaluations/<kimlik>/` altındadır. Klasör 0700, dosyalar 0600 izinlidir. `record.json` işlem ID'sini, kaynak özetlerini, aşamayı ve tüketim bildirimini tutar; anahtar ve ham sağlayıcı hatası içermez. Rapor kişisel görselleri gömdüğü için özel dosyadır. `.data` kaynak ZIP'ine dahil edilmez.

Eşzamanlı devam işlemi `.lock` ile reddedilir. İşletim sistemi işlemi zorla öldürdüyse kilit kalabilir: çalışan deneme bulunmadığını doğrulamadan kilidi silmeyin. `submitting` aşamasında ID yoksa yeni POST göndererek kurtarmaya çalışmayın. Base64 sonuçların sağlayıcıdaki erişim süresi sınırlı olduğu için kabul edilmiş sonucu zamanında alın.

## Kabul ölçütleri

1. **Kimlik:** yüz, saç, cilt tonu ve görünür beden oranları korunuyor.
2. **Ürün:** tişörtün rengi, baskısı/yazısı, yakası, kolu ve boyu kaynakla eşleşiyor.
3. **Giydirme:** kıyafet vücut üzerine doğal oturuyor; eski kıyafet izi, bozuk el veya çift kol yok.
4. **Tekrarlanabilirlik:** ilk örneğin başarısı genellenmiyor; daha sonra açıkça seçilmiş farklı kesim/poz örnekleriyle sınanmalı.
5. **Ürün mimarisi:** başarılı fotoğraf, ücretsiz kombin için tekrar kullanılabilen şeffaf katman başarısı olarak raporlanmıyor.

İlk üç maddeden biri başarısızsa kalite denemesi başarısızdır. Yalnız API'nin 200 dönmesi veya PNG'nin açılması yeterli değildir. İndirilmiş bir çıktının karşılaştırmasını kaydetmek için raporu tarayıcıdan PDF yazdırabilirsin; onay kutuları uygulama veritabanına yazılmaz.

## Birincil kaynaklar

24 Ekim'de incelendi:

- [Try-On Max istek ve çıktı sözleşmesi](https://docs.fashn.ai/api-reference/tryon-max)
- [İşlem kimliği, durum sorgusu ve tüketim başlığı](https://docs.fashn.ai/api-overview/api-fundamentals)
- [Hata türleri](https://docs.fashn.ai/api-overview/error-handling)
- [Veri saklama](https://docs.fashn.ai/api-overview/data-retention-privacy)

Servis açıklamasına göre base64 çıktı 60 dakika erişilebilir; istek kaydı otomatik silinmez. Fotoğrafların bu servise aktarımı, yerel kontrolün dışında ve ayrıca açıkça etkinleştirilen bir adımdır.
