import { parseArgs } from 'node:util';
import { join } from 'node:path';
import { API_WORKSPACE_DIRECTORY, loadEnvironment } from './environment';
import { EvaluationError, FashnEvaluationClient } from './tryon-evaluation/fashn-client';
import { EvaluationImageError } from './tryon-evaluation/images';
import { prepareEvaluation, resumeEvaluation, startEvaluation } from './tryon-evaluation/run';

const help = `STYLIM · Ayrı görsel kalite denemesi

Yerel kontrol (varsayılan; ağ isteği ve ücret yok):
  npm run tryon:evaluate -- --person /tam/yol/kisi.jpg --garment /tam/yol/tisort.jpg

Tek ücretli deneme (ayrı FASHN hesabı, yeni uygun referanslar ve paylaşım izni gerekli):
  npm run tryon:evaluate -- --person /tam/yol/kisi.jpg --garment /tam/yol/tisort.jpg --live --allow-upload

Kabul edilmiş işlemin sonucunu al (yalnız GET; yeni üretim yok):
  npm run tryon:evaluate -- --resume DENEME_KIMLIGI

FASHN_API_KEY yalnız sunucu .env dosyasında tutulur. Anahtarı komuta veya sohbete yazmayın.
Çıktı tam fotoğraftır; dolap katmanı ve uygulama kredileri değiştirilmez.
Başka bir sağlayıcının reddettiği isteği yeniden göndermek için kullanılmaz.
`;

export async function main() {
  const { values } = parseArgs({
    options: {
      person: { type: 'string' },
      garment: { type: 'string' },
      live: { type: 'boolean' },
      'allow-upload': { type: 'boolean' },
      resume: { type: 'string' },
      help: { type: 'boolean' },
    },
    strict: true,
    allowPositionals: false,
  });
  if (values.help) {
    console.log(help);
    return;
  }
  const root = join(API_WORKSPACE_DIRECTORY, '.data', 'tryon-evaluations');
  if (values.resume) {
    if (values.person || values.garment || values.live || values['allow-upload']) throw new Error();
    const client = new FashnEvaluationClient({ apiKey: loadEnvironment().FASHN_API_KEY ?? '' });
    console.log(await resumeEvaluation(root, values.resume, client));
    return;
  }
  if (!values.person || !values.garment || !!values.live !== !!values['allow-upload']) throw new Error();
  const prepared = await prepareEvaluation(values.person, values.garment);
  console.log(prepared.plan);
  if (!values.live) {
    console.log('Yerel kontrol tamamlandı. Görsel üretilmedi ve hiçbir fotoğraf gönderilmedi.');
    return;
  }
  const client = new FashnEvaluationClient({ apiKey: loadEnvironment().FASHN_API_KEY ?? '' });
  console.log(
    await startEvaluation({ root, ...prepared, client, onCreated: (runId) => console.log({ runId }) }),
  );
}
if (require.main === module) {
  void main().catch((error) => {
    console.error(
      error instanceof EvaluationError || error instanceof EvaluationImageError
        ? error.message
        : 'Deneme başlatılamadı veya yerel kayıt tamamlanamadı. --help ile kullanımını kontrol edin; otomatik tekrar yapılmadı.',
    );
    process.exitCode = 1;
  });
}
