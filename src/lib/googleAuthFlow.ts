import {
  signInWithPopup,
  signInWithRedirect,
  type Auth,
  type GoogleAuthProvider,
  type UserCredential,
} from 'firebase/auth';

export interface BrowserDetectionEnv {
  userAgent?: string;
  maxTouchPoints?: number;
  innerWidth?: number;
  matchMedia?: (query: string) => { matches: boolean } | null | undefined;
}

export type GoogleAuthFlowOutcome =
  | { status: 'signed_in'; credential: UserCredential }
  | { status: 'redirecting' };

export const AUTH_REDIRECT_RETURN_PATH_KEY = 'campus_market_auth_redirect_to';

const MOBILE_USER_AGENT_PATTERN =
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|CriOS|FxiOS/i;

const IN_APP_BROWSER_PATTERN =
  /FBAN|FBAV|FB_IAB|FBIOS|FB4A|Instagram|WhatsApp|Snapchat|TikTok|BytedanceWebview|Musical_ly|Line\/|MicroMessenger|Twitter|LinkedInApp|Telegram|GSA\/|; wv\)|\bwv\b/i;

const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/operation-not-supported-in-this-environment',
]);

export function getDefaultBrowserEnv(): BrowserDetectionEnv {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const win = typeof window !== 'undefined' ? window : undefined;

  return {
    userAgent: nav?.userAgent ?? '',
    maxTouchPoints: typeof nav?.maxTouchPoints === 'number' ? nav.maxTouchPoints : 0,
    innerWidth: typeof win?.innerWidth === 'number' ? win.innerWidth : undefined,
    matchMedia:
      win && typeof win.matchMedia === 'function'
        ? (query: string) => win.matchMedia(query)
        : undefined,
  };
}

export function isInAppBrowser(env: BrowserDetectionEnv = getDefaultBrowserEnv()): boolean {
  const ua = env.userAgent ?? '';
  return IN_APP_BROWSER_PATTERN.test(ua);
}

export function isMobileBrowser(env: BrowserDetectionEnv = getDefaultBrowserEnv()): boolean {
  const ua = env.userAgent ?? '';
  const maxTouchPoints = env.maxTouchPoints ?? 0;

  if (MOBILE_USER_AGENT_PATTERN.test(ua)) {
    return true;
  }

  // iPadOS Safari often reports a Macintosh user agent with touch points > 1
  if (/Macintosh/i.test(ua) && maxTouchPoints > 1) {
    return true;
  }

  // Narrow touch viewport fallback (e.g., mobile devices spoofing desktop UA or responsive touch devices)
  const hasCoarsePointer = Boolean(env.matchMedia?.('(pointer: coarse)')?.matches);
  const isTouchCapable = maxTouchPoints > 0 || hasCoarsePointer;
  if (isTouchCapable && typeof env.innerWidth === 'number' && env.innerWidth > 0 && env.innerWidth <= 900) {
    return true;
  }

  return false;
}

export function isMobileOrInAppBrowser(
  env: BrowserDetectionEnv = getDefaultBrowserEnv()
): boolean {
  return isMobileBrowser(env) || isInAppBrowser(env);
}

export function shouldUseRedirectForGoogleSignIn(
  env: BrowserDetectionEnv = getDefaultBrowserEnv()
): boolean {
  return isMobileOrInAppBrowser(env);
}

export function getFirebaseAuthErrorCode(error: unknown): string | undefined {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

export function shouldFallbackToRedirectOnPopupError(
  error: unknown,
  env: BrowserDetectionEnv = getDefaultBrowserEnv()
): boolean {
  const code = getFirebaseAuthErrorCode(error);
  if (!code || !POPUP_FALLBACK_CODES.has(code)) {
    return false;
  }
  if (code === 'auth/operation-not-supported-in-this-environment') {
    return true;
  }
  return isMobileOrInAppBrowser(env);
}

export function formatGoogleAuthError(error: unknown): string {
  const code = getFirebaseAuthErrorCode(error);

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in popup was closed before completing.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Sign-in popup was blocked by your browser. Allow popups and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not authorized for Google sign-in yet in Firebase Authentication.';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'An account already exists with this email using a different sign-in method. Sign in with your email and password instead.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error during Google sign-in. Check your connection and try again.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Google sign-in is not enabled in Firebase Authentication yet.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many sign-in attempts. Wait a minute and try again.';
  }
  if (code === 'auth/redirect-cancelled-by-user' || code === 'auth/user-cancelled') {
    return 'Google sign-in was cancelled before completing.';
  }
  if (error instanceof Error && !code && error.message.trim()) {
    if (error.message.trim().startsWith('{')) {
      return 'Unable to finish loading your campus profile right now. Please try again.';
    }
    return error.message;
  }
  return 'Unable to sign in with Google right now. Please try again.';
}

export async function authenticateWithGoogleFlow(params: {
  auth: Auth;
  provider: GoogleAuthProvider;
  env?: BrowserDetectionEnv;
  preferRedirect?: boolean;
  forcePopupFirst?: boolean;
  disableRedirectFallback?: boolean;
  signInWithPopupFn?: (auth: Auth, provider: GoogleAuthProvider) => Promise<UserCredential>;
  signInWithRedirectFn?: (auth: Auth, provider: GoogleAuthProvider) => Promise<void>;
  onBeforeRedirect?: () => void;
}): Promise<GoogleAuthFlowOutcome> {
  const env = params.env ?? getDefaultBrowserEnv();
  const signInPopup = params.signInWithPopupFn ?? signInWithPopup;
  const signInRedirect = params.signInWithRedirectFn ?? signInWithRedirect;
  const useRedirect =
    params.forcePopupFirst === true
      ? false
      : (params.preferRedirect ?? shouldUseRedirectForGoogleSignIn(env));

  if (useRedirect) {
    params.onBeforeRedirect?.();
    persistPendingGoogleRedirect();
    try {
      await signInRedirect(params.auth, params.provider);
      return { status: 'redirecting' };
    } catch (error) {
      clearPendingGoogleRedirect();
      throw error;
    }
  }

  try {
    const credential = await signInPopup(params.auth, params.provider);
    clearPendingGoogleRedirect();
    return { status: 'signed_in', credential };
  } catch (error: unknown) {
    if (!params.disableRedirectFallback && shouldFallbackToRedirectOnPopupError(error, env)) {
      params.onBeforeRedirect?.();
      persistPendingGoogleRedirect();
      try {
        await signInRedirect(params.auth, params.provider);
        return { status: 'redirecting' };
      } catch (redirectError) {
        clearPendingGoogleRedirect();
        throw redirectError;
      }
    }
    throw new Error(formatGoogleAuthError(error));
  }
}

export const AUTH_REDIRECT_PENDING_AT_KEY = 'campus_market_google_redirect_pending_at';
const REDIRECT_PENDING_TTL_MS = 10 * 60 * 1000;

export function persistPendingGoogleRedirect(now: number = Date.now()): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(AUTH_REDIRECT_PENDING_AT_KEY, String(now));
  } catch {
    // Ignore storage errors in restricted webviews/private browsing
  }
}

export function hasPendingGoogleRedirect(now: number = Date.now()): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage.getItem(AUTH_REDIRECT_PENDING_AT_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && ts > 0 && now - ts <= REDIRECT_PENDING_TTL_MS;
  } catch {
    return false;
  }
}

export function consumePendingGoogleRedirect(now: number = Date.now()): boolean {
  const pending = hasPendingGoogleRedirect(now);
  clearPendingGoogleRedirect();
  return pending;
}

export function clearPendingGoogleRedirect(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(AUTH_REDIRECT_PENDING_AT_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function isCrossOriginAuthDomain(
  authDomain?: string | null,
  hostname: string | null = typeof window !== 'undefined' ? window.location.hostname : null
): boolean {
  if (!authDomain || !hostname) return false;
  const cleanAuthHost = authDomain.trim().toLowerCase().split(':')[0];
  const cleanHost = hostname.trim().toLowerCase().split(':')[0];
  if (!cleanAuthHost || !cleanHost) return false;
  if (cleanHost === 'localhost' || cleanHost === '127.0.0.1') return false;
  return cleanAuthHost !== cleanHost;
}

export function sanitizeInternalRedirectPath(path?: string | null): string {
  if (!path || typeof path !== 'string') return '/';
  const trimmed = path.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/auth')) {
    return '/';
  }
  return trimmed;
}

export function persistPostAuthRedirectPath(path?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = sanitizeInternalRedirectPath(path);
    if (clean === '/') {
      window.sessionStorage.removeItem(AUTH_REDIRECT_RETURN_PATH_KEY);
    } else {
      window.sessionStorage.setItem(AUTH_REDIRECT_RETURN_PATH_KEY, clean);
    }
  } catch {
    // Ignore storage errors in restricted webviews/private browsing
  }
}

export function readPostAuthRedirectPath(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.sessionStorage.getItem(AUTH_REDIRECT_RETURN_PATH_KEY);
    if (!stored) return null;
    const clean = sanitizeInternalRedirectPath(stored);
    return clean === '/' ? null : clean;
  } catch {
    return null;
  }
}

export function clearPostAuthRedirectPath(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(AUTH_REDIRECT_RETURN_PATH_KEY);
  } catch {
    // Ignore storage errors
  }
}
