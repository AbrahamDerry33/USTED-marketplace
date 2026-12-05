export const ALLOWED_MEDIA_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const ALLOWED_MEDIA_PURPOSES = new Set(['listing', 'receipt']);
export const MAX_MEDIA_BYTES = 5 * 1024 * 1024;
const PUBLIC_MEDIA_ID_PATTERN = /^[a-f0-9]{32}$/;

export function isValidPublicMediaId(value: string): boolean {
  return PUBLIC_MEDIA_ID_PATTERN.test(value);
}

export function verifyImageMagicBytes(bytes: Uint8Array, mimeType: string): boolean {
  if (bytes.length < 12) return false;

  if (mimeType === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  if (mimeType === 'image/png') {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }

  if (mimeType === 'image/webp') {
    const riff =
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
    const webp =
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
    return riff && webp;
  }

  return false;
}

export function resolvePublicMediaBaseUrl(params: {
  forwardedProto?: string;
  host?: string;
  appUrl?: string;
}): string {
  const host = (params.host || '').split(',')[0].trim();
  const proto = (params.forwardedProto || '').split(',')[0].trim().toLowerCase();
  const isLocalHost =
    !host ||
    host.startsWith('localhost') ||
    host.startsWith('127.0.0.1') ||
    host.startsWith('[::1]');

  if (!isLocalHost && (proto === 'https' || host.endsWith('.run.app') || host.endsWith('.web.app') || host.endsWith('.firebaseapp.com'))) {
    return `https://${host}`;
  }

  const appUrl = (params.appUrl || '').trim().replace(/\/+$/, '');
  if (appUrl.startsWith('https://')) {
    return appUrl;
  }

  if (!isLocalHost && host) {
    return `https://${host}`;
  }

  return '';
}
