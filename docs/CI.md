# CI ve yerel geliştirme kontrolleri

`.github/workflows/ci.yml`, proje kökü bir GitHub deposuna konulduğunda push, pull request ve elle başlatma olaylarında çalışır. Workflow Ubuntu 24.04 ve Node.js 24.16.0 kullanır. GitHub action referansları gözden geçirilen commit SHA'larına sabitlenmiştir.

## Pipeline

1. `npm ci`: lock dosyasından kurulum, decoder bridge, Prisma client üretimi ve shared derlemesi.
2. npm audit, Expo paket uyumu, TypeScript ve ESLint.
3. Harici servis istemeyen unit/HTTP testleri; canlı altyapı dosyası bu adımda açıkça hariç tutulur.
4. PostgreSQL 17 ve Redis 7 servisleri üzerinde canlı migration/BullMQ testleri.
5. Shared/API derlemesi, Expo web export, iOS ve Android JavaScript/Hermes export.
6. Yalnız `apps/mobile/dist` ve `apps/mobile/dist-native` çıktılarının, ayrı artifact olarak yedi gün tutulması.

Servisler healthcheck başarılı olana kadar bekletilir. CI kimlik bilgileri yalnız o çalıştırmanın geçici servislerine aittir; repository secret veya üretim hesabı kullanılmaz. Artifact kapsamı derleme klasörleriyle sınırlıdır, gizli dosyalar kapalıdır ve `.env*` açıkça dışlanır. `EXPO_NO_DOTENV=1`, Expo'nun yerel `.env` dosyalarını bundle'a yüklemesini önler. API verisi, fotoğraf deposu, `node_modules` veya tüm workspace artifact olarak yüklenmez.

## Yerel komutlar

Proje kökünde:

```sh
npm ci
npm run typecheck
npm run lint
npm test -- --exclude apps/api/test/infrastructure.test.ts
npm run build
npm exec --workspace @stylim/mobile -- expo export --platform ios --platform android --output-dir dist-native
```

Bağımlılık kurulumu ortak bir `node_modules` ağacını değiştirir. Aynı dizinde test/build veya başka kurulum çalışırken tekrar `npm ci` başlatılmamalıdır.

## PostgreSQL ve Redis ile canlı test

Yerel Docker servisleri için:

```sh
docker compose up -d postgres redis
export TEST_DATABASE_URL='postgresql://stylim:stylim_local_only@localhost:5432/stylim?schema=public'
export TEST_REDIS_URL='redis://localhost:6379/0'
node scripts/test-infrastructure.mjs
```

Docker Compose dışında çalışan geliştirme servisleri de aynı iki değişkenle kullanılabilir. Ayrı bir geliştirme/test veritabanı seçin. PostgreSQL hesabının kendi test schema'sını oluşturma ve kaldırma izni olmalıdır. `apps/api/test/infrastructure.test.ts` rastgele adlandırılan schema/queue kullanır ve PostgreSQL schema'sını sonunda kaldırır. Test, gerçek migration'ı uygular; eş zamanlı repository yazımlarını, değişmeyen satırların korunmasını, kalıcı BullMQ işlemesini, özel asset sahipliğini ve tekrar işlemde asset reuse davranışını kontrol eder.

`scripts/test-infrastructure.mjs`, iki değişken eksik veya URL protokolü geçersizse bağlantı kurmadan hata verir. Böylece canlı test komutu çalıştırılmış görünürken testlerin sessizce skip edilmesi önlenir. Normal `npm test` ise iki değişken verilmediğinde canlı testleri bilinçli olarak atlar.

## VS Code görevleri

**Terminal → Run Task** altında:

- **STYLIM: Kontroller**: typecheck, lint ve mevcut testler.
- **STYLIM: Web build**: shared/API/web çıktıları.
- **STYLIM: iOS + Android bundle kontrolü**: iki native platformun JavaScript/Hermes çıktıları.
- **STYLIM: PostgreSQL + Redis canlı testler**: env guard ile gerçek servis testleri.
- **STYLIM: Bağımlılık güvenlik denetimi**: güncel npm advisory denetimi.

Canlı test görevi VS Code sürecinin ortamını kullanır. `TEST_DATABASE_URL` ve `TEST_REDIS_URL` değişkenlerini tanımlanan terminalden `code .` ile editörü başlatın veya canlı test komutunu doğrudan değişkenleri tanımladığınız terminalde çalıştırın. Yalnız açık bir terminal sekmesinde sonradan `export` yapmak, zaten çalışan VS Code görevlerinin ortamını değiştirmez. Kimlik bilgilerini `tasks.json` içine yazmayın.

## Doğrulama sınırı

Workflow YAML'ı ve VS Code JSON'u yerelde parse edildi; helper'ın sözdizimi, env eksik/geçersiz durumlarda hata vermesi ve ESLint uyumu kontrol edildi. Projenin eşdeğer typecheck/lint/test/web/native komutları geliştirme sırasında yerelde çalıştırıldı; ayrıntılı sonuçlar ana [doğrulama kaydında](VERIFICATION.md) tutulur.

Bu workflow henüz GitHub üzerinde çalıştırılmadı. Dolayısıyla Ubuntu runner, container healthcheck, GitHub cache ve artifact yüklemesinin uçtan uca başarıyla tamamlandığı iddia edilmez. JavaScript/Hermes export, imzalı IPA/APK/AAB, fiziksel cihaz testi veya mağaza dağıtımı değildir.

Kaynaklar: [GitHub PostgreSQL servisleri](https://docs.github.com/en/actions/tutorials/use-containerized-services/create-postgresql-service-containers), [GitHub Redis servisleri](https://docs.github.com/en/actions/tutorials/use-containerized-services/create-redis-service-containers), [Expo CLI](https://docs.expo.dev/more/expo-cli/).
