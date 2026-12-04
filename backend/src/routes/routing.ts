import { Router, Request, Response } from 'express';
import { getDirections, isValidCoordinate, calculateHaversineDistanceKm } from '../services/routingService';

const router = Router();

/**
 * GET /api/v1/routing/directions
 * Query Parameters:
 *   startLat: number (required)
 *   startLng: number (required)
 *   endLat: number (required)
 *   endLng: number (required)
 *   profile?: 'driving' | 'walking' | 'cycling'
 */
router.get('/directions', async (req: Request, res: Response) => {
  const { startLat, startLng, endLat, endLng, profile } = req.query;

  if (startLat === undefined || startLng === undefined || endLat === undefined || endLng === undefined) {
    return res.status(400).json({
      status: 'fail',
      code: 'MISSING_COORDINATES',
      message: 'Both start (startLat, startLng) and end (endLat, endLng) coordinates are required.',
    });
  }

  const sLat = parseFloat(String(startLat));
  const sLng = parseFloat(String(startLng));
  const eLat = parseFloat(String(endLat));
  const eLng = parseFloat(String(endLng));

  if (!isValidCoordinate(sLat, sLng) || !isValidCoordinate(eLat, eLng)) {
    return res.status(400).json({
      status: 'fail',
      code: 'INVALID_COORDINATES',
      message: 'Latitude must be between -90 and 90, longitude between -180 and 180, and not unlocated (0,0).',
    });
  }

  try {
    const route = await getDirections(sLat, sLng, eLat, eLng, {
      profile: (profile as any) || 'driving',
    });

    return res.json({
      status: 'success',
      data: route,
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'error',
      message: err.message || 'Routing failed',
    });
  }
});

/**
 * POST /api/v1/routing/distance-matrix
 * Calculates distances between a single origin and multiple destinations (or origins to destinations).
 */
router.post('/distance-matrix', async (req: Request, res: Response) => {
  const { origin, destinations } = req.body;

  if (!origin || !isValidCoordinate(origin.lat, origin.lng)) {
    return res.status(400).json({
      status: 'fail',
      code: 'INVALID_ORIGIN',
      message: 'Valid origin coordinates (lat, lng) are required.',
    });
  }

  if (!Array.isArray(destinations) || destinations.length === 0) {
    return res.status(400).json({
      status: 'fail',
      code: 'INVALID_DESTINATIONS',
      message: 'Destinations must be a non-empty array of items with { id, lat, lng }.',
    });
  }

  const results = destinations.map((dest: any) => {
    if (!isValidCoordinate(dest.lat, dest.lng)) {
      return {
        id: dest.id || null,
        valid: false,
        distanceKm: null,
        error: 'INVALID_COORDINATES',
      };
    }

    const dist = calculateHaversineDistanceKm(origin.lat, origin.lng, dest.lat, dest.lng);
    return {
      id: dest.id || null,
      valid: true,
      distanceKm: dist,
      distanceLabel: dist < 1 ? `${Math.round(dist * 1000)} m` : `${dist.toFixed(1)} km`,
    };
  });

  return res.json({
    status: 'success',
    origin,
    results,
  });
});

/**
 * GET /api/v1/routing/health
 * Health check endpoint for routing subsystem
 */
router.get('/health', (_req: Request, res: Response) => {
  return res.json({
    status: 'ok',
    service: 'LifeLink Unified Routing Engine',
    provider: 'OpenStreetMap OSRM with Haversine Fallback',
    timestamp: new Date().toISOString(),
  });
});

export default router;

