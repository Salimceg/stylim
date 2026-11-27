const rateFallback =
  'OpenAI isteği kota veya hız sınırı nedeniyle reddetti (429). API bakiyesini ve kullanım sınırlarını kontrol edin.';

/** Read a small error envelope only; never return raw provider text or retry a paid call. */
export async function providerRateError(response: Response): Promise<string> {
  const fallback =
    response.status === 400
      ? 'OpenAI görsel isteğini geçersiz buldu (400). Sunucudaki görsel ve model ayarlarını kontrol edin.'
      : rateFallback;
  const reader = response.body?.getReader();
  if (!reader) return fallback;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('deadline')), 1000);
  });
  try {
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const chunk = await Promise.race([reader.read(), timeout]);
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 16 * 1024) return fallback;
      chunks.push(chunk.value);
    }
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const code = value?.error?.code;
    const type = value?.error?.type;
    if (response.status === 400) {
      const knownCodes = [
        'invalid_value',
        'invalid_parameter',
        'unsupported_parameter',
        'unsupported_value',
        'invalid_image',
        'invalid_image_format',
        'invalid_image_size',
        'image_parse_error',
        'model_not_found',
        'content_policy_violation',
        'moderation_blocked',
      ];
      const knownParams = [
        'model',
        'image',
        'image[]',
        'background',
        'size',
        'quality',
        'output_format',
        'input_fidelity',
        'n',
        'prompt',
      ];
      const message = typeof value?.error?.message === 'string' ? value.error.message.toLowerCase() : '';
      if (
        value?.error?.param === 'background' &&
        message.includes('transparent') &&
        (message.includes('not supported') || message.includes('unsupported'))
      )
        return 'Seçili OpenAI modeli şeffaf arka planı desteklemiyor (400). Avatar ve kıyafet katmanları için sunucuda şeffaf görsel destekleyen bir model seçilmeli. Otomatik yeniden deneme yapılmadı.';
      const safeCode = knownCodes.includes(code) ? code : 'unclassified';
      const safeParam = knownParams.includes(value?.error?.param) ? value.error.param : 'unspecified';
      if (code === 'content_policy_violation' || code === 'moderation_blocked')
        return 'OpenAI bu görsel isteğini güvenlik kuralları nedeniyle reddetti (400). Otomatik yeniden deneme yapılmadı.';
      return `${fallback} Tanı: ${safeCode}; alan: ${safeParam}.`;
    }
    if (code === 'insufficient_quota' || code === 'credit_balance_exhausted' || type === 'insufficient_quota')
      return 'OpenAI API bakiyesi veya kullanım kotası yetersiz. OpenAI hesabının Billing ve Limits ayarlarını kontrol edin. STYLIM kredileri API bakiyesi değildir; tekrar denemek bu sorunu çözmez.';
    if (code === 'rate_limit_exceeded' || type === 'rate_limit_error')
      return 'OpenAI geçici hız sınırına ulaşıldığını bildirdi. Bir süre bekleyip yeniden deneyin; art arda hazırlama başlatmayın.';
    return fallback;
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
    try {
      void reader.cancel().catch(() => undefined);
    } catch {
      /* Ignore cleanup failures. */
    }
    try {
      reader.releaseLock();
    } catch {
      /* A pending read may hold the lock. */
    }
  }
}
