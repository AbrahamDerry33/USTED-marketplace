import http from 'http';
import express, { type NextFunction, type Request, type Response } from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import type { AuthRequest } from '../../middleware/auth';
import { createMediaRouter, type StoredMediaRecord } from '../../routes/mediaRoutes';

const VALID_JPEG_BYTES = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9,
]);

async function startTestServer(options?: { fallbackBaseUrl?: string; authenticated?: boolean }) {
  const store = new Map<string, StoredMediaRecord>();
  const app = express();
  app.use(express.json({ limit: '15mb' }));
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    const bodyErr = err as { type?: string; status?: number };
    if (bodyErr?.type === 'entity.too.large' || bodyErr?.status === 413) {
      res.status(413).json({ error: 'Selected image payload is too large (max 5 MB per photo).' });
      return;
    }
    next(err);
  });

  app.use(
    '/api/media',
    createMediaRouter({
      requireAuth: (req: AuthRequest, res: Response, next: NextFunction) => {
        if (options?.authenticated === false) {
          res.status(401).json({ error: 'Unauthorized: Missing authentication token.' });
          return;
        }
        req.dbUser = { id: 7, uid: 'student-1', email: 'student@usted.edu.gh' };
        next();
      },
      createUploadedMedia: async (input) => {
        store.set(input.publicId, {
          publicId: input.publicId,
          mimeType: input.mimeType,
          sizeBytes: input.sizeBytes,
          dataBase64: input.dataBase64,
        });
      },
      getUploadedMediaByPublicId: async (publicId) => store.get(publicId) ?? null,
      getFallbackBaseUrl: () =>
        options && 'fallbackBaseUrl' in options
          ? options.fallbackBaseUrl
          : 'https://campus-api.example.com',
    })
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral test port');
  }

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe('/api/media endpoint', () => {
  let closeServer: (() => Promise<void>) | null = null;

  afterEach(async () => {
    if (closeServer) {
      await closeServer();
      closeServer = null;
    }
  });

  it('uploads a valid JPEG image and serves the persisted bytes with cross-origin headers', async () => {
    const srv = await startTestServer();
    closeServer = srv.close;

    const base64 = Buffer.from(VALID_JPEG_BYTES).toString('base64');
    const uploadRes = await fetch(`${srv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        purpose: 'listing',
        mimeType: 'image/jpeg',
        dataBase64: `data:image/jpeg;base64,${base64}`,
      }),
    });

    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as { publicId: string; url: string };
    expect(uploaded.publicId).toMatch(/^[a-f0-9]{32}$/);
    expect(uploaded.url).toBe(`https://campus-api.example.com/api/media/${uploaded.publicId}`);

    const getRes = await fetch(`${srv.baseUrl}/api/media/${uploaded.publicId}`);
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get('content-type')).toBe('image/jpeg');
    expect(getRes.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(getRes.headers.get('x-content-type-options')).toBe('nosniff');

    const receivedBytes = new Uint8Array(await getRes.arrayBuffer());
    expect(receivedBytes).toEqual(VALID_JPEG_BYTES);
  });

  it('rejects unauthenticated uploads, spoofed image magic bytes, and malformed media IDs', async () => {
    const unauthSrv = await startTestServer({ authenticated: false });
    closeServer = unauthSrv.close;

    const unauthRes = await fetch(`${unauthSrv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        purpose: 'listing',
        mimeType: 'image/jpeg',
        dataBase64: Buffer.from(VALID_JPEG_BYTES).toString('base64'),
      }),
    });
    expect(unauthRes.status).toBe(401);
    await unauthSrv.close();
    closeServer = null;

    const srv = await startTestServer();
    closeServer = srv.close;

    const spoofedRes = await fetch(`${srv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        purpose: 'listing',
        mimeType: 'image/jpeg',
        dataBase64: Buffer.from('<html><script>alert(1)</script></html>').toString('base64'),
      }),
    });
    expect(spoofedRes.status).toBe(400);

    const badMimeRes = await fetch(`${srv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        purpose: 'listing',
        mimeType: 'image/svg+xml',
        dataBase64: Buffer.from('<svg></svg>').toString('base64'),
      }),
    });
    expect(badMimeRes.status).toBe(400);

    const invalidIdRes = await fetch(`${srv.baseUrl}/api/media/not-valid`);
    expect(invalidIdRes.status).toBe(400);

    const missingIdRes = await fetch(`${srv.baseUrl}/api/media/0123456789abcdef0123456789abcdef`);
    expect(missingIdRes.status).toBe(404);
  });

  it('returns 500 if no public HTTPS base URL is available for the uploaded asset', async () => {
    const srv = await startTestServer({ fallbackBaseUrl: '' });
    closeServer = srv.close;

    const res = await fetch(`${srv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        purpose: 'receipt',
        mimeType: 'image/jpeg',
        dataBase64: Buffer.from(VALID_JPEG_BYTES).toString('base64'),
      }),
    });

    expect(res.status).toBe(500);
    const payload = (await res.json()) as { error: string };
    expect(payload.error).toContain('HTTPS');
  });
});
