import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatBackendUnreachableError,
  formatBackendUploadError,
  isStorageUnavailableForSession,
  resetStorageAvailabilityCache,
  uploadImageBatch,
  uploadImageWithFallback,
  uploadViaBackendMediaApi,
} from '../imageUpload';
import {
  isValidPublicMediaId,
  resolvePublicMediaBaseUrl,
  verifyImageMagicBytes,
} from '../mediaValidation';

describe('mediaValidation', () => {
  it('verifies valid JPEG, PNG, and WebP magic bytes and rejects spoofed content', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 1, 2, 3, 4, 5, 6, 7]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const htmlPayload = new TextEncoder().encode('<html><script>alert(1)</script></html>');

    expect(verifyImageMagicBytes(jpeg, 'image/jpeg')).toBe(true);
    expect(verifyImageMagicBytes(png, 'image/png')).toBe(true);
    expect(verifyImageMagicBytes(webp, 'image/webp')).toBe(true);

    expect(verifyImageMagicBytes(htmlPayload, 'image/jpeg')).toBe(false);
    expect(verifyImageMagicBytes(png, 'image/jpeg')).toBe(false);
    expect(verifyImageMagicBytes(jpeg, 'image/svg+xml')).toBe(false);
  });

  it('validates 32-char lowercase hex public media IDs', () => {
    expect(isValidPublicMediaId('0123456789abcdef0123456789abcdef')).toBe(true);
    expect(isValidPublicMediaId('../etc/passwd')).toBe(false);
    expect(isValidPublicMediaId('0123456789ABCDEF0123456789ABCDEF')).toBe(false);
    expect(isValidPublicMediaId('abc123')).toBe(false);
  });

  it('prefers public HTTPS hosts over private preview hosts and honors APP_URL fallback', () => {
    expect(
      resolvePublicMediaBaseUrl({
        forwardedProto: 'https',
        host: 'usted-campus-market-247-760567727829.europe-west1.run.app',
        appUrl: 'https://ais-dev-example.europe-west2.run.app',
      })
    ).toBe('https://usted-campus-market-247-760567727829.europe-west1.run.app');

    expect(
      resolvePublicMediaBaseUrl({
        forwardedProto: 'https',
        host: 'ais-dev-example.europe-west2.run.app',
        appUrl: 'https://public-api.example.com/',
      })
    ).toBe('https://public-api.example.com');

    expect(
      resolvePublicMediaBaseUrl({
        forwardedProto: 'http',
        host: 'localhost:3000',
        appUrl: 'https://ais-dev-example.europe-west2.run.app/',
      })
    ).toBe('https://ais-dev-example.europe-west2.run.app');
  });
});

describe('imageUpload fallback & batch progress', () => {
  beforeEach(() => {
    resetStorageAvailabilityCache();
  });

  it('falls back immediately to backend media API when Firebase Storage returns 404/retry-limit and caches availability', async () => {
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'calc.jpg', {
      type: 'image/jpeg',
    });

    const uploadStorage = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('HTTP 404 Not Found'), { code: 'storage/unknown' }));
    const uploadBackend = vi
      .fn()
      .mockResolvedValue('https://ais-dev.example.run.app/api/media/0123456789abcdef0123456789abcdef');

    const firstUrl = await uploadImageWithFallback({
      file,
      storagePath: 'listings/u1/l1/calc.jpg',
      purpose: 'listing',
      deps: {
        compressFile: async (f) => f,
        uploadStorage,
        uploadBackend,
        useEmulators: false,
      },
    });

    expect(firstUrl).toBe('https://ais-dev.example.run.app/api/media/0123456789abcdef0123456789abcdef');
    expect(uploadStorage).toHaveBeenCalledTimes(1);
    expect(uploadBackend).toHaveBeenCalledTimes(1);
    expect(isStorageUnavailableForSession()).toBe(true);

    // Second upload skips Storage altogether because availability is cached
    await uploadImageWithFallback({
      file,
      storagePath: 'listings/u1/l1/calc2.jpg',
      purpose: 'listing',
      deps: {
        compressFile: async (f) => f,
        uploadStorage,
        uploadBackend,
        useEmulators: false,
      },
    });

    expect(uploadStorage).toHaveBeenCalledTimes(1);
    expect(uploadBackend).toHaveBeenCalledTimes(2);
  });

  it('aggregates concurrent batch progress to 100% across multiple images', async () => {
    const files = [
      new File(['a'], 'one.jpg', { type: 'image/jpeg' }),
      new File(['b'], 'two.jpg', { type: 'image/jpeg' }),
    ];

    const progressEvents: number[] = [];
    const urls = await uploadImageBatch({
      files,
      purpose: 'listing',
      buildStoragePath: (f, i) => `listings/u1/l1/${i}_${f.name}`,
      onProgress: (pct) => progressEvents.push(pct),
      deps: {
        compressFile: async (f) => f,
        useEmulators: false,
        uploadStorage: async (f, _path, onProgress) => {
          onProgress?.(50);
          onProgress?.(100);
          return `https://firebasestorage.googleapis.com/v0/b/demo/o/${f.name}`;
        },
        uploadBackend: async () => {
          throw new Error('Should not be called');
        },
      },
    });

    expect(urls).toEqual([
      'https://firebasestorage.googleapis.com/v0/b/demo/o/one.jpg',
      'https://firebasestorage.googleapis.com/v0/b/demo/o/two.jpg',
    ]);
    expect(progressEvents[progressEvents.length - 1]).toBe(100);
  });

  it('only probes Firebase Storage once during multi-file upload when Storage returns 404', async () => {
    const files = [
      new File(['a'], 'one.jpg', { type: 'image/jpeg' }),
      new File(['b'], 'two.jpg', { type: 'image/jpeg' }),
      new File(['c'], 'three.jpg', { type: 'image/jpeg' }),
    ];

    const uploadStorage = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('HTTP 404 Not Found'), { code: 'storage/unknown' }));
    const uploadBackend = vi
      .fn()
      .mockImplementation(async (f: File) => `https://api.example.com/api/media/${f.name}`);

    const urls = await uploadImageBatch({
      files,
      purpose: 'listing',
      buildStoragePath: (f, i) => `listings/u1/l1/${i}_${f.name}`,
      deps: {
        compressFile: async (f) => f,
        useEmulators: false,
        uploadStorage,
        uploadBackend,
      },
    });

    expect(uploadStorage).toHaveBeenCalledTimes(1);
    expect(uploadBackend).toHaveBeenCalledTimes(3);
    expect(urls).toEqual([
      'https://api.example.com/api/media/one.jpg',
      'https://api.example.com/api/media/two.jpg',
      'https://api.example.com/api/media/three.jpg',
    ]);
  });

  it('formats actionable diagnostics when backend media endpoint returns HTTP 404 or server errors', () => {
    expect(formatBackendUploadError(404)).toContain('VITE_API_BASE_URL');
    expect(formatBackendUploadError(404)).toContain('Firebase Storage');
    expect(formatBackendUploadError(404)).toContain('unreachable');
    expect(formatBackendUploadError(503, undefined, 'https://api.example.com/api/media/upload')).toContain(
      'unreachable'
    );
    expect(formatBackendUnreachableError('https://api.example.com/api/media/upload', 'network')).toContain(
      'https://api.example.com/api/media/upload'
    );
    expect(formatBackendUploadError(401)).toContain('Sign in');
    expect(formatBackendUploadError(413)).toContain('too large');
    expect(formatBackendUploadError(400, 'Image must be JPEG, PNG, or WebP.')).toBe(
      'Image must be JPEG, PNG, or WebP.'
    );
  });
});

describe('VITE_API_BASE_URL /api/media/upload listing photo upload flow', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('POSTs JPEG, PNG, and WebP files (<= 5 MB) to VITE_API_BASE_URL/api/media/upload and returns permanent https:// URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          publicId: '0123456789abcdef0123456789abcdef',
          url: '/api/media/0123456789abcdef0123456789abcdef',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('XMLHttpRequest', undefined);

    const webpFile = new File([new Uint8Array([0x52, 0x49, 0x46, 0x46])], 'shirt.webp', {
      type: 'image/webp',
    });
    const url = await uploadViaBackendMediaApi(webpFile, 'listing', undefined, {
      apiBaseUrl: 'https://campus-api.example.run.app/',
      idToken: 'fake-id-token',
    });

    expect(url).toBe('https://campus-api.example.run.app/api/media/0123456789abcdef0123456789abcdef');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe('https://campus-api.example.run.app/api/media/upload');
    expect((calledInit as RequestInit).method).toBe('POST');
    expect((calledInit as RequestInit).headers).toMatchObject({
      Authorization: 'Bearer fake-id-token',
      'Content-Type': 'application/json',
    });
  });

  it('rejects unsupported MIME types or files over 5 MB before calling /api/media/upload', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const gifFile = new File([new Uint8Array([0x47, 0x49, 0x46])], 'anim.gif', {
      type: 'image/gif',
    });
    await expect(
      uploadViaBackendMediaApi(gifFile, 'listing', undefined, {
        apiBaseUrl: 'https://campus-api.example.run.app',
        idToken: 'fake-token',
      })
    ).rejects.toThrow(/JPEG, PNG, or WebP/i);

    const oversized = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.jpg', {
      type: 'image/jpeg',
    });
    await expect(
      uploadViaBackendMediaApi(oversized, 'listing', undefined, {
        apiBaseUrl: 'https://campus-api.example.run.app',
        idToken: 'fake-token',
      })
    ).rejects.toThrow(/5 MB/i);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('blocks saving blob:, empty, or non-https URLs returned by the upload endpoint', async () => {
    vi.stubGlobal('XMLHttpRequest', undefined);
    const jpgFile = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'item.jpg', {
      type: 'image/jpeg',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ url: 'blob:https://usted-marketplace.netlify.app/temp-1' }), {
          status: 201,
        })
      )
    );
    await expect(
      uploadViaBackendMediaApi(jpgFile, 'listing', undefined, {
        apiBaseUrl: 'https://campus-api.example.run.app',
        idToken: 'fake-token',
      })
    ).rejects.toThrow(/blob:/i);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ url: '' }), { status: 201 }))
    );
    await expect(
      uploadViaBackendMediaApi(jpgFile, 'listing', undefined, {
        apiBaseUrl: 'https://campus-api.example.run.app',
        idToken: 'fake-token',
      })
    ).rejects.toThrow(/empty image URL/i);
  });

  it('shows a clear unreachable error when /api/media/upload cannot be reached', async () => {
    vi.stubGlobal('XMLHttpRequest', undefined);
    const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'item.png', {
      type: 'image/png',
    });

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(
      uploadViaBackendMediaApi(pngFile, 'listing', undefined, {
        apiBaseUrl: 'https://campus-api.example.run.app',
        idToken: 'fake-token',
      })
    ).rejects.toThrow(/unreachable/i);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Not Found', { status: 404 })));
    await expect(
      uploadViaBackendMediaApi(pngFile, 'listing', undefined, {
        apiBaseUrl: 'https://campus-api.example.run.app',
        idToken: 'fake-token',
      })
    ).rejects.toThrow(/unreachable/i);
  });

  it('prefers backend /api/media/upload directly for listing uploads when preferBackend is enabled', async () => {
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'calc.jpg', {
      type: 'image/jpeg',
    });
    const uploadStorage = vi.fn().mockRejectedValue(new Error('Should not probe Firebase Storage'));
    const uploadBackend = vi
      .fn()
      .mockResolvedValue('https://campus-api.example.run.app/api/media/0123456789abcdef0123456789abcdef');

    const url = await uploadImageWithFallback({
      file,
      storagePath: 'listings/u1/l1/calc.jpg',
      purpose: 'listing',
      deps: {
        compressFile: async (f) => f,
        preferBackend: true,
        uploadStorage,
        uploadBackend,
      },
    });

    expect(url).toBe('https://campus-api.example.run.app/api/media/0123456789abcdef0123456789abcdef');
    expect(uploadStorage).not.toHaveBeenCalled();
    expect(uploadBackend).toHaveBeenCalledTimes(1);
  });

  it('falls back to Firebase Storage when preferBackend backend returns 404/unreachable', async () => {
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'calc.jpg', {
      type: 'image/jpg',
    });
    const uploadBackend = vi
      .fn()
      .mockRejectedValue(new Error('Photo upload endpoint (/api/media/upload) is unreachable (HTTP 404).'));
    const uploadStorage = vi
      .fn()
      .mockResolvedValue('https://firebasestorage.googleapis.com/v0/b/demo/o/calc.jpg');

    const url = await uploadImageWithFallback({
      file,
      storagePath: 'listings/u1/l1/calc.jpg',
      purpose: 'listing',
      deps: {
        compressFile: async (f) => f,
        preferBackend: true,
        useEmulators: false,
        uploadBackend,
        uploadStorage,
      },
    });

    expect(url).toBe('https://firebasestorage.googleapis.com/v0/b/demo/o/calc.jpg');
    expect(uploadBackend).toHaveBeenCalledTimes(1);
    expect(uploadStorage).toHaveBeenCalledTimes(1);
    expect(uploadStorage.mock.calls[0][0].type).toBe('image/jpeg');
  });

  it('normalizes mobile image/jpg MIME types and extension-only files while rejecting GIFs', async () => {
    const mobileJpg = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'photo.JPG', {
      type: 'image/jpg',
    });
    const noMimeWebp = new File([new Uint8Array([0x52, 0x49, 0x46, 0x46])], 'photo.webp', {
      type: '',
    });

    const uploadBackend = vi
      .fn()
      .mockResolvedValue('https://usted-marketplace.netlify.app/api/media/0123456789abcdef0123456789abcdef');

    await uploadImageWithFallback({
      file: mobileJpg,
      storagePath: 'listings/u1/l1/photo.jpg',
      purpose: 'listing',
      deps: {
        compressFile: async (f) => f,
        preferBackend: true,
        uploadBackend,
        uploadStorage: vi.fn(),
      },
    });
    expect(uploadBackend.mock.calls[0][0].type).toBe('image/jpeg');

    await uploadImageWithFallback({
      file: noMimeWebp,
      storagePath: 'listings/u1/l1/photo.webp',
      purpose: 'listing',
      deps: {
        compressFile: async (f) => f,
        preferBackend: true,
        uploadBackend,
        uploadStorage: vi.fn(),
      },
    });
    expect(uploadBackend.mock.calls[1][0].type).toBe('image/webp');
  });
});

