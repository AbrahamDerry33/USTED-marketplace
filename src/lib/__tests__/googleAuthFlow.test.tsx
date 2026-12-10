// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  authenticateWithGoogleFlow,
  clearPendingGoogleRedirect,
  clearPostAuthRedirectPath,
  consumePendingGoogleRedirect,
  formatGoogleAuthError,
  hasPendingGoogleRedirect,
  isCrossOriginAuthDomain,
  isInAppBrowser,
  isMobileBrowser,
  persistPendingGoogleRedirect,
  persistPostAuthRedirectPath,
  readPostAuthRedirectPath,
  sanitizeInternalRedirectPath,
  shouldFallbackToRedirectOnPopupError,
  shouldUseRedirectForGoogleSignIn,
} from '../googleAuthFlow';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const firebaseAuthMocks = vi.hoisted(() => ({
  getRedirectResult: vi.fn(),
  onAuthStateChanged: vi.fn(),
  signInWithPopup: vi.fn(),
  signInWithRedirect: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  sendEmailVerification: vi.fn(),
  updateProfile: vi.fn(),
  signOut: vi.fn(),
}));

const firestoreMocks = vi.hoisted(() => ({
  doc: vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join('/') })),
  getDoc: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  serverTimestamp: vi.fn(() => ({ __serverTimestamp: true })),
}));

vi.mock('../firebase', () => ({
  auth: { currentUser: null },
  db: {},
  getActiveAuthDomain: () => 'infinite-mercury-wbcxw.firebaseapp.com',
  OperationType: {
    CREATE: 'create',
    UPDATE: 'update',
    DELETE: 'delete',
    LIST: 'list',
    GET: 'get',
    WRITE: 'write',
  },
  handleFirestoreError: vi.fn((err: unknown) => {
    throw err;
  }),
}));

vi.mock('firebase/auth', () => {
  class MockGoogleAuthProvider {
    setCustomParameters = vi.fn();
  }
  return {
    GoogleAuthProvider: MockGoogleAuthProvider,
    getRedirectResult: firebaseAuthMocks.getRedirectResult,
    onAuthStateChanged: firebaseAuthMocks.onAuthStateChanged,
    signInWithPopup: firebaseAuthMocks.signInWithPopup,
    signInWithRedirect: firebaseAuthMocks.signInWithRedirect,
    signInWithEmailAndPassword: firebaseAuthMocks.signInWithEmailAndPassword,
    createUserWithEmailAndPassword: firebaseAuthMocks.createUserWithEmailAndPassword,
    sendEmailVerification: firebaseAuthMocks.sendEmailVerification,
    updateProfile: firebaseAuthMocks.updateProfile,
    signOut: firebaseAuthMocks.signOut,
  };
});

vi.mock('firebase/firestore', () => ({
  doc: firestoreMocks.doc,
  getDoc: firestoreMocks.getDoc,
  setDoc: firestoreMocks.setDoc,
  updateDoc: firestoreMocks.updateDoc,
  serverTimestamp: firestoreMocks.serverTimestamp,
}));

import { GoogleAuthProvider } from 'firebase/auth';
import { AuthProvider } from '../../context/AuthContext';
import { AuthPage } from '../../pages/AuthPage';

describe('googleAuthFlow mobile detection & popup/redirect strategy', () => {
  it('detects mobile user agents, iPadOS touch devices, in-app browsers, and narrow touch viewports', () => {
    expect(
      isMobileBrowser({
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
        maxTouchPoints: 5,
        innerWidth: 412,
      })
    ).toBe(true);

    expect(
      isMobileBrowser({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
        maxTouchPoints: 5,
        innerWidth: 390,
      })
    ).toBe(true);

    expect(
      isMobileBrowser({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
        maxTouchPoints: 5,
        innerWidth: 1024,
      })
    ).toBe(true);

    expect(
      isMobileBrowser({
        userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Safari/537.36',
        maxTouchPoints: 0,
        innerWidth: 420,
        matchMedia: (q) => ({ matches: q === '(pointer: coarse)' }),
      })
    ).toBe(true);

    expect(
      isInAppBrowser({
        userAgent:
          'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36 WhatsApp/2.24.1',
      })
    ).toBe(true);

    expect(
      isInAppBrowser({
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; SM-S918B; wv) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36',
      })
    ).toBe(true);

    const desktopEnv = {
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      maxTouchPoints: 0,
      innerWidth: 1440,
      matchMedia: () => ({ matches: false }),
    };
    expect(isMobileBrowser(desktopEnv)).toBe(false);
    expect(isInAppBrowser(desktopEnv)).toBe(false);
    expect(shouldUseRedirectForGoogleSignIn(desktopEnv)).toBe(false);
  });

  it('uses signInWithRedirect on mobile and signInWithPopup on desktop', async () => {
    const provider = new GoogleAuthProvider();
    const fakeAuth = {} as never;
    const popupMock = vi.fn().mockResolvedValue({ user: { uid: 'desk-1' } });
    const redirectMock = vi.fn().mockResolvedValue(undefined);
    const beforeRedirect = vi.fn();

    const desktopResult = await authenticateWithGoogleFlow({
      auth: fakeAuth,
      provider,
      env: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', maxTouchPoints: 0, innerWidth: 1280 },
      signInWithPopupFn: popupMock,
      signInWithRedirectFn: redirectMock,
      onBeforeRedirect: beforeRedirect,
    });
    expect(desktopResult.status).toBe('signed_in');
    expect(popupMock).toHaveBeenCalledTimes(1);
    expect(redirectMock).not.toHaveBeenCalled();
    expect(beforeRedirect).not.toHaveBeenCalled();

    popupMock.mockClear();
    const mobileResult = await authenticateWithGoogleFlow({
      auth: fakeAuth,
      provider,
      env: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile', maxTouchPoints: 5, innerWidth: 390 },
      signInWithPopupFn: popupMock,
      signInWithRedirectFn: redirectMock,
      onBeforeRedirect: beforeRedirect,
    });
    expect(mobileResult.status).toBe('redirecting');
    expect(popupMock).not.toHaveBeenCalled();
    expect(redirectMock).toHaveBeenCalledWith(fakeAuth, provider);
    expect(beforeRedirect).toHaveBeenCalledTimes(1);
  });

  it('falls back to signInWithRedirect if popup fails with popup-blocked or popup-closed-by-user on mobile/in-app browsers', async () => {
    const provider = new GoogleAuthProvider();
    const fakeAuth = {} as never;
    const inAppEnv = {
      userAgent: 'Mozilla/5.0 (Linux; Android 14) Instagram 310.0.0.0',
      maxTouchPoints: 5,
      innerWidth: 390,
    };

    for (const code of ['auth/popup-blocked', 'auth/popup-closed-by-user']) {
      const popupMock = vi.fn().mockRejectedValue({ code });
      const redirectMock = vi.fn().mockResolvedValue(undefined);

      const outcome = await authenticateWithGoogleFlow({
        auth: fakeAuth,
        provider,
        env: inAppEnv,
        forcePopupFirst: true,
        signInWithPopupFn: popupMock,
        signInWithRedirectFn: redirectMock,
      });

      expect(outcome.status).toBe('redirecting');
      expect(popupMock).toHaveBeenCalledTimes(1);
      expect(redirectMock).toHaveBeenCalledTimes(1);
    }

    // On desktop, popup-closed-by-user surfaces a clean message instead of forcing redirect
    const desktopEnv = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0, innerWidth: 1440 };
    expect(shouldFallbackToRedirectOnPopupError({ code: 'auth/popup-closed-by-user' }, desktopEnv)).toBe(false);

    await expect(
      authenticateWithGoogleFlow({
        auth: fakeAuth,
        provider,
        env: desktopEnv,
        signInWithPopupFn: vi.fn().mockRejectedValue({ code: 'auth/popup-closed-by-user' }),
        signInWithRedirectFn: vi.fn(),
      })
    ).rejects.toThrow('Google sign-in popup was closed before completing.');
  });

  it('sanitizes and persists internal return paths across redirects', () => {
    clearPostAuthRedirectPath();
    expect(sanitizeInternalRedirectPath('/sell')).toBe('/sell');
    expect(sanitizeInternalRedirectPath('https://evil.example/phish')).toBe('/');
    expect(sanitizeInternalRedirectPath('//evil.example')).toBe('/');
    expect(sanitizeInternalRedirectPath('/auth')).toBe('/');

    persistPostAuthRedirectPath('/orders/ord-99');
    expect(readPostAuthRedirectPath()).toBe('/orders/ord-99');
    clearPostAuthRedirectPath();
    expect(readPostAuthRedirectPath()).toBeNull();
  });

  it('formats Google auth error codes into user-friendly alert messages', () => {
    expect(formatGoogleAuthError({ code: 'auth/unauthorized-domain' })).toContain('not authorized');
    expect(formatGoogleAuthError({ code: 'auth/account-exists-with-different-credential' })).toContain(
      'email and password'
    );
    expect(formatGoogleAuthError({ code: 'auth/network-request-failed' })).toContain('Network error');
    expect(formatGoogleAuthError(new Error('{"error":"permission-denied"}'))).toContain(
      'Unable to finish loading your campus profile'
    );
  });

  it('tracks pending Google redirect state and detects cross-origin authDomain', () => {
    clearPendingGoogleRedirect();
    expect(hasPendingGoogleRedirect()).toBe(false);

    persistPendingGoogleRedirect(1_000_000);
    expect(hasPendingGoogleRedirect(1_001_000)).toBe(true);
    expect(hasPendingGoogleRedirect(1_000_000 + 11 * 60 * 1000)).toBe(false);

    persistPendingGoogleRedirect(2_000_000);
    expect(consumePendingGoogleRedirect(2_005_000)).toBe(true);
    expect(hasPendingGoogleRedirect(2_005_000)).toBe(false);

    expect(
      isCrossOriginAuthDomain(
        'infinite-mercury-wbcxw.firebaseapp.com',
        'usted-marketplace.netlify.app'
      )
    ).toBe(true);
    expect(
      isCrossOriginAuthDomain('usted-marketplace.netlify.app', 'usted-marketplace.netlify.app')
    ).toBe(false);
    expect(isCrossOriginAuthDomain('infinite-mercury-wbcxw.firebaseapp.com', 'localhost')).toBe(
      false
    );
  });

  it('does not fall back to redirect when disableRedirectFallback is true', async () => {
    const provider = new GoogleAuthProvider();
    const fakeAuth = {} as never;
    const redirectMock = vi.fn();

    await expect(
      authenticateWithGoogleFlow({
        auth: fakeAuth,
        provider,
        env: { userAgent: 'Mozilla/5.0 (Linux; Android 14) Mobile', maxTouchPoints: 5, innerWidth: 390 },
        forcePopupFirst: true,
        disableRedirectFallback: true,
        signInWithPopupFn: vi.fn().mockRejectedValue({ code: 'auth/popup-blocked' }),
        signInWithRedirectFn: redirectMock,
      })
    ).rejects.toThrow('Sign-in popup was blocked');
    expect(redirectMock).not.toHaveBeenCalled();
  });
});

describe('AuthProvider + AuthPage Google redirect lifecycle', () => {
  let container: HTMLDivElement;
  let root: Root;
  let originalUserAgent: string;

  beforeEach(() => {
    vi.clearAllMocks();
    clearPostAuthRedirectPath();
    clearPendingGoogleRedirect();
    originalUserAgent = navigator.userAgent;

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    firebaseAuthMocks.onAuthStateChanged.mockImplementation((_auth, cb) => {
      cb(null);
      return () => {};
    });
    firebaseAuthMocks.getRedirectResult.mockResolvedValue(null);
    firestoreMocks.getDoc.mockResolvedValue({ exists: () => false, data: () => undefined });
    firestoreMocks.setDoc.mockResolvedValue(undefined);
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await act(async () => {
      root.unmount();
    });
    container.remove();
    Object.defineProperty(navigator, 'userAgent', {
      value: originalUserAgent,
      configurable: true,
    });
  });

  function renderAuthTree(initialEntry: string | { pathname: string; state?: unknown } = '/auth') {
    return act(async () => {
      root.render(
        <MemoryRouter initialEntries={[initialEntry]}>
          <AuthProvider>
            <Routes>
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/sell" element={<div>Sell Page</div>} />
              <Route path="/" element={<div>Home Page</div>} />
            </Routes>
          </AuthProvider>
        </MemoryRouter>
      );
    });
  }

  it('shows loading state on Continue with Google while getRedirectResult is pending and prevents double-taps', async () => {
    let resolveRedirect!: (val: null) => void;
    firebaseAuthMocks.getRedirectResult.mockReturnValue(
      new Promise((resolve) => {
        resolveRedirect = resolve;
      })
    );

    await renderAuthTree();

    const buttons = Array.from(container.querySelectorAll('button'));
    const googleBtn = buttons.find((b) => b.textContent?.includes('Google')) as HTMLButtonElement;
    expect(googleBtn).toBeDefined();
    expect(googleBtn.disabled).toBe(true);
    expect(googleBtn.textContent).toContain('Checking Google sign-in...');

    // Email/password submit button stays functional even while redirect check runs
    const submitBtn = container.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);

    await act(async () => {
      resolveRedirect(null);
      await Promise.resolve();
    });

    const refreshedGoogleBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Continue with Google')
    ) as HTMLButtonElement;
    expect(refreshedGoogleBtn).toBeDefined();
    expect(refreshedGoogleBtn.disabled).toBe(false);
  });

  it('creates Firestore profile with Verified Student badge for .edu.gh emails returned from getRedirectResult and redirects to saved path', async () => {
    persistPostAuthRedirectPath('/sell');

    const redirectUser = {
      uid: 'uid-google-1',
      email: 'abraham@st.usted.edu.gh',
      displayName: 'Abraham Derry',
      emailVerified: true,
      getIdToken: vi.fn().mockResolvedValue('fresh-token'),
    };
    firebaseAuthMocks.getRedirectResult.mockResolvedValue({ user: redirectUser });

    await renderAuthTree('/auth');
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(redirectUser.getIdToken).toHaveBeenCalledWith(true);
    expect(firestoreMocks.setDoc).toHaveBeenCalledWith(
      { path: 'users/uid-google-1' },
      expect.objectContaining({
        uid: 'uid-google-1',
        displayName: 'Abraham Derry',
        verifiedStudent: true,
        role: 'student',
        banned: false,
      })
    );
    expect(firestoreMocks.setDoc).toHaveBeenCalledWith(
      { path: 'users/uid-google-1/private/info' },
      expect.objectContaining({
        uid: 'uid-google-1',
        email: 'abraham@st.usted.edu.gh',
      })
    );
    expect(container.textContent).toContain('Sell Page');
    expect(readPostAuthRedirectPath()).toBeNull();
  });

  it('displays getRedirectResult errors cleanly in the auth alert box', async () => {
    firebaseAuthMocks.getRedirectResult.mockRejectedValue({
      code: 'auth/account-exists-with-different-credential',
    });

    await renderAuthTree('/auth');
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const alert = container.querySelector('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent).toContain('Sign in with your email and password instead.');
  });

  it('initiates signInWithRedirect on mobile clicks and locks button against repeated taps', async () => {
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36',
      configurable: true,
    });
    firebaseAuthMocks.signInWithRedirect.mockResolvedValue(undefined);

    await renderAuthTree({ pathname: '/auth', state: { from: '/sell' } });
    await act(async () => {
      await Promise.resolve();
    });

    const googleBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Continue with Google')
    ) as HTMLButtonElement;
    expect(googleBtn).toBeDefined();

    await act(async () => {
      googleBtn.click();
      googleBtn.click();
      await Promise.resolve();
    });

    expect(firebaseAuthMocks.signInWithPopup).not.toHaveBeenCalled();
    expect(firebaseAuthMocks.signInWithRedirect).toHaveBeenCalledTimes(1);
    expect(readPostAuthRedirectPath()).toBe('/sell');
    expect(googleBtn.disabled).toBe(true);
    expect(googleBtn.textContent).toContain('Redirecting to Google...');
  });

  it('keeps email/password sign-in working normally', async () => {
    firebaseAuthMocks.signInWithEmailAndPassword.mockResolvedValue({
      user: {
        uid: 'uid-email-1',
        email: 'ama@gmail.com',
        displayName: 'Ama Boateng',
        emailVerified: true,
        getIdToken: vi.fn().mockResolvedValue('token'),
      },
    });

    await renderAuthTree('/auth');
    await act(async () => {
      await Promise.resolve();
    });

    const emailInput = container.querySelector('#auth-email') as HTMLInputElement;
    const passwordInput = container.querySelector('#auth-password') as HTMLInputElement;
    const form = container.querySelector('form') as HTMLFormElement;

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(emailInput, 'ama@gmail.com');
      emailInput.dispatchEvent(new Event('input', { bubbles: true }));
      setter?.call(passwordInput, 'StrongPass123');
      passwordInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(firebaseAuthMocks.signInWithEmailAndPassword).toHaveBeenCalledWith(
      expect.anything(),
      'ama@gmail.com',
      'StrongPass123'
    );
    expect(container.textContent).toContain('Home Page');
  });

  it('surfaces a helpful alert and popup fallback button when browser blocks cross-origin redirect result', async () => {
    vi.stubGlobal('location', {
      ...window.location,
      hostname: 'usted-marketplace.netlify.app',
      origin: 'https://usted-marketplace.netlify.app',
      href: 'https://usted-marketplace.netlify.app/auth',
    });
    persistPendingGoogleRedirect();
    firebaseAuthMocks.getRedirectResult.mockResolvedValue(null);
    firebaseAuthMocks.signInWithPopup.mockResolvedValue({
      user: {
        uid: 'uid-popup-recover',
        email: 'kwame@st.usted.edu.gh',
        displayName: 'Kwame Mensah',
        emailVerified: true,
        getIdToken: vi.fn().mockResolvedValue('fresh-token'),
      },
    });

    await renderAuthTree('/auth');
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const alert = container.querySelector('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent).toContain('blocked the cross-site Google sign-in redirect session');

    const popupRecoveryBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Try Google popup sign-in')
    ) as HTMLButtonElement | undefined;
    expect(popupRecoveryBtn).toBeDefined();

    await act(async () => {
      popupRecoveryBtn!.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(firebaseAuthMocks.signInWithPopup).toHaveBeenCalledTimes(1);
    expect(firebaseAuthMocks.signInWithRedirect).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Home Page');
  });

  it('unlocks Continue with Google button on pageshow bfcache restore after Android back navigation', async () => {
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36',
      configurable: true,
    });
    firebaseAuthMocks.signInWithRedirect.mockResolvedValue(undefined);

    await renderAuthTree('/auth');
    await act(async () => {
      await Promise.resolve();
    });

    const googleBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Continue with Google')
    ) as HTMLButtonElement;

    await act(async () => {
      googleBtn.click();
      await Promise.resolve();
    });
    expect(googleBtn.disabled).toBe(true);
    expect(googleBtn.textContent).toContain('Redirecting to Google...');

    await act(async () => {
      const event = new Event('pageshow') as Event & { persisted: boolean };
      Object.defineProperty(event, 'persisted', { value: true });
      window.dispatchEvent(event);
      await Promise.resolve();
    });

    expect(googleBtn.disabled).toBe(false);
    expect(googleBtn.textContent).toContain('Continue with Google');
  });

  it('does not misreport a Firestore profile sync failure as Invalid email or password', async () => {
    firebaseAuthMocks.signInWithEmailAndPassword.mockResolvedValue({
      user: {
        uid: 'uid-email-sync-err',
        email: 'ama@gmail.com',
        displayName: 'Ama Boateng',
        emailVerified: true,
        getIdToken: vi.fn().mockResolvedValue('token'),
      },
    });
    firestoreMocks.getDoc.mockRejectedValue(new Error('offline'));

    await renderAuthTree('/auth');
    await act(async () => {
      await Promise.resolve();
    });

    const emailInput = container.querySelector('#auth-email') as HTMLInputElement;
    const passwordInput = container.querySelector('#auth-password') as HTMLInputElement;
    const form = container.querySelector('form') as HTMLFormElement;

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(emailInput, 'ama@gmail.com');
      emailInput.dispatchEvent(new Event('input', { bubbles: true }));
      setter?.call(passwordInput, 'StrongPass123');
      passwordInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.textContent).toContain('Home Page');
    expect(container.textContent).not.toContain('Invalid email or password.');
  });
});
