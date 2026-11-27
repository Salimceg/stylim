import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { EvaluationError, FashnEvaluationClient } from '../src/tryon-evaluation/fashn-client';
import { normalizeEvaluationInput, validateEvaluationOutput } from '../src/tryon-evaluation/images';
import { prepareEvaluation, resumeEvaluation, startEvaluation } from '../src/tryon-evaluation/run';
import { evaluationReport } from '../src/tryon-evaluation/report';

const directories: string[] = [];
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});
const fixture = () =>
  sharp({ create: { width: 256, height: 384, channels: 3, background: '#a6c4c8' } })
    .png()
    .toBuffer();
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
const reply = (value: unknown, status = 200) => Response.json(value, { status });
const completed = (image: Buffer) => ({
  id: 'prediction-1',
  status: 'completed',
  error: null,
  output: [`data:image/png;base64,${image.toString('base64')}`],
});
const clientFor = (fetcher: typeof fetch) => new FashnEvaluationClient({ apiKey: 'synthetic-key', fetcher });
async function directory() {
  const result = await mkdtemp(join(tmpdir(), 'stylim-evaluation-'));
  directories.push(result);
  return result;
}

describe('isolated try-on API contract', () => {
  it('handles a non-JSON authentication response without reading private HTML', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('PRIVATE_HTML', { status: 401 }));
    await expect(clientFor(fetcher).submit(jpeg, jpeg)).rejects.toMatchObject({ code: 'AUTH' });
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it('submits one full-photo request with fixed cost parameters, then only polls GET', async () => {
    vi.useFakeTimers();
    const png = Buffer.from('fixture-output');
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(reply({ id: 'prediction-1', error: null }))
      .mockResolvedValueOnce(reply({ id: 'prediction-1', status: 'processing' }))
      .mockResolvedValueOnce(Response.json(completed(png), { headers: { 'x-fashn-credits-used': '2' } }));
    const client = clientFor(fetcher);
    const id = await client.submit(jpeg, jpeg);
    const resultPromise = client.waitForResult(id);
    await vi.advanceTimersByTimeAsync(3000);
    const result = await resultPromise;
    expect(result).toEqual({ image: png, reportedCredits: 2 });
    expect(fetcher.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
      ['https://api.fashn.ai/v1/run', 'POST'],
      ['https://api.fashn.ai/v1/status/prediction-1', 'GET'],
      ['https://api.fashn.ai/v1/status/prediction-1', 'GET'],
    ]);
    const request = fetcher.mock.calls[0][1]!;
    expect(request.redirect).toBe('error');
    const body = JSON.parse(request.body as string);
    expect(body).toEqual({
      model_name: 'tryon-max',
      inputs: {
        model_image: `data:image/jpeg;base64,${jpeg.toString('base64')}`,
        product_image: `data:image/jpeg;base64,${jpeg.toString('base64')}`,
        generation_mode: 'balanced',
        resolution: '1k',
        num_images: 1,
        output_format: 'png',
        return_base64: true,
      },
    });
    expect(body.inputs).not.toHaveProperty('moderation_level');
    expect(vi.getTimerCount()).toBe(0);
  });
  it.each([
    [401, 'UnauthorizedAccess', 'AUTH'],
    [429, 'OutOfCredits', 'QUOTA'],
    [429, 'RateLimitExceeded', 'RATE_LIMIT'],
    [400, 'BadRequest', 'INVALID_REQUEST'],
  ] as const)('does not retry HTTP %s or expose provider messages', async (status, upstream, code) => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(reply({ error: upstream, message: 'PRIVATE_INPUT_AND_KEY' }, status));
    const error = await clientFor(fetcher)
      .submit(jpeg, jpeg)
      .catch((value: EvaluationError) => value);
    expect(error).toMatchObject({ code });
    expect((error as Error).message).not.toContain('PRIVATE');
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it('stops on moderation without submitting another generation', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      reply({
        id: 'prediction-1',
        status: 'failed',
        error: { name: 'ContentModerationError', message: 'PRIVATE' },
      }),
    );
    await expect(clientFor(fetcher).waitForResult('prediction-1')).rejects.toMatchObject({
      code: 'MODERATION',
    });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(fetcher.mock.calls[0][1]?.method).toBe('GET');
  });
  it.each([
    { id: 'other-job', status: 'completed', output: ['data:image/png;base64,YQ=='] },
    { id: 'prediction-1', status: 'completed', output: ['http://127.0.0.1/private'] },
    {
      id: 'prediction-1',
      status: 'completed',
      output: ['data:image/png;base64,YQ==', 'data:image/png;base64,YQ=='],
    },
    { id: 'prediction-1', status: 'completed', output: ['data:image/png;base64,YR=='] },
  ])('rejects mismatched IDs, URLs, multiple images and noncanonical base64', async (value) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(reply(value));
    await expect(clientFor(fetcher).waitForResult('prediction-1')).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it('does not permit a prediction ID to redirect a credential-bearing request', async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(clientFor(fetcher).waitForResult('../run?secret')).rejects.toMatchObject({
      code: 'INVALID_REQUEST',
    });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('bounds a POST that ignores abort and never retries it', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn<typeof fetch>().mockImplementation(() => new Promise(() => {}));
    const outcome = clientFor(fetcher)
      .submit(jpeg, jpeg)
      .catch((error: EvaluationError) => error);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await outcome).toMatchObject({ code: 'NETWORK_UNCERTAIN' });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('bounds a stalled response body', async () => {
    vi.useFakeTimers();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(new ReadableStream({ pull: () => new Promise(() => {}) })));
    const outcome = clientFor(fetcher)
      .submit(jpeg, jpeg)
      .catch((error: EvaluationError) => error);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await outcome).toMatchObject({ code: 'NETWORK_UNCERTAIN' });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('rejects oversized submission responses', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('x'.repeat(17_000)));
    await expect(clientFor(fetcher).submit(jpeg, jpeg)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });
});

describe('local image preparation and review', () => {
  it('strips EXIF and preserves upright dimensions', async () => {
    const source = await sharp(await fixture())
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const result = await normalizeEvaluationInput(source);
    const meta = await sharp(result).metadata();
    expect(meta).toMatchObject({ format: 'jpeg', width: 384, height: 256 });
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
  });
  it('rejects SVG and corrupt input before any paid request', async () => {
    await expect(
      normalizeEvaluationInput(
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="384"/>'),
      ),
    ).rejects.toThrow('Deneme görseli');
    await expect(normalizeEvaluationInput(Buffer.from('corrupt'))).rejects.toThrow('Deneme görseli');
  });
  it('does not mistake an opaque full photo for a validated garment layer', async () => {
    const result = await validateEvaluationOutput(await fixture());
    expect((await sharp(result).metadata()).hasAlpha).toBe(false);
    const html = evaluationReport({ person: jpeg, garment: jpeg, result, reportedCredits: null });
    expect(html).toContain('şeffaf kıyafet katmanı değildir');
    expect(html).toContain('insan değerlendirmesi bekliyor');
    expect(html).not.toContain('<script');
    expect(html).not.toMatch(/(?:src|href)="https?:/);
    expect(html).toContain("default-src 'none'");
  });
  it('marks fixture reports clearly, never as successful AI output', async () => {
    const html = evaluationReport({
      person: jpeg,
      garment: jpeg,
      result: await fixture(),
      reportedCredits: 0,
      fixture: true,
    });
    expect(html).toContain('AI çıktısı değildir');
    expect(html).not.toContain('Görsel üretildi');
  });
  it('dry-run preparation performs no network or output writes', async () => {
    const root = await directory();
    await writeFile(join(root, 'source.png'), await fixture());
    const fetcher = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Must not call'));
    const result = await prepareEvaluation(join(root, 'source.png'), join(root, 'source.png'));
    expect(result.plan.networkRequests).toBe(0);
    expect(fetcher).not.toHaveBeenCalled();
    expect((await sharp(result.person).metadata()).format).toBe('jpeg');
  });
});

describe('durable evaluation without application data mutation', () => {
  it('does not resume a moderation rejection received while polling', async () => {
    const root = await directory();
    const person = await normalizeEvaluationInput(await fixture());
    let runId = '';
    const client = {
      submit: vi.fn().mockResolvedValue('prediction-1'),
      waitForResult: vi.fn().mockRejectedValue(new EvaluationError('MODERATION')),
    };
    await expect(
      startEvaluation({
        root,
        person,
        garment: person,
        client,
        onCreated: (id) => {
          runId = id;
        },
      }),
    ).rejects.toMatchObject({ code: 'MODERATION' });
    await expect(resumeEvaluation(root, runId, client)).rejects.toThrow('güvenli durum sorgusu yok');
    expect(client.submit).toHaveBeenCalledOnce();
    expect(client.waitForResult).toHaveBeenCalledOnce();
  });
  it('refuses a concurrent resume while the original run is collecting', async () => {
    const root = await directory();
    const png = await fixture();
    const person = await normalizeEvaluationInput(png);
    let runId = '';
    let unlock!: () => void;
    let started!: () => void;
    const entered = new Promise<void>((resolve) => {
      started = resolve;
    });
    const held = new Promise<void>((resolve) => {
      unlock = resolve;
    });
    const client = {
      submit: vi.fn().mockResolvedValue('prediction-1'),
      waitForResult: vi.fn().mockImplementation(async () => {
        started();
        await held;
        return { image: png, reportedCredits: null };
      }),
    };
    const original = startEvaluation({
      root,
      person,
      garment: person,
      client,
      onCreated: (id) => {
        runId = id;
      },
    });
    await entered;
    await expect(resumeEvaluation(root, runId, client)).rejects.toMatchObject({ code: 'EEXIST' });
    unlock();
    await original;
    expect(client.submit).toHaveBeenCalledOnce();
    expect(client.waitForResult).toHaveBeenCalledOnce();
  });
  it('writes a private report and pending visual review, resuming a completed run is free', async () => {
    const root = await directory();
    const png = await fixture();
    const person = await normalizeEvaluationInput(png);
    const client = {
      submit: vi.fn().mockResolvedValue('prediction-1'),
      waitForResult: vi.fn().mockResolvedValue({ image: png, reportedCredits: 2 }),
    };
    const result = await startEvaluation({ root, person, garment: person, client });
    const record = JSON.parse(await readFile(join(root, result.runId, 'record.json'), 'utf8'));
    expect(record).toMatchObject({ state: 'completed', visualReview: 'pending', reportedProviderCredits: 2 });
    expect((await stat(result.reportPath)).mode & 0o777).toBe(0o600);
    expect((await stat(join(root, result.runId))).mode & 0o777).toBe(0o700);
    expect(await resumeEvaluation(root, result.runId, client)).toEqual(result);
    expect(client.submit).toHaveBeenCalledOnce();
    expect(client.waitForResult).toHaveBeenCalledOnce();
  });
  it('persists accepted ID before a timeout, then resumes with GET only', async () => {
    const root = await directory();
    const png = await fixture();
    const person = await normalizeEvaluationInput(png);
    let runId = '';
    const client = {
      submit: vi.fn().mockResolvedValue('prediction-1'),
      waitForResult: vi
        .fn()
        .mockRejectedValueOnce(new EvaluationError('PENDING'))
        .mockResolvedValueOnce({ image: png, reportedCredits: null }),
    };
    await expect(
      startEvaluation({
        root,
        person,
        garment: person,
        client,
        onCreated: (id) => {
          runId = id;
        },
      }),
    ).rejects.toMatchObject({ code: 'PENDING' });
    const record = JSON.parse(await readFile(join(root, runId, 'record.json'), 'utf8'));
    expect(record).toMatchObject({ predictionId: 'prediction-1', errorCode: 'PENDING' });
    await resumeEvaluation(root, runId, client);
    expect(client.submit).toHaveBeenCalledOnce();
    expect(client.waitForResult).toHaveBeenCalledTimes(2);
  });
  it.each(['NETWORK_UNCERTAIN', 'MODERATION'] as const)('never resubmits after %s', async (code) => {
    const root = await directory();
    const person = await normalizeEvaluationInput(await fixture());
    let runId = '';
    const client = { submit: vi.fn().mockRejectedValue(new EvaluationError(code)), waitForResult: vi.fn() };
    await expect(
      startEvaluation({
        root,
        person,
        garment: person,
        client,
        onCreated: (id) => {
          runId = id;
        },
      }),
    ).rejects.toMatchObject({ code });
    await expect(resumeEvaluation(root, runId, client)).rejects.toThrow('güvenli durum sorgusu yok');
    expect(client.submit).toHaveBeenCalledOnce();
    expect(client.waitForResult).not.toHaveBeenCalled();
  });
  it('refuses resume when a source was changed', async () => {
    const root = await directory();
    const person = await normalizeEvaluationInput(await fixture());
    let runId = '';
    const client = {
      submit: vi.fn().mockResolvedValue('prediction-1'),
      waitForResult: vi.fn().mockRejectedValue(new EvaluationError('PENDING')),
    };
    await expect(
      startEvaluation({
        root,
        person,
        garment: person,
        client,
        onCreated: (id) => {
          runId = id;
        },
      }),
    ).rejects.toMatchObject({ code: 'PENDING' });
    await writeFile(join(root, runId, 'person.jpg'), 'changed');
    await expect(resumeEvaluation(root, runId, client)).rejects.toThrow('görselleri değişmiş');
    expect(client.submit).toHaveBeenCalledOnce();
    expect(client.waitForResult).toHaveBeenCalledOnce();
  });
});
