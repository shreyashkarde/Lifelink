/**
 * LifeLink Unified Routing Service
 * Provides road routing via OpenStreetMap OSRM with strict timeout and validation,
 * and transparent, honest straight-line Haversine fallback when road routing is offline.
 *
 * Core Guarantees:
 * 1. Never manufactures synthetic curves or fake traffic ETAs.
 * 2. When road routing fails, returns straight-line geometry and explicitly sets durationMins: null.
 * 3. Rejects invalid coordinates (-90..90, -180..180, NaN, 0,0) with descriptive errors.
 */

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface RouteResult {
  coordinates: [number, number][]; // [lat, lng][]
  distanceKm: string;
  durationMins: number | null; // null if road routing is unavailable
  provider: string;
  isRoadRouting: boolean;
  isStraightLine: boolean;
  summary?: string;
  disclaimer?: string;
  warnings?: string[];
}

/**
 * Validates whether latitude and longitude are legitimate geographic coordinates.
 * Disallows NaN, infinite values, out-of-range coordinates, and the unlocated (0,0) null-island coordinate.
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
 * Calculate exact Haversine straight-line distance in kilometers.
 */
export function calculateHaversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth's mean radius in km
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
 * Request driving directions from OpenStreetMap OSRM routing engine.
 * Falls back to honest Haversine straight-line distance if OSRM is unreachable or times out.
 */
export async function getDirections(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number,
  options: {
    timeoutMs?: number;
    profile?: 'driving' | 'walking' | 'cycling';
    osrmEndpoint?: string;
  } = {}
): Promise<RouteResult> {
  // 1. Strict Coordinate Validation
  if (!isValidCoordinate(startLat, startLng) || !isValidCoordinate(endLat, endLng)) {
    throw new Error('INVALID_COORDINATES: Coordinates must be valid numbers between -90..90 and -180..180 and not (0,0).');
  }

  const timeoutMs = options.timeoutMs || 4000;
  const profile = options.profile || 'driving';
  const osrmBase =
    options.osrmEndpoint ||
    process.env.OSRM_ROUTING_URL ||
    'https://router.project-osrm.org/route/v1';

  const coordinates = `${startLng},${startLat};${endLng},${endLat}`;
  const url = `${osrmBase.replace(/\/$/, '')}/${profile}/${coordinates}?geometries=geojson&overview=full&steps=false`;

  // 2. Attempt OSRM Road Routing with AbortController Timeout
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'LifeLink-Emergency-Routing/1.0 (https://lifelink.nagpur)',
      },
    });

    clearTimeout(timer);

    if (response.ok) {
      const data: any = await response.json();
      if (data.code === 'Ok' && Array.isArray(data.routes) && data.routes.length > 0) {
        const route = data.routes[0];
        const rawCoords: [number, number][] = route.geometry.coordinates;
        // OSRM returns GeoJSON coordinates in [lng, lat] format; convert to [lat, lng] for Leaflet
        const latLngs: [number, number][] = rawCoords.map(([lng, lat]) => [lat, lng]);

        const distKm = (route.distance / 1000).toFixed(2);
        const durMins = Math.max(1, Math.round(route.duration / 60));

        return {
          coordinates: latLngs,
          distanceKm: distKm,
          durationMins: durMins,
          provider: 'OSRM OpenStreetMap Driving Router',
          isRoadRouting: true,
          isStraightLine: false,
          summary: route.legs?.[0]?.summary || undefined,
        };
      }
    }
  } catch (err: any) {
    // Timeout or network error; fall back to honest straight-line
  }

  // 3. Transparent Honest Straight-Line Fallback
  // Never fabricate artificial driving duration when routing engine is offline
  const directDistance = calculateHaversineDistanceKm(startLat, startLng, endLat, endLng);

  return {
    coordinates: [
      [startLat, startLng],
      [endLat, endLng],
    ],
    distanceKm: directDistance.toFixed(2),
    durationMins: null, // Explicitly null: road travel duration cannot be fabricated
    provider: 'Straight-Line Distance (Road Routing Offline)',
    isRoadRouting: false,
    isStraightLine: true,
    disclaimer: 'Road routing service is currently unavailable. Displaying direct geographic distance. Driving duration and road route unavailable.',
  };
}

