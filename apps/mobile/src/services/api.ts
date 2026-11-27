import { encodeBase64, validatePreparedAsset, MAX_PREPARED_ASSET_BYTES } from './assets';
import { dataUriAssetStorage, type PreparedAssetStorage } from './asset-localization';
import { readPhotoPayload } from './photo-payload';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  credits: number;
}
export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  user: SessionUser;
}
export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}
export interface TokenVault {
  read(): Promise<TokenPair | null>;
  write(tokens: TokenPair | null): Promise<void>;
}

const MAX_PHOTO_PREVIEW_BYTES = 2 * 1024 * 1024;
const PRIVATE_ORIGINAL_PATH = /^\/(?:api\/)?assets\/[a-zA-Z0-9_-]+$/;

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** One refresh attempt per request; concurrent expired requests share the same refresh. */
export class ApiClient {
  private tokens: TokenPair | null = null;
  private refreshPromise: Promise<void> | null = null;
  private sessionEpoch = 0;
  private vaultWrite: Promise<void> = Promise.resolve();
  constructor(
    public readonly baseUrl: string,
    private readonly vault: TokenVault,
    private readonly assetStorage: PreparedAssetStorage = dataUriAssetStorage,
    // Browsers/Node use standard fetch; native injects expo/fetch for a readable response body.
    private readonly previewFetch: typeof globalThis.fetch = (input, init) => globalThis.fetch(input, init),
  ) {}

  async restore(): Promise<boolean> {
    const epoch = this.sessionEpoch;
    const tokens = await this.vault.read();
    this.assertSession(epoch);
    this.tokens = tokens;
    return this.tokens !== null;
  }
  private assertSession(epoch: number): void {
    if (epoch !== this.sessionEpoch) throw new ApiError('Oturum değişti; önceki işlem iptal edildi.', 401);
  }
  private async saveTokens(tokens: TokenPair | null): Promise<void> {
    this.tokens = tokens;
    const write = this.vaultWrite.catch(() => {}).then(() => this.vault.write(tokens));
    this.vaultWrite = write;
    await write;
  }
  async acceptSession(session: AuthSession): Promise<void> {
    this.sessionEpoch++;
    this.refreshPromise = null;
    await this.saveTokens({ accessToken: session.accessToken, refreshToken: session.refreshToken });
  }
  async clearSession(): Promise<void> {
    this.sessionEpoch++;
    this.refreshPromise = null;
    await this.saveTokens(null);
  }
  async authenticate(
    kind: 'login' | 'register',
    email: string,
    password: string,
    name?: string,
  ): Promise<SessionUser> {
    const epoch = ++this.sessionEpoch;
    this.refreshPromise = null;
    let session: AuthSession;
    try {
      session = await this.request<AuthSession>(
        `/auth/${kind}`,
        'POST',
        { email, password, ...(name ? { name } : {}) },
        false,
      );
    } catch (error) {
      this.assertSession(epoch);
      if (error instanceof ApiError) {
        if (kind === 'login' && error.status === 401)
          throw new ApiError('E-posta veya şifre yanlış. Yeniden dene.', 401);
        if (kind === 'register' && error.status === 409)
          throw new ApiError('Bu e-posta ile zaten bir hesap var. Giriş yapabilirsin.', 409);
      }
      throw error;
    }
    this.assertSession(epoch);
    await this.saveTokens({ accessToken: session.accessToken, refreshToken: session.refreshToken });
    this.assertSession(epoch);
    return session.user;
  }
  async logout(): Promise<void> {
    const refreshToken = this.tokens?.refreshToken;
    try {
      await this.clearSession();
    } finally {
      await this.assetStorage.clear();
    }
    if (refreshToken) await this.request('/auth/logout', 'POST', { refreshToken }, false);
  }
  private async refresh(): Promise<void> {
    if (this.refreshPromise) return this.refreshPromise;
    const refreshToken = this.tokens?.refreshToken;
    if (!refreshToken) throw new ApiError('Oturumun süresi doldu. Yeniden giriş yap.', 401);
    const epoch = this.sessionEpoch;
    const pending = (async () => {
      try {
        const session = await this.request<AuthSession>('/auth/refresh', 'POST', { refreshToken }, false);
        this.assertSession(epoch);
        await this.saveTokens({ accessToken: session.accessToken, refreshToken: session.refreshToken });
        this.assertSession(epoch);
      } catch (error) {
        // An interrupted connection or a temporary server error does not revoke the
        // refresh token. Keep it so the next explicit attempt can recover the session.
        if (
          epoch === this.sessionEpoch &&
          error instanceof ApiError &&
          (error.status === 401 || error.status === 403)
        ) {
          await this.clearSession();
          throw new ApiError('Oturumun süresi doldu. Yeniden giriş yap.', 401);
        }
        throw error;
      }
    })().finally(() => {
      if (this.refreshPromise === pending) this.refreshPromise = null;
    });
    this.refreshPromise = pending;
    return pending;
  }
  async request<T = unknown>(
    path: string,
    method = 'GET',
    body?: unknown,
    authorized = true,
    mayRefresh = true,
  ): Promise<T> {
    const epoch = this.sessionEpoch;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    const timedOut = () => new ApiError('Sunucu zamanında yanıt vermedi. Yeniden dene.', 0);
    // Keep a single deadline through headers, any shared refresh and the response
    // body. Some transports do not reject a stalled read when the signal aborts.
    const wait = async <R>(promise: Promise<R>): Promise<R> => {
      let aborted: (() => void) | undefined;
      try {
        if (controller.signal.aborted) throw timedOut();
        const deadline = new Promise<never>((_resolve, reject) => {
          aborted = () => reject(timedOut());
          controller.signal.addEventListener('abort', aborted, { once: true });
        });
        const result = await Promise.race([promise, deadline]);
        if (controller.signal.aborted) throw timedOut();
        return result;
      } finally {
        if (aborted) controller.signal.removeEventListener('abort', aborted);
      }
    };
    let response: Response | undefined;
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        response = await wait(
          fetch(`${this.baseUrl.replace(/\/$/, '')}${path}`, {
            method,
            headers: {
              ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
              ...(authorized && this.tokens ? { Authorization: `Bearer ${this.tokens.accessToken}` } : {}),
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
            signal: controller.signal,
          }),
        );
        if (authorized) this.assertSession(epoch);
        if (response.status !== 401 || !authorized || !mayRefresh || !this.tokens || attempt === 1) break;
        void response.body?.cancel().catch(() => {});
        await wait(this.refresh());
        this.assertSession(epoch);
      }
      if (!response) throw new ApiError('Sunucuya ulaşılamadı. Yeniden dene.', 0);
      const content: unknown =
        response.status === 204
          ? null
          : response.headers.get('content-type')?.includes('application/json')
            ? await wait(
                response.json().catch((error: unknown) => {
                  if (error instanceof SyntaxError) return null;
                  throw error;
                }),
              )
            : await wait(response.text());
      if (authorized) this.assertSession(epoch);
      if (!response.ok) {
        const message =
          content && typeof content === 'object' && 'message' in content ? content.message : null;
        throw new ApiError(
          typeof message === 'string'
            ? message
            : Array.isArray(message)
              ? message.join(' · ')
              : `İşlem tamamlanamadı (${response.status}).`,
          response.status,
        );
      }
      return content as T;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (error instanceof Error && error.name === 'AbortError') throw timedOut();
      throw new ApiError('Sunucuya bağlanılamadı. Bağlantını kontrol edip yeniden dene.', 0);
    } finally {
      clearTimeout(timeout);
      controller.abort();
      if (response?.body && !response.bodyUsed) void response.body.cancel().catch(() => {});
    }
  }
  async imagePayload(uri: string): Promise<{ base64: string; mimeType: string; filename: string }> {
    return readPhotoPayload(uri);
  }
  async restorePreparedAsset(uri: string, cacheKey: string): Promise<string | null> {
    return this.assetStorage.restore(uri, cacheKey);
  }
  /** Ephemeral source-photo review: no prepared-asset cache, disk, or state writes. */
  async requestPhotoPreview(originalAssetPath: string): Promise<string> {
    if (!PRIVATE_ORIGINAL_PATH.test(originalAssetPath))
      throw new ApiError('Kaynak fotoğrafın adresi geçersiz.', 400);
    if (!this.tokens) throw new ApiError('Fotoğrafı görmek için yeniden giriş yap.', 401);
    const epoch = this.sessionEpoch;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    const timedOut = () => new ApiError('Fotoğraf önizlemesi zaman aşımına uğradı. Yeniden dene.', 0);
    // Keep the deadline active across fetch, refresh and every stream read. Some transports
    // do not reject pending reads when their request signal aborts, so race each await too.
    const wait = async <T>(promise: Promise<T>): Promise<T> => {
      let aborted: (() => void) | undefined;
      try {
        if (controller.signal.aborted) throw timedOut();
        const deadline = new Promise<never>((_resolve, reject) => {
          aborted = () => reject(timedOut());
          controller.signal.addEventListener('abort', aborted, { once: true });
        });
        const result = await Promise.race([promise, deadline]);
        this.assertSession(epoch);
        if (controller.signal.aborted) throw timedOut();
        return result;
      } catch (error) {
        this.assertSession(epoch);
        throw error;
      } finally {
        if (aborted) controller.signal.removeEventListener('abort', aborted);
      }
    };
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      let response: Response | undefined;
      for (let attempt = 0; attempt < 2; attempt++) {
        response = await wait(
          this.previewFetch(`${this.baseUrl.replace(/\/$/, '')}${originalAssetPath}/preview`, {
            headers: { Accept: 'image/jpeg', Authorization: `Bearer ${this.tokens?.accessToken ?? ''}` },
            cache: 'no-store',
            signal: controller.signal,
          }),
        );
        if (response.status !== 401 || attempt === 1) break;
        // Discard the unauthorized body without reading or storing it before a shared refresh.
        void response.body?.cancel().catch(() => {});
        await wait(this.refresh());
      }
      if (!response?.ok)
        throw new ApiError(
          `Kaynak fotoğraf gösterilemedi (${response?.status ?? 0}).`,
          response?.status ?? 0,
        );
      if (response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'image/jpeg')
        throw new ApiError('Fotoğraf önizlemesinin dosya türü geçersiz.', 415);
      const declaredLength = response.headers.get('content-length');
      if (declaredLength !== null) {
        const length = Number(declaredLength);
        if (!Number.isSafeInteger(length) || length < 0 || length > MAX_PHOTO_PREVIEW_BYTES)
          throw new ApiError('Fotoğraf önizlemesi 2 MB sınırını aşıyor veya boyutu geçersiz.', 413);
      }
      if (!response.body || typeof response.body.getReader !== 'function')
        throw new ApiError(
          'Bu cihazda güvenli fotoğraf önizlemesi açılamadı. Uygulamayı güncelleyip yeniden dene.',
          0,
        );
      reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const result = await wait(reader.read());
        if (result.done) break;
        size += result.value.byteLength;
        if (size > MAX_PHOTO_PREVIEW_BYTES)
          throw new ApiError('Fotoğraf önizlemesi 2 MB sınırını aşıyor.', 413);
        chunks.push(result.value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      if (
        bytes.length < 5 ||
        bytes[0] !== 255 ||
        bytes[1] !== 216 ||
        bytes[2] !== 255 ||
        bytes.at(-2) !== 255 ||
        bytes.at(-1) !== 217
      )
        throw new ApiError('Fotoğraf önizlemesi okunamadı. Yeniden dene.', 415);
      this.assertSession(epoch);
      return `data:image/jpeg;base64,${encodeBase64(bytes)}`;
    } catch (error) {
      this.assertSession(epoch);
      if (error instanceof Error && error.name === 'AbortError') throw timedOut();
      if (error instanceof TypeError)
        throw new ApiError('Kaynak fotoğraf indirilemedi. Bağlantını kontrol et.', 0);
      throw error;
    } finally {
      clearTimeout(timeout);
      controller.abort();
      if (reader) {
        void reader.cancel().catch(() => {});
        try {
          reader.releaseLock();
        } catch {
          /* A cancelled read may still be settling. */
        }
      }
    }
  }
  /** Downloads once, then returns a local data/file URI. Native bytes stay out of AsyncStorage. */
  async requestAsset(
    path: string,
    mayRefresh = true,
    cacheKey = `${this.baseUrl}\n${path}`,
  ): Promise<string> {
    const epoch = this.sessionEpoch;
    if (!/^\/(?:api\/)?assets\/[a-zA-Z0-9_-]+(?:\?[^\s]*)?$/.test(path))
      throw new ApiError('Hazırlanan görselin adresi geçersiz.', 400);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetch(`${this.baseUrl.replace(/\/$/, '')}${path}`, {
        headers: {
          Accept: 'image/png, image/webp, image/jpeg, image/svg+xml',
          ...(this.tokens ? { Authorization: `Bearer ${this.tokens.accessToken}` } : {}),
        },
        signal: controller.signal,
      });
      this.assertSession(epoch);
      if (response.status === 401 && mayRefresh && this.tokens) {
        await this.refresh();
        this.assertSession(epoch);
        return await this.requestAsset(path, false, cacheKey);
      }
      if (!response.ok)
        throw new ApiError(
          `Hazırlanan görsel alınamadı (${response.status}). Yeniden senkronize et.`,
          response.status,
        );
      const length = Number(response.headers.get('content-length') ?? 0);
      if (length > MAX_PREPARED_ASSET_BYTES)
        throw new ApiError('Hazırlanan görsel 12 MB sınırını aşıyor.', 413);
      const bytes = new Uint8Array(await response.arrayBuffer());
      this.assertSession(epoch);
      const mimeType = validatePreparedAsset(response.headers.get('content-type'), bytes);
      return await this.assetStorage.localize({ cacheKey, mimeType, bytes });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError')
        throw new ApiError('Görsel indirme zaman aşımına uğradı. Yeniden dene.', 0);
      if (error instanceof TypeError)
        throw new ApiError('Hazırlanan görsel indirilemedi. Bağlantını kontrol et.', 0);
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
}
