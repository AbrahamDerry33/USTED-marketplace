import { isPrivatePreviewHost } from './mediaValidation.ts';

/**
 * Helpers for resolving same-origin vs. split-origin Express backend URLs
 * (`VITE_API_BASE_URL`) and validating CORS origins on the server.
 */

export function normalizeApiBaseUrl(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';

  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');

    if (!isHttps && !isLocalHttp) {
      return '';
    }

    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return cleanPath && cleanPath !== '/' ? `${parsed.origin}${cleanPath}` : parsed.origin;
  } catch {
    return '';
  }
}

export function getApiBaseUrl(): string {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  return normalizeApiBaseUrl(env?.VITE_API_BASE_URL);
}

export function buildApiUrl(path: string, baseUrlOverride?: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const baseUrl =
    baseUrlOverride !== undefined ? normalizeApiBaseUrl(baseUrlOverride) : getApiBaseUrl();

  return baseUrl ? `${baseUrl}${cleanPath}` : cleanPath;
}

export function resolveRenderableMediaUrl(
  rawUrl: string,
  options?: { apiBaseUrl?: string; currentOrigin?: string }
): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  const apiBase =
    options?.apiBaseUrl !== undefined
      ? normalizeApiBaseUrl(options.apiBaseUrl)
      : getApiBaseUrl();

  const currentOrigin =
    options?.currentOrigin !== undefined
      ? options.currentOrigin.trim().replace(/\/+$/, '')
      : typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : '';

  let publicCurrentHttpsOrigin = '';
  if (currentOrigin.startsWith('https://')) {
    try {
      const host = new URL(currentOrigin).hostname.toLowerCase();
      if (
        !isPrivatePreviewHost(host) &&
        !host.endsWith('.netlify.app') &&
        !host.endsWith('.web.app') &&
        !host.endsWith('.firebaseapp.com')
      ) {
        publicCurrentHttpsOrigin = currentOrigin;
      }
    } catch {
      publicCurrentHttpsOrigin = '';
    }
  }

  let publicApiBase = '';
  if (apiBase) {
    try {
      const apiHost = new URL(apiBase).hostname;
      if (!isPrivatePreviewHost(apiHost)) {
        publicApiBase = apiBase;
      }
    } catch {
      publicApiBase = '';
    }
  }

  const preferredOrigin = publicApiBase || publicCurrentHttpsOrigin;

  const relMatch = trimmed.match(/^\/api\/media\/([a-f0-9]{32})$/);
  if (relMatch) {
    return preferredOrigin ? `${preferredOrigin}/api/media/${relMatch[1]}` : trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    const pathMatch = parsed.pathname.match(/^\/api\/media\/([a-f0-9]{32})$/);
    if (!pathMatch) return trimmed;

    const isRecoverableHost =
      isPrivatePreviewHost(parsed.hostname) ||
      parsed.hostname.startsWith('ais-pre-') ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1';

    if (isRecoverableHost && preferredOrigin) {
      return `${preferredOrigin}/api/media/${pathMatch[1]}`;
    }

    return trimmed;
  } catch {
    return trimmed;
  }
}

export function buildWsUrl(
  path: string,
  params?: Record<string, string>,
  baseUrlOverride?: string,
  locationLike?: { protocol: string; host: string }
): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const baseUrl =
    baseUrlOverride !== undefined ? normalizeApiBaseUrl(baseUrlOverride) : getApiBaseUrl();

  let targetOrigin: string;
  if (baseUrl) {
    const parsed = new URL(baseUrl);
    const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    targetOrigin = `${wsProtocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`;
  } else {
    const loc =
      locationLike ??
      (typeof window !== 'undefined'
        ? { protocol: window.location.protocol, host: window.location.host }
        : { protocol: 'http:', host: 'localhost:3000' });
    const wsProtocol = loc.protocol === 'https:' ? 'wss:' : 'ws:';
    targetOrigin = `${wsProtocol}//${loc.host}`;
  }

  const search = new URLSearchParams(params ?? {}).toString();
  return search ? `${targetOrigin}${cleanPath}?${search}` : `${targetOrigin}${cleanPath}`;
}

export function isAllowedCorsOrigin(
  origin: string | undefined,
  options?: { allowedOrigins?: string; appUrl?: string }
): boolean {
  if (!origin) return false;

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }

  if (parsedOrigin.protocol !== 'https:' && parsedOrigin.protocol !== 'http:') {
    return false;
  }

  const normalizedOrigin = parsedOrigin.origin;
  const configuredList = (options?.allowedOrigins ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  if (configuredList.includes('*')) {
    return true;
  }

  if (configuredList.length > 0) {
    return configuredList.some((entry) => normalizeApiBaseUrl(entry) === normalizedOrigin);
  }

  const appOrigin = normalizeApiBaseUrl(options?.appUrl);
  if (appOrigin && appOrigin === normalizedOrigin) {
    return true;
  }

  if (
    parsedOrigin.protocol === 'http:' &&
    (parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1')
  ) {
    return true;
  }

  if (parsedOrigin.protocol === 'https:') {
    const host = parsedOrigin.hostname.toLowerCase();
    return (
      host.endsWith('.netlify.app') ||
      host.endsWith('.web.app') ||
      host.endsWith('.firebaseapp.com') ||
      host.endsWith('.run.app')
    );
  }

  return false;
}
