import { describe, expect, it } from 'vitest';
import {
  buildApiUrl,
  buildWsUrl,
  isAllowedCorsOrigin,
  normalizeApiBaseUrl,
} from '../apiConfig';
import { buildGoogleMapsSearchUrl, formatGeolocationError } from '../mapHelpers';

describe('apiConfig', () => {
  it('normalizes valid HTTPS and localhost API base URLs and rejects unsafe schemes', () => {
    expect(normalizeApiBaseUrl('https://campus-api.run.app/')).toBe('https://campus-api.run.app');
    expect(normalizeApiBaseUrl('https://campus-api.run.app/subpath/')).toBe(
      'https://campus-api.run.app/subpath'
    );
    expect(normalizeApiBaseUrl('http://localhost:3000/')).toBe('http://localhost:3000');
    expect(normalizeApiBaseUrl('http://evil.example.com')).toBe('');
    expect(normalizeApiBaseUrl('javascript:alert(1)')).toBe('');
    expect(normalizeApiBaseUrl('')).toBe('');
  });

  it('builds relative URLs by default and absolute URLs when a backend base URL is supplied', () => {
    expect(buildApiUrl('/api/media/upload', '')).toBe('/api/media/upload');
    expect(buildApiUrl('api/maps/spots', 'https://campus-api.run.app/')).toBe(
      'https://campus-api.run.app/api/maps/spots'
    );
  });

  it('builds WebSocket URLs matching HTTPS/HTTP origins cleanly', () => {
    expect(
      buildWsUrl(
        '/live',
        { token: 'abc', voice: 'Zephyr' },
        'https://campus-api.run.app/'
      )
    ).toBe('wss://campus-api.run.app/live?token=abc&voice=Zephyr');

    expect(
      buildWsUrl('/live', { token: 'abc' }, '', { protocol: 'http:', host: 'localhost:3000' })
    ).toBe('ws://localhost:3000/live?token=abc');
  });

  it('validates CORS origins against explicit allowlists and trusted hosting domains', () => {
    expect(isAllowedCorsOrigin('https://campusmarketplace.netlify.app')).toBe(true);
    expect(isAllowedCorsOrigin('https://infinite-mercury-wbcxw.web.app')).toBe(true);
    expect(isAllowedCorsOrigin('http://localhost:3000')).toBe(true);
    expect(isAllowedCorsOrigin('https://untrusted.example.com')).toBe(false);

    expect(
      isAllowedCorsOrigin('https://custom.campusmarket.gh', {
        allowedOrigins: 'https://custom.campusmarket.gh, https://admin.campusmarket.gh',
      })
    ).toBe(true);
    expect(
      isAllowedCorsOrigin('https://campusmarketplace.netlify.app', {
        allowedOrigins: 'https://custom.campusmarket.gh',
      })
    ).toBe(false);
  });
});

describe('mapHelpers', () => {
  it('formats distinct user-friendly messages for geolocation error codes and insecure contexts', () => {
    expect(formatGeolocationError(null, { isSecureContext: false })).toContain('HTTPS');
    expect(formatGeolocationError({ code: 1 })).toContain('permission was denied');
    expect(formatGeolocationError({ code: 2 })).toContain('could not detect');
    expect(formatGeolocationError({ code: 3 })).toContain('timed out');
    expect(formatGeolocationError(undefined)).toContain('campus library preset');
  });

  it('builds encoded Google Maps search URLs from campus queries', () => {
    expect(buildGoogleMapsSearchUrl('USTED Library, Tanoso, Kumasi')).toBe(
      'https://www.google.com/maps/search/?api=1&query=USTED%20Library%2C%20Tanoso%2C%20Kumasi'
    );
    expect(buildGoogleMapsSearchUrl('   ')).toBe(
      'https://www.google.com/maps/search/?api=1&query=University%20campus%20library%20Ghana'
    );
  });
});
