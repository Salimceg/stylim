import { json, type ErrorRequestHandler, type RequestHandler } from 'express';
import type { AuthService } from './auth';

/** Large JSON bodies are reserved for authenticated photo uploads. */
export function createBodyBoundary(auth: Pick<AuthService, 'verify'>): RequestHandler {
  const ordinary = json({ limit: '64kb' });
  const photo = json({ limit: '9mb' });
  const bulk = json({ limit: '260mb' });
  return async (req, res, next) => {
    const path = req.path.toLowerCase().replace(/\/+$/, '');
    const photoUpload = req.method === 'POST' && ['/avatar', '/wishlist', '/wardrobe/bulk'].includes(path);
    if (!photoUpload) {
      ordinary(req, res, next);
      return;
    }
    const authorization = req.headers.authorization;
    if (!authorization?.startsWith('Bearer ')) {
      res.status(401).json({ message: 'Fotoğraf göndermek için giriş yapmalısın.' });
      return;
    }
    try {
      await auth.verify(authorization.slice(7));
    } catch {
      res.status(401).json({ message: 'Oturumun geçerli değil. Yeniden giriş yap.' });
      return;
    }
    (path === '/wardrobe/bulk' ? bulk : photo)(req, res, next);
  };
}

/** Parser diagnostics can contain submitted bytes; only fixed messages leave the server. */
export const bodyErrorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  const status = error && typeof error === 'object' && 'status' in error ? error.status : undefined;
  if (status === 413) {
    res
      .status(413)
      .json({ message: 'Gönderilen veri bu işlem için fazla büyük. Daha küçük bir istek dene.' });
  } else if (status === 400 || status === 415) {
    res.status(status).json({ message: 'Gönderilen veri okunamadı. İsteği kontrol edip yeniden dene.' });
  } else next(error);
};
