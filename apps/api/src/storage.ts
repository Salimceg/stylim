import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import sharp from 'sharp';
import { Asset, Database, now } from './models';
export interface StorageProvider {
  put(key: string, data: Buffer, mimeType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove?(key: string): Promise<void>;
  close?(): void | Promise<void>;
}

export const MAX_PRIVATE_ASSET_BYTES = 32 * 1024 * 1024;
const ASSET_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);
function validateStorageKey(key: string): void {
  if (!/^[a-f0-9-]{36}$/.test(key)) throw new Error('Invalid storage key');
}
function validateStoredAsset(data: Buffer, mimeType: string, limit = MAX_PRIVATE_ASSET_BYTES): void {
  if (!data.length || data.length > limit) throw new Error('Asset exceeds storage size limit');
  if (!ASSET_MIME_TYPES.has(mimeType)) throw new Error('Unsupported asset content type');
}
export class LocalStorageProvider implements StorageProvider {
  constructor(private readonly root = resolve(process.env.DATA_DIR ?? '.data', 'assets')) {}
  private path(key: string): string {
    validateStorageKey(key);
    return join(this.root, key);
  }
  async put(key: string, data: Buffer, mimeType = 'image/png'): Promise<void> {
    validateStorageKey(key);
    validateStoredAsset(data, mimeType);
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    const target = this.path(key);
    const temporary = `${target}.tmp-${randomUUID()}`;
    try {
      await writeFile(temporary, data, { mode: 0o600, flag: 'wx' });
      await rename(temporary, target);
    } finally {
      await rm(temporary, { force: true });
    }
  }
  get(key: string): Promise<Buffer> {
    return readFile(this.path(key));
  }
  async remove(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }
}
export interface S3StorageOptions {
  /** Injectable SDK client allows local wire-contract tests without cloud credentials. */
  client?: S3Client;
  maxObjectBytes?: number;
  requestTimeoutMs?: number;
}
export class S3StorageProvider implements StorageProvider {
  private readonly client: S3Client;
  private readonly maxObjectBytes: number;
  private readonly requestTimeoutMs: number;
  constructor(
    private readonly bucket: string,
    options: S3StorageOptions = {},
  ) {
    if (!bucket.trim()) throw new Error('S3_BUCKET is required');
    this.maxObjectBytes = options.maxObjectBytes ?? MAX_PRIVATE_ASSET_BYTES;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 30_000;
    if (
      !Number.isSafeInteger(this.maxObjectBytes) ||
      this.maxObjectBytes < 1 ||
      this.maxObjectBytes > MAX_PRIVATE_ASSET_BYTES
    )
      throw new Error('Invalid storage size limit');
    if (
      !Number.isSafeInteger(this.requestTimeoutMs) ||
      this.requestTimeoutMs < 1 ||
      this.requestTimeoutMs > 120_000
    )
      throw new Error('Invalid storage timeout');
    this.client =
      options.client ??
      new S3Client({
        region: process.env.AWS_REGION ?? 'eu-central-1',
        ...(process.env.S3_ENDPOINT ? { endpoint: process.env.S3_ENDPOINT, forcePathStyle: true } : {}),
        requestHandler: { connectionTimeout: 5_000, requestTimeout: this.requestTimeoutMs },
      });
  }
  private async request<T>(action: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.requestTimeoutMs);
    timer.unref();
    try {
      return await action(controller.signal);
    } finally {
      clearTimeout(timer);
    }
  }
  async put(key: string, data: Buffer, mimeType: string): Promise<void> {
    validateStorageKey(key);
    validateStoredAsset(data, mimeType, this.maxObjectBytes);
    await this.request(async (abortSignal) => {
      // No public ACL or public URL. Deploy into a private bucket with Block Public Access.
      await this.client.send(
        new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: data, ContentType: mimeType }),
        { abortSignal },
      );
    });
  }
  async get(key: string): Promise<Buffer> {
    validateStorageKey(key);
    return this.request(async (abortSignal) => {
      const response = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
        abortSignal,
      });
      // This API runs in Node; consume incrementally instead of an unbounded SDK buffer.
      const body = response.Body;
      if (!(body instanceof Readable)) throw new Error('Asset body missing or unsupported');
      const abortBody = () => body.destroy(new Error('Asset download timed out'));
      abortSignal.addEventListener('abort', abortBody, { once: true });
      if (abortSignal.aborted) abortBody();
      try {
        if (response.ContentLength !== undefined && response.ContentLength > this.maxObjectBytes)
          throw new Error('Asset exceeds storage size limit');
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of body as AsyncIterable<unknown>) {
          if (!(chunk instanceof Uint8Array) && typeof chunk !== 'string')
            throw new Error('Invalid asset stream');
          const bytes = Buffer.from(chunk);
          size += bytes.length;
          if (size > this.maxObjectBytes) throw new Error('Asset exceeds storage size limit');
          chunks.push(bytes);
        }
        if (response.ContentLength !== undefined && size !== response.ContentLength)
          throw new Error('Incomplete asset stream');
        return Buffer.concat(chunks, size);
      } finally {
        abortSignal.removeEventListener('abort', abortBody);
        body.destroy();
      }
    });
  }
  async remove(key: string): Promise<void> {
    validateStorageKey(key);
    await this.request(async (abortSignal) => {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }), { abortSignal });
    });
  }
  close(): void {
    this.client.destroy();
  }
}
export interface UploadImage {
  base64: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  filename?: string;
}
export async function validateImage(input: UploadImage): Promise<Buffer> {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(input.base64) || input.base64.length % 4 !== 0)
    throw new BadRequestException('Invalid base64 image');
  const buffer = Buffer.from(input.base64, 'base64');
  if (buffer.byteLength > 6 * 1024 * 1024 || buffer.byteLength < 16)
    throw new BadRequestException('Image must be between 16 bytes and 6 MB');
  try {
    const decoded = sharp(buffer, { limitInputPixels: 25_000_000 });
    const metadata = await decoded.metadata();
    const accepted: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };
    if (
      !metadata.format ||
      accepted[metadata.format] !== input.mimeType ||
      !metadata.width ||
      !metadata.height ||
      metadata.width > 8000 ||
      metadata.height > 8000 ||
      (metadata.pages ?? 1) > 1
    )
      throw new Error('Invalid image');
    // Decode all pixels and normalize to PNG: strips metadata and rejects malformed files.
    const normalized = await decoded.rotate().png().toBuffer();
    if (normalized.length > MAX_PRIVATE_ASSET_BYTES) throw new Error('Normalized image is too large');
    return normalized;
  } catch {
    throw new BadRequestException('Invalid, animated or oversized image. Upload a PNG, JPEG or WebP photo.');
  }
}
export async function storeAsset(
  storage: StorageProvider,
  state: Database,
  userId: string,
  data: Buffer,
  mimeType: string,
): Promise<string> {
  const id = randomUUID();
  await storage.put(id, data, mimeType);
  const asset: Asset = { id, userId, key: id, mimeType, createdAt: now() };
  state.assets.push(asset);
  return `/assets/${id}`;
}
