# STYLIM API

10 Ekim güncellemesi: `GET /account/export` sürümlü, görselsiz JSON kayıt aktarımı sağlar; sözleşme ve teslimat sınırları [DATA-EXPORT.md](DATA-EXPORT.md) içinde. `POST /wear-logs`, isteğe bağlı tam sayı `utcOffsetMinutes` (-840…840, UTC'nin doğusunda pozitif) alır. `wornAt` UTC anı olarak korunur, `wornOn` sunucuda hesaplanan yerel takvim günüdür. Aynı kullanıcının aynı kombini aynı `wornOn` gününde tekrar göndermesi mevcut kaydı döndürür. Offset göndermeyen eski istemci UTC kullanır. `wornOn` body'den kabul edilmez. `wornOn` içermeyen eski kayıtlar karşılaştırma sırasında isteğin offset'i ile yorumlanır; eski kullanıcının o zamanki saat dilimi bilinmediğinden geçmişteki seyahat saati kesin olarak geri kazanılamaz. Mevcut kayıtlar topluca değiştirilmez. Yeni alan mevcut Prisma JSON verisindedir; SQL migration gerekmez.

Geliştirme adresi `http://localhost:4000`. JSON body kullanılır. Olağan istekler en fazla 64 KiB, tek fotoğraflı avatar/wishlist istekleri 9 MiB, toplu fotoğraf isteği 260 MiB kabul eder. Fotoğraf endpoint’lerinde JSON ayrıştırılmadan önce geçerli oturum denetlenir. Bunlar taşıma sınırlarıdır; her fotoğrafın 6 MB/25 MP sınırı ayrıca uygulanır. `/health`, `/capabilities`, kayıt, giriş, refresh ve logout dışındaki endpoint'ler `Authorization: Bearer <accessToken>` ister. Gönderilen userId kabul edilmez; kullanıcı token'dan bulunur. Kaynak yoksa veya başka kullanıcıya aitse 404 döner.

| İşlem                       | Endpoint                                                  |
| --------------------------- | --------------------------------------------------------- |
| Sağlık                      | GET /health                                               |
| Hazırlama sağlayıcısı       | GET /capabilities                                         |
| Kayıt / giriş               | POST /auth/register, POST /auth/login                     |
| Token yenileme / çıkış      | POST /auth/refresh, POST /auth/logout                     |
| Mevcut kullanıcı            | GET /auth/me                                              |
| Şifre değiştir             | POST /auth/password                                      |
| Hesap verileri              | GET /state                                                |
| Kayıtları dışa aktar         | GET /account/export                                      |
| Boş hesaba örnek koleksiyon | POST /demo/seed                                           |
| Avatar hazırla              | POST /avatar                                              |
| Toplu ekle                  | POST /wardrobe/bulk                                       |
| Parça düzenle / sil         | PATCH, DELETE /wardrobe/:id                               |
| Başarısız iş                | POST /jobs/:id/retry                                      |
| Sonuç değerlendirmesi        | PATCH /preparation-reviews/:kind/:id                      |
| Kombin oluştur              | POST /outfits                                             |
| Kombin değiştir / sil       | PATCH, DELETE /outfits/:id                                |
| Tercih kaydı                | POST /outfits/:id/feedback                                |
| Lookbook                    | POST /lookbooks; PATCH, DELETE /lookbooks/:id             |
| Takvim                      | POST /planner; DELETE /planner/:id                        |
| Wishlist                    | POST /wishlist; PATCH, DELETE /wishlist/:id               |
| Hazırla / satın al          | POST /wishlist/:id/try-on, /wishlist/:id/move-to-wardrobe |
| Örnek uyum puanı            | GET /wishlist/:id/compatibility                           |
| Seyahat                     | POST /trips; PATCH, DELETE /trips/:id                     |
| Paketleme                   | PATCH /trips/:id/packing/:itemId                          |
| Kullanım kaydı              | POST /wear-logs                                           |
| Kullanım analizi            | GET /analytics                                            |
| Örnek hava / öneri          | GET /weather; POST /recommendations                       |
| Özel varlık                 | GET /assets/:id                                           |
| Kaynak fotoğraf önizlemesi  | GET /assets/:id/preview                                   |

Kayıt body: `{ "name": "Deniz", "email": "deniz@example.com", "password": "en-az-8-karakter" }`. Yanıt kullanıcı, accessToken ve refreshToken içerir. Parola hash'i yanıtlanmaz. Refresh token'lar hash olarak saklanır, kullanımda döndürülür; eski token tekrar kullanılırsa aynı token ailesi iptal edilir.

Access token, `sid` ile refresh ailesine bağlıdır. Sunucunun kabul ettiği logout, o ailenin bütün access/refresh token'larını hemen geçersiz kılar; diğer cihaz girişleri korunur. Normal refresh rotasyonu ailenin henüz süresi dolmamış access token'larını bozmaz; eski refresh'in tekrar kullanılması aileyi iptal eder. Eski sürümün `sid` içermeyen access token'ı 401 alır, geçerli refresh ile güncellenebilir. Çevrimdışı çıkış cihazdaki veriyi temizler fakat sunucuya ulaşmayan iptal isteği uzak token'ı kendiliğinden iptal edemez.

Avatar: `{ "useMock": true }` veya `{ "image": { "base64": "…", "mimeType": "image/jpeg", "filename": "avatar.jpg" } }`.

`POST /auth/password`, geçerli oturum ve `{ "currentPassword": "…", "newPassword": "…" }` ister. Yeni şifre en az 8 karakter, bcrypt sınırı nedeniyle en fazla 72 UTF-8 bayt olmalıdır; aynı şifre reddedilir. Hatalı mevcut şifre veya geçersiz body 400, eş zamanlı başka bir şifre değişimi 409 döner. Başarı yanıtı `{ "ok": true }`; hesabın tüm refresh token'ları ve eski access token'ları iptal edilir. Bu cihazda da yeni şifreyle giriş gerekir. Dolap, hazır görseller, işler ve kredi değişmez. İstek mevcut auth hız sınırına tabidir. Şifre yenileme e-postası veya unutulan şifre kurtarma akışı değildir.

`/capabilities`, `aiProvider`, `providerLabel`, `requiresPhoto`, `externalProcessing`, `experimental` ve `canonicalSize` döndürür. OpenAI modunda ayrıca `imagePreparation: { model, quality }` vardır; başlangıçta seçilen ayarları bildirir, anahtar içermez ve canlı erişim kanıtı değildir. OpenAI modunda avatar/garment/wishlist yüklemelerinde `image` ve açık kullanıcı seçimine dayalı `externalProcessingConsent: true` zorunludur. Toplu yüklemede izin her `items[]` kaydına eklenir. `useMock` gerçek sağlayıcı modunda fotoğraf gereksinimini aşmaz. İzin kontrolü kredi düşümünden önce yapılır; sağlayıcı ve izin kaydı iş/veri üzerinde kalıcıdır. Anahtar yalnız sunucuda tutulur.

READY avatar değişmez. FAILED avatar yeniden fotoğraf gönderilerek hazırlanabilir; aynı avatar ID’si ve yeni iş ID’si kullanılır. Başarısız aynı kıyafet fotoğrafı açık izinle yeniden yüklendiğinde yeni iş açılır; READY kopyalar yeniden ücretlenmez. İş başladıktan sonra kategori değiştirilemez. Sağlayıcısı değişen, silinen veya yeni işle değiştirilmiş iş için retry 409 döner. Dış sağlayıcıda yarıda kalan iş otomatik yeniden gönderilmez; uygulama kredi iadesi dış sağlayıcının para iadesi anlamına gelmez.

`PATCH /preparation-reviews/:kind/:id`, `kind=avatar|item` için yalnız sahibinin READY kaydını değerlendirir. Body: `{ "verdict": "accepted" | "needs_work", "note": "İsteğe bağlı, en fazla 600 karakter" }`. Not kırpılır; tarih ve varsa son READY iş kimliği sunucuda atanır. Ek alanlar 400, hazır olmayan kayıt 409, eksik/silinmiş/başkasına ait kayıt 404 döner. Son değerlendirme `qualityReview` içinde saklanır ve `/state` ile eşitlenir; yeniden kaydetme öncekinin yerini alır. Bu işlem görsel, hazırlama durumu, iş, seçim veya kredi değiştirmez ve AI çağırmaz. Kişisel değerlendirme, otomatik kalite kanıtı veya yeniden hazırlama talebi değildir.

`POST /demo/seed`, dış hazırlama açıkken kayıt veya dosya yazmadan 409 döner. Kişisel fotoğraf denemesi boş, örnek avatar eklenmemiş hesapla başlar; eski hesapları silme/dönüştürme işlemi yapılmaz.

`GET /assets/:id/preview`, aynı JWT/sahiplik sınırında PNG/JPEG/WebP varlığın geçici JPEG önizlemesini döndürür. Uzun kenar en fazla 1280 piksel; küçük fotoğraflar büyütülmez. Metadata kaldırılır, yön düzeltilir ve şeffaflık beyaz zemine alınır. Çıktı en fazla 2 MiB, yanıt `Cache-Control: no-store` şeklindedir. SVG, animasyon, bozuk/yanlış etiketli veya 25 MP üzeri giriş 400 döner. Bu GET depoya kayıt, hazırlama işi, kredi veya sağlayıcı çağrısı oluşturmaz.

Toplu yükleme: `{ "items": [{ "name": "Tişört", "category": "TOP", "useMock": true }] }`. Fotoğraf için `useMock` yerine `image` ver. PNG, JPEG, WebP; her fotoğraf en fazla 6 MB, 25 milyon piksel ve her kenar en fazla 8000 piksel. İçerik decode edilir, mime eşleşmesi kontrol edilir, metadata kaldırılır. 30 görsel sınırı vardır. Aynı kullanıcı/avatar/kategori için normalize edilmiş aynı fotoğraf SHA-256 ile tekrar kullanılabilir.

Kombin: `{ "name": "Akşam", "topId": "…", "bottomId": "…", "shoesId": "…", "glassesId": null }`. Yalnızca sahibine ait READY ve doğru kategorideki parçalar kabul edilir. AI çağrısı yapılmaz.

Plan: `{ "outfitId": "…", "date": "2026-10-12", "title": "Akşam yemeği", "notes": "…" }`.

Seyahat: `{ "name": "Şehir molası", "destination": "İstanbul", "startDate": "2026-10-12", "endDate": "2026-10-16", "outfits": [{ "outfitId": "…", "date": "2026-10-12" }] }`. Paketleme: `{ "packed": true }`.

Uygulama `/state` ile metadata'yı eşitler; özel SVG/PNG/WebP asset'lerini kimliği doğrulanmış senkronizasyon isteğiyle önbelleğe alır. Web’de data URI, telefonda uygulamaya özel kalıcı raster dosyası kullanılır. Swipe handler içinde API çağrısı yoktur. `/assets/:id` ham storage adresini açığa çıkarmaz ve sahiplik denetler. Sağlayıcı değiştirilirken kanonik koordinatlar ve katman sırası korunmalıdır. Gerçek sağlayıcının deneysel sınırları: [PHASE2](PHASE2.md).
