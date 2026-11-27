import { constants } from 'node:fs';
import { mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { EvaluationError, FashnEvaluationClient, TRYON_EXPERIMENT } from './fashn-client';
import { imageDigest, normalizeEvaluationInput, validateEvaluationOutput } from './images';
import { evaluationReport } from './report';

const recordSchema = z.object({
  version: z.literal(1),
  runId: z.string().uuid(),
  provider: z.literal('fashn'),
  model: z.literal('tryon-max'),
  createdAt: z.string().datetime(),
  state: z.enum(['prepared', 'submitting', 'accepted', 'attention', 'completed']),
  predictionId: z
    .string()
    .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/)
    .optional(),
  inputHashes: z.object({
    person: z.string().regex(/^[a-f0-9]{64}$/),
    garment: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  errorCode: z.string().optional(),
  reportedProviderCredits: z.number().nonnegative().nullable(),
  visualReview: z.literal('pending'),
});
type RunRecord = z.infer<typeof recordSchema>;
type Client = Pick<FashnEvaluationClient, 'submit' | 'waitForResult'>;

export async function readEvaluationImage(file: string): Promise<Buffer> {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > 6 * 1024 * 1024)
      throw new Error('Görsel dosyası boyut sınırını aşıyor.');
    const buffer = Buffer.alloc(info.size + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, null);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset > info.size) throw new Error('Okuma sırasında görsel değişti.');
    return buffer.subarray(0, offset);
  } finally {
    await handle.close();
  }
}

export async function prepareEvaluation(personPath: string, garmentPath: string) {
  const person = await normalizeEvaluationInput(await readEvaluationImage(personPath));
  const garment = await normalizeEvaluationInput(await readEvaluationImage(garmentPath));
  return { person, garment, plan: { ...TRYON_EXPERIMENT, networkRequests: 0, visualQualityVerified: false } };
}

async function saveRecord(directory: string, record: RunRecord) {
  const temp = join(directory, `record-${randomUUID()}.tmp`);
  try {
    await writeFile(temp, JSON.stringify(record, null, 2), { mode: 0o600, flag: 'wx' });
    await rename(temp, join(directory, 'record.json'));
  } finally {
    await rm(temp, { force: true });
  }
}

async function collect(
  directory: string,
  record: RunRecord,
  person: Buffer,
  garment: Buffer,
  client: Client,
) {
  try {
    const output = await client.waitForResult(record.predictionId!);
    const result = await validateEvaluationOutput(output.image);
    await writeFile(join(directory, 'result.png'), result, { mode: 0o600 });
    await writeFile(
      join(directory, 'review.html'),
      evaluationReport({ person, garment, result, reportedCredits: output.reportedCredits }),
      { mode: 0o600 },
    );
    record.state = 'completed';
    record.reportedProviderCredits = output.reportedCredits;
    delete record.errorCode;
    await saveRecord(directory, record);
    return { runId: record.runId, reportPath: join(directory, 'review.html') };
  } catch (error) {
    record.state = 'attention';
    record.errorCode = error instanceof EvaluationError ? error.code : 'LOCAL_VALIDATION_OR_STORAGE';
    await saveRecord(directory, record);
    throw error;
  }
}

/** No application repositories, jobs, credits or existing uploaded photos are accessed. */
export async function startEvaluation(options: {
  root: string;
  person: Buffer;
  garment: Buffer;
  client: Client;
  onCreated?: (runId: string) => void;
}) {
  await mkdir(options.root, { recursive: true, mode: 0o700 });
  const runId = randomUUID();
  const directory = join(options.root, runId);
  await mkdir(directory, { mode: 0o700 });
  const lock = await open(join(directory, '.lock'), 'wx', 0o600);
  const record: RunRecord = {
    version: 1,
    runId,
    provider: 'fashn',
    model: 'tryon-max',
    createdAt: new Date().toISOString(),
    state: 'prepared',
    inputHashes: { person: imageDigest(options.person), garment: imageDigest(options.garment) },
    reportedProviderCredits: null,
    visualReview: 'pending',
  };
  try {
    await writeFile(join(directory, 'person.jpg'), options.person, { mode: 0o600, flag: 'wx' });
    await writeFile(join(directory, 'garment.jpg'), options.garment, { mode: 0o600, flag: 'wx' });
    await saveRecord(directory, record);
    options.onCreated?.(runId);
    record.state = 'submitting';
    // Durable intent precedes the chargeable POST. Never retry if its acceptance is unknown.
    await saveRecord(directory, record);
    record.predictionId = await options.client.submit(options.person, options.garment);
    record.state = 'accepted';
    await saveRecord(directory, record);
    return await collect(directory, record, options.person, options.garment, options.client);
  } catch (error) {
    if (record.state === 'submitting') {
      record.state = 'attention';
      record.errorCode = error instanceof EvaluationError ? error.code : 'LOCAL_OR_SUBMISSION_UNCERTAIN';
      await saveRecord(directory, record);
    }
    throw error;
  } finally {
    await lock.close();
    await rm(join(directory, '.lock'), { force: true });
  }
}

export async function resumeEvaluation(root: string, runId: string, client: Client) {
  if (!z.string().uuid().safeParse(runId).success) throw new Error('Geçersiz deneme kimliği.');
  const directory = join(root, runId);
  const lock = await open(join(directory, '.lock'), 'wx', 0o600);
  try {
    const contents = await readFile(join(directory, 'record.json'), 'utf8');
    if (contents.length > 16 * 1024) throw new Error('Geçersiz deneme kaydı.');
    const record = recordSchema.parse(JSON.parse(contents));
    if (record.runId !== runId) throw new Error('Deneme kaydı eşleşmiyor.');
    if (record.state === 'completed') return { runId, reportPath: join(directory, 'review.html') };
    if (
      !record.predictionId ||
      !['accepted', 'attention'].includes(record.state) ||
      (record.errorCode && !['PENDING', 'NETWORK_UNCERTAIN', 'RATE_LIMIT'].includes(record.errorCode))
    )
      throw new Error('Bu kayıt için güvenli durum sorgusu yok. Yeni üretim başlatılmadı.');
    const person = await readEvaluationImage(join(directory, 'person.jpg'));
    const garment = await readEvaluationImage(join(directory, 'garment.jpg'));
    if (
      imageDigest(person) !== record.inputHashes.person ||
      imageDigest(garment) !== record.inputHashes.garment
    )
      throw new Error('Deneme görselleri değişmiş. İşlem durduruldu.');
    return await collect(directory, record, person, garment, client);
  } finally {
    await lock.close();
    await rm(join(directory, '.lock'), { force: true });
  }
}
