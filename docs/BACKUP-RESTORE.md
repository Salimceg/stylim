# Yerel yedekleme ve geri yükleme

17 Ekim 2026. Bu araç `DATABASE_DRIVER=file`, `STORAGE_DRIVER=local`, `QUEUE_DRIVER=local` kurulumunun sunucu kayıtlarını ve kayıtlı görsellerini birlikte taşır. PostgreSQL, S3, BullMQ veya cihazın çevrimdışı demo alanını yedeklemez. Profildeki görselsiz JSON aktarımından farklıdır.

## Yedek oluşturma

1. Fotoğraf hazırlama işlerinin tamamlanmasını bekle. Bekleyen veya çalışan işler varsa araç işlemi reddeder.
2. API sunucusunu durdur. Araç çalışan sunucuyu kilitlemez; canlı yedekleme desteklenmez. Kopyalama sırasında veritabanı değişirse işlemi reddeder, ancak bu kontrol sunucuyu durdurmanın yerine geçmez.
3. Proje klasörü dışında, yalnız sana açık bir üst klasör hazırla. Aşağıdaki hedef adları örnektir; her yedek için yeni bir ad kullan.

```sh
mkdir -m 700 -p "$HOME/STYLIM-backups"
npm run backup -- create --output "$HOME/STYLIM-backups/backup-2026-10-17"
npm run backup -- verify --source "$HOME/STYLIM-backups/backup-2026-10-17"
```

`create`, API'nin normal ortam yükleme sırasını ve `DATA_DIR` ayarını kullanır. `.env`, JWT anahtar dosyası, geçici dosyalar ve veritabanında kayıtlı olmayan görseller kopyalanmaz. Ayarları ve gerekli hizmet anahtarlarını ayrı güvenli yerde sakla. Yedek bütün hesapları, parola hash'lerini ve özel fotoğrafları içerir: **şifreli değildir**. Dosyalar `0600`, klasörler `0700` izinleriyle oluşturulur; bu izinler disk şifrelemesi yerine geçmez. Yedeği kaynak ZIP'ine, Git'e veya herkese açık depolamaya ekleme.

SHA-256 ve dosya boyutu kontrolleri eksik/değişmiş içeriği saptar. Manifest imzalı değildir; kendisiyle birlikte değiştirilmiş kötü niyetli bir yedeğin güvenilirliğini kanıtlamaz. Yalnız kendi güvenilir yedeklerini kullan.

## Yeni klasöre kurtarma

API kapalıyken:

```sh
npm run backup -- restore --source "$HOME/STYLIM-backups/backup-2026-10-17" --output "$HOME/STYLIM-backups/recovered-2026-10-17"
```

Hedefin üst klasörü var olmalı, hedef klasörün kendisi henüz var olmamalıdır. Araç mevcut klasörün üzerine yazmaz; kaynak ve proje içindeki hedefleri reddeder. Önce tüm yedeği doğrular, sonra yeni klasöre kopyalar. Hata halinde yalnız kendisinin oluşturduğu yeni hedefi kaldırır. Veritabanı en son yazılır.

Kurtarılan klasörü kullanmak için API'nin `DATA_DIR` ayarını bu **mutlak yola** yönlendir ve API'yi yeniden başlat. Araç bu ayarı kendiliğinden değiştirmez. Önceki veri klasörünü doğrulama tamamlanana kadar koru. Hesabına giriş yapıp kredi, dolap, kombin ve görselleri kontrol et. Kayıtlar yedek tarihindeki durumdadır; sonraki değişiklikler geri gelmez.

Geri yükleme bütün refresh token kayıtlarını kaldırır ve hesapların oturum sürümünü artırır. Eski oturumlar yeniden kullanılamaz; mevcut şifreyle giriş gerekir. Yedekteki parola ve diğer kayıtlar korunur. Hazırlama işi başlatılmaz, sağlayıcı çağrısı yapılmaz.

## Sınırlar ve doğrulama

- Veritabanı en fazla 64 MiB; tek görsel 32 MiB; toplam veri 2 GiB; veritabanı dahil 20.000 dosya.
- Kayıtların kullanıcı sahipliği, yerel görsel referansları, dosya listesi, boyutları ve hash'leri doğrulanır. Bu kontrol tüm alanların iş kurallarını veya görsel kalitesini doğrulayan bir analiz değildir.
- Sembolik kaynak klasörü, görsel klasörü ve dosyaları reddedilir. Araç aynı makinede kötü niyetli bir sürecin eşzamanlı dosya sistemi değişikliklerine karşı bir izolasyon sınırı değildir.
- Manifest dışında kalan ek dosyalar geri yüklenmez. Komut özeti hesap/dosya sayısı ve yedekteki toplam veri boyutunu gösterir; oturum temizliği sonrası diskteki boyut farklı olabilir.
- 24 geçici veri testi: kayıt/görsel dönüşü, özel dosya izinleri, mevcut verinin korunması, bozuk içerik, hatalı manifest, eksik dosya temizliği, sembolik bağlantılar, sahiplik/referanslar, bekleyen hazırlık, boş veritabanı, eski oturum reddi ve yeniden giriş, CLI hata gizleme ve desteklenmeyen sürücü reddi.
- Kullanıcının mevcut veri klasöründe yedek/geri yükleme çalıştırılmadı. Üretim felaket kurtarma, bulut depolama ve fiziksel cihaz kabulü bu testlerin kapsamı dışındadır.
