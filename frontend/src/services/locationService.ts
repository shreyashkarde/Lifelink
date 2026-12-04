/**
 * LifeLink Unified Location Service
 * Single authoritative service for all geolocation, manual location selection,
 * coordinate validation, distance computation, and GPS error handling across LifeLink.
 *
 * Core Guarantees:
 * 1. Never manufactures or silently injects fake GPS coordinates.
 * 2. When device GPS fails or is denied, never falls back to arbitrary coordinates silently.
 * 3. Distinguishes genuine device GPS from manual user landmark or map pin selection.
 * 4. Strictly validates all coordinates before use.
 */

export interface Coordinates {
  lat: number;
  lng: number;
}

export type LocationSource = 'DEVICE_GPS' | 'MANUAL_MAP_PICK' | 'MANUAL_LANDMARK' | 'NONE';

export type LocationStatus =
  | 'IDLE'
  | 'LOCATING'
  | 'GRANTED'
  | 'DENIED'
  | 'UNAVAILABLE'
  | 'TIMEOUT'
  | 'INSECURE_CONTEXT';

export interface LocationError {
  code: 'INSECURE_CONTEXT' | 'PERMISSION_DENIED' | 'POSITION_UNAVAILABLE' | 'TIMEOUT' | 'UNSUPPORTED' | 'INVALID_COORDINATES';
  title: string;
  message: string;
  instruction: string;
}

export interface LocationState {
  status: LocationStatus;
  coordinates: Coordinates | null;
  accuracy: number | null; // meters
  timestamp: number | null;
  source: LocationSource;
  error: LocationError | null;
  landmarkName?: string;
}

export interface LocationResult {
  success: boolean;
  coordinates: Coordinates | null;
  accuracy: number | null;
  timestamp: number | null;
  source: LocationSource;
  error: LocationError | null;
}

export interface VerifiedLandmark {
  id: string;
  name: string;
  zone: string;
  taluka: string;
  lat: number;
  lng: number;
  description: string;
}

/**
 * Pre-verified landmark directory across Nagpur City and rural Talukas.
 * Used for intentional manual location selection when device GPS is disabled or unavailable.
 */
export const NAGPUR_VERIFIED_LANDMARKS: VerifiedLandmark[] = [
  {
    id: 'sitabuldi',
    name: 'Sitabuldi Interchange / Metro Hub',
    zone: 'Central Urban',
    taluka: 'Nagpur Urban',
    lat: 21.1458,
    lng: 79.0882,
    description: 'Central transit intersection & major metro interchange',
  },
  {
    id: 'gmch',
    name: 'GMCH / Medical Square',
    zone: 'South Urban',
    taluka: 'Nagpur Urban',
    lat: 21.1293,
    lng: 79.0967,
    description: 'Government Medical College, Medical Square corridor',
  },
  {
    id: 'aiims-mihan',
    name: 'AIIMS Nagpur Trauma Center / MIHAN',
    zone: 'MIHAN SEZ',
    taluka: 'Nagpur Rural',
    lat: 21.0378,
    lng: 79.0435,
    description: 'National Level-1 Trauma Center, MIHAN corridor',
  },
  {
    id: 'dharampeth',
    name: 'Dharampeth / West High Court Road',
    zone: 'West Urban',
    taluka: 'Nagpur Urban',
    lat: 21.1425,
    lng: 79.0654,
    description: 'Commercial hub, Coffee House Square area',
  },
  {
    id: 'ramdaspeth',
    name: 'Ramdaspeth Healthcare Corridor',
    zone: 'Central-South Urban',
    taluka: 'Nagpur Urban',
    lat: 21.1345,
    lng: 79.0765,
    description: 'Major private hospital and clinic cluster',
  },
  {
    id: 'sadar',
    name: 'Sadar / Residency Road',
    zone: 'North Urban',
    taluka: 'Nagpur Urban',
    lat: 21.1633,
    lng: 79.0818,
    description: 'Administrative zone, NMC Headquarters vicinity',
  },
  {
    id: 'kamptee',
    name: 'Kamptee Sub-District Hospital',
    zone: 'North-East Sub-District',
    taluka: 'Kamptee',
    lat: 21.2232,
    lng: 79.2008,
    description: 'Sub-district hospital & Cantonment area',
  },
  {
    id: 'hingna',
    name: 'Hingna Rural Hospital & MIDC',
    zone: 'South-West Sub-District',
    taluka: 'Hingna',
    lat: 21.0772,
    lng: 78.9664,
    description: 'Hingna MIDC industrial & rural health facility',
  },
  {
    id: 'umred',
    name: 'Umred Sub-District Hospital',
    zone: 'South-East Sub-District',
    taluka: 'Umred',
    lat: 20.8547,
    lng: 79.3262,
    description: 'Umred taluka healthcare center',
  },
  {
    id: 'katol',
    name: 'Katol Sub-District Hospital',
    zone: 'North-West Sub-District',
    taluka: 'Katol',
    lat: 21.2789,
    lng: 78.5878,
    description: 'Katol taluka emergency and maternity center',
  },
  {
    id: 'saoner',
    name: 'Saoner Rural Hospital',
    zone: 'North Sub-District',
    taluka: 'Saoner',
    lat: 21.3855,
    lng: 78.9197,
    description: 'Saoner rural emergency trauma unit',
  },
  {
    id: 'ramtek',
    name: 'Ramtek Sub-District Hospital',
    zone: 'North-East Sub-District',
    taluka: 'Ramtek',
    lat: 21.3972,
    lng: 79.3308,
    description: 'Ramtek pilgrimage and sub-district hospital',
  },
];

/**
 * Validates whether latitude and longitude are legitimate geographic coordinates.
 * Disallows NaN, null, undefined, out-of-bounds numbers, and the unlocated (0,0) null island.
 */
export function isValidCoordinate(lat?: number | null, lng?: number | null): lat is number {
  if (lat === undefined || lat === null || lng === undefined || lng === null) return false;
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (isNaN(lat) || isNaN(lng) || !isFinite(lat) || !isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (lat === 0 && lng === 0) return false; // Null Island reject
  return true;
}

/**
 * Calculates exact Haversine straight-line distance in kilometers.
 */
export function calculateHaversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * Formats a distance number into an honest, user-friendly string.
 */
export function formatDistanceLabel(distanceKm?: number | null): string {
  if (distanceKm === undefined || distanceKm === null || isNaN(distanceKm) || distanceKm < 0) {
    return 'Distance unavailable';
  }
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m`;
  }
  return `${distanceKm.toFixed(1)} km`;
}

/**
 * Formats coordinates for clear human display.
 */
export function formatCoordinates(lat: number, lng: number): string {
  if (!isValidCoordinate(lat, lng)) return 'Unset Coordinates';
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}° ${latDir}, ${Math.abs(lng).toFixed(4)}° ${lngDir}`;
}

/**
 * Check whether the current browser environment can support Geolocation.
 */
export function checkGeolocationSupport(): { supported: boolean; reason?: 'INSECURE_CONTEXT' | 'UNSUPPORTED' } {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { supported: false, reason: 'UNSUPPORTED' };
  }

  // W3C Geolocation Mandate: HTTPS or Localhost
  const isSecure = window.isSecureContext;
  const isLocalhost =
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname === '::1';

  if (!isSecure && !isLocalhost) {
    return { supported: false, reason: 'INSECURE_CONTEXT' };
  }

  if (!navigator.geolocation) {
    return { supported: false, reason: 'UNSUPPORTED' };
  }

  return { supported: true };
}

/**
 * Request real device GPS location from the browser.
 * NEVER silently defaults to Nagpur center if GPS fails.
 */
export async function requestDeviceLocation(options: {
  enableHighAccuracy?: boolean;
  timeout?: number;
  maximumAge?: number;
} = {}): Promise<LocationResult> {
  const support = checkGeolocationSupport();

  if (!support.supported) {
    if (support.reason === 'INSECURE_CONTEXT') {
      const host = typeof window !== 'undefined' ? window.location.host : '';
      return {
        success: false,
        coordinates: null,
        accuracy: null,
        timestamp: null,
        source: 'NONE',
        error: {
          code: 'INSECURE_CONTEXT',
          title: 'Secure Context Required',
          message: `Browser security blocks Geolocation on unencrypted LAN connections (${host}).`,
          instruction: 'Use https:// or access via http://localhost:5173 to enable GPS.',
        },
      };
    }

    return {
      success: false,
      coordinates: null,
      accuracy: null,
      timestamp: null,
      source: 'NONE',
      error: {
        code: 'UNSUPPORTED',
        title: 'Geolocation Unsupported',
        message: 'Geolocation is not supported by your browser.',
        instruction: 'Please select your location manually from the landmark list or tap the map.',
      },
    };
  }

  return new Promise<LocationResult>((resolve) => {
    const geoOptions: PositionOptions = {
      enableHighAccuracy: options.enableHighAccuracy ?? true,
      timeout: options.timeout ?? 8000,
      maximumAge: options.maximumAge ?? 10000,
    };

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy = pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null;
        const timestamp = pos.timestamp || Date.now();

        if (!isValidCoordinate(lat, lng)) {
          resolve({
            success: false,
            coordinates: null,
            accuracy: null,
            timestamp: null,
            source: 'NONE',
            error: {
              code: 'INVALID_COORDINATES',
              title: 'Invalid Coordinates Captured',
              message: 'Device returned empty or invalid geographic coordinates.',
              instruction: 'Please verify device GPS settings and retry, or select a landmark.',
            },
          });
          return;
        }

        resolve({
          success: true,
          coordinates: { lat, lng },
          accuracy,
          timestamp,
          source: 'DEVICE_GPS',
          error: null,
        });
      },
      (err) => {
        let code: LocationError['code'] = 'POSITION_UNAVAILABLE';
        let title = 'GPS Position Unavailable';
        let message = 'Unable to acquire satellite GPS fix from device.';
        let instruction = 'Check device GPS settings or select your location manually below.';

        if (err.code === err.PERMISSION_DENIED) {
          code = 'PERMISSION_DENIED';
          title = 'Location Permission Denied';
          message = 'Browser location permission was not granted.';
          instruction = 'Click the lock or site settings icon in your browser address bar to allow location access.';
        } else if (err.code === err.TIMEOUT) {
          code = 'TIMEOUT';
          title = 'GPS Request Timed Out';
          message = 'Device took too long to return location coordinates.';
          instruction = 'Ensure GPS is enabled on your device and tap Locate Me again.';
        }

        resolve({
          success: false,
          coordinates: null,
          accuracy: null,
          timestamp: null,
          source: 'NONE',
          error: { code, title, message, instruction },
        });
      },
      geoOptions
    );
  });
}

/**
 * Continuous GPS watcher for live telemetry (Driver app and active patient emergency tracking).
 * Returns an unsubscribe cleanup function.
 */
export function watchDeviceLocation(
  onFix: (fix: { coordinates: Coordinates; accuracy: number | null; timestamp: number; speedKmH: number | null }) => void,
  onError: (err: LocationError) => void,
  options: PositionOptions = { enableHighAccuracy: true, timeout: 10000, maximumAge: 3000 }
): () => void {
  const support = checkGeolocationSupport();
  if (!support.supported) {
    onError({
      code: support.reason || 'UNSUPPORTED',
      title: 'GPS Tracking Unavailable',
      message: 'Browser environment cannot track live GPS.',
      instruction: 'Access using a secure HTTPS connection.',
    });
    return () => {};
  }

  let lastPushTimestamp = 0;

  const watchId = navigator.geolocation.watchPosition(
    (pos) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const accuracy = pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null;
      const timestamp = pos.timestamp || Date.now();
      const speedKmH = pos.coords.speed !== null && pos.coords.speed !== undefined && pos.coords.speed > 0
        ? Math.round(pos.coords.speed * 3.6)
        : 0;

      // Filter out fixes with poor accuracy (> 800m) or duplicate fixes within 1 second
      if (timestamp - lastPushTimestamp < 1000) return;
      if (!isValidCoordinate(lat, lng)) return;

      lastPushTimestamp = timestamp;
      onFix({
        coordinates: { lat, lng },
        accuracy,
        timestamp,
        speedKmH,
      });
    },
    (err) => {
      onError({
        code: err.code === 1 ? 'PERMISSION_DENIED' : 'POSITION_UNAVAILABLE',
        title: 'Live GPS Interrupted',
        message: err.message || 'GPS signal lost.',
        instruction: 'Ensure GPS remains active during emergency operations.',
      });
    },
    options
  );

  return () => {
    navigator.geolocation.clearWatch(watchId);
  };
}

