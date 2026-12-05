export interface GeolocationErrorLike {
  code?: number;
  message?: string;
}

export function formatGeolocationError(
  error?: GeolocationErrorLike | null,
  options?: { isSecureContext?: boolean }
): string {
  if (options?.isSecureContext === false) {
    return 'Location lookup requires a secure HTTPS connection. Pick a campus library preset or search by name below.';
  }

  switch (error?.code) {
    case 1:
      return 'Location permission was denied. Enable location access in your browser site settings, or choose a campus library preset below.';
    case 2:
      return 'Your device could not detect your current location right now. Choose a campus library preset or search by name below.';
    case 3:
      return 'Location lookup timed out. Try again outdoors with GPS on, or choose a campus library preset below.';
    default:
      return 'Unable to access your current location right now. Allow location access or choose a campus library preset below.';
  }
}

export function buildGoogleMapsSearchUrl(query: string): string {
  const clean = query.trim() || 'University campus library Ghana';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clean)}`;
}
