import { TRYON_EXPERIMENT } from './fashn-client';

/** Self-contained, offline report. No analytics, remote images, scripts, or application writes. */
export function evaluationReport(input: {
  person: Buffer;
  garment: Buffer;
  result: Buffer;
  reportedCredits: number | null;
  fixture?: boolean;
}): string {
  const image = (bytes: Buffer, format: 'jpeg' | 'png') =>
    `data:image/${format};base64,${bytes.toString('base64')}`;
  const checks = [
    ['Yüz ve kimlik', 'Yüz, saç ve cilt tonu kaynak kişiye benziyor mu?'],
    ['Baskı ve yazılar', 'Logo, harfler, desen ve renk kıyafet fotoğrafıyla aynı mı?'],
    ['Kesim ve kumaş', 'Yaka, kollar, boy, dikişler ve kumaşın dökümü korunmuş mu?'],
    ['Beden ve poz', 'Kollar, eller, beden oranları ve duruş bozulmadan kalmış mı?'],
    ['Kıyafet sınırları', 'Eski kıyafetten iz, çift kol, taşan kumaş veya kesilmiş el var mı?'],
  ];
  const credits =
    input.reportedCredits !== null && Number.isFinite(input.reportedCredits) && input.reportedCredits >= 0
      ? `${input.reportedCredits} FASHN kredisi (sağlayıcının bildirdiği)`
      : 'Sağlayıcı gerçek tüketimi bildirmedi';
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>STYLIM · Görsel kalite denemesi</title><style>
*{box-sizing:border-box}body{margin:0;background:#f6f4ee;color:#252b24;font:16px/1.55 system-ui,sans-serif}
main{max-width:1440px;padding:36px 28px 72px;margin:auto}.brand{letter-spacing:.22em;font-size:13px;font-weight:700}
header{padding:20px 0 24px;border-bottom:1px solid #d5dbcf}h1{font:clamp(30px,4vw,48px)/1.15 Georgia,serif;margin:14px 0}
p{max-width:900px;margin:10px 0;color:#56604f}.badge{display:inline-block;padding:6px 13px;background:#e5eadc;border-radius:30px;font-size:13px}
.warning{padding:16px 20px;border:1px solid #cabf93;background:#f6eed6;border-radius:14px;margin-top:22px}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;margin:26px 0}figure{margin:0;background:white;border:1px solid #dce0d6;border-radius:18px;overflow:hidden}
figcaption{padding:16px 18px;font-weight:600}.grid img{width:100%;height:520px;object-fit:contain;background:#edece5;display:block}
.result{border:2px solid #657c52}.review{padding:24px;background:white;border:1px solid #dce0d6;border-radius:18px}h2{font:28px Georgia,serif;margin:0 0 12px}
.checks{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}label{display:flex;gap:12px;padding:14px;background:#f6f7f2;border-radius:10px}
input{width:20px;height:20px;accent-color:#5c7450;flex-shrink:0;margin-top:4px}small{display:block;color:#66705f}details{margin-top:22px;border-top:1px solid #dce0d6;padding-top:15px}summary{cursor:pointer;font-weight:600}
details img{display:block;max-width:100%;height:auto;margin:18px auto}footer{padding-top:24px;font-size:13px;color:#66705f}
@media(max-width:800px){main{padding:22px 16px}.grid{grid-template-columns:1fr}.grid img{height:430px}.checks{grid-template-columns:1fr}}
@media print{body{background:white}main{padding:0}.grid img{height:340px}.review{break-inside:avoid}details{display:none}}
</style></head><body><main><header><div class="brand">STYLIM / GÖRSEL DENEME</div>
<h1>Önce sonucu görelim.</h1><span class="badge">${input.fixture ? 'Yalnız arayüz testi · AI çıktısı değildir' : 'Görsel üretildi · insan değerlendirmesi bekliyor'}</span>
<p>Kişiyi, kıyafeti ve deneme sonucunu karşılaştır. Dosyanın oluşması, kıyafetin doğru aktarıldığını kanıtlamaz.</p></header>
${input.fixture ? '<div class="warning">Bu sayfadaki şekiller otomatik test içindir. Canlı servis çağrısı veya gerçek kıyafet denemesi yapılmadı.</div>' : ''}
<section class="grid" aria-label="Kaynak ve sonuç karşılaştırması">
<figure><figcaption>01 · Kişi fotoğrafı</figcaption><img alt="Denemeye gönderilen kişi referansı" src="${image(input.person, 'jpeg')}"></figure>
<figure><figcaption>02 · Kıyafet fotoğrafı</figcaption><img alt="Denemeye gönderilen kıyafet referansı" src="${image(input.garment, 'jpeg')}"></figure>
<figure class="result"><figcaption>03 · ${input.fixture ? 'Test yer tutucusu' : 'Üretilen sonuç'}</figcaption><img alt="${input.fixture ? 'Sentetik test şekli, AI sonucu değil' : 'Sağlayıcının ürettiği tam fotoğraf'}" src="${image(input.result, 'png')}"></figure></section>
<section class="review"><h2>Gözle kontrol</h2><p>Yalnız doğru görünen maddeleri işaretle. İşaretler bu sayfada geçicidir; değerlendirmeyi saklamak için tarayıcıdan PDF olarak yazdırabilirsin.</p>
<div class="checks">${checks.map(([title, description]) => `<label><input type="checkbox"><span><strong>${title}</strong><small>${description}</small></span></label>`).join('')}</div>
<details><summary>Sonucu büyük boyutta incele</summary><img alt="Sonucun büyük görünümü" src="${image(input.result, 'png')}"></details></section>
<div class="warning">Bu çıktı tam bir fotoğraftır. Sabit avatar için şeffaf kıyafet katmanı değildir ve dolabına eklenmedi. Ücretsiz, anlık kombin değiştirme hedefi ayrıca doğrulanmalıdır.</div>
<footer>${input.fixture ? 'Test verisi · ücretli çağrı yapılmadı' : `${TRYON_EXPERIMENT.model} · ${TRYON_EXPERIMENT.generationMode} · ${TRYON_EXPERIMENT.resolution} · tek çıktı<br>${credits}`}<br>Bu dosya görselleri içerir; özel olarak sakla. Açıldığında internete veri göndermez.</footer>
</main></body></html>`;
}
