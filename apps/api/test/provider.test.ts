import { describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { DEMO_ITEMS, baseAvatarSvg } from '@stylim/shared';
import { OpenAIImagesProvider } from '../src/openai-provider';
import { createProvider } from '../src/provider-config';
import { validatePreparedPng } from '../src/asset-quality';
import type { Item } from '../src/models';

const item: Item = { ...DEMO_ITEMS[0], userId: 'test-user', favorite: false };
async function png(rect = '<rect x="400" y="400" width="230" height="370" fill="#456456"/>') {
  return sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536">${rect}</svg>`),
  )
    .png()
    .toBuffer();
}
const context = {
  requestId: 'isolated-test-request',
  avatarAsset: { data: Buffer.from(baseAvatarSvg()), mimeType: 'image/svg+xml' as const },
};
describe('transparent AI preparation contract', () => {
  it('defaults to mock and fails closed on missing credentials or unknown providers', () => {
    expect(createProvider({}).capabilities.aiProvider).toBe('mock');
    expect(() => createProvider({ AI_PROVIDER: 'openai' })).toThrow('OPENAI_API_KEY');
    expect(() => createProvider({ AI_PROVIDER: 'typo' })).toThrow();
  });
  it('submits reference avatar and one garment, then returns validated alpha layer and thumbnail', async () => {
    const output = await png();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ data: [{ b64_json: output.toString('base64') }] })));
    const provider = new OpenAIImagesProvider({ apiKey: 'test-key', fetcher });
    const stages: string[] = [];
    const prepared = await provider.processGarment(item, output, {
      ...context,
      onStage: async (stage) => {
        stages.push(stage);
      },
    });
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/images/edits');
    expect(init?.body).toBeInstanceOf(FormData);
    const body = init!.body as FormData;
    expect(Object.fromEntries(body)).toMatchObject({
      n: '1',
      size: '1024x1536',
      background: 'transparent',
      output_format: 'png',
    });
    const images = body.getAll('image[]');
    expect(images).toHaveLength(2);
    expect(
      images.map((image) => (typeof image === 'string' ? null : { name: image.name, type: image.type })),
    ).toEqual([
      { name: 'reference-1.png', type: 'image/png' },
      { name: 'reference-2.png', type: 'image/png' },
    ]);
    expect(Buffer.from(await (images[1] as File).arrayBuffer())).toEqual(output);
    expect(body.has('outfit')).toBe(false);
    expect(new Headers(init?.headers).has('Content-Type')).toBe(false);
    expect(init?.redirect).toBe('error');
    expect(stages).toEqual(['AI_PREPARATION', 'QUALITY_CHECK']);
    expect((await sharp(prepared.asset.data).metadata()).hasAlpha).toBe(true);
    expect(await sharp(prepared.thumbnail.data).metadata()).toMatchObject({ width: 320, height: 400 });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('requires both source photo and canonical avatar before any paid request', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const provider = new OpenAIImagesProvider({ apiKey: 'test-key', fetcher });
    await expect(provider.createAvatar()).rejects.toThrow('fotoğraf');
    await expect(provider.processGarment(item, await png())).rejects.toThrow('canonical');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('rejects opaque full outfits, empty images, wrong size and face pixels in a top layer', async () => {
    await expect(
      validatePreparedPng(await png('<rect width="1024" height="1536" fill="white"/>'), 'TOP'),
    ).rejects.toThrow();
    await expect(validatePreparedPng(await png(''), 'TOP')).rejects.toThrow();
    const wrong = await sharp(await png())
      .resize(512, 768)
      .png()
      .toBuffer();
    await expect(validatePreparedPng(wrong, 'TOP')).rejects.toThrow('1024');
    await expect(
      validatePreparedPng(
        await png(
          '<rect x="400" y="400" width="230" height="370" fill="blue"/><circle cx="512" cy="245" r="60" fill="red"/>',
        ),
        'TOP',
      ),
    ).rejects.toThrow('kategori');
  });
  it('scrubs faint out-of-region pixels instead of repainting the face during composition', async () => {
    const output = await validatePreparedPng(
      await png(
        '<rect x="400" y="400" width="230" height="370" fill="blue"/><rect x="480" y="230" width="10" height="10" fill="red" fill-opacity="0.02"/>',
      ),
      'TOP',
    );
    const { data, info } = await sharp(output.data).raw().toBuffer({ resolveWithObject: true });
    expect(data[(235 * info.width + 485) * 4 + 3]).toBe(0);
  });
  it('does not retry quota or authorization errors and never returns raw provider error bodies', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('secret upstream payload', { status: 429 }));
    const provider = new OpenAIImagesProvider({ apiKey: 'private-test-key', fetcher });
    await expect(provider.processGarment(item, await png(), context)).rejects.toThrow('kota');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('accepts one full-height centered avatar, rejecting cropped heads', async () => {
    const avatar = await png('<rect x="390" y="125" width="244" height="1300" fill="#bc9374"/>');
    expect((await validatePreparedPng(avatar)).mimeType).toBe('image/png');
    await expect(
      validatePreparedPng(await png('<rect x="400" y="120" width="230" height="300" fill="#bc9374"/>')),
    ).rejects.toThrow('tam vücut');
  });
});
