import { createHash, randomBytes } from 'node:crypto';
import { QR_TOKEN_TTL_SECONDS } from './geofence';

/**
 * Generates a 256-bit cryptographically random URL-safe token.
 */
export function generateRawQrToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Computes the SHA-256 hex digest of a raw QR token for safe DB storage.
 */
export function hashQrToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

/**
 * Returns the expiration timestamp (5 minutes from `fromDate`).
 */
export function getQrTokenExpiry(fromDate: Date = new Date()): Date {
  return new Date(fromDate.getTime() + QR_TOKEN_TTL_SECONDS * 1000);
}

/**
 * Builds the full mobile verification URL encoded inside the attendance QR code.
 */
export function buildQrVerificationUrl(
  origin: string,
  rawToken: string
): string {
  const normalizedOrigin = origin.replace(/\/$/, '');
  return `${normalizedOrigin}/attendance/verify?token=${encodeURIComponent(
    rawToken
  )}`;
}
