/**
 * Replaceable Unified Routing Adapter for LifeLink
 * Supports OpenStreetMap OSRM Public Engine, Backend Proxy Fallback, Mapbox Directions v5,
 * and zero-cost Haversine straight-line distance fallback.
 * Strictly adheres to rule: Never manufacture road routes or fake ETAs.
 */

import { isValidCoordinate, calculateHaversineDistanceKm } from '../services/locationService';

export interface RouteResult {
  coordinates: [number, number][]; // [lat, lng][]
  distanceKm: string;
  durationMins: number | null; // null if road routing is unavailable
  provider: string;
  isRoadRouting: boolean;
  isStraightLine: boolean;
  nextInstruction?: string;
  summary?: string;
  disclaimer?: string;
}

export { calculateHaversineDistanceKm };

export async function fetchDirections(
  start: [number, number],
  end: [number, number],
  mapboxToken?: string,
  profile: string = 'mapbox/driving'
): Promise<RouteResult> {
  const [startLat, startLng] = start;
  const [endLat, endLng] = end;

  // 1. Strict Coordinate Validation
  if (!isValidCoordinate(startLat, startLng) || !isValidCoordinate(endLat, endLng)) {
    throw new Error('INVALID_COORDINATES: Start and end coordinates must be valid numbers between -90..90 and -180..180 and not (0,0).');
  }

  const coordinates = `${startLng},${startLat};${endLng},${endLat}`;

  // 2. Try Mapbox Directions API if token is provided
  if (mapboxToken && mapboxToken.trim().length > 0) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const mapboxUrl = `https://api.mapbox.com/directions/v5/${profile}/${coordinates}?geometries=geojson&overview=full&steps=true&access_token=${mapboxToken.trim()}`;
      const response = await fetch(mapboxUrl, { signal: controller.signal });
      clearTimeout(timer);

      if (response.ok) {
        const data = await response.json();
        if (data.routes && data.routes.length > 0) {
          const route = data.routes[0];
          const rawCoords = route.geometry.coordinates;
          const latLngs: [number, number][] = rawCoords.map((c: [number, number]) => [c[1], c[0]]);

          const distKm = (route.distance / 1000).toFixed(1);
          const durMins = Math.max(1, Math.round(route.duration / 60));
          const firstStep = route.legs?.[0]?.steps?.[0];

          return {
            coordinates: latLngs,
            distanceKm: distKm,
            durationMins: durMins,
            provider: 'Mapbox Directions v5',
            isRoadRouting: true,
            isStraightLine: false,
            nextInstruction: firstStep?.maneuver?.instruction || undefined,
            summary: route.legs?.[0]?.summary || undefined,
          };
        }
      }
    } catch {
      // Continue to open-source OSRM
    }
  }

  // 3. Try OpenStreetMap OSRM Public Routing Engine with AbortController
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const osrmBase =
      import.meta.env.VITE_OSRM_ROUTING_URL || 'https://router.project-osrm.org/route/v1/driving';
    const osrmUrl = `${osrmBase.replace(/\/$/, '')}/${coordinates}?geometries=geojson&overview=full&steps=true`;
    const response = await fetch(osrmUrl, { signal: controller.signal });
    clearTimeout(timer);

    if (response.ok) {
      const data = await response.json();
      if (data.code === 'Ok' && data.routes && data.routes.length > 0) {
        const route = data.routes[0];
        const rawCoords = route.geometry.coordinates;
        const latLngs: [number, number][] = rawCoords.map((c: [number, number]) => [c[1], c[0]]);

        const distKm = (route.distance / 1000).toFixed(1);
        const durMins = Math.max(1, Math.round(route.duration / 60));

        return {
          coordinates: latLngs,
          distanceKm: distKm,
          durationMins: durMins,
          provider: 'OSRM Road Routing',
          isRoadRouting: true,
          isStraightLine: false,
          summary: route.legs?.[0]?.summary || undefined,
        };
      }
    }
  } catch {
    // Continue to backend proxy
  }

  // 4. Try Backend Routing Proxy Endpoint (in case of client-side ad-blockers / CORS)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const apiBase = import.meta.env.VITE_API_URL || '/api';
    const proxyUrl = `${apiBase}/v1/routing/directions?startLat=${startLat}&startLng=${startLng}&endLat=${endLat}&endLng=${endLng}`;
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('token') : null;
    const response = await fetch(proxyUrl, {
      signal: controller.signal,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    clearTimeout(timer);

    if (response.ok) {
      const json = await response.json();
      if (json.data && json.data.coordinates) {
        return json.data;
      }
    }
  } catch {
    // Continue to straight-line fallback
  }

  // 5. Honest Straight-Line Distance Fallback
  // Never fabricate simulated road curves or fake traffic ETAs when routing services are down.
  const directDistance = calculateHaversineDistanceKm(startLat, startLng, endLat, endLng);

  return {
    coordinates: [
      [startLat, startLng],
      [endLat, endLng],
    ],
    distanceKm: directDistance.toFixed(1),
    durationMins: null, // Explicitly null: cannot know road duration without routing
    provider: 'Straight-Line Distance (Road Routing Offline)',
    isRoadRouting: false,
    isStraightLine: true,
    disclaimer:
      'Road routing is currently unavailable. Displaying direct geographic distance. Actual driving distance and ETA may vary.',
  };
}
