import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { createServer } from 'node:http';
import { baseAvatarSvg, DEMO_ITEMS } from '@stylim/shared';
import { GPT_IMAGE_2_SHUTDOWN_MS, LEGACY_IMAGE_SHUTDOWN_MS } from '../src/image-model';
import { OpenAIImagesProvider, type OpenAIProviderOptions } from '../src/openai-provider';
import { createProvider } from '../src/provider-config';
import type { Item } from '../src/models';

const item: Item = { ...DEMO_ITEMS[0], userId: 'test-user', favorite: false };
const avatarAsset = { data: Buffer.from(baseAvatarSvg()), mimeType: 'image/svg+xml' as const };
const now = Date.UTC(2026, 9, 4);
beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(now);
});
afterEach(() => {
  vi.restoreAllMocks();
});
const fixture = (kind: 'avatar' | 'garment') =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536">${
        kind === 'avatar'
          ? '<rect x="390" y="125" width="244" height="1300" fill="#bc9374"/>'
          : '<rect x="400" y="400" width="230" height="370" fill="#456456"/>'
      }</svg>`,
    ),
  )
    .png()
    .toBuffer();

function requestForm(init?: RequestInit): FormData {
  expect(init?.body).toBeInstanceOf(FormData);
  expect(new Headers(init?.headers).has('Content-Type')).toBe(false);
  return init!.body as FormData;
}
const requestFields = (init?: RequestInit) => Object.fromEntries(requestForm(init).entries());

describe('model-specific paid image request contracts', () => {
  it('serializes the multipart boundary and ordered PNG files across real loopback HTTP', async () => {
    const output = await fixture('garment');
    const observed: { method?: string; contentType?: string; form?: FormData; error?: unknown }[] = [];
    const server = createServer(async (request, response) => {
      const entry: (typeof observed)[number] = {
        method: request.method,
        contentType: request.headers['content-type'],
      };
      observed.push(entry);
      try {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(Buffer.from(chunk));
        const parsed = new Request('http://127.0.0.1/fixture', {
          method: 'POST',
          headers: { 'Content-Type': request.headers['content-type'] ?? '' },
          body: Buffer.concat(chunks),
        });
        entry.form = await parsed.formData();
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify({ data: [{ b64_json: output.toString('base64') }] }));
      } catch (error) {
        entry.error = error;
        response.statusCode = 400;
        response.end();
      }
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Missing fixture address');
      const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url, init) => {
        expect(url).toBe('https://api.openai.com/v1/images/edits');
        // Only the fixture receives this request, using a synthetic key and geometric PNGs.
        return fetch(`http://127.0.0.1:${address.port}/edits`, init);
      });
      const provider = new OpenAIImagesProvider({ apiKey: 'synthetic-loopback-key', fetcher });
      await provider.processGarment(item, output, { avatarAsset });
      expect(observed).toHaveLength(1);
      expect(observed[0].error).toBeUndefined();
      expect(observed[0].method).toBe('POST');
      expect(observed[0].contentType).toMatch(/^multipart\/form-data; boundary=/);
      const form = observed[0].form!;
      expect(form.get('model')).toBe('gpt-image-2.5-sunburst');
      expect(form.get('n')).toBe('1');
      expect(form.has('input_fidelity')).toBe(false);
      const files = form.getAll('image[]') as File[];
      expect(files.map((file) => [file.name, file.type])).toEqual([
        ['reference-1.png', 'image/png'],
        ['reference-2.png', 'image/png'],
      ]);
      expect(Buffer.from(await files[1].arrayBuffer())).toEqual(output);
      expect(await sharp(Buffer.from(await files[0].arrayBuffer())).metadata()).toMatchObject({
        width: 1024,
        height: 1536,
      });
      expect(fetcher).toHaveBeenCalledOnce();
    } finally {
      server.closeAllConnections();
      await new Promise<void>((done) => server.close(() => done()));
    }
  });
  it.each(['gpt-image-2.5-sunburst', 'gpt-image-2.5-flare', 'gpt-image-2', 'gpt-image-1.5'] as const)(
    'preserves avatar references and transparency for %s',
    async (model) => {
      const output = await fixture('avatar');
      const photo = await fixture('garment');
      const fetcher = vi
        .fn<typeof fetch>()
        .mockImplementation(
          async () => new Response(JSON.stringify({ data: [{ b64_json: output.toString('base64') }] })),
        );
      const provider = new OpenAIImagesProvider({ apiKey: 'synthetic-key', model, quality: 'high', fetcher });
      const prepared = await provider.createAvatar(photo, { requestId: 'model-test-avatar' });
      expect(prepared.asset.mimeType).toBe('image/png');
      expect(fetcher).toHaveBeenCalledOnce();
      const [endpoint, init] = fetcher.mock.calls[0];
      expect(endpoint).toBe('https://api.openai.com/v1/images/edits');
      expect(init?.redirect).toBe('error');
      const form = requestForm(init);
      const body = requestFields(init);
      const images = form.getAll('image[]') as File[];
      expect(body).toMatchObject({
        model,
        quality: 'high',
        n: '1',
        size: '1024x1536',
        background: 'transparent',
        output_format: 'png',
      });
      expect(images).toHaveLength(2);
      expect(images.map((image) => [image.name, image.type])).toEqual([
        ['reference-1.png', 'image/png'],
        ['reference-2.png', 'image/png'],
      ]);
      expect(await sharp(Buffer.from(await images[0].arrayBuffer())).metadata()).toMatchObject({
        width: 1024,
        height: 1536,
        format: 'png',
      });
      expect(Buffer.from(await images[1].arrayBuffer())).toEqual(photo);
      expect(Buffer.from(await images[0].arrayBuffer())).not.toEqual(photo);
      if (model !== 'gpt-image-1.5') expect(body).not.toHaveProperty('input_fidelity');
      else expect(body.input_fidelity).toBe('high');
      expect(provider.capabilities.imagePreparation).toEqual({ model, quality: 'high' });
      expect(JSON.stringify(provider.capabilities)).not.toContain('synthetic-key');
    },
  );
  it.each(['gpt-image-2.5-sunburst', 'gpt-image-2.5-flare', 'gpt-image-2', 'gpt-image-1.5'] as const)(
    'prepares one garment with %s and keeps alpha validation',
    async (model) => {
      const output = await fixture('garment');
      const fetcher = vi
        .fn<typeof fetch>()
        .mockImplementation(
          async () => new Response(JSON.stringify({ data: [{ b64_json: output.toString('base64') }] })),
        );
      const provider = new OpenAIImagesProvider({ apiKey: 'synthetic-key', model, quality: 'low', fetcher });
      const result = await provider.processGarment(item, output, { avatarAsset });
      expect(await sharp(result.thumbnail.data).metadata()).toMatchObject({ width: 320, height: 400 });
      const form = requestForm(fetcher.mock.calls[0][1]);
      const body = requestFields(fetcher.mock.calls[0][1]);
      const images = form.getAll('image[]') as File[];
      expect(body).toMatchObject({
        model,
        quality: 'low',
        n: '1',
        size: '1024x1536',
        background: 'transparent',
        output_format: 'png',
      });
      expect(images).toHaveLength(2);
      expect(images.map((image) => [image.name, image.type])).toEqual([
        ['reference-1.png', 'image/png'],
        ['reference-2.png', 'image/png'],
      ]);
      expect(Buffer.from(await images[1].arrayBuffer())).toEqual(output);
      expect(body.prompt).toContain('Never change the avatar or create a complete outfit');
      expect(body.prompt).toContain('WORN by the person in image 1');
      expect(body.prompt).toContain('Printed text and graphics that are part of the garment must be kept');
      if (item.category === 'TOP') {
        expect(body.prompt).toContain('never paint over the forearms or hands');
        expect(body.prompt).toContain('The hem sits at the hips');
      }
      if (model !== 'gpt-image-1.5') expect(body).not.toHaveProperty('input_fidelity');
      else expect(body.input_fidelity).toBe('high');
      expect(fetcher).toHaveBeenCalledOnce();
    },
  );
  it('defaults to gpt-image-2.5-sunburst while the overall application still defaults to mock', () => {
    expect(createProvider({}).capabilities.aiProvider).toBe('mock');
    const provider = createProvider({ AI_PROVIDER: 'openai', OPENAI_API_KEY: 'synthetic-key' });
    expect(provider.capabilities.imagePreparation).toEqual({
      model: 'gpt-image-2.5-sunburst',
      quality: 'medium',
    });
  });
  it.each(['', ' ', 'typo-secret-canary', 'gpt-image-2.6-sunburst', 'gpt-image-1'])(
    'rejects unconfigured model contract %j before any request',
    (model) => {
      const fetcher = vi.fn<typeof fetch>();
      expect(() => new OpenAIImagesProvider({ apiKey: 'synthetic-key', model, fetcher })).toThrow(
        'OPENAI_IMAGE_MODEL',
      );
      try {
        createProvider({ AI_PROVIDER: 'openai', OPENAI_API_KEY: 'synthetic-key', OPENAI_IMAGE_MODEL: model });
      } catch (error) {
        expect(String(error)).not.toContain('typo-secret-canary');
      }
      expect(fetcher).not.toHaveBeenCalled();
    },
  );
  it('validates quality even when the constructor is used without the config factory', () => {
    const fetcher = vi.fn<typeof fetch>();
    expect(
      () =>
        new OpenAIImagesProvider({
          apiKey: 'synthetic-key',
          quality: 'auto' as OpenAIProviderOptions['quality'],
          fetcher,
        }),
    ).toThrow('OPENAI_IMAGE_QUALITY');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('captures model and quality at startup so capabilities match the request after option mutation', async () => {
    const output = await fixture('garment');
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ data: [{ b64_json: output.toString('base64') }] })));
    const options: OpenAIProviderOptions = {
      apiKey: 'synthetic-key',
      model: 'gpt-image-2',
      quality: 'medium',
      fetcher,
    };
    const provider = new OpenAIImagesProvider(options);
    options.model = 'gpt-image-1.5';
    options.quality = 'high';
    await provider.processGarment(item, output, { avatarAsset });
    expect(requestFields(fetcher.mock.calls[0][1])).toMatchObject({
      model: 'gpt-image-2',
      quality: 'medium',
    });
    expect(Object.isFrozen(provider.capabilities.imagePreparation)).toBe(true);
  });
  it.each([400, 401, 429, 500])('never retries or changes model after HTTP %s', async (status) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('secret-body-canary', { status }));
    const provider = new OpenAIImagesProvider({ apiKey: 'synthetic-key', fetcher });
    const promise = provider.processGarment(item, await fixture('garment'), { avatarAsset });
    await expect(promise).rejects.toThrow();
    await expect(promise).rejects.not.toThrow('secret-body-canary');
    expect(fetcher).toHaveBeenCalledOnce();
    expect(requestFields(fetcher.mock.calls[0][1]).model).toBe('gpt-image-2.5-sunburst');
  });
  it('stops expired legacy configuration at startup without switching models', () => {
    vi.mocked(Date.now).mockReturnValue(LEGACY_IMAGE_SHUTDOWN_MS);
    const fetcher = vi.fn<typeof fetch>();
    expect(
      () => new OpenAIImagesProvider({ apiKey: 'synthetic-key', model: 'gpt-image-1.5', fetcher }),
    ).toThrow('kullanım süresi doldu');
    expect(fetcher).not.toHaveBeenCalled();
    expect(
      new OpenAIImagesProvider({ apiKey: 'synthetic-key', fetcher }).capabilities.imagePreparation?.model,
    ).toBe('gpt-image-2.5-sunburst');
  });
  it('rechecks expiry immediately before the request in a long-running legacy process', async () => {
    vi.mocked(Date.now).mockReturnValue(LEGACY_IMAGE_SHUTDOWN_MS - 1);
    const fetcher = vi.fn<typeof fetch>();
    const provider = new OpenAIImagesProvider({ apiKey: 'synthetic-key', model: 'gpt-image-1.5', fetcher });
    await expect(
      provider.processGarment(item, await fixture('garment'), {
        avatarAsset,
        onStage: async () => {
          vi.mocked(Date.now).mockReturnValue(LEGACY_IMAGE_SHUTDOWN_MS);
        },
      }),
    ).rejects.toThrow('istek gönderilmedi');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('blocks gpt-image-2 at its announced shutdown while 2.5 models stay available', () => {
    const fetcher = vi.fn<typeof fetch>();
    vi.mocked(Date.now).mockReturnValue(GPT_IMAGE_2_SHUTDOWN_MS - 1);
    expect(
      new OpenAIImagesProvider({ apiKey: 'synthetic-key', model: 'gpt-image-2', fetcher }).capabilities
        .imagePreparation?.model,
    ).toBe('gpt-image-2');
    vi.mocked(Date.now).mockReturnValue(GPT_IMAGE_2_SHUTDOWN_MS);
    expect(
      () => new OpenAIImagesProvider({ apiKey: 'synthetic-key', model: 'gpt-image-2', fetcher }),
    ).toThrow('gpt-image-2 kullanım süresi doldu');
    for (const model of ['gpt-image-2.5-sunburst', 'gpt-image-2.5-flare'])
      expect(
        new OpenAIImagesProvider({ apiKey: 'synthetic-key', model, fetcher }).capabilities.imagePreparation
          ?.model,
      ).toBe(model);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
