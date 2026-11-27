import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app';
import { FileRepository } from '../src/repository';
import { LocalStorageProvider } from '../src/storage';
import { OpenAIImagesProvider } from '../src/openai-provider';
import { ApiClient, type TokenPair } from '../../mobile/src/services/api';
import { createAppStore } from '../../mobile/src/state/core';
import { clearPreparedAssets, readPreparedAsset } from '../../mobile/src/services/assets';

let runtime: Awaited<ReturnType<typeof createApp>>;
let directory: string;
let counter = 0;
let analysisFails = false;
let photo: { base64: string; mimeType: 'image/png' };
beforeEach(async () => {
  counter = 0;
  analysisFails = false;
  directory = await mkdtemp(join(tmpdir(), 'stylim-raster-'));
  const photoBytes = await sharp({ create: { width: 20, height: 30, channels: 4, background: '#8d9c77' } })
    .png()
    .toBuffer();
  photo = { base64: photoBytes.toString('base64'), mimeType: 'image/png' };
  const avatar = await sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536"><rect x="390" y="125" width="244" height="1300" fill="#b39377"/></svg>',
    ),
  )
    .png()
    .toBuffer();
  const layer = await sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536"><rect x="405" y="405" width="214" height="360" fill="#448877"/></svg>',
    ),
  )
    .png()
    .toBuffer();
  const fetcher: typeof fetch = async (_url, init) => {
    counter++;
    if (String(_url).endsWith('/responses') && analysisFails)
      return new Response('private upstream error', { status: 503 });
    if (String(_url).endsWith('/responses'))
      return new Response(
        JSON.stringify({
          status: 'completed',
          output: [
            {
              type: 'message',
              role: 'assistant',
              content: [
                {
                  type: 'output_text',
                  text: JSON.stringify({
                    name: 'Mavi gömlek',
                    category: 'TOP',
                    subcategory: 'SHIRT',
                    colors: ['blue'],
                    pattern: 'solid',
                    fit: 'unknown',
                    length: 'regular',
                  }),
                },
              ],
            },
          ],
        }),
      );
    expect(init?.body).toBeInstanceOf(FormData);
    const body = init!.body as FormData;
    expect(body.get('model')).toBe('gpt-image-2.5-sunburst');
    expect(body.has('input_fidelity')).toBe(false);
    expect(body.getAll('image[]')).toHaveLength(2);
    const bytes = String(body.get('prompt')).startsWith('Prepare one canonical') ? avatar : layer;
    return new Response(JSON.stringify({ data: [{ b64_json: bytes.toString('base64') }] }));
  };
  runtime = await createApp({
    repository: new FileRepository(join(directory, 'db.json')),
    storage: new LocalStorageProvider(join(directory, 'assets')),
    provider: new OpenAIImagesProvider({ apiKey: 'isolated-test-key', fetcher, garmentMetadata: true }),
    secret: new TextEncoder().encode('isolated-raster-flow-secret-32-chars'),
    startWorker: false,
    logger: false,
  });
});
afterEach(async () => {
  await runtime.close();
  await rm(directory, { recursive: true, force: true });
  clearPreparedAssets();
});
async function register() {
  return runtime.auth.register({
    email: 'raster@example.test',
    password: 'Test-password123',
    name: 'Raster Test',
  });
}
describe('real-provider contract through HTTP, jobs and mobile cache', () => {
  it('keeps a valid prepared image when optional analysis fails and does not retry the paid call', async () => {
    analysisFails = true;
    const session = await register();
    const avatar = await runtime.domain.avatar(session.user.id, {
      image: photo,
      externalProcessingConsent: true,
    });
    await runtime.jobs.process(avatar.job!.id);
    const batch = await runtime.domain.bulk(session.user.id, {
      items: [
        { image: photo, category: 'TOP', externalProcessingConsent: true, metadataAnalysisConsent: true },
      ],
    });
    await runtime.jobs.process(batch.jobs[0].id);
    const state = await runtime.domain.state(session.user.id);
    expect(state.items[0]).toMatchObject({
      processingStatus: 'READY',
      metadataAnalysis: 'unavailable',
      colors: [],
    });
    expect(state.items[0].processedAsset).toMatch(/^\/assets\//);
    expect(state.items[0].metadataSuggestion).toBeUndefined();
    expect(state.jobs[1].status).toBe('READY');
    expect(state.credits).toBe(94);
    expect(counter).toBe(3);
  });

  it('stores explicitly consented analysis as suggestions without overwriting edited metadata or spending another app credit', async () => {
    const session = await register();
    const avatar = await runtime.domain.avatar(session.user.id, {
      image: photo,
      externalProcessingConsent: true,
    });
    await runtime.jobs.process(avatar.job!.id);
    const batch = await runtime.domain.bulk(session.user.id, {
      items: [
        { image: photo, category: 'TOP', externalProcessingConsent: true, metadataAnalysisConsent: true },
      ],
    });
    await runtime.domain.patchItem(session.user.id, batch.items[0].id, {
      name: 'Benim adım',
      colors: ['red'],
      fit: 'slim',
    });
    await runtime.jobs.process(batch.jobs[0].id);
    const state = await runtime.domain.state(session.user.id);
    expect(state.items[0]).toMatchObject({
      name: 'Benim adım',
      colors: ['red'],
      fit: 'slim',
      processingStatus: 'READY',
      metadataAnalysis: 'ready',
      metadataSuggestion: { name: 'Mavi gömlek', colors: ['blue'], subcategory: 'SHIRT' },
    });
    expect(state.credits).toBe(94);
    expect(counter).toBe(3);
    await runtime.jobs.process(batch.jobs[0].id);
    expect(counter).toBe(3);
  });

  it('requires explicit external processing consent before charging or submitting photos', async () => {
    const session = await register();
    const server = request(runtime.app.getHttpServer());
    await server
      .post('/avatar')
      .auth(session.accessToken, { type: 'bearer' })
      .send({ image: photo })
      .expect(400);
    await server
      .post('/avatar')
      .auth(session.accessToken, { type: 'bearer' })
      .send({ useMock: true, externalProcessingConsent: true })
      .expect(400);
    expect((await runtime.domain.state(session.user.id)).credits).toBe(100);
    expect((await runtime.domain.state(session.user.id)).jobs).toHaveLength(0);
    expect(counter).toBe(0);
    expect((await server.get('/capabilities').expect(200)).body).toMatchObject({
      aiProvider: 'openai',
      externalProcessing: true,
      imagePreparation: { model: 'gpt-image-2.5-sunburst', quality: 'medium' },
    });
  });
  it('stores private PNG layers once and renders them locally after restart with zero provider calls on swipe', async () => {
    const session = await register();
    const avatar = await runtime.domain.avatar(session.user.id, {
      image: photo,
      externalProcessingConsent: true,
    });
    await runtime.jobs.process(avatar.job!.id);
    const batch = await runtime.domain.bulk(session.user.id, {
      items: [{ image: photo, category: 'TOP', externalProcessingConsent: true }],
    });
    await runtime.jobs.process(batch.jobs[0].id);
    await runtime.jobs.process(batch.jobs[0].id);
    expect(counter).toBe(2);
    const apiState = await runtime.domain.state(session.user.id);
    expect(apiState.credits).toBe(94);
    expect(apiState.items[0]).toMatchObject({
      colors: [],
      subcategory: 'unknown',
      pattern: 'unknown',
      fit: 'unknown',
      length: 'unknown',
    });
    const privateAsset = apiState.items[0].processedAsset;
    await request(runtime.app.getHttpServer()).get(privateAsset).expect(401);
    await request(runtime.app.getHttpServer())
      .get(privateAsset)
      .auth(session.accessToken, { type: 'bearer' })
      .expect('Content-Type', /image\/png/)
      .expect(200);
    await runtime.app.listen(0, '127.0.0.1');
    let tokens: TokenPair | null = null;
    const client = new ApiClient(await runtime.app.getUrl(), {
      read: async () => tokens,
      write: async (value) => {
        tokens = value;
      },
    });
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
      removeItem: (key: string) => {
        values.delete(key);
      },
    };
    const mobile = createAppStore(storage, client);
    await mobile.getState().login('raster@example.test', 'Test-password123');
    expect(mobile.getState().error).toBeNull();
    expect(readPreparedAsset(mobile.getState().avatar!.assetUrl)?.kind).toBe('raster');
    expect(readPreparedAsset(mobile.getState().items[0].processedAsset)?.kind).toBe('raster');
    const originalLayer = mobile.getState().items[0].processedAsset;
    await mobile.getState().updateItem(batch.items[0].id, {
      colors: [' BLUE ', '#ABC', 'blue'],
      subcategory: 'SHIRT',
      pattern: 'striped',
      fit: 'relaxed',
      length: 'long',
    });
    expect(mobile.getState().error).toBeNull();
    expect(mobile.getState().items[0]).toMatchObject({
      colors: ['blue', '#aabbcc'],
      subcategory: 'SHIRT',
      pattern: 'striped',
      fit: 'relaxed',
      length: 'long',
      processedAsset: originalLayer,
    });
    expect(mobile.getState().credits).toBe(94);
    expect(mobile.getState().jobs).toHaveLength(2);
    expect(counter).toBe(2);
    mobile.getState().selectItem(batch.items[0].id);
    const id = await mobile.getState().saveOutfit('PNG outfit');
    expect(id).toBeTruthy();
    clearPreparedAssets();
    const resumed = createAppStore(storage);
    const network = vi.spyOn(globalThis, 'fetch');
    try {
      for (let i = 0; i < 100; i++) resumed.getState().cycle('TOP', 1);
      expect(network).not.toHaveBeenCalled();
      expect(resumed.getState().selection.topId).toBe(batch.items[0].id);
      expect(readPreparedAsset(resumed.getState().items[0].processedAsset)?.kind).toBe('raster');
      expect(resumed.getState().items[0].colors).toEqual(['blue', '#aabbcc']);
      expect(counter).toBe(2);
    } finally {
      network.mockRestore();
    }
  });
  it('keeps wishlist metadata unknown until edited and rejects invalid colors without changing state', async () => {
    const session = await register();
    const item = await runtime.domain.wishlist(session.user.id, {
      image: photo,
      category: 'SHOES',
      externalProcessingConsent: true,
    });
    expect(item).toMatchObject({ colors: [], subcategory: 'unknown', fit: 'unknown' });
    const server = request(runtime.app.getHttpServer());
    for (const colors of [
      [''],
      ['url(https://example.test)'],
      ['#GGG'],
      ['red', 'blue', 'green', 'black', 'white', 'pink'],
    ]) {
      await server
        .patch(`/wishlist/${item.id}`)
        .auth(session.accessToken, { type: 'bearer' })
        .send({ colors })
        .expect(400);
    }
    await server
      .patch(`/wishlist/${item.id}`)
      .auth(session.accessToken, { type: 'bearer' })
      .send({ colors: ['black'], subcategory: 'BOOTS' })
      .expect(200);
    await server
      .patch(`/wishlist/${item.id}`)
      .auth(session.accessToken, { type: 'bearer' })
      .send({ colors: [] })
      .expect(200);
    const state = await runtime.domain.state(session.user.id);
    expect(state.wishlist[0]).toMatchObject({ colors: [], subcategory: 'BOOTS' });
    expect(state.credits).toBe(100);
    expect(state.jobs).toHaveLength(0);
    expect(counter).toBe(0);
  });
  it('does not blindly resubmit a paid job interrupted by process restart', async () => {
    const session = await register();
    const avatar = await runtime.domain.avatar(session.user.id, {
      image: photo,
      externalProcessingConsent: true,
    });
    await runtime.repo.transact((s) => {
      s.jobs[0].status = 'PROCESSING';
      s.jobs[0].attempts = 1;
    });
    await runtime.jobs.start();
    const state = await runtime.domain.state(session.user.id);
    expect(state.jobs[0].status).toBe('FAILED');
    expect(state.credits).toBe(100);
    expect(counter).toBe(0);
    await runtime.jobs.retry(session.user.id, avatar.job!.id);
    await runtime.jobs.process(avatar.job!.id);
    expect(counter).toBe(1);
    expect((await runtime.domain.state(session.user.id)).credits).toBe(95);
  });
});
