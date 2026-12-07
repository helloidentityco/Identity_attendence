export const QR_TOKEN_TTL_SECONDS = 300; // 5 minutes

export const DEFAULT_OFFICE_LATITUDE = 24.891361;
export const DEFAULT_OFFICE_LONGITUDE = 67.173472;
export const DEFAULT_OFFICE_RADIUS_METERS = 50;

const EARTH_RADIUS_METERS = 6371000;

export interface OfficeGeofenceConfig {
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

export type CoordinateValidationResult =
  | { valid: true; latitude: number; longitude: number }
  | { valid: false; reason: string };

export interface GeofenceEvaluationResult {
  allowed: boolean;
  distanceMeters: number;
  maxRadiusMeters: number;
  officeLatitude: number;
  officeLongitude: number;
}

function parseFiniteEnvNumber(
  rawValue: string | undefined,
  predicate: (value: number) => boolean,
  fallback: number
): number {
  if (!rawValue || !rawValue.trim()) {
    return fallback;
  }
  const parsed = Number(rawValue.trim());
  if (!Number.isFinite(parsed) || !predicate(parsed)) {
    return fallback;
  }
  return parsed;
}

/**
 * Returns the active office geofence coordinates and radius in meters,
 * reading optional overrides from OFFICE_LATITUDE, OFFICE_LONGITUDE, and
 * OFFICE_RADIUS_METERS with safe fallbacks to defaults.
 */
export function getOfficeGeofenceConfig(): OfficeGeofenceConfig {
  const latitude = parseFiniteEnvNumber(
    process.env.OFFICE_LATITUDE,
    (v) => v >= -90 && v <= 90,
    DEFAULT_OFFICE_LATITUDE
  );
  const longitude = parseFiniteEnvNumber(
    process.env.OFFICE_LONGITUDE,
    (v) => v >= -180 && v <= 180,
    DEFAULT_OFFICE_LONGITUDE
  );
  const radiusMeters = parseFiniteEnvNumber(
    process.env.OFFICE_RADIUS_METERS,
    (v) => v > 0,
    DEFAULT_OFFICE_RADIUS_METERS
  );

  return {
    latitude,
    longitude,
    radiusMeters,
  };
}

/**
 * Validates raw GPS coordinates supplied by a client device.
 */
export function validateCoordinates(
  lat: unknown,
  lng: unknown
): CoordinateValidationResult {
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    return {
      valid: false,
      reason: 'Latitude and longitude must be numeric values.',
    };
  }

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return {
      valid: false,
      reason: 'Latitude and longitude must be finite numbers.',
    };
  }

  if (lat === 0 && lng === 0) {
    return {
      valid: false,
      reason: 'Null Island (0, 0) coordinates are not valid.',
    };
  }

  if (lat < -90 || lat > 90) {
    return {
      valid: false,
      reason: 'Latitude must be between -90 and 90 degrees.',
    };
  }

  if (lng < -180 || lng > 180) {
    return {
      valid: false,
      reason: 'Longitude must be between -180 and 180 degrees.',
    };
  }

  return {
    valid: true,
    latitude: lat,
    longitude: lng,
  };
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Calculates great-circle Haversine distance in meters between two WGS84 points,
 * rounded to 2 decimal places.
 */
export function calculateHaversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const meters = EARTH_RADIUS_METERS * c;

  return Math.round((meters + Number.EPSILON) * 100) / 100;
}

/**
 * Evaluates whether the provided coordinates fall within the configured
 * office geofence radius (inclusive).
 */
export function evaluateOfficeGeofence(
  lat: number,
  lng: number
): GeofenceEvaluationResult {
  const config = getOfficeGeofenceConfig();
  const distanceMeters = calculateHaversineDistanceMeters(
    lat,
    lng,
    config.latitude,
    config.longitude
  );

  return {
    allowed: distanceMeters <= config.radiusMeters,
    distanceMeters,
    maxRadiusMeters: config.radiusMeters,
    officeLatitude: config.latitude,
    officeLongitude: config.longitude,
  };
}
