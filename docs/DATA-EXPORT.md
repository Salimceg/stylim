# Kayıtları dışa aktarma

Profilde **Kayıtlarımı dışa aktar** seçeneği dolap ve istek listesi bilgilerini, kombinleri, lookbook'ları, takvim planlarını, seyahat/paketleme kayıtlarını, kullanım geçmişini, değerlendirmeleri ve kredi hareketlerini bir JSON dosyası olarak verir. Hesap adı, e-posta ve kişisel notlar da dosyadadır. Görseller dahil değildir; dosyayı uygulamaya geri yükleme özelliği henüz yoktur. Bu işlem tam fotoğraf yedeği yerine geçmez.

Hesap modunda güncel kayıtlar yalnız sunucudan okunur. Sunucuya ulaşılamazsa eski cihaz kayıtları başarılı bir hesap aktarımı gibi sunulmaz. Demo modunda yalnız cihazdaki demo verisi aktarılır; `source` alanı bu ayrımı korur. Silinmiş parçaların sunucuda tutulan metadata'sı, kullanım geçmişindeki kimlikleri anlamlandırmak için `deletedAt` ile korunur.

## Dosya sözleşmesi

`GET /account/export` geçerli oturum ister. Yanıtta `Cache-Control: no-store` ve tarihli `Content-Disposition` dosya adı vardır. `format: "stylim-records"`, `version: 1`, `exportedAt`, `source`, `includesImages: false` alanları biçimi tanımlar. Endpoint yalnız oturum sahibinin kayıtlarını tek repository okumasından alır; query içindeki kullanıcı kimliğini kullanmaz.

Alanlar açık bir izin listesiyle oluşturulur. Şifre hash'i, oturum/refresh token'ları, dosya/depo yolları, kaynak fotoğraflar, hazırlanmış katmanlar ve ham sağlayıcı yanıtları aktarılmaz. Parça/kombin kimlikleri ve aralarındaki ilişkiler korunur. Görsel deposu okunmaz, sağlayıcı çağrılmaz, iş oluşturulmaz, kredi harcanmaz ve uygulamanın mevcut dolabı değiştirilmez. Hesap değişirse, oturum sona ererse veya pencere kapanırsa henüz teslim edilmemiş dosya iptal edilir. Kullanıcının daha önce indirdiği veya başka uygulamaya aktardığı bir kopya geri alınamaz.

## Web ve telefon

Web sürümü JSON Blob'unu tarayıcı indirmesine verir. Arayüz yalnız **İndirme başlatıldı** der; tarayıcının gerçekten diske kaydettiği varsayılmaz. Object URL 30 saniye sonra serbest bırakılır.

iOS/Android sürümü dosyayı uygulamanın özel cache dizinine yazar ve `expo-sharing` ile sistem paylaşım penceresini açar. Hedef uygulama dosyayı daha sonra okuyabileceğinden başarılı paylaşım çağrısından hemen sonra silinmez. Yalnız STYLIM'in bu iş için oluşturduğu, 24 saatten eski dosyalar **bir sonraki dışa aktarma girişiminde** temizlenir; bu süre otomatik zamanlanmış silme garantisi değildir. Yazım sonrası oturum değişimi veya paylaşım hatasında o yeni dosya temizlenir. Paylaşım penceresinin açılması, kullanıcının dosyayı kaydettiği anlamına gelmez. Telefon paylaşımı fiziksel cihazda henüz doğrulanmadı.

Dosya hazırlama sınırı 5.000.000 UTF-16 kod birimidir; bu bayt sınırı değildir. Daha büyük kayıt dosyasında açık hata gösterilir. Akış büyük hesaplar için sayfalı/stream export veya tam görsel arşivi sağlamaz.

## Doğrulama

10 Ekim 2026: 20 yeni shared/API/store/paylaşım sürücüsü testi geçti. Sahiplik, iç içe alan izin listeleri, silinmiş kayıt geçmişi, veri değiştirmeme, geciken oturum yanıtları, çevrimdışı hata, desteklenmeyen paylaşım, dosya boyutu ve hata temizliği kapsandı. Yalıtılmış mock hesapla tarayıcıdan indirilen gerçek JSON dosyası ayrıca ayrıştırıldı: 15 parça, 100 kredi, görsel/oturum alanları yok. Süresi dolmuş oturumda indirme düğmesinin kapalı olduğu görüldü. Kullanıcının gerçek hesabı ve fotoğrafları bu testte kullanılmadı.

[Expo Sharing](https://docs.expo.dev/versions/latest/sdk/sharing/) · [Expo FileSystem](https://docs.expo.dev/versions/latest/sdk/filesystem/)
