import { describe, it, expect } from 'vitest';
import { providerRateError } from '../src/provider-rate-error';
describe('provider 429 classification without private response disclosure', () => {
  it.each(['insufficient_quota', 'credit_balance_exhausted'])('identifies %s', async (code) => {
    expect(await providerRateError(Response.json({ error: { code, message: 'PRIVATE_KEY' } }))).toContain(
      'API bakiyesi',
    );
  });
  it('identifies transient rate limits', async () => {
    expect(await providerRateError(Response.json({ error: { type: 'rate_limit_error' } }))).toContain(
      'geçici hız',
    );
  });
  it.each([
    'PRIVATE_KEY',
    JSON.stringify({ error: { code: 'PRIVATE_KEY', message: 'PRIVATE_PHOTO' } }),
    'x'.repeat(17000),
  ])('does not disclose invalid, unknown or oversized content', async (body) => {
    const result = await providerRateError(new Response(body));
    expect(result).toContain('(429)');
    expect(result).not.toContain('PRIVATE');
  });
  it('bounds a stalled error body', async () => {
    const body = new ReadableStream({ pull: () => new Promise(() => {}) });
    expect(await providerRateError(new Response(body))).toContain('(429)');
  });
});

describe('provider 400 diagnostics', () => {
  it('explains rejected transparency without exposing provider text', async () => {
    const response = Response.json(
      {
        error: {
          code: 'invalid_value',
          param: 'background',
          message: 'transparent is not supported PRIVATE_KEY',
        },
      },
      { status: 400 },
    );
    const result = await providerRateError(response);
    expect(result).toContain('şeffaf arka planı desteklemiyor');
    expect(result).not.toContain('PRIVATE');
  });
  it('allows only known code and parameter labels', async () => {
    const result = await providerRateError(
      Response.json(
        { error: { code: 'invalid_image', param: 'image', message: 'PRIVATE' } },
        { status: 400 },
      ),
    );
    expect(result).toContain('invalid_image; alan: image');
    expect(result).not.toContain('PRIVATE');
  });
  it('redacts unknown error fields', async () => {
    const result = await providerRateError(
      Response.json({ error: { code: 'PRIVATE', param: 'PRIVATE', message: 'PRIVATE' } }, { status: 400 }),
    );
    expect(result).toContain('unclassified; alan: unspecified');
    expect(result).not.toContain('PRIVATE');
  });
  it('identifies safety rejection without recommending retry', async () => {
    const result = await providerRateError(
      Response.json({ error: { code: 'moderation_blocked' } }, { status: 400 }),
    );
    expect(result).toContain('güvenlik kuralları');
  });
  it('bounds malformed 400 responses', async () => {
    expect(await providerRateError(new Response('PRIVATE', { status: 400 }))).toContain('(400)');
  });
});
