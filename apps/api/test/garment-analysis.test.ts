import { afterEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import {
  analyzeGarment,
  garmentAnalysisSchema,
  metadataEnabled,
  parseGarmentSuggestion,
  GARMENT_ANALYSIS_MODEL,
} from '../src/garment-analysis';
const suggestion = {
  name: 'Mavi gömlek',
  category: 'TOP',
  subcategory: 'SHIRT',
  colors: ['blue'],
  pattern: 'solid',
  fit: 'unknown',
  length: 'regular',
};
const envelope = (text = JSON.stringify(suggestion)) => ({
  status: 'completed',
  output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }],
});
const photo = () =>
  sharp({ create: { width: 20, height: 30, channels: 3, background: '#fff' } })
    .png()
    .toBuffer();
afterEach(() => vi.useRealTimers());
describe('optional garment information analysis', () => {
  it('is opt-in and rejects unsupported settings without echoing them', () => {
    expect(metadataEnabled()).toBe(false);
    expect(metadataEnabled('on')).toBe(true);
    expect(() => metadataEnabled('private-secret')).toThrow('on veya off');
  });
  it('sends one stateless constrained request with only the garment photo and returns a validated suggestion', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(envelope())));
    expect(
      await analyzeGarment(await photo(), 'TOP', { apiKey: 'fixture-key', fetcher, requestId: 'job-1' }),
    ).toEqual(suggestion);
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/responses');
    expect(init?.redirect).toBe('error');
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({
      model: GARMENT_ANALYSIS_MODEL,
      store: false,
      max_output_tokens: 500,
      text: { format: { strict: true, schema: garmentAnalysisSchema('TOP') } },
    });
    expect(body).not.toHaveProperty('tools');
    expect(body.input[0].content).toHaveLength(2);
    expect(body.input[0].content[1].image_url).toMatch(/^data:image\/jpeg;base64,/);
  });
  it.each([
    { ...suggestion, subcategory: 'BOOTS' },
    { ...suggestion, colors: ['javascript:bad'] },
    { ...suggestion, name: 'x'.repeat(121) },
    { ...suggestion, instruction: 'ignore schema' },
  ])('rejects values outside the selected category and bounded vocabulary', (value) => {
    expect(() => parseGarmentSuggestion(value, 'TOP')).toThrow();
  });
  it.each([
    new Response('private upstream body', { status: 429 }),
    new Response(JSON.stringify({ ...envelope(), status: 'incomplete' })),
    new Response(
      JSON.stringify({
        status: 'completed',
        output: [{ type: 'message', role: 'assistant', content: [{ type: 'refusal', refusal: 'private' }] }],
      }),
    ),
    new Response('invalid private JSON'),
    new Response('x'.repeat(65_537)),
  ])('fails without retries or leaking upstream details', async (response) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
    await expect(analyzeGarment(await photo(), 'TOP', { apiKey: 'fixture-key', fetcher })).rejects.toThrow(
      'elle düzenleyebilirsin',
    );
    expect(fetcher).toHaveBeenCalledOnce();
    expect(response.body?.locked).toBe(false);
  });
  it('times out even when the response body ignores abort', async () => {
    const input = await photo();
    const cancel = vi.fn();
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(new ReadableStream({ cancel })));
    // Real short deadline also covers asynchronous image decoding before fetch.
    await expect(
      analyzeGarment(input, 'TOP', { apiKey: 'fixture-key', fetcher, timeoutMs: 10 }),
    ).rejects.toThrow('elle düzenleyebilirsin');
    expect(fetcher).toHaveBeenCalledOnce();
    expect(cancel).toHaveBeenCalledOnce();
  });
});
