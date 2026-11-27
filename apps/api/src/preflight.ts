import { metadataEnabled, GARMENT_ANALYSIS_MODEL } from './garment-analysis';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { API_WORKSPACE_DIRECTORY, loadEnvironment } from './environment';
import { selectGarmentStrategy } from './openai-provider';
import {
  DEFAULT_OPENAI_IMAGE_MODEL,
  IMAGE_MODEL_SHUTDOWN,
  OPENAI_IMAGE_MODELS,
  PREVIEW_TRANSPARENCY_MODELS,
  selectImageModel,
  selectImageQuality,
  type OpenAIImageModel,
} from './image-model';

const SHUTDOWN_LABEL: Partial<Record<OpenAIImageModel, string>> = {
  'gpt-image-1.5': '1 Aralık 2026',
  'gpt-image-2': '10 Şubat 2027',
};

export interface ReadinessCheck {
  id: string;
  status: 'ok' | 'error' | 'note';
  message: string;
}
export interface ReadinessReport {
  checks: ReadinessCheck[];
  offline: boolean;
}
const mobileDirectory = resolve(API_WORKSPACE_DIRECTORY, '../mobile');
const defaultOrigins = 'http://localhost:8081,http://localhost:8082,http://127.0.0.1:8081';
const loopbackNames = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Use Expo's installed parser, including expansion/precedence, without loading the app or mutating env. */
export function readMobileEnvironment(
  env: NodeJS.ProcessEnv,
  directory = mobileDirectory,
): NodeJS.ProcessEnv {
  const mobileRequire = createRequire(resolve(mobileDirectory, 'package.json'));
  const expoRequire = createRequire(mobileRequire.resolve('expo/package.json'));
  const parser = expoRequire('@expo/env') as {
    parseProjectEnv: (
      path: string,
      options: { mode: string; silent: boolean; systemEnv: NodeJS.ProcessEnv },
    ) => { env: NodeJS.ProcessEnv };
  };
  const systemEnv = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== undefined));
  systemEnv.NODE_ENV = 'development';
  // This command checks the development start task; an already exported bundle can have older settings.
  const parsed = parser.parseProjectEnv(directory, {
    mode: 'development',
    silent: true,
    systemEnv,
  });
  return { ...parsed.env, ...systemEnv };
}

function httpOrigin(value: string): URL | undefined {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.pathname === '/'
      ? url
      : undefined;
  } catch {
    return undefined;
  }
}

export function inspectConfiguration(
  env: NodeJS.ProcessEnv,
  mobileEnv: NodeJS.ProcessEnv,
  now = new Date(),
): ReadinessCheck[] {
  const checks: ReadinessCheck[] = [];
  const add = (id: string, ok: boolean, success: string, failure: string) =>
    checks.push({ id, status: ok ? 'ok' : 'error', message: ok ? success : failure });
  const note = (id: string, message: string) => checks.push({ id, status: 'note', message });
  const provider = env.AI_PROVIDER || 'mock';
  add(
    'provider',
    provider === 'openai',
    'Kişisel fotoğraf için OpenAI modu seçili.',
    provider === 'mock'
      ? 'Sunucu mock modunda. Kişisel fotoğraf denemesi için AI_PROVIDER=openai gerekli.'
      : 'AI_PROVIDER geçersiz; mock veya openai olmalı.',
  );
  if (provider === 'openai') {
    try {
      const enabled = metadataEnabled(env.OPENAI_GARMENT_METADATA);
      note(
        'garment-metadata',
        enabled
          ? 'Kıyafet bilgisi önerileri açık; yeni izinli fotoğraflar ek sağlayıcı işlemi kullanır.'
          : 'Kıyafet bilgisi önerileri kapalı.',
      );
    } catch {
      add('garment-metadata', false, '', 'OPENAI_GARMENT_METADATA on veya off olmalı.');
    }

    try {
      const strategy = selectGarmentStrategy(env.OPENAI_GARMENT_STRATEGY);
      note(
        'garment-strategy',
        strategy === 'matte'
          ? 'Kıyafet hazırlama yöntemi matte: parça başına iki OpenAI isteği gönderilir.'
          : `Kıyafet hazırlama yöntemi ${strategy}: parça başına bir OpenAI isteği gönderilir.`,
      );
    } catch {
      add('garment-strategy', false, '', 'OPENAI_GARMENT_STRATEGY layer, inpaint veya matte olmalı.');
    }
    add(
      'api-key',
      !!env.OPENAI_API_KEY?.trim(),
      'Sunucuda API anahtarı tanımlı; geçerliliği denenmedi.',
      'Sunucu OPENAI_API_KEY ayarı eksik. Anahtarı yalnız yerel sunucu ayarına ekle.',
    );
    let validQuality = false;
    try {
      selectImageQuality(env.OPENAI_IMAGE_QUALITY);
      validQuality = true;
    } catch {
      /* Keep invalid values and parser diagnostics out of the report. */
    }
    add(
      'quality',
      validQuality,
      'Görsel kalite ayarı adaptörle uyumlu.',
      'OPENAI_IMAGE_QUALITY low, medium veya high olmalı.',
    );
    let model: ReturnType<typeof selectImageModel> | undefined;
    try {
      model = selectImageModel(env.OPENAI_IMAGE_MODEL);
    } catch {
      /* A pasted secret in this field must not appear in the report. */
    }
    add(
      'model',
      !!model,
      'Seçili görsel modeli adaptörün istek sözleşmesiyle uyumlu.',
      `OPENAI_IMAGE_MODEL şunlardan biri olmalı: ${OPENAI_IMAGE_MODELS.join(', ')}; boş değer geçersiz.`,
    );
    const shutdown = model ? IMAGE_MODEL_SHUTDOWN[model] : undefined;
    if (model && shutdown !== undefined)
      checks.push({
        id: 'model-lifecycle',
        status: now.getTime() < shutdown ? 'note' : 'error',
        message: `OpenAI, ${model} için ${SHUTDOWN_LABEL[model] ?? 'yakın'} kapanış tarihi duyurdu. Önerilen: ${DEFAULT_OPENAI_IMAGE_MODEL} (docs/PREFLIGHT.md).`,
      });
    if (model && PREVIEW_TRANSPARENCY_MODELS.includes(model))
      note(
        'model-transparency',
        'gpt-image-2 şeffaf arka plan desteği önizleme aşamasında. Hazırlanan görselin şeffaflığı denetlenir; gerçek fotoğraf kalitesi ayrıca incelenmeli.',
      );
  }
  const port = Number(env.PORT ?? 4000);
  add(
    'port',
    Number.isInteger(port) && port >= 1 && port <= 65535,
    'API portu geçerli.',
    'PORT 1–65535 arasında bir tam sayı olmalı.',
  );
  for (const [name, fallback, allowed] of [
    ['DATABASE_DRIVER', 'file', ['file', 'prisma']],
    ['QUEUE_DRIVER', 'local', ['local', 'bullmq']],
    ['STORAGE_DRIVER', 'local', ['local', 's3']],
  ] as const)
    add(
      name,
      (allowed as readonly string[]).includes(env[name] ?? fallback),
      `${name} geçerli.`,
      `${name} tanınmıyor; .env.example içindeki seçenekleri kullan.`,
    );
  for (const [enabled, name, protocols, fallback] of [
    [env.DATABASE_DRIVER === 'prisma', 'DATABASE_URL', ['postgres:', 'postgresql:'], ''],
    [env.QUEUE_DRIVER === 'bullmq', 'REDIS_URL', ['redis:', 'rediss:'], 'redis://localhost:6379'],
  ] as const) {
    if (!enabled) continue;
    let valid = false;
    try {
      const url = new URL(env[name] ?? fallback);
      valid = (protocols as readonly string[]).includes(url.protocol) && !!url.hostname;
      if (name === 'REDIS_URL') {
        decodeURIComponent(url.username);
        decodeURIComponent(url.password);
        const db = url.pathname.slice(1);
        valid = valid && (db === '' || /^\d+$/.test(db)) && Number.isSafeInteger(Number(db));
      }
    } catch {
      /* Report a fixed message, never a credential-bearing URL. */
      valid = false;
    }
    add(
      name,
      valid,
      `${name} biçimi geçerli; bağlantı denenmedi.`,
      `${name} eksik veya adres biçimi geçersiz.`,
    );
  }
  if (env.STORAGE_DRIVER === 's3') {
    add('s3-bucket', !!env.S3_BUCKET?.trim(), 'S3 bucket adı tanımlı.', 'S3_BUCKET eksik.');
    note('s3-access', 'S3 kimlik bilgileri, bucket erişimi ve ağ bağlantısı bu kontrolde denenmez.');
  }
  if (env.JWT_SECRET !== undefined || env.NODE_ENV === 'production')
    add(
      'jwt',
      (env.JWT_SECRET?.length ?? 0) >= 32,
      'JWT secret uzunluğu uygun.',
      'JWT_SECRET en az 32 karakter olmalı.',
    );
  else note('jwt', 'Yerel geliştirmede mevcut disk anahtarı kullanılır; bu kontrol anahtar oluşturmaz.');

  const origins = (env.CORS_ORIGINS ?? defaultOrigins)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  add(
    'cors',
    origins.length > 0 &&
      origins.every((origin) => httpOrigin(origin)?.origin === origin) &&
      ['http://localhost:8081', 'http://127.0.0.1:8081'].every((origin) => origins.includes(origin)),
    'Geliştirme web adresleri CORS listesinde.',
    'CORS_ORIGINS geçerli origin adresleri içermeli; localhost:8081 ve 127.0.0.1:8081 için http adreslerini ekle.',
  );

  const mobileUrl = httpOrigin(mobileEnv.EXPO_PUBLIC_API_URL || 'http://localhost:4000');
  add(
    'mobile-url',
    !!mobileUrl,
    'Mobil API adresinin biçimi geçerli.',
    'Mobil EXPO_PUBLIC_API_URL yalnız http/https sunucu adresi olmalı; kullanıcı bilgisi, sorgu veya yol içermemeli.',
  );
  if (mobileUrl) {
    add(
      'mobile-port',
      Number(mobileUrl.port || (mobileUrl.protocol === 'https:' ? 443 : 80)) === port,
      'Mobil adres ile API portu eşleşiyor.',
      'Mobil API portu sunucudaki PORT ile farklı; mobil ayarı düzeltip Metro’yu yeniden başlat.',
    );
    const isLocal = loopbackNames.has(mobileUrl.hostname);
    add(
      'mobile-local',
      isLocal && mobileUrl.protocol === 'http:',
      'Mobil geliştirme adresi yerel API’yi hedefliyor.',
      'Bu kontrol yalnız aynı bilgisayardaki http API’yi doğrular. LAN/uzak adres için hedefi ayrıca doğrula; aşağıdaki yerel sonuç bunu kanıtlamaz.',
    );
    if (isLocal)
      note(
        'phone',
        'localhost fiziksel telefonda bilgisayara yönlenmez; cihaz denemesi ayrı LAN ayarı gerektirir.',
      );
  }
  note(
    'bundle',
    'Mobil kontrol geliştirme ayarlarına aittir; açık Metro veya daha önce üretilmiş paketin ayarı farklı olabilir.',
  );
  return checks;
}

class LocalCorsError extends Error {}

async function readLocalJson(
  port: number,
  path: '/health' | '/capabilities',
  fetcher: typeof fetch,
  timeoutMs: number,
) {
  const controller = new AbortController();
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('Local check timeout'));
    }, timeoutMs);
  });
  const read = async (): Promise<unknown> => {
    const origin = path === '/health' ? 'http://localhost:8081' : 'http://127.0.0.1:8081';
    const response = await fetcher(`http://127.0.0.1:${port}${path}`, {
      method: 'GET',
      headers: { Origin: origin },
      redirect: 'error',
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!response.ok || !response.headers.get('content-type')?.toLowerCase().includes('application/json'))
      throw new Error('Invalid local response');
    if (response.headers.get('access-control-allow-origin') !== origin) throw new LocalCorsError();
    if (Number(response.headers.get('content-length')) > 8192) throw new Error('Local response too large');
    reader = response.body?.getReader();
    if (!reader) throw new Error('Missing local body');
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > 8192) throw new Error('Local response too large');
        chunks.push(chunk.value);
      }
      return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
    } finally {
      void reader.cancel().catch(() => undefined);
    }
  };
  try {
    return await Promise.race([read(), deadline]);
  } finally {
    clearTimeout(timer);
    controller.abort();
    void reader?.cancel().catch(() => undefined);
  }
}

export async function inspectRunningServer(
  env: NodeJS.ProcessEnv,
  fetcher: typeof fetch = fetch,
  timeoutMs = 2000,
): Promise<ReadinessCheck[]> {
  const port = Number(env.PORT ?? 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    return [{ id: 'runtime', status: 'error', message: 'Geçersiz port nedeniyle sunucu kontrol edilmedi.' }];
  const checks = await Promise.all(
    (['/health', '/capabilities'] as const).map(async (path): Promise<ReadinessCheck> => {
      const id = `runtime${path}`;
      try {
        const value = await readLocalJson(port, path, fetcher, timeoutMs);
        if (!value || typeof value !== 'object') throw new Error('Invalid shape');
        const body = value as Record<string, unknown>;
        const expected = env.AI_PROVIDER || 'mock';
        if (!['mock', 'openai'].includes(expected)) throw new Error('Invalid provider');
        const external = expected === 'openai';
        const size = body.canonicalSize as Record<string, unknown> | undefined;
        const preparation = body.imagePreparation as Record<string, unknown> | undefined;
        const matches =
          path === '/health'
            ? body.status === 'ok' && body.provider === expected
            : body.aiProvider === expected &&
              body.externalProcessing === external &&
              body.requiresPhoto === external &&
              body.experimental === external &&
              size?.width === 1024 &&
              size?.height === 1536 &&
              (!external ||
                (preparation?.model === selectImageModel(env.OPENAI_IMAGE_MODEL) &&
                  preparation?.quality === selectImageQuality(env.OPENAI_IMAGE_QUALITY) &&
                  (metadataEnabled(env.OPENAI_GARMENT_METADATA)
                    ? (body.garmentMetadata as Record<string, unknown> | undefined)?.model ===
                      GARMENT_ANALYSIS_MODEL
                    : !body.garmentMetadata)));
        return {
          id,
          status: matches ? 'ok' : 'error',
          message: matches
            ? `${path}: çalışan sunucu yerel sağlayıcı ayarıyla uyumlu.`
            : `${path}: çalışan sunucu ayarlarla uyuşmuyor. Doğru API sürecini yeniden başlatıp kontrolü tekrarla.`,
        };
      } catch (error) {
        return {
          id,
          status: 'error',
          message:
            error instanceof LocalCorsError
              ? `${path}: çalışan sunucu web adresine CORS izni vermiyor. CORS_ORIGINS ayarını kontrol edip API’yi yeniden başlat.`
              : `${path}: yerel sunucudan geçerli yanıt alınamadı. STYLIM: Başlat görevini ve API portunu kontrol et.`,
        };
      }
    }),
  );
  return checks;
}

export function formatReport(report: ReadinessReport): string {
  const ready = report.checks.every((check) => check.status !== 'error');
  const labels = { ok: 'TAMAM', error: 'EKSİK', note: 'BİLGİ' };
  return [
    'STYLIM · kişisel fotoğraf denemesi hazırlık kontrolü',
    'Fotoğraf gönderilmez; AI çağrısı, iş başlatma ve dosya yazımı yapılmaz.',
    ...report.checks.map((check) => `[${labels[check.status]}] ${check.message}`),
    '',
    ready
      ? report.offline
        ? 'Yerel ayarlar uygun; çalışan sunucu kontrol edilmedi.'
        : 'Yerel hazırlık kontrolleri geçti.'
      : 'Kişisel fotoğraf denemesi için yukarıdaki eksikler tamamlanmalı.',
    'Anahtar geçerliliği, model erişimi, bakiye ve gerçek fotoğraf kalitesi doğrulanmış değildir.',
    'Rehber: docs/FIRST-PHOTO-TRIAL.md',
  ].join('\n');
}

export async function runPreflight(args = process.argv.slice(2)): Promise<number> {
  if (args.some((arg) => arg !== '--offline') || args.length > 1) {
    console.error('Kullanım: npm run preflight [-- --offline]');
    return 1;
  }
  try {
    const shellEnv = { ...process.env };
    const env = loadEnvironment(shellEnv);
    const mobileEnv = readMobileEnvironment(shellEnv);
    const checks = inspectConfiguration(env, mobileEnv);
    const offline = args.includes('--offline');
    if (offline)
      checks.push({ id: 'runtime', status: 'note', message: 'Çevrimdışı kontrol: sunucuya istek atılmadı.' });
    else checks.push(...(await inspectRunningServer(env)));
    console.log(formatReport({ checks, offline }));
    return checks.some((check) => check.status === 'error') ? 1 : 0;
  } catch {
    console.error(
      'Hazırlık kontrolü ayarları okuyamadı. Sunucu/mobil .env dosyalarını ve npm ci kurulumunu kontrol et. Değerler gizlendi.',
    );
    return 1;
  }
}

if (require.main === module)
  void runPreflight().then((code) => {
    process.exitCode = code;
  });
