'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  MapPinOff,
  QrCode,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';

type QrActionType = 'check_in' | 'check_out';

type VerifyViewState =
  | { kind: 'missing_token' }
  | { kind: 'preflight_loading' }
  | {
      kind: 'ready';
      actionType: QrActionType;
      expiresAt?: string;
      secureContextOk: boolean;
      geolocationSupported: boolean;
    }
  | {
      kind: 'locating';
      actionType: QrActionType;
      expiresAt?: string;
    }
  | {
      kind: 'submitting';
      actionType: QrActionType;
      expiresAt?: string;
    }
  | {
      kind: 'gps_error';
      actionType: QrActionType;
      expiresAt?: string;
      title: string;
      message: string;
    }
  | {
      kind: 'success';
      actionType: QrActionType;
      attendanceStatus: string;
      attendanceDate: string;
      markedAt: string | null;
      distanceMeters: number;
      maxRadiusMeters: number;
      message: string;
    }
  | {
      kind: 'out_of_range';
      actionType: QrActionType;
      expiresAt?: string;
      distanceMeters: number;
      maxRadiusMeters: number;
      message: string;
    }
  | {
      kind: 'terminal_error';
      code: string;
      title: string;
      message: string;
    };

interface PreflightResponse {
  valid?: boolean;
  code?: string;
  actionType?: QrActionType;
  expiresAt?: string;
  message?: string;
}

interface VerifyPostResponse {
  marked?: boolean;
  code?: string;
  actionType?: QrActionType;
  attendanceStatus?: string;
  attendanceDate?: string;
  markedAt?: string | null;
  distanceMeters?: number;
  maxRadiusMeters?: number;
  message?: string;
}

function getActionLabel(actionType?: QrActionType): string {
  return actionType === 'check_out' ? 'Check-Out' : 'Check-In';
}

function getTerminalErrorTitle(code?: string): string {
  switch (code) {
    case 'TOKEN_EXPIRED':
      return 'QR Code Expired';
    case 'TOKEN_REVOKED':
      return 'QR Code Replaced';
    case 'TOKEN_ALREADY_USED':
      return 'QR Code Already Used';
    case 'ACCOUNT_INACTIVE':
      return 'Account Inactive';
    case 'ACTION_NOT_ELIGIBLE':
      return 'Action Not Eligible';
    default:
      return 'Invalid QR Code';
  }
}

function formatIsoTimeLocal(iso?: string): string | null {
  if (!iso) return null;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function QrVerifyClient({ token }: { token: string }) {
  const [state, setState] = useState<VerifyViewState>(() =>
    token ? { kind: 'preflight_loading' } : { kind: 'missing_token' }
  );

  useEffect(() => {
    if (!token) {
      setState({ kind: 'missing_token' });
      return;
    }

    let cancelled = false;
    setState({ kind: 'preflight_loading' });

    (async () => {
      try {
        const res = await fetch(
          `/api/attendance/qr/verify?token=${encodeURIComponent(token)}`,
          { cache: 'no-store' }
        );
        const data = (await res.json().catch(() => null)) as PreflightResponse | null;
        if (cancelled) return;

        if (res.ok && data?.valid && data.actionType) {
          const secureContextOk =
            typeof window !== 'undefined' ? window.isSecureContext : true;
          const geolocationSupported =
            typeof navigator !== 'undefined' && 'geolocation' in navigator;

          setState({
            kind: 'ready',
            actionType: data.actionType,
            expiresAt: data.expiresAt,
            secureContextOk,
            geolocationSupported,
          });
          return;
        }

        const code = data?.code ?? 'INVALID_TOKEN';
        setState({
          kind: 'terminal_error',
          code,
          title: getTerminalErrorTitle(code),
          message:
            data?.message ??
            'This QR code is invalid or expired. Please scan the latest QR code on your office PC.',
        });
      } catch {
        if (cancelled) return;
        setState({
          kind: 'terminal_error',
          code: 'NETWORK_ERROR',
          title: 'Connection Error',
          message:
            'Unable to reach the attendance server. Please check your mobile connection and scan the QR code again.',
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [token]);

  const submitCoordinates = useCallback(
    async (
      actionType: QrActionType,
      expiresAt: string | undefined,
      latitude: number,
      longitude: number,
      accuracyMeters?: number
    ) => {
      setState({ kind: 'submitting', actionType, expiresAt });

      try {
        const res = await fetch('/api/attendance/qr/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({
            token,
            latitude,
            longitude,
            accuracyMeters,
          }),
        });

        const data = (await res.json().catch(() => null)) as VerifyPostResponse | null;

        if (res.ok && data?.marked) {
          setState({
            kind: 'success',
            actionType: data.actionType ?? actionType,
            attendanceStatus: data.attendanceStatus ?? 'Recorded',
            attendanceDate: data.attendanceDate ?? '',
            markedAt: data.markedAt ?? null,
            distanceMeters: data.distanceMeters ?? 0,
            maxRadiusMeters: data.maxRadiusMeters ?? 50,
            message:
              data.message ??
              `${getActionLabel(data.actionType ?? actionType)} verified and recorded.`,
          });
          return;
        }

        if (data?.code === 'OUT_OF_RANGE') {
          setState({
            kind: 'out_of_range',
            actionType: data.actionType ?? actionType,
            expiresAt,
            distanceMeters: data.distanceMeters ?? 0,
            maxRadiusMeters: data.maxRadiusMeters ?? 50,
            message:
              data.message ??
              'Attendance rejected. You must be within 50 meters of the office.',
          });
          return;
        }

        const code = data?.code ?? 'VERIFICATION_FAILED';
        setState({
          kind: 'terminal_error',
          code,
          title: getTerminalErrorTitle(code),
          message:
            data?.message ??
            'Could not verify attendance with this QR code. Please scan the latest QR code on your PC.',
        });
      } catch {
        setState({
          kind: 'gps_error',
          actionType,
          expiresAt,
          title: 'Network Error',
          message:
            'Could not reach the server while submitting your location. Please tap Retry.',
        });
      }
    },
    [token]
  );

  const requestLocationAndVerify = useCallback(
    (actionType: QrActionType, expiresAt?: string) => {
      if (typeof window !== 'undefined' && !window.isSecureContext) {
        setState({
          kind: 'ready',
          actionType,
          expiresAt,
          secureContextOk: false,
          geolocationSupported:
            typeof navigator !== 'undefined' && 'geolocation' in navigator,
        });
        return;
      }

      if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        setState({
          kind: 'ready',
          actionType,
          expiresAt,
          secureContextOk: true,
          geolocationSupported: false,
        });
        return;
      }

      setState({ kind: 'locating', actionType, expiresAt });

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          void submitCoordinates(
            actionType,
            expiresAt,
            pos.coords.latitude,
            pos.coords.longitude,
            Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : undefined
          );
        },
        (geoErr) => {
          if (geoErr.code === 1) {
            setState({
              kind: 'gps_error',
              actionType,
              expiresAt,
              title: 'Location Permission Denied',
              message:
                'Location access is required to verify you are at the office. Please allow location permission in your browser settings and tap Retry.',
            });
          } else if (geoErr.code === 3) {
            setState({
              kind: 'gps_error',
              actionType,
              expiresAt,
              title: 'Location Timed Out',
              message:
                'Unable to lock onto your GPS location in time. Turn on high-accuracy GPS / Location Services and tap Retry.',
            });
          } else {
            setState({
              kind: 'gps_error',
              actionType,
              expiresAt,
              title: 'Location Unavailable',
              message:
                'Your device could not determine its GPS coordinates. Please enable Location Services on your phone and tap Retry.',
            });
          }
        },
        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 0,
        }
      );
    },
    [submitCoordinates]
  );

  return (
    <main className="min-h-screen w-full bg-[#F7F8FA] dark:bg-[#000000] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white dark:bg-[#0D0D0D] border border-black/10 dark:border-white/15 rounded-2xl shadow-sm p-6 sm:p-8">
        {/* Minimal Brand Header */}
        <div className="flex items-center justify-between border-b border-black/10 dark:border-white/10 pb-4 mb-6">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#0023BC] text-white flex items-center justify-center font-bold text-sm tracking-tight">
              ID
            </div>
            <div>
              <p className="text-sm font-semibold tracking-tight text-black dark:text-white">
                Identity Attendance
              </p>
              <p className="text-[11px] text-black/55 dark:text-white/55">
                Office Geofence Check
              </p>
            </div>
          </div>
          <QrCode className="w-5 h-5 text-[#0023BC] dark:text-[#B8F00F]" />
        </div>

        {/* 1. Missing Token */}
        {state.kind === 'missing_token' && (
          <div className="text-center space-y-4 py-2">
            <div className="mx-auto w-14 h-14 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-semibold text-black dark:text-white">
                Invalid QR Code
              </h1>
              <p className="text-sm text-black/65 dark:text-white/65 leading-relaxed">
                No verification token was found in this link. Please scan the QR
                code displayed on your office PC.
              </p>
            </div>
          </div>
        )}

        {/* 2. Pre-Flight Loading */}
        {state.kind === 'preflight_loading' && (
          <div className="text-center space-y-4 py-6">
            <Loader2 className="w-10 h-10 mx-auto text-[#0023BC] dark:text-[#B8F00F] animate-spin" />
            <div className="space-y-1">
              <h1 className="text-base font-semibold text-black dark:text-white">
                Checking QR Code...
              </h1>
              <p className="text-xs text-black/60 dark:text-white/60">
                Validating attendance link before requesting location.
              </p>
            </div>
          </div>
        )}

        {/* 3. Ready for GPS Permission */}
        {state.kind === 'ready' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between bg-[#F7F8FA] dark:bg-white/5 border border-black/10 dark:border-white/10 rounded-xl px-4 py-3">
              <span className="text-xs font-medium uppercase tracking-wider text-black/60 dark:text-white/60">
                Verification Type
              </span>
              <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-[#0023BC]/10 text-[#0023BC] dark:bg-[#B8F00F]/15 dark:text-[#B8F00F]">
                {getActionLabel(state.actionType)}
              </span>
            </div>

            {!state.secureContextOk ? (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-2">
                <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 font-semibold text-sm">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>HTTPS Required for Mobile GPS</span>
                </div>
                <p className="text-xs text-black/75 dark:text-white/75 leading-relaxed">
                  Mobile browsers block GPS location on insecure HTTP links.
                  Please open this app over HTTPS so your phone can verify your
                  50-meter office location.
                </p>
              </div>
            ) : !state.geolocationSupported ? (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 space-y-2">
                <div className="flex items-center gap-2 text-red-700 dark:text-red-300 font-semibold text-sm">
                  <MapPinOff className="w-4 h-4 shrink-0" />
                  <span>Geolocation Not Supported</span>
                </div>
                <p className="text-xs text-black/75 dark:text-white/75 leading-relaxed">
                  This browser does not support GPS location access. Please open
                  the QR link in Chrome or Safari on your mobile phone.
                </p>
              </div>
            ) : (
              <>
                <div className="text-center space-y-2 pt-1">
                  <div className="mx-auto w-14 h-14 rounded-full bg-[#0023BC]/10 dark:bg-[#B8F00F]/15 text-[#0023BC] dark:text-[#B8F00F] flex items-center justify-center">
                    <MapPin className="w-7 h-7" />
                  </div>
                  <h1 className="text-lg font-semibold text-black dark:text-white">
                    Confirm Office Location
                  </h1>
                  <p className="text-sm text-black/65 dark:text-white/65 leading-relaxed">
                    To complete your{' '}
                    <span className="font-medium text-black dark:text-white">
                      {getActionLabel(state.actionType)}
                    </span>
                    , verify that you are physically within 50 meters of the
                    office.
                  </p>
                </div>

                {state.expiresAt && (
                  <div className="flex items-center justify-center gap-1.5 text-xs text-black/55 dark:text-white/55">
                    <Clock className="w-3.5 h-3.5" />
                    <span>
                      QR valid until {formatIsoTimeLocal(state.expiresAt)}
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() =>
                    requestLocationAndVerify(state.actionType, state.expiresAt)
                  }
                  className="w-full py-3.5 px-4 rounded-xl bg-[#0023BC] hover:bg-[#001B94] dark:bg-[#B8F00F] dark:hover:bg-[#a6da0c] text-white dark:text-black font-semibold text-sm transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  <MapPin className="w-4 h-4" />
                  <span>Allow Location &amp; Verify Attendance</span>
                </button>
              </>
            )}
          </div>
        )}

        {/* 4. Acquiring GPS */}
        {state.kind === 'locating' && (
          <div className="text-center space-y-4 py-6">
            <Loader2 className="w-10 h-10 mx-auto text-[#0023BC] dark:text-[#B8F00F] animate-spin" />
            <div className="space-y-1">
              <h1 className="text-base font-semibold text-black dark:text-white">
                Getting Your GPS Location...
              </h1>
              <p className="text-xs text-black/60 dark:text-white/60">
                Please tap &ldquo;Allow&rdquo; if your phone prompts for
                location access.
              </p>
            </div>
          </div>
        )}

        {/* 5. Submitting to Server */}
        {state.kind === 'submitting' && (
          <div className="text-center space-y-4 py-6">
            <Loader2 className="w-10 h-10 mx-auto text-[#0023BC] dark:text-[#B8F00F] animate-spin" />
            <div className="space-y-1">
              <h1 className="text-base font-semibold text-black dark:text-white">
                Verifying your office location...
              </h1>
              <p className="text-xs text-black/60 dark:text-white/60">
                Checking 50-meter office geofence and recording{' '}
                {getActionLabel(state.actionType)}.
              </p>
            </div>
          </div>
        )}

        {/* 6. GPS Error with Retry */}
        {state.kind === 'gps_error' && (
          <div className="text-center space-y-5 py-2">
            <div className="mx-auto w-14 h-14 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <MapPinOff className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-semibold text-black dark:text-white">
                {state.title}
              </h1>
              <p className="text-sm text-black/65 dark:text-white/65 leading-relaxed">
                {state.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                requestLocationAndVerify(state.actionType, state.expiresAt)
              }
              className="w-full py-3 px-4 rounded-xl bg-[#0023BC] hover:bg-[#001B94] dark:bg-[#B8F00F] dark:hover:bg-[#a6da0c] text-white dark:text-black font-semibold text-sm transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* 7. Success (Minimal Confirmation Only) */}
        {state.kind === 'success' && (
          <div className="text-center space-y-5 py-2">
            <div className="mx-auto w-16 h-16 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div className="space-y-1">
              <h1 className="text-xl font-semibold text-black dark:text-white">
                Attendance Marked
              </h1>
              <p className="text-sm text-emerald-700 dark:text-emerald-400 font-medium">
                {getActionLabel(state.actionType)} Confirmed
              </p>
            </div>

            <div className="bg-[#F7F8FA] dark:bg-white/5 border border-black/10 dark:border-white/10 rounded-xl divide-y divide-black/10 dark:divide-white/10 text-sm text-left">
              <div className="flex items-center justify-between px-4 py-2.5">
                <span className="text-black/60 dark:text-white/60">Status</span>
                <span className="font-semibold text-black dark:text-white">
                  {state.actionType === 'check_out'
                    ? 'Checked Out'
                    : state.attendanceStatus}
                </span>
              </div>
              {state.attendanceDate && (
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-black/60 dark:text-white/60">Date</span>
                  <span className="font-mono text-xs font-medium text-black dark:text-white">
                    {state.attendanceDate}
                  </span>
                </div>
              )}
              {state.markedAt && (
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-black/60 dark:text-white/60">Time</span>
                  <span className="font-mono text-xs font-medium text-black dark:text-white">
                    {state.markedAt}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between px-4 py-2.5">
                <span className="text-black/60 dark:text-white/60">
                  Location
                </span>
                <span className="font-mono text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {state.distanceMeters}m / {state.maxRadiusMeters}m
                </span>
              </div>
            </div>

            <p className="text-xs font-medium text-black/55 dark:text-white/55">
              You can close this tab now.
            </p>
          </div>
        )}

        {/* 8. Rejected: Out of Range (with Try Again) */}
        {state.kind === 'out_of_range' && (
          <div className="text-center space-y-5 py-2">
            <div className="mx-auto w-14 h-14 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center">
              <MapPinOff className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-semibold text-black dark:text-white">
                Attendance Rejected
              </h1>
              <p className="text-sm text-black/70 dark:text-white/70 leading-relaxed">
                You are outside the {state.maxRadiusMeters}-meter office radius.
              </p>
              <p className="font-mono text-xs text-red-600 dark:text-red-400 pt-1">
                Measured distance: {state.distanceMeters}m (limit:{' '}
                {state.maxRadiusMeters}m)
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                requestLocationAndVerify(state.actionType, state.expiresAt)
              }
              className="w-full py-3 px-4 rounded-xl bg-black hover:bg-black/85 dark:bg-white dark:hover:bg-white/90 text-white dark:text-black font-semibold text-sm transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Try Again</span>
            </button>
          </div>
        )}

        {/* 9. Terminal Error (Expired / Revoked / Already Used / Inactive) */}
        {state.kind === 'terminal_error' && (
          <div className="text-center space-y-4 py-2">
            <div className="mx-auto w-14 h-14 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-semibold text-black dark:text-white">
                {state.title}
              </h1>
              <p className="text-sm text-black/65 dark:text-white/65 leading-relaxed">
                {state.message}
              </p>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
