import crypto from 'crypto';
import express, { type RequestHandler, type Router } from 'express';
import {
  ALLOWED_MEDIA_MIME_TYPES,
  ALLOWED_MEDIA_PURPOSES,
  MAX_MEDIA_BYTES,
  isValidPublicMediaId,
  resolvePublicMediaBaseUrl,
  verifyImageMagicBytes,
} from '../lib/mediaValidation.ts';
import type { AuthRequest } from '../middleware/auth.ts';

export interface UploadedMediaInput {
  publicId: string;
  userId: number;
  purpose: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
}

export interface StoredMediaRecord {
  publicId: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
}

export interface MediaRouterDeps {
  requireAuth: RequestHandler;
  createUploadedMedia: (input: UploadedMediaInput) => Promise<unknown>;
  getUploadedMediaByPublicId: (publicId: string) => Promise<StoredMediaRecord | null>;
  getFallbackBaseUrl?: () => string | undefined;
}

export function createMediaRouter(deps: MediaRouterDeps): Router {
  const router = express.Router();

  router.post('/upload', deps.requireAuth, async (req: AuthRequest, res) => {
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : '';
    const purpose =
      typeof req.body?.purpose === 'string' && ALLOWED_MEDIA_PURPOSES.has(req.body.purpose.trim())
        ? req.body.purpose.trim()
        : 'listing';
    const rawBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64.trim() : '';

    if (!ALLOWED_MEDIA_MIME_TYPES.has(mimeType)) {
      res.status(400).json({ error: 'Image must be JPEG, PNG, or WebP.' });
      return;
    }

    const cleanBase64 = rawBase64
      .replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '')
      .replace(/\s+/g, '');
    if (!cleanBase64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64)) {
      res.status(400).json({ error: 'Invalid image upload payload.' });
      return;
    }

    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length <= 0 || buffer.length > MAX_MEDIA_BYTES) {
      res.status(400).json({ error: 'Image must be between 1 byte and 5 MB.' });
      return;
    }

    if (!verifyImageMagicBytes(buffer, mimeType)) {
      res.status(400).json({ error: 'Image file content does not match its declared type.' });
      return;
    }

    const baseUrl = resolvePublicMediaBaseUrl({
      forwardedProto:
        typeof req.headers['x-forwarded-proto'] === 'string'
          ? req.headers['x-forwarded-proto']
          : req.protocol,
      host:
        typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host']
          : req.get('host'),
      appUrl: deps.getFallbackBaseUrl?.(),
    });

    if (!baseUrl.startsWith('https://')) {
      res.status(500).json({
        error: 'Public HTTPS host URL is not configured for image uploads.',
      });
      return;
    }

    if (!req.dbUser) {
      res.status(401).json({ error: 'Unauthorized: Missing user context.' });
      return;
    }

    const publicId = crypto.randomBytes(16).toString('hex');
    try {
      await deps.createUploadedMedia({
        publicId,
        userId: req.dbUser.id,
        purpose,
        mimeType,
        sizeBytes: buffer.length,
        dataBase64: buffer.toString('base64'),
      });
      res.status(201).json({
        publicId,
        url: `${baseUrl}/api/media/${publicId}`,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to save uploaded image.',
      });
    }
  });

  router.get('/:publicId', async (req, res) => {
    const publicId = typeof req.params.publicId === 'string' ? req.params.publicId.trim() : '';
    if (!isValidPublicMediaId(publicId)) {
      res.status(400).json({ error: 'Invalid media id.' });
      return;
    }

    try {
      const record = await deps.getUploadedMediaByPublicId(publicId);
      if (!record || !ALLOWED_MEDIA_MIME_TYPES.has(record.mimeType)) {
        res.status(404).json({ error: 'Image not found.' });
        return;
      }

      const bytes = Buffer.from(record.dataBase64, 'base64');
      res.setHeader('Content-Type', record.mimeType);
      res.setHeader('Content-Length', String(bytes.length));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.send(bytes);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to load image.',
      });
    }
  });

  return router;
}
