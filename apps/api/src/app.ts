import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AuthGuard, AuthService, jwtSecret } from './auth';
import { AppController, AuthController, HealthController } from './controllers';
import { DomainService } from './domain';
import { JobService } from './jobs';
import { FileRepository, type Repository } from './repository';
import { PrismaRepository } from './prisma-repository';
import { LocalStorageProvider, S3StorageProvider, type StorageProvider } from './storage';
import type { VirtualTryOnProvider } from './providers';
import { createProvider } from './provider-config';
import { bodyErrorHandler, createBodyBoundary } from './http-body';
export async function createApp(
  options: {
    repository?: Repository;
    storage?: StorageProvider;
    secret?: Uint8Array;
    provider?: VirtualTryOnProvider;
    startWorker?: boolean;
    logger?: false;
  } = {},
) {
  const repo =
    options.repository ??
    (process.env.DATABASE_DRIVER === 'prisma' ? new PrismaRepository() : new FileRepository());
  const storage: StorageProvider =
    options.storage ??
    (process.env.STORAGE_DRIVER === 's3'
      ? new S3StorageProvider(process.env.S3_BUCKET ?? '')
      : new LocalStorageProvider());
  const secret = options.secret ?? (await jwtSecret());
  const auth = new AuthService(repo, secret);
  const provider = options.provider ?? createProvider();
  const domain = new DomainService(repo, storage, provider.capabilities);
  const jobs = new JobService(repo, storage, provider);
  @Module({
    controllers: [HealthController, AuthController, AppController],
    providers: [
      { provide: AuthService, useValue: auth },
      { provide: AuthGuard, useValue: new AuthGuard(auth) },
      { provide: DomainService, useValue: domain },
      { provide: JobService, useValue: jobs },
    ],
  })
  class AppModule {}
  const app = await NestFactory.create(AppModule, {
    logger: options.logger ?? ['error', 'warn', 'log'],
    bodyParser: false,
  });
  app.enableCors({
    origin: (process.env.CORS_ORIGINS ?? 'http://localhost:8081,http://localhost:8082,http://127.0.0.1:8081')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    credentials: false,
  });
  const attempts = new Map<string, { count: number; until: number }>();
  app.use(
    (
      req: import('express').Request,
      res: import('express').Response,
      next: import('express').NextFunction,
    ) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Frame-Options', 'DENY');
      if (
        req.path.toLowerCase().startsWith('/auth/') &&
        req.method === 'POST' &&
        process.env.NODE_ENV !== 'test'
      ) {
        const key = req.ip ?? 'local';
        const time = Date.now();
        if (attempts.size > 10000)
          for (const [ip, record] of attempts) if (record.until < time) attempts.delete(ip);
        const record = attempts.get(key);
        if (record && record.until > time) {
          record.count++;
          if (record.count > 40) {
            res.status(429).json({ message: 'Çok fazla giriş denemesi. 15 dakika sonra tekrar dene.' });
            return;
          }
        } else attempts.set(key, { count: 1, until: time + 15 * 60000 });
      }
      next();
    },
  );
  app.use(createBodyBoundary(auth));
  app.use(bodyErrorHandler);
  await app.init();
  if (options.startWorker !== false) await jobs.start();
  const close = async () => {
    await jobs.close();
    await app.close();
    await repo.close();
    await storage.close?.();
  };
  return { app, repo, storage, auth, domain, jobs, close };
}
