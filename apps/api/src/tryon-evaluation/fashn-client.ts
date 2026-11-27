import { z } from 'zod';

// Evaluation only. This returns a whole photograph, never a reusable wardrobe layer.
export const TRYON_EXPERIMENT = Object.freeze({
  provider: 'fashn',
  model: 'tryon-max',
  generationMode: 'balanced',
  resolution: '1k',
  outputs: 1,
  estimatedProviderCredits: 2,
});
const api = 'https://api.fashn.ai/v1';
const idSchema = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/);
const submittedSchema = z.object({ id: idSchema, error: z.null().optional() });
const statusSchema = z.object({
  id: idSchema,
  status: z.enum(['starting', 'in_queue', 'processing', 'completed', 'failed']),
  output: z.array(z.string()).optional(),
  error: z.object({ name: z.string().optional() }).nullable().optional(),
});
export type EvaluationErrorCode =
  | 'AUTH'
  | 'QUOTA'
  | 'RATE_LIMIT'
  | 'INVALID_REQUEST'
  | 'MODERATION'
  | 'PROVIDER_FAILED'
  | 'INVALID_RESPONSE'
  | 'NETWORK_UNCERTAIN'
  | 'PENDING';
const messages: Record<EvaluationErrorCode, string> = {
  AUTH: 'FASHN erişimi doğrulanamadı. Sunucudaki FASHN_API_KEY ayarını kontrol edin.',
  QUOTA: 'FASHN API kredisi yetersiz. OpenAI bakiyesi bu serviste kullanılamaz.',
  RATE_LIMIT: 'FASHN hız veya eşzamanlı işlem sınırına ulaşıldı.',
  INVALID_REQUEST: 'FASHN deneme isteğini geçersiz buldu.',
  MODERATION: 'Sağlayıcı güvenlik kuralları nedeniyle denemeyi reddetti. Yeniden gönderilmedi.',
  PROVIDER_FAILED: 'Sağlayıcı denemeyi tamamlayamadı. Yeni üretim başlatılmadı.',
  INVALID_RESPONSE: 'Sağlayıcıdan beklenen tek görsel yanıtı alınamadı.',
  NETWORK_UNCERTAIN:
    'Bağlantı kesildi veya zaman aşımına uğradı. İşlemin sonucu belirsiz; istek yeniden gönderilmedi.',
  PENDING: 'Deneme hâlâ bekliyor. Kayıtlı işlem kimliğiyle yalnız durum kontrolü sürdürülebilir.',
};
export class EvaluationError extends Error {
  constructor(readonly code: EvaluationErrorCode) {
    super(messages[code]);
    this.name = 'EvaluationError';
  }
}

function discard(body: ReadableStream<Uint8Array> | null) {
  try {
    void body?.cancel().catch(() => undefined);
  } catch {
    /* Cleanup only. */
  }
}

export class FashnEvaluationClient {
  private readonly fetcher: typeof fetch;
  constructor(private readonly options: { apiKey: string; fetcher?: typeof fetch }) {
    if (!options.apiKey.trim()) throw new EvaluationError('AUTH');
    this.fetcher = options.fetcher ?? fetch;
  }

  private async request(route: string, method: 'GET' | 'POST', timeoutMs: number, body?: unknown) {
    const controller = new AbortController();
    let expired = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        expired = true;
        controller.abort();
        reject(new EvaluationError('NETWORK_UNCERTAIN'));
      }, timeoutMs);
    });
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let response: Response | undefined;
    try {
      const pending = Promise.resolve()
        .then(() =>
          this.fetcher(`${api}/${route}`, {
            method,
            redirect: 'error',
            signal: controller.signal,
            headers: {
              Authorization: `Bearer ${this.options.apiKey}`,
              ...(body ? { 'Content-Type': 'application/json' } : {}),
            },
            ...(body ? { body: JSON.stringify(body) } : {}),
          }),
        )
        .then((value) => {
          if (expired) discard(value.body);
          return value;
        });
      response = await Promise.race([pending, deadline]);
      // Authentication errors may be HTML or have a stalled body; no body is needed here.
      if ([401, 403].includes(response.status)) throw new EvaluationError('AUTH');
      const limit = response.ok && method === 'GET' ? 16 * 1024 * 1024 : 16 * 1024;
      const length = response.headers.get('content-length');
      if (length && /^\d+$/.test(length) && Number(length) > limit)
        throw new EvaluationError('INVALID_RESPONSE');
      reader = response.body?.getReader();
      if (!reader) throw new EvaluationError('INVALID_RESPONSE');
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const part = await Promise.race([reader.read(), deadline]);
        if (part.done) break;
        size += part.value.byteLength;
        if (size > limit) throw new EvaluationError('INVALID_RESPONSE');
        chunks.push(part.value);
      }
      let value: unknown;
      try {
        value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        throw new EvaluationError('INVALID_RESPONSE');
      }
      if (!response.ok) {
        const envelope = z.object({ error: z.string() }).safeParse(value);
        if (response.status === 429)
          throw new EvaluationError(
            envelope.success && envelope.data.error === 'OutOfCredits' ? 'QUOTA' : 'RATE_LIMIT',
          );
        throw new EvaluationError(response.status === 400 ? 'INVALID_REQUEST' : 'PROVIDER_FAILED');
      }
      const creditHeader = response.headers.get('x-fashn-credits-used');
      const credits =
        creditHeader && /^\d+(?:\.\d+)?$/.test(creditHeader) && Number(creditHeader) <= 100
          ? Number(creditHeader)
          : null;
      return { value, credits };
    } catch (error) {
      if (error instanceof EvaluationError) throw error;
      throw new EvaluationError('NETWORK_UNCERTAIN');
    } finally {
      clearTimeout(timer);
      controller.abort();
      if (reader) {
        try {
          void reader.cancel().catch(() => undefined);
        } catch {
          /* Cleanup only. */
        }
        try {
          reader.releaseLock();
        } catch {
          /* Pending read. */
        }
      } else if (response) discard(response.body);
    }
  }

  /** Exactly one chargeable submission. Inputs must be normalized locally before calling. */
  async submit(person: Buffer, garment: Buffer): Promise<string> {
    for (const input of [person, garment]) {
      if (!input.length || input.length > 6 * 1024 * 1024 || input[0] !== 0xff || input[1] !== 0xd8)
        throw new EvaluationError('INVALID_REQUEST');
    }
    const response = await this.request('run', 'POST', 30_000, {
      model_name: TRYON_EXPERIMENT.model,
      inputs: {
        model_image: `data:image/jpeg;base64,${person.toString('base64')}`,
        product_image: `data:image/jpeg;base64,${garment.toString('base64')}`,
        generation_mode: TRYON_EXPERIMENT.generationMode,
        resolution: TRYON_EXPERIMENT.resolution,
        num_images: 1,
        output_format: 'png',
        return_base64: true,
      },
    });
    const parsed = submittedSchema.safeParse(response.value);
    if (!parsed.success) throw new EvaluationError('INVALID_RESPONSE');
    return parsed.data.id;
  }

  /** GET only: safe to resume an accepted prediction without buying another generation. */
  async waitForResult(
    id: string,
    maxWaitMs = 180_000,
  ): Promise<{ image: Buffer; reportedCredits: number | null }> {
    if (
      !idSchema.safeParse(id).success ||
      !Number.isFinite(maxWaitMs) ||
      maxWaitMs <= 0 ||
      maxWaitMs > 180_000
    )
      throw new EvaluationError('INVALID_REQUEST');
    const until = Date.now() + maxWaitMs;
    while (Date.now() < until) {
      const response = await this.request(`status/${id}`, 'GET', Math.min(30_000, until - Date.now()));
      const parsed = statusSchema.safeParse(response.value);
      if (!parsed.success || parsed.data.id !== id) throw new EvaluationError('INVALID_RESPONSE');
      const result = parsed.data;
      if (result.status === 'failed')
        throw new EvaluationError(
          result.error?.name === 'ContentModerationError' ? 'MODERATION' : 'PROVIDER_FAILED',
        );
      if (result.error) throw new EvaluationError('INVALID_RESPONSE');
      if (result.status === 'completed') {
        if (result.output?.length !== 1) throw new EvaluationError('INVALID_RESPONSE');
        // Never fetch returned URLs: only the explicitly requested inline PNG is accepted.
        const match = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(result.output[0]);
        if (!match || match[1].length % 4 !== 0) throw new EvaluationError('INVALID_RESPONSE');
        const image = Buffer.from(match[1], 'base64');
        if (image.toString('base64') !== match[1] || image.length > 12 * 1024 * 1024)
          throw new EvaluationError('INVALID_RESPONSE');
        return { image, reportedCredits: response.credits };
      }
      await new Promise((resolve) => setTimeout(resolve, Math.min(3000, Math.max(0, until - Date.now()))));
    }
    throw new EvaluationError('PENDING');
  }
}
