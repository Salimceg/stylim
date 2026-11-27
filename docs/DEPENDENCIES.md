# Bağımlılık güvenlik kaydı

## Güncel durum — 21 Ekim 2026

21 Ekim kontrolünde iki kök uyarı sürüyor: registry'de `braces` 3.0.3 ve `node-forge` 1.4.0. Güncelleme öncesi audit 0 critical, 0 moderate, 18 high. Expo uyum kontrolü altı yeni yama önerdi: Expo 57.0.30, router 57.0.28, metro-runtime 57.0.17, asset 57.0.20, constants 57.0.22 ve linking 57.0.13.

Eski lock üzerinden yapılan izole çözümleme decoder 0.2.2'yi geri getirdi; bu sonuç kurulmadı. Temiz geçici dizinde npm'nin ürettiği lock decoder 0.5.0'ı korudu. Lock sürüm/integrity alanları elle değiştirilmedi. Temiz çözümleme mevcut manifest aralıkları içinde AWS SDK, jose, Vitest ve başka transitif yamaları da güncellediğinden tam test, altyapı ve derleme doğrulaması tekrar yapıldı. 550 unit/HTTP/fixture testi, geçici PostgreSQL/Redis üzerinde üç entegrasyon testi, typecheck/lint, Expo uyumu, web ve iOS/Android Hermes export geçti. Kurulu ağaç audit sonucu da 0 critical, 0 moderate, 18 high; uyarılar bastırılmadı.

### 14 Ekim kaydı

14 Ekim tekrar kontrolü: npm audit sonucu **0 critical, 0 moderate, 18 high**. Registry'deki son `braces` sürümü 3.0.3, son `node-forge` sürümü 1.4.0; denetimdeki iki kök uyarı sürüyor. Denetim başarısızlığını gizleyen istisna eklenmedi.

Expo'nun önerdiği yeni yamalar uygulandı: Expo 57.0.28, expo-router 57.0.26 ve expo-sharing 57.0.23. İlk workspace kurulumu, override'a rağmen query-string altında decoder 0.2.2 getirerek üç moderate uyarıyı geri getirdi. Mevcut kurulum üzerinden `npm update` da bunu düzeltmedi. Manifestler temiz geçici dizinde npm ile yeniden çözümlendi; üretilen lock ve `npm ci` ile gerçek kurulum 0.5.0'a döndü. Sürüm/integrity alanları elle değiştirilmedi. Temiz çözümleme mevcut manifest aralıklarındaki diğer bağımlılıkları da güncelledi; bu yüzden tüm test/derleme ve geçici PostgreSQL/Redis kontrolleri yeniden çalıştırılır.

Kurulum script'i artık query-string'in gerçekten çözdüğü decoder sürümünü denetler; kökte düzeltilmiş paket olsa bile eski iç içe kopyayı reddeder. Gerçek 0.2.2 kurulumunda bu kapının başarısız olduğu, temiz `npm ci` sonrasında geçtiği doğrulandı. İzole fixture testleri eski kök kopyayı, eski iç içe kopyayı ve uyumlu sürümde tekrar çalıştırmayı kapsar. Kurulu gerçek query-string üzerinde Türkçe URL metni ve tekrarlı parametre ayrıştırması geçti. Yeni kurulumda Expo uyumu, typecheck/lint, 514 test, üç canlı PostgreSQL/Redis testi ve web/iOS/Android export başarılı.

Yeni denetimde `shell-quote` kritik uyarısı, `concurrently` alt bağımlılığına `1.12.0` override uygulanarak giderildi. `source-map-js` lock sürümü `1.2.2` olarak güncellendi. npm tarafından üretilen lock kullanıldı. `concurrently` hâlâ eski tam sürümü istediği için override gereklidir; parse/quote kullanan geliştirme komutu ayrıca doğrulanır. [Shell-quote duyurusu](https://github.com/advisories/GHSA-pqg4-j6r4-53mv), [source-map-js duyurusu](https://github.com/advisories/GHSA-68fv-2mgg-jv7q).

Güncel audit **0 critical, 18 high** bildiriyor. 18 sayı, iki kök duyurunun üst bağımlılıklara yayılmasıdır; 18 ayrı kök açık anlamına gelmez. `braces@3.0.3` derin iç içe glob kalıplarında stack exhaustion, `node-forge@1.4.0` ise RSA imza doğrulamasında hatalı ASN.1 kabulü duyurusuna tabidir. Registry ve duyuru sayfalarında bu tarihte düzeltilmiş sürüm bulunmadı. Expo/Metro araç zinciri bu paketleri taşıyor; production erişilebilirliğinin tam analizi yapılmadı. Uyarılar bastırılmadı, zorunlu CI audit adımı başarısız kalır. Bu kayıt temiz güvenlik onayı değildir. [Braces duyurusu](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm), [node-forge duyurusu](https://github.com/advisories/GHSA-86w9-cpqp-85rv).

10 Ekim'de `expo-sharing@57.0.22` eklendi; yalnız dışarı dosya paylaşımı kullanılır. O tarihte önerilen Expo 57.0.27, expo-asset 57.0.19, expo-constants 57.0.21, expo-linking 57.0.12 ve expo-router 57.0.25 yamalarıyla uyum denetimi geçti. 14 Ekim güncellemesi yukarıda kayıtlıdır. Önceki 28 Eylül sonucu aşağıda tarihsel kayıt olarak korunur; bugünün sonucu yerine kullanılamaz.

28 Eylül 2026 düzeltmesi, Node.js 24.16.0 ve npm 11.13.0 ile doğrulandı. Önceki `npm audit` sonucu 18 uyarıydı (3 high, 15 moderate); temiz lock çözümlemesi ve `npm ci` sonrasında **0 uyarı** kaldı. Bu sayı denetim anındaki npm advisory verisini temsil eder; uygulamanın tüm güvenlik özellikleri için garanti değildir.

## Uygulanan sürümler

| Bağımlılık yolu                                          | Önce  | Kilitlenen sürüm | Uyum kararı                                                                                                                    |
| -------------------------------------------------------- | ----- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Prisma 6 → `@prisma/config` → `deepmerge-ts`             | 7.1.5 | 8.0.0            | Prisma 6 korunarak yalnız alt bağımlılık override edildi. Prisma client üretimi, migration ve canlı PostgreSQL testleri geçti. |
| Expo Router 57 → `query-string` → `decode-uri-component` | 0.2.2 | 0.5.0            | Düzeltilmiş decoder kullanıldı; CommonJS/ESM geçişi için aşağıdaki küçük bridge eklendi.                                       |
| Expo config plugins → `xcode` → `uuid`                   | 7.0.3 | 11.1.1           | CommonJS `require` ve `v4()` API'sini koruyan güvenlik backport'u seçildi.                                                     |
| `vitest` ve `@vitest/mocker`                             | 3.2.7 | 4.1.11           | Bakımı süren, güvenlik düzeltmesini içeren en yakın ana sürüme geçildi; testler yeniden çalıştırıldı.                          |

Expo 57, React Native 0.86 ve Prisma 6 ana sürümleri korundu. `npm audit fix --force` tarafından önerilen eski Expo/Router/Prisma sürümlerine dönüş uygulanmadı. Override'lar yalnız monorepo kökündeki `package.json` içindedir; npm, workspace manifestlerindeki override'ları çözümlemeye katmaz. [npm override belgeleri](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/#overrides)

## Neden temiz lock çözümlemesi gerekti?

Bu projede npm 11.13.0 ile mevcut lock/kurulu workspace ağacı üzerinden yapılan `npm install`, eklenen override'lara rağmen eski transitif sürümleri korudu. Kök manifest ve workspace manifestleri, `node_modules` veya eski lock içermeyen geçici bir dizinde yeniden çözümlendi. npm'nin ürettiği yeni `package-lock.json` projeye taşındı; ardından `npm ci` ile gerçek kurulum doğrulandı. Lock'taki sürüm veya integrity alanları elle değiştirilmedi.

Bu gözlem, npm'nin workspace override çözümlemesi hakkında bildirilen sorunla uyumludur; npm içindeki kesin hatalı kod yolu bu çalışmada kanıtlanmadı. [npm/cli #4834](https://github.com/npm/cli/issues/4834)

Mevcut npm sürümünde `npm ls` override edilen üç paketi üst paketin eski sürüm aralığına göre `invalid` işaretleyip `ELSPROBLEMS` döndürebilir. Kurulu/lock sürümleri, audit ve çalışma testleri birlikte değerlendirilmelidir. Bu raporu susturmak için güvenlik düzeltmeleri geri alınmamalıdır. Günlük kurulumda lock'u yeniden üretmek yerine `npm ci` kullanılır.

## Decoder bridge

Expo Router 57, `query-string@7.1.3` paketinin CommonJS biçimindeki `parse`/`stringify` API'sini kullanır. Güvenlik düzeltmesi içeren `decode-uri-component@0.5.0` ise ESM default export sunar. Sadece decoder sürümünü değiştirmek, `require()` sonucunu fonksiyon olarak çağıran query-string kodunu bozar. query-string'i yeni ana sürüme zorlamak da Router'ın beklediği export biçimini değiştirir.

`scripts/patch-dependencies.mjs`, kurulumun `postinstall` adımında query-string'in tek import satırını `module.default ?? module` biçimine uyarlar. Decoder algoritması değiştirilmez; resmi 0.5.0 paketi kullanılır. Script tekrar çalıştırılabilir, tam olarak 7.1.3 sürümünü ve beklenen kaynak satırını kontrol eder, beklenmedik sürüm veya dosya değişikliğinde kurulumu açık hata ile durdurur. `npm ci --ignore-scripts` kullanılırsa bridge, Prisma client üretimi ve shared derlemesi otomatik çalışmaz; normal geliştirme/CI kurulumu bu seçeneği kullanmaz.

Router veya query-string güncellendiğinde bridge yeniden incelenmelidir. Upstream uyumlu, düzeltilmiş decoder'ı doğrudan desteklediğinde bridge ve ilgili override birlikte kaldırılıp URL çözümleme, web/native export ve testler yeniden doğrulanmalıdır.

## Birincil kaynaklar

- [DeepmergeTS güvenlik duyurusu](https://github.com/RebeccaStevens/deepmerge-ts/security/advisories/GHSA-ggr8-5vv4-36mx): recursive nesne birleştirmesinde stack exhaustion, düzeltme 8.0.0.
- [DeepmergeTS 8.0.0 sürüm notları](https://github.com/RebeccaStevens/deepmerge-ts/releases/tag/v8.0.0): Map değerlerinin varsayılan birleştirme davranışı değişti; Prisma'nın bu projedeki config/migration yolları yeniden doğrulandı.
- [Decoder güvenlik duyurusu](https://github.com/SamVerschueren/decode-uri-component/security/advisories/GHSA-vcc3-ghjq-m6fr): bozuk percent-encoded girdide aşırı CPU kullanımı, düzeltme 0.5.0.
- [Decoder 0.5.0 kaynak manifesti](https://github.com/SamVerschueren/decode-uri-component/blob/v0.5.0/package.json): ESM export biçimi.
- [UUID 11.1.1 sürüm notları](https://github.com/uuidjs/uuid/releases/tag/v11.1.1): GHSA-w5hq-g745-h8pq güvenlik backport'u.
- [Vitest güvenlik duyurusu](https://github.com/vitest-dev/vitest/security/advisories/GHSA-82fw-gwwq-j7x9): mock yönlendirmesinde dosya okuma sınırı; 4.1.11 düzeltmesi, eski 3.x serisine backport planlanmıyor.

## Tekrar doğrulama

API/shared TypeScript yapılandırması `module: Node20` / `moduleResolution: Node16` kullanır. Bu, paketin CommonJS çıktısını korurken modern Node package exports ve `require(ESM)` davranışını kontrol eder; VS Code'un TypeScript 6 sürümünde eski node10 çözümleyici uyarısını kaldırır. `ignoreDeprecations` ile uyarı gizlenmez. Mobil proje Expo'nun bundler ayarını kullanmaya devam eder. [TypeScript module seçenekleri](https://www.typescriptlang.org/tsconfig/module)

```sh
npm ci
npm run audit:dependencies
npm exec --workspace @stylim/mobile -- expo install --check
npm run typecheck
npm run lint
npm test
npm run build
npm exec --workspace @stylim/mobile -- expo export --platform ios --platform android --output-dir dist-native
```

Canlı PostgreSQL/Redis testleri ve GitHub CI kapsamı için [CI.md](CI.md) dosyasına bakın. Audit registry erişimi gerektirir; ağ hatası sıfır uyarı anlamına gelmez. Native export, imzalı uygulama veya fiziksel cihaz doğrulaması değildir.
