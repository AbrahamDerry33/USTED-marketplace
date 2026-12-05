import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatBackendUploadError,
  isStorageUnavailableForSession,
  resetStorageAvailabilityCache,
  uploadImageBatch,
  uploadImageWithFallback,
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
    expect(formatBackendUploadError(401)).toContain('Sign in');
    expect(formatBackendUploadError(413)).toContain('too large');
    expect(formatBackendUploadError(400, 'Image must be JPEG, PNG, or WebP.')).toBe(
      'Image must be JPEG, PNG, or WebP.'
    );
  });
});
