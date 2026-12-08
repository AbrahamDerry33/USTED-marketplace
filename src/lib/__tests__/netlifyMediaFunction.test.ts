import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleMediaRequest } from '../../../netlify/functions/media';

const VALID_JPEG_BYTES = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9,
]);

describe('netlify/functions/media serverless /api/media handler', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('rejects unauthenticated and unverified POST /api/media/upload requests', async () => {
    const missingAuthResp = await handleMediaRequest(
      new Request('https://usted-marketplace.netlify.app/api/media/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purpose: 'listing',
          mimeType: 'image/jpeg',
          dataBase64: Buffer.from(VALID_JPEG_BYTES).toString('base64'),
        }),
      })
    );
    expect(missingAuthResp.status).toBe(401);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            users: [{ localId: 'user-1', email: 'unverified@gmail.com', emailVerified: false }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const unverifiedResp = await handleMediaRequest(
      new Request('https://usted-marketplace.netlify.app/api/media/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer fake-token',
        },
        body: JSON.stringify({
          purpose: 'listing',
          mimeType: 'image/jpeg',
          dataBase64: Buffer.from(VALID_JPEG_BYTES).toString('base64'),
        }),
      })
    );
    expect(unverifiedResp.status).toBe(401);
  });

  it('uploads verified JPEG images to Firestore REST media collection and returns permanent https:// URL', async () => {
    const storedDocs = new Map<string, { mimeType: string; dataBase64: string }>();

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.includes('identitytoolkit.googleapis.com/v1/accounts:lookup')) {
        return new Response(
          JSON.stringify({
            users: [{ localId: 'student-1', email: 'student@usted.edu.gh', emailVerified: true }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('firestore.googleapis.com') && url.includes('documents:commit')) {
        const body = JSON.parse(String(init?.body || '{}')) as {
          writes?: Array<{
            update?: {
              fields?: {
                id?: { stringValue?: string };
                mimeType?: { stringValue?: string };
                dataBase64?: { stringValue?: string };
              };
            };
          }>;
        };
        const write = body.writes?.[0];
        const fields = write?.update?.fields;
        const publicId = fields?.id?.stringValue || '';
        storedDocs.set(publicId, {
          mimeType: fields?.mimeType?.stringValue || '',
          dataBase64: fields?.dataBase64?.stringValue || '',
        });
        return new Response(JSON.stringify({ writeResults: [{}] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('firestore.googleapis.com') && url.includes('/documents/media/')) {
        const match = url.match(/\/documents\/media\/([a-f0-9]{32})/);
        const id = match?.[1] || '';
        const record = storedDocs.get(id);
        if (!record) {
          return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 });
        }
        return new Response(
          JSON.stringify({
            fields: {
              mimeType: { stringValue: record.mimeType },
              dataBase64: { stringValue: record.dataBase64 },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response('Unexpected fetch', { status: 500 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const uploadResp = await handleMediaRequest(
      new Request('https://usted-marketplace.netlify.app/api/media/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-id-token',
          'x-forwarded-proto': 'https',
          host: 'usted-marketplace.netlify.app',
        },
        body: JSON.stringify({
          purpose: 'listing',
          mimeType: 'image/jpg',
          dataBase64: `data:image/jpeg;base64,${Buffer.from(VALID_JPEG_BYTES).toString('base64')}`,
        }),
      })
    );

    expect(uploadResp.status).toBe(201);
    const uploaded = (await uploadResp.json()) as { publicId: string; url: string };
    expect(uploaded.publicId).toMatch(/^[a-f0-9]{32}$/);
    expect(uploaded.url).toBe(
      `https://usted-marketplace.netlify.app/api/media/${uploaded.publicId}`
    );

    const getResp = await handleMediaRequest(
      new Request(`https://usted-marketplace.netlify.app/api/media/${uploaded.publicId}`, {
        method: 'GET',
      })
    );
    expect(getResp.status).toBe(200);
    expect(getResp.headers.get('content-type')).toBe('image/jpeg');
    expect(getResp.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(getResp.headers.get('cache-control')).toContain('immutable');
    const receivedBytes = new Uint8Array(await getResp.arrayBuffer());
    expect(receivedBytes).toEqual(VALID_JPEG_BYTES);
  });

  it('rejects spoofed magic bytes, oversized payloads, and invalid media IDs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () =>
        new Response(
          JSON.stringify({
            users: [{ localId: 'student-1', email: 'student@usted.edu.gh', emailVerified: true }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const spoofedResp = await handleMediaRequest(
      new Request('https://usted-marketplace.netlify.app/api/media/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-id-token',
        },
        body: JSON.stringify({
          purpose: 'listing',
          mimeType: 'image/jpeg',
          dataBase64: Buffer.from('<html><script>alert(1)</script></html>').toString('base64'),
        }),
      })
    );
    expect(spoofedResp.status).toBe(400);

    const oversizedResp = await handleMediaRequest(
      new Request('https://usted-marketplace.netlify.app/api/media/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-id-token',
        },
        body: JSON.stringify({
          purpose: 'listing',
          mimeType: 'image/jpeg',
          dataBase64: Buffer.alloc(750_001, 0xff).toString('base64'),
        }),
      })
    );
    expect(oversizedResp.status).toBe(413);

    const invalidIdResp = await handleMediaRequest(
      new Request('https://usted-marketplace.netlify.app/api/media/not-hex-id', {
        method: 'GET',
      })
    );
    expect(invalidIdResp.status).toBe(400);
  });
});
