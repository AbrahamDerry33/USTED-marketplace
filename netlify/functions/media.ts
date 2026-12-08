import crypto from 'crypto';
import firebaseConfig from '../../firebase-applet-config.json';
import { isAllowedCorsOrigin } from '../../src/lib/apiConfig.ts';
import {
  ALLOWED_MEDIA_MIME_TYPES,
  ALLOWED_MEDIA_PURPOSES,
  isValidPublicMediaId,
  resolvePublicMediaBaseUrl,
  verifyImageMagicBytes,
} from '../../src/lib/mediaValidation.ts';

export const config = {
  path: '/api/media/*',
};

const MAX_SERVERLESS_MEDIA_BYTES = 750_000;
const MAX_SERVERLESS_BASE64_LENGTH = 1_000_000;

interface FirebaseLookupResponse {
  users?: Array<{
    localId?: string;
    email?: string;
    emailVerified?: boolean;
  }>;
  error?: {
    message?: string;
  };
}

interface FirestoreDocResponse {
  fields?: {
    mimeType?: { stringValue?: string };
    dataBase64?: { stringValue?: string };
  };
  error?: {
    message?: string;
  };
}

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || undefined;
  const headers: Record<string, string> = {};

  if (
    origin &&
    isAllowedCorsOrigin(origin, {
      allowedOrigins: process.env.ALLOWED_ORIGIN,
      appUrl: process.env.URL || process.env.DEPLOY_PRIME_URL || process.env.APP_URL,
    })
  ) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Authorization, Content-Type';
    headers['Access-Control-Max-Age'] = '86400';
  }

  return headers;
}

function jsonResponse(
  req: Request,
  status: number,
  body: Record<string, unknown>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...buildCorsHeaders(req),
    },
  });
}

function normalizeMimeType(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const lower = raw.trim().toLowerCase();
  if (lower === 'image/jpg') return 'image/jpeg';
  return lower;
}

function extractMediaRouteSegment(pathname: string): string {
  const cleaned = pathname.replace(/\/+$/, '');
  const parts = cleaned.split('/').filter(Boolean);
  return parts[parts.length - 1] || '';
}

async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ uid: string; emailVerified: boolean } | null> {
  const endpoint = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
    firebaseConfig.apiKey
  )}`;

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });

  if (!resp.ok) {
    return null;
  }

  const data = (await resp.json().catch(() => null)) as FirebaseLookupResponse | null;
  const user = data?.users?.[0];
  if (!user?.localId) {
    return null;
  }

  return {
    uid: user.localId,
    emailVerified: user.emailVerified === true,
  };
}

export async function handleMediaRequest(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: buildCorsHeaders(req),
    });
  }

  const reqUrl = new URL(req.url);
  const routeSegment = extractMediaRouteSegment(reqUrl.pathname);

  if (req.method === 'POST' && routeSegment === 'upload') {
    const authHeader = req.headers.get('authorization') || '';
    const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const idToken = tokenMatch?.[1]?.trim() || '';

    if (!idToken) {
      return jsonResponse(req, 401, {
        error: 'Unauthorized: Sign in with a verified email to upload photos.',
      });
    }

    const verifiedUser = await verifyFirebaseIdToken(idToken);
    if (!verifiedUser) {
      return jsonResponse(req, 401, {
        error: 'Unauthorized: Invalid or expired sign-in session.',
      });
    }
    if (!verifiedUser.emailVerified) {
      return jsonResponse(req, 401, {
        error: 'Verify your email address before uploading item photos.',
      });
    }

    let body: { purpose?: unknown; mimeType?: unknown; dataBase64?: unknown };
    try {
      body = (await req.json()) as {
        purpose?: unknown;
        mimeType?: unknown;
        dataBase64?: unknown;
      };
    } catch {
      return jsonResponse(req, 400, { error: 'Malformed JSON upload payload.' });
    }

    const mimeType = normalizeMimeType(body?.mimeType);
    if (!ALLOWED_MEDIA_MIME_TYPES.has(mimeType)) {
      return jsonResponse(req, 400, { error: 'Image must be JPEG, PNG, or WebP.' });
    }

    const purpose =
      typeof body?.purpose === 'string' && ALLOWED_MEDIA_PURPOSES.has(body.purpose.trim())
        ? body.purpose.trim()
        : 'listing';

    const rawBase64 = typeof body?.dataBase64 === 'string' ? body.dataBase64.trim() : '';
    const strippedBase64 = rawBase64
      .replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '')
      .replace(/\s+/g, '');

    if (!strippedBase64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(strippedBase64)) {
      return jsonResponse(req, 400, { error: 'Invalid image upload payload.' });
    }

    const buffer = Buffer.from(strippedBase64, 'base64');
    if (buffer.length <= 0) {
      return jsonResponse(req, 400, { error: 'Image file cannot be empty.' });
    }

    const canonicalBase64 = buffer.toString('base64');
    if (
      buffer.length > MAX_SERVERLESS_MEDIA_BYTES ||
      canonicalBase64.length > MAX_SERVERLESS_BASE64_LENGTH
    ) {
      return jsonResponse(req, 413, {
        error:
          'Selected photo exceeds the 750 KB optimized serverless upload limit. Please try a smaller photo.',
      });
    }

    if (!verifyImageMagicBytes(buffer, mimeType)) {
      return jsonResponse(req, 400, {
        error: 'Image file content does not match its declared type.',
      });
    }

    const baseUrl = resolvePublicMediaBaseUrl({
      forwardedProto:
        req.headers.get('x-forwarded-proto') || reqUrl.protocol.replace(':', ''),
      host: req.headers.get('x-forwarded-host') || req.headers.get('host') || reqUrl.host,
      appUrl: process.env.URL || process.env.DEPLOY_PRIME_URL || process.env.APP_URL,
    });

    if (!baseUrl.startsWith('https://')) {
      return jsonResponse(req, 500, {
        error: 'Public HTTPS host URL is not configured for image uploads.',
      });
    }

    const publicId = crypto.randomBytes(16).toString('hex');
    const docName = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/media/${publicId}`;
    const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(
      firebaseConfig.firestoreDatabaseId
    )}/documents:commit?key=${encodeURIComponent(firebaseConfig.apiKey)}`;

    const commitResp = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: docName,
              fields: {
                id: { stringValue: publicId },
                uploaderId: { stringValue: verifiedUser.uid },
                purpose: { stringValue: purpose },
                mimeType: { stringValue: mimeType },
                sizeBytes: { integerValue: String(buffer.length) },
                dataBase64: { stringValue: canonicalBase64 },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              {
                fieldPath: 'createdAt',
                setToServerValue: 'REQUEST_TIME',
              },
            ],
          },
        ],
      }),
    });

    if (!commitResp.ok) {
      const errorPayload = (await commitResp.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      const status = commitResp.status === 403 ? 403 : 500;
      return jsonResponse(req, status, {
        error:
          status === 403
            ? 'Upload rejected by security rules. Confirm your email is verified and account is active.'
            : errorPayload?.error?.message || 'Unable to store uploaded image right now.',
      });
    }

    return jsonResponse(req, 201, {
      publicId,
      url: `${baseUrl}/api/media/${publicId}`,
    });
  }

  if (req.method === 'GET' && routeSegment && routeSegment !== 'upload' && routeSegment !== 'media') {
    if (!isValidPublicMediaId(routeSegment)) {
      return jsonResponse(req, 400, { error: 'Invalid media id.' });
    }

    const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(
      firebaseConfig.firestoreDatabaseId
    )}/documents/media/${encodeURIComponent(routeSegment)}?key=${encodeURIComponent(
      firebaseConfig.apiKey
    )}`;

    const docResp = await fetch(docUrl, { method: 'GET' });
    if (docResp.status === 404) {
      return jsonResponse(req, 404, { error: 'Image not found.' });
    }
    if (!docResp.ok) {
      return jsonResponse(req, 502, { error: 'Unable to load image right now.' });
    }

    const docData = (await docResp.json().catch(() => null)) as FirestoreDocResponse | null;
    const mimeType = docData?.fields?.mimeType?.stringValue || '';
    const dataBase64 = docData?.fields?.dataBase64?.stringValue || '';

    if (!ALLOWED_MEDIA_MIME_TYPES.has(mimeType) || !dataBase64) {
      return jsonResponse(req, 404, { error: 'Image not found.' });
    }

    const bytes = Buffer.from(dataBase64, 'base64');
    return new Response(bytes, {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        'Content-Length': String(bytes.length),
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'cross-origin',
        'Cache-Control': 'public, max-age=31536000, immutable',
        ...buildCorsHeaders(req),
      },
    });
  }

  return jsonResponse(req, 404, { error: 'Media route not found.' });
}

export default handleMediaRequest;
