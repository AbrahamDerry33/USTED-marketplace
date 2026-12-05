import { getDownloadURL, ref, uploadBytesResumable, type UploadTask } from 'firebase/storage';
import { buildApiUrl, resolveRenderableMediaUrl } from './apiConfig';
import { auth, storage } from './firebase';
import { isPrivatePreviewHost } from './mediaValidation';

export type UploadPurpose = 'listing' | 'receipt';

const STORAGE_STALL_TIMEOUT_MS = 8000;
const STORAGE_TOTAL_TIMEOUT_MS = 25000;
const BACKEND_UPLOAD_TIMEOUT_MS = 45000;
const MAX_DIMENSION_PX = 1600;
const COMPRESS_SKIP_BYTES = 200 * 1024;

let storageUnavailableForSession = false;

export function resetStorageAvailabilityCache(): void {
  storageUnavailableForSession = false;
}

export function isStorageUnavailableForSession(): boolean {
  return storageUnavailableForSession;
}

export function formatBackendUploadError(status: number, serverError?: string): string {
  const cleanServerError = serverError?.trim();
  if (cleanServerError) {
    return cleanServerError;
  }

  if (status === 404) {
    return 'Photo upload service unavailable (HTTP 404). Firebase Storage is not enabled on this project and this static host cannot serve /api/media/upload. Deploy with the full-stack server (npm start), set VITE_API_BASE_URL, or enable Firebase Storage.';
  }

  if (status === 401) {
    return 'Sign in with a verified email to upload photos (HTTP 401).';
  }

  if (status === 413) {
    return 'Selected photo is too large to upload (HTTP 413). Choose an image under 5 MB.';
  }

  return `Photo upload failed (HTTP ${status}).`;
}

function isStorageFallbackError(error: unknown): boolean {
  const code = (error as { code?: string })?.code || '';
  const message = (error instanceof Error ? error.message : String(error)).toLowerCase();

  return (
    code === 'storage/bucket-not-found' ||
    code === 'storage/project-not-found' ||
    code === 'storage/retry-limit-exceeded' ||
    code === 'storage/unknown' ||
    code === 'storage/canceled' ||
    code === 'storage/unauthorized' ||
    code === 'storage/unauthenticated' ||
    message.includes('not found') ||
    message.includes('404') ||
    message.includes('timed out') ||
    message.includes('network') ||
    message.includes('cors')
  );
}

export async function compressImageFile(file: File): Promise<File> {
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    file.size <= COMPRESS_SKIP_BYTES ||
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
  ) {
    return file;
  }

  return new Promise<File>((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    let settled = false;

    const finish = (result: File) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      URL.revokeObjectURL(objectUrl);
      resolve(result);
    };

    const timer = setTimeout(() => finish(file), 3000);

    img.onload = () => {
      try {
        const width = img.naturalWidth || img.width;
        const height = img.naturalHeight || img.height;
        if (!width || !height) {
          finish(file);
          return;
        }

        const scale = Math.min(1, MAX_DIMENSION_PX / Math.max(width, height));
        const targetWidth = Math.max(1, Math.round(width * scale));
        const targetHeight = Math.max(1, Math.round(height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(file);
          return;
        }

        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

        const targetMime = file.type === 'image/png' ? 'image/webp' : file.type;
        const quality = targetMime === 'image/png' ? undefined : 0.82;

        canvas.toBlob(
          (blob) => {
            if (!blob || blob.size >= file.size || blob.size <= 0) {
              finish(file);
              return;
            }
            const ext = targetMime === 'image/webp' ? '.webp' : targetMime === 'image/png' ? '.png' : '.jpg';
            const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
            finish(new File([blob], `${baseName}${ext}`, { type: targetMime }));
          },
          targetMime,
          quality
        );
      } catch {
        finish(file);
      }
    };

    img.onerror = () => finish(file);
    img.src = objectUrl;
  });
}

async function fileToBase64(file: File): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error('Unable to read image file for upload.'));
      reader.readAsDataURL(file);
    });
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export interface UploadImageDeps {
  uploadStorage?: (
    file: File,
    storagePath: string,
    onProgress?: (percent: number) => void
  ) => Promise<string>;
  uploadBackend?: (
    file: File,
    purpose: UploadPurpose,
    onProgress?: (percent: number) => void
  ) => Promise<string>;
  compressFile?: (file: File) => Promise<File>;
  useEmulators?: boolean;
}

export async function uploadViaFirebaseStorage(
  file: File,
  storagePath: string,
  onProgress?: (percent: number) => void
): Promise<string> {
  const storageRef = ref(storage, storagePath);
  const task: UploadTask = uploadBytesResumable(storageRef, file, {
    contentType: file.type,
  });

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    let lastBytes = -1;

    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(stallTimer);
      clearTimeout(totalTimer);
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    let stallTimer = setTimeout(() => {
      try {
        task.cancel();
      } catch {
        // Ignore cancel failures
      }
      fail(new Error('Firebase Storage upload stalled and timed out.'));
    }, STORAGE_STALL_TIMEOUT_MS);

    const totalTimer = setTimeout(() => {
      try {
        task.cancel();
      } catch {
        // Ignore cancel failures
      }
      fail(new Error('Firebase Storage upload timed out.'));
    }, STORAGE_TOTAL_TIMEOUT_MS);

    task.on(
      'state_changed',
      (snap) => {
        if (snap.bytesTransferred > lastBytes) {
          lastBytes = snap.bytesTransferred;
          clearTimeout(stallTimer);
          stallTimer = setTimeout(() => {
            try {
              task.cancel();
            } catch {
              // Ignore cancel failures
            }
            fail(new Error('Firebase Storage upload stalled and timed out.'));
          }, STORAGE_STALL_TIMEOUT_MS);
        }
        if (onProgress && snap.totalBytes > 0) {
          onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
        }
      },
      (err) => {
        fail(err);
      },
      () => {
        void getDownloadURL(task.snapshot.ref)
          .then((downloadUrl) => {
            if (settled) return;
            settled = true;
            clearTimeout(stallTimer);
            clearTimeout(totalTimer);
            onProgress?.(100);
            resolve(downloadUrl);
          })
          .catch((err) => {
            fail(err);
          });
      }
    );
  });
}

export async function uploadViaBackendMediaApi(
  file: File,
  purpose: UploadPurpose,
  onProgress?: (percent: number) => void
): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Sign in with a verified email to upload photos.');
  }

  const token = await currentUser.getIdToken();
  onProgress?.(10);
  const dataBase64 = await fileToBase64(file);
  const payload = JSON.stringify({
    purpose,
    mimeType: file.type,
    dataBase64,
  });
  const uploadUrl = buildApiUrl('/api/media/upload');

  if (typeof XMLHttpRequest !== 'undefined') {
    return new Promise<string>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', uploadUrl, true);
      xhr.timeout = BACKEND_UPLOAD_TIMEOUT_MS;
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      xhr.upload.onprogress = (event) => {
        if (onProgress && event.lengthComputable && event.total > 0) {
          const pct = 15 + Math.round((event.loaded / event.total) * 80);
          onProgress(Math.min(95, pct));
        }
      };

      xhr.onload = () => {
        let parsed: { url?: string; error?: string } = {};
        try {
          parsed = JSON.parse(xhr.responseText || '{}') as { url?: string; error?: string };
        } catch {
          // Ignore non-JSON error pages (e.g., static 404 HTML from Netlify)
        }

        if (xhr.status >= 200 && xhr.status < 300 && typeof parsed.url === 'string') {
          const finalUrl = resolveRenderableMediaUrl(parsed.url);
          try {
            const urlHost = new URL(finalUrl).hostname;
            const onExternalSite =
              typeof window !== 'undefined' && !isPrivatePreviewHost(window.location.hostname);
            if (onExternalSite && isPrivatePreviewHost(urlHost)) {
              reject(
                new Error(
                  'Upload returned a private AI Studio preview URL that external browsers cannot display. Point VITE_API_BASE_URL to your public Cloud Run service URL or enable Firebase Storage.'
                )
              );
              return;
            }
          } catch {
            // Keep validated URL check below
          }
          onProgress?.(100);
          resolve(finalUrl);
          return;
        }
        reject(new Error(formatBackendUploadError(xhr.status, parsed.error)));
      };

      xhr.onerror = () =>
        reject(
          new Error(
            'Network error while uploading photo. Check your internet connection or VITE_API_BASE_URL.'
          )
        );
      xhr.ontimeout = () => reject(new Error('Photo upload timed out. Please try again.'));
      xhr.send(payload);
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), BACKEND_UPLOAD_TIMEOUT_MS);
  try {
    const response = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: payload,
      signal: controller.signal,
    });
    const parsed = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!response.ok || !parsed.url) {
      throw new Error(formatBackendUploadError(response.status, parsed.error));
    }
    const finalUrl = resolveRenderableMediaUrl(parsed.url);
    onProgress?.(100);
    return finalUrl;
  } finally {
    clearTimeout(timeout);
  }
}

export async function uploadImageWithFallback(params: {
  file: File;
  storagePath: string;
  purpose: UploadPurpose;
  onProgress?: (percent: number) => void;
  deps?: UploadImageDeps;
}): Promise<string> {
  const compress = params.deps?.compressFile ?? compressImageFile;
  const uploadStorage = params.deps?.uploadStorage ?? uploadViaFirebaseStorage;
  const uploadBackend = params.deps?.uploadBackend ?? uploadViaBackendMediaApi;
  const useEmulators =
    params.deps?.useEmulators ?? import.meta.env.VITE_USE_EMULATORS === 'true';

  const preparedFile = await compress(params.file);

  if (useEmulators) {
    return uploadStorage(preparedFile, params.storagePath, params.onProgress);
  }

  if (storageUnavailableForSession) {
    return uploadBackend(preparedFile, params.purpose, params.onProgress);
  }

  try {
    return await uploadStorage(preparedFile, params.storagePath, params.onProgress);
  } catch (error) {
    if (!isStorageFallbackError(error)) {
      throw error;
    }
    storageUnavailableForSession = true;
    return uploadBackend(preparedFile, params.purpose, params.onProgress);
  }
}

export async function uploadImageBatch(params: {
  files: File[];
  buildStoragePath: (file: File, index: number) => string;
  purpose: UploadPurpose;
  onProgress?: (percent: number) => void;
  deps?: UploadImageDeps;
}): Promise<string[]> {
  if (params.files.length === 0) return [];

  const fileProgress = new Array<number>(params.files.length).fill(0);
  const reportAggregate = () => {
    if (!params.onProgress) return;
    const sum = fileProgress.reduce((acc, value) => acc + value, 0);
    params.onProgress(Math.round(sum / params.files.length));
  };

  const urls: string[] = [];
  for (let index = 0; index < params.files.length; index++) {
    const file = params.files[index];
    const url = await uploadImageWithFallback({
      file,
      storagePath: params.buildStoragePath(file, index),
      purpose: params.purpose,
      deps: params.deps,
      onProgress: (pct) => {
        fileProgress[index] = Math.max(0, Math.min(100, pct));
        reportAggregate();
      },
    });
    fileProgress[index] = 100;
    reportAggregate();
    urls.push(url);
  }

  return urls;
}
