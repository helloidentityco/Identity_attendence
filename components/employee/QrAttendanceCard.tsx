'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarOff,
  CheckCircle2,
  Clock,
  Clock3,
  EyeOff,
  Loader2,
  MapPin,
  QrCode,
  RefreshCw,
  X,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { AttendanceRecord, HalfDayRequest } from '@/types';
import {
  computeHalfDayDefaultEnd,
  computeHoursWorked,
  formatHoursDuration,
  formatOvertimeDuration,
  formatTime12,
} from '@/lib/timeUtils';
import { AttendanceStatusLabel } from '@/components/StatusLabel';

type QrActionType = 'check_in' | 'check_out';

interface GeneratedQrState {
  tokenId: string;
  verificationUrl: string;
  actionType: QrActionType;
  expiresAt: string;
  ttlSeconds: number;
}

interface QrStatusResponse {
  tokenId?: string;
  actionType?: QrActionType;
  status?: 'pending' | 'verified' | 'expired' | 'revoked';
  expiresAt?: string;
  usedAt?: string | null;
  verificationResult?: string | null;
  distanceMeters?: number | null;
}

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function QrAttendanceCard({
  todayRecord,
  hasCheckedIn,
  hasCheckedOut,
  isOnLeaveToday,
  isSundayToday = false,
  isHalfDayToday = false,
  approvedHalfDayToday,
}: {
  todayRecord?: AttendanceRecord;
  hasCheckedIn: boolean;
  hasCheckedOut: boolean;
  isOnLeaveToday: boolean;
  isSundayToday?: boolean;
  isHalfDayToday?: boolean;
  approvedHalfDayToday?: HalfDayRequest;
}) {
  const { activeEmployee, refreshAttendance, isLoadingData } = useApp();

  const [qrData, setQrData] = useState<GeneratedQrState | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState('');
  const [secondsLeft, setSecondsLeft] = useState<number>(300);
  const [isCheckOutQrOpen, setIsCheckOutQrOpen] = useState(false);
  const [verifiedBanner, setVerifiedBanner] = useState<string>('');
  const [justVerifiedAction, setJustVerifiedAction] =
    useState<QrActionType | null>(null);
  const [isDirectVerifying, setIsDirectVerifying] = useState(false);
  const [directVerifyingLabel, setDirectVerifyingLabel] = useState('');
  const [directError, setDirectError] = useState('');

  // Unapproved Half Day modal state
  const [unapprovedModalOpen, setUnapprovedModalOpen] = useState(false);
  const [unapprovedLoadingStatus, setUnapprovedLoadingStatus] = useState(false);
  const [unapprovedUsedCount, setUnapprovedUsedCount] = useState(0);
  const [unapprovedStart, setUnapprovedStart] = useState('09:00');
  const [unapprovedEnd, setUnapprovedEnd] = useState('13:00');
  const [unapprovedReason, setUnapprovedReason] = useState('');
  const [unapprovedError, setUnapprovedError] = useState('');
  const [isSubmittingUnapproved, setIsSubmittingUnapproved] = useState(false);

  const isGeneratingRef = useRef(false);
  const isDirectVerifyingRef = useRef(false);
  const justVerifiedActionRef = useRef<QrActionType | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const generateQr = useCallback(async () => {
    if (isGeneratingRef.current) return;
    isGeneratingRef.current = true;
    setIsGenerating(true);
    setGenerateError('');

    try {
      const res = await fetch('/api/attendance/qr/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        cache: 'no-store',
      });

      const data = (await res.json().catch(() => null)) as
        | (GeneratedQrState & { error?: string; code?: string })
        | null;

      if (!mountedRef.current) return;

      if (!res.ok || !data?.tokenId || !data?.verificationUrl) {
        setQrData(null);
        setGenerateError(
          data?.error ?? 'Unable to generate QR attendance code.'
        );
        if (res.status === 409) {
          void refreshAttendance();
        }
        return;
      }

      const nextExpiresMs = new Date(data.expiresAt).getTime();
      const initialSecs = Number.isFinite(nextExpiresMs)
        ? Math.max(0, Math.ceil((nextExpiresMs - Date.now()) / 1000))
        : data.ttlSeconds || 300;

      setSecondsLeft(initialSecs);
      setQrData({
        tokenId: data.tokenId,
        verificationUrl: data.verificationUrl,
        actionType: data.actionType,
        expiresAt: data.expiresAt,
        ttlSeconds: data.ttlSeconds || 300,
      });
    } catch {
      if (!mountedRef.current) return;
      setQrData(null);
      setGenerateError(
        'Network error while generating QR attendance code. Please try again.'
      );
    } finally {
      isGeneratingRef.current = false;
      if (mountedRef.current) {
        setIsGenerating(false);
      }
    }
  }, [refreshAttendance]);

  // Clear local transient flags once attendance state catches up
  useEffect(() => {
    if (hasCheckedIn && justVerifiedAction === 'check_in') {
      justVerifiedActionRef.current = null;
      setJustVerifiedAction(null);
    }
    if (hasCheckedOut && justVerifiedAction === 'check_out') {
      justVerifiedActionRef.current = null;
      setJustVerifiedAction(null);
    }
  }, [hasCheckedIn, hasCheckedOut, justVerifiedAction]);

  // Auto-generate Check-In QR when employee has not checked in today (including leave days & Sundays)
  useEffect(() => {
    if (isLoadingData) return;

    if (isHalfDayToday || (hasCheckedIn && hasCheckedOut)) {
      setQrData(null);
      setIsCheckOutQrOpen(false);
      return;
    }

    if (!hasCheckedIn && justVerifiedAction !== 'check_in') {
      if (!qrData || qrData.actionType !== 'check_in') {
        void generateQr();
      }
      return;
    }

    if (hasCheckedIn && !hasCheckedOut && !isCheckOutQrOpen) {
      if (qrData?.actionType === 'check_in') {
        setQrData(null);
      }
    }
  }, [
    isLoadingData,
    isHalfDayToday,
    hasCheckedIn,
    hasCheckedOut,
    isCheckOutQrOpen,
    justVerifiedAction,
    qrData,
    generateQr,
  ]);

  // Countdown timer + automatic 5-minute rotation when countdown hits 00:00
  useEffect(() => {
    if (!qrData) return;

    const shouldAutoRotate =
      (!hasCheckedIn && !isOnLeaveToday) ||
      (hasCheckedIn && !hasCheckedOut && isCheckOutQrOpen);

    const updateRemaining = () => {
      const expiresMs = new Date(qrData.expiresAt).getTime();
      const secs = Math.max(0, Math.ceil((expiresMs - Date.now()) / 1000));
      setSecondsLeft(secs);
      if (secs <= 0 && shouldAutoRotate && !isGeneratingRef.current) {
        void generateQr();
      }
    };

    updateRemaining();
    const interval = setInterval(updateRemaining, 1000);
    return () => clearInterval(interval);
  }, [
    qrData,
    hasCheckedIn,
    hasCheckedOut,
    isOnLeaveToday,
    isCheckOutQrOpen,
    generateQr,
  ]);

  // Live status polling (every 3s while QR is visible and tab is visible)
  useEffect(() => {
    if (!qrData) return;

    const activeTokenId = qrData.tokenId;
    const activeActionType = qrData.actionType;
    let isDisposed = false;
    let controller: AbortController | null = null;

    const pollOnce = async () => {
      if (
        isDisposed ||
        document.visibilityState !== 'visible' ||
        isDirectVerifyingRef.current ||
        justVerifiedActionRef.current !== null
      ) {
        return;
      }

      controller?.abort();
      controller = new AbortController();

      try {
        const res = await fetch(
          `/api/attendance/qr/status?tokenId=${encodeURIComponent(activeTokenId)}`,
          {
            cache: 'no-store',
            credentials: 'include',
            signal: controller.signal,
          }
        );

        if (!res.ok || isDisposed) return;
        const data = (await res.json().catch(() => null)) as QrStatusResponse | null;
        if (!data || isDisposed) return;

        if (data.status === 'verified') {
          justVerifiedActionRef.current = activeActionType;
          setQrData(null);
          setIsCheckOutQrOpen(false);
          setJustVerifiedAction(activeActionType);
          setVerifiedBanner(
            activeActionType === 'check_in'
              ? 'Check-In verified from your phone!'
              : 'Check-Out verified from your phone!'
          );
          await refreshAttendance();
          return;
        }

        if (data.status === 'expired' || data.status === 'revoked') {
          if (
            isDirectVerifyingRef.current ||
            justVerifiedActionRef.current !== null
          ) {
            return;
          }
          const panelStillActive =
            (!hasCheckedIn && !isOnLeaveToday) ||
            (hasCheckedIn && !hasCheckedOut && isCheckOutQrOpen);
          if (panelStillActive && !isGeneratingRef.current) {
            void generateQr();
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    };

    const interval = setInterval(() => {
      void pollOnce();
    }, 3000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void pollOnce();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      isDisposed = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      controller?.abort();
    };
  }, [
    qrData,
    hasCheckedIn,
    hasCheckedOut,
    isOnLeaveToday,
    isCheckOutQrOpen,
    generateQr,
    refreshAttendance,
  ]);

  const handleOpenCheckOutQr = () => {
    setVerifiedBanner('');
    setGenerateError('');
    setDirectError('');
    setIsCheckOutQrOpen(true);
    void generateQr();
  };

  const handleHideCheckOutQr = () => {
    setIsCheckOutQrOpen(false);
    setQrData(null);
    setGenerateError('');
    setDirectError('');
  };

  const handleDirectGeofenceAction = useCallback(
    (action: QrActionType) => {
      if (isDirectVerifyingRef.current) return;

      setDirectError('');
      setVerifiedBanner('');

      if (typeof window !== 'undefined' && !window.isSecureContext) {
        setDirectError(
          'Mobile browsers require HTTPS to access GPS location. Please open this app over HTTPS.'
        );
        return;
      }

      if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        setDirectError(
          'Geolocation is not supported by your browser. Please use Chrome or Safari on your phone.'
        );
        return;
      }

      isDirectVerifyingRef.current = true;
      setIsDirectVerifying(true);
      setDirectVerifyingLabel('Getting GPS location...');

      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          if (!mountedRef.current) return;
          setDirectVerifyingLabel('Verifying office location...');

          try {
            const res = await fetch('/api/attendance/geofence', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              cache: 'no-store',
              body: JSON.stringify({
                action,
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
                accuracyMeters: Number.isFinite(pos.coords.accuracy)
                  ? pos.coords.accuracy
                  : undefined,
              }),
            });

            const data = (await res.json().catch(() => null)) as {
              marked?: boolean;
              code?: string;
              distanceMeters?: number;
              maxRadiusMeters?: number;
              message?: string;
            } | null;

            if (!mountedRef.current) return;

            if (!res.ok || !data?.marked) {
              if (data?.code === 'OUT_OF_RANGE') {
                setDirectError(
                  `Attendance rejected — you are ${data.distanceMeters ?? '?'}m from the office (${data.maxRadiusMeters ?? 50}m allowed).`
                );
              } else {
                setDirectError(
                  data?.message ?? 'Unable to verify office location.'
                );
                if (res.status === 409) {
                  void refreshAttendance();
                }
              }
              return;
            }

            justVerifiedActionRef.current = action;
            setQrData(null);
            setIsCheckOutQrOpen(false);
            setJustVerifiedAction(action);
            setVerifiedBanner(
              data.message ??
                `${action === 'check_in' ? 'Check-In' : 'Check-Out'} marked via verified office location (${data.distanceMeters ?? 0}m from office).`
            );
            await refreshAttendance();
          } catch {
            if (!mountedRef.current) return;
            setDirectError(
              'Network error while verifying office location. Please try again.'
            );
          } finally {
            isDirectVerifyingRef.current = false;
            if (mountedRef.current) {
              setIsDirectVerifying(false);
              setDirectVerifyingLabel('');
            }
          }
        },
        (geoErr) => {
          isDirectVerifyingRef.current = false;
          if (!mountedRef.current) return;
          setIsDirectVerifying(false);
          setDirectVerifyingLabel('');

          if (geoErr.code === 1) {
            setDirectError(
              'Location permission denied. Please allow location access in your browser settings and try again.'
            );
          } else if (geoErr.code === 3) {
            setDirectError(
              'Location request timed out. Enable high-accuracy GPS / Location Services and try again.'
            );
          } else {
            setDirectError(
              'Unable to determine your GPS location. Please enable Location Services on your device and try again.'
            );
          }
        },
        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 0,
        }
      );
    },
    [refreshAttendance]
  );

  const renderDirectActionBlock = (action: QrActionType) => {
    const isCheckIn = action === 'check_in';
    const buttonLabel = isCheckIn
      ? 'Check In Directly (Verify Location)'
      : 'Check Out Directly (Verify Location)';
    const helperText = isCheckIn
      ? 'On your phone? Mark check-in directly using GPS location (within 50m of office).'
      : 'On your phone? Mark check-out directly using GPS location (within 50m of office).';

    return (
      <div className="space-y-2.5 pt-1">
        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-neutral-200 dark:border-[#242424]" />
          <span className="shrink-0 mx-3 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
            OR
          </span>
          <div className="flex-grow border-t border-neutral-200 dark:border-[#242424]" />
        </div>

        <button
          type="button"
          onClick={() => handleDirectGeofenceAction(action)}
          disabled={isDirectVerifying}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-[#0023BC] hover:bg-[#001B94] rounded-lg transition-colors cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed"
        >
          {isDirectVerifying ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>{directVerifyingLabel || 'Verifying...'}</span>
            </>
          ) : (
            <>
              <MapPin className="w-4 h-4 shrink-0" />
              <span>{buttonLabel}</span>
            </>
          )}
        </button>

        <p className="text-[11px] text-center text-neutral-500 dark:text-neutral-400 leading-relaxed">
          {helperText}
        </p>

        {directError && (
          <div
            role="alert"
            className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{directError}</span>
          </div>
        )}
      </div>
    );
  };

  const handleOpenUnapprovedModal = async () => {
    const shiftStart = activeEmployee?.schedule.startTime ?? '09:00';
    const shiftEnd = activeEmployee?.schedule.endTime ?? '17:00';
    setUnapprovedStart(shiftStart);
    setUnapprovedEnd(computeHalfDayDefaultEnd(shiftStart, shiftEnd));
    setUnapprovedReason('');
    setUnapprovedError('');
    setUnapprovedUsedCount(0);
    setUnapprovedModalOpen(true);
    setUnapprovedLoadingStatus(true);
    try {
      const res = await fetch('/api/attendance/unapproved-half-day', {
        cache: 'no-store',
        credentials: 'include',
      });
      const data = (await res.json().catch(() => null)) as {
        usedThisMonth?: number;
        eligibleToday?: boolean;
        blockReason?: string;
        error?: string;
      } | null;
      if (!res.ok) {
        setUnapprovedError(
          data?.error ?? 'Unable to check monthly Unapproved Half Day allowance.'
        );
        return;
      }
      if (typeof data?.usedThisMonth === 'number') {
        setUnapprovedUsedCount(data.usedThisMonth);
      }
      if (data?.eligibleToday === false && data.blockReason) {
        setUnapprovedError(data.blockReason);
      }
    } catch {
      setUnapprovedError(
        'Network error while checking Unapproved Half Day allowance.'
      );
    } finally {
      setUnapprovedLoadingStatus(false);
    }
  };

  const handleSubmitUnapprovedHalfDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingUnapproved) return;
    setUnapprovedError('');

    if (!unapprovedStart || !unapprovedEnd) {
      setUnapprovedError('Please specify both From Time and To Time.');
      return;
    }
    if (unapprovedStart === unapprovedEnd) {
      setUnapprovedError('From Time and To Time cannot be the same.');
      return;
    }
    if (!unapprovedReason.trim()) {
      setUnapprovedError('Please enter a reason for taking an Unapproved Half Day.');
      return;
    }

    setIsSubmittingUnapproved(true);
    try {
      const res = await fetch('/api/attendance/unapproved-half-day', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify({
          startTime: unapprovedStart,
          endTime: unapprovedEnd,
          reason: unapprovedReason.trim(),
          acknowledgedPenalty: unapprovedUsedCount >= 1,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        message?: string;
        error?: string;
      } | null;

      if (!res.ok) {
        setUnapprovedError(
          data?.error ?? 'Failed to start Unapproved Half Day.'
        );
        return;
      }

      setQrData(null);
      setIsCheckOutQrOpen(false);
      setUnapprovedModalOpen(false);
      setVerifiedBanner(
        data?.message ?? "You're on Half Day today."
      );
      await refreshAttendance();
    } catch {
      setUnapprovedError(
        'Network error while submitting Unapproved Half Day.'
      );
    } finally {
      setIsSubmittingUnapproved(false);
    }
  };

  const renderUnapprovedHalfDayButton = () => (
    <div className="pt-2 border-t border-neutral-200/70 dark:border-[#222222]">
      <button
        type="button"
        onClick={() => void handleOpenUnapprovedModal()}
        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/70 rounded-lg hover:bg-amber-100/80 dark:hover:bg-amber-950/60 transition-colors cursor-pointer"
      >
        <Clock3 className="w-3.5 h-3.5 shrink-0" />
        <span>Unapproved Half Day</span>
      </button>
    </div>
  );

  const renderUnapprovedHalfDayModal = () => {
    if (!unapprovedModalOpen) return null;
    const isSecond = unapprovedUsedCount === 1;
    const isThirdOrMore = unapprovedUsedCount >= 2;
    const totalDaysCut = ((unapprovedUsedCount + 1) * 0.5)
      .toFixed(1)
      .replace(/\.0$/, '');
    const previewHours =
      unapprovedStart && unapprovedEnd && unapprovedStart !== unapprovedEnd
        ? computeHoursWorked(unapprovedStart, unapprovedEnd)
        : 0;

    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 dark:bg-black/80"
        role="dialog"
        aria-modal="true"
        aria-labelledby="unapproved-halfday-title"
      >
        <div className="w-full max-w-md bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl shadow-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-neutral-200 dark:border-[#222222] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock3 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <h2
                id="unapproved-halfday-title"
                className="text-base font-bold text-[#000000] dark:text-white"
              >
                Unapproved Half Day
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setUnapprovedModalOpen(false)}
              aria-label="Close modal"
              className="p-1.5 text-neutral-400 hover:text-[#000000] dark:hover:text-white rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmitUnapprovedHalfDay} className="p-6 space-y-4">
            {unapprovedLoadingStatus ? (
              <div className="px-3.5 py-2.5 text-xs text-neutral-500 dark:text-neutral-400 bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-[#222222] rounded-lg flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Checking monthly Unapproved Half Day allowance...</span>
              </div>
            ) : unapprovedUsedCount === 0 ? (
              <div className="px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-[#B8F00F] bg-emerald-50 dark:bg-[#B8F00F]/10 border border-emerald-200 dark:border-[#B8F00F]/30 rounded-lg">
                1 of 1 free Unapproved Half Day available this month. Late and
                overtime will not be counted.
              </div>
            ) : (
              <div
                role="alert"
                className="px-3.5 py-3 text-xs font-medium text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <span>
                  {isSecond
                    ? "Warning: You have already used your 1 allowed Unapproved Half Day this month. Today will be marked as Unpaid, and combined with your previous unapproved half day, 1 full day's salary will be deducted."
                    : `Warning: You have already used ${unapprovedUsedCount} Unapproved Half Days this month. Today will be marked as Unpaid, adding another 0.5 day salary deduction (totaling ${totalDaysCut} full days for unapproved half days this month).`}
                </span>
              </div>
            )}

            {unapprovedError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg"
              >
                {unapprovedError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                  From Time
                </label>
                <input
                  type="time"
                  value={unapprovedStart}
                  onChange={(e) => setUnapprovedStart(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] [color-scheme:light] dark:[color-scheme:dark]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                  To Time
                </label>
                <input
                  type="time"
                  value={unapprovedEnd}
                  onChange={(e) => setUnapprovedEnd(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] [color-scheme:light] dark:[color-scheme:dark]"
                />
              </div>
            </div>

            {previewHours > 0 && (
              <div className="flex items-center justify-between px-3 py-2 bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-[#222222] rounded-lg text-xs">
                <span className="text-neutral-500 dark:text-neutral-400">
                  {formatTime12(unapprovedStart)} – {formatTime12(unapprovedEnd)}
                </span>
                <span className="font-mono font-semibold text-[#000000] dark:text-white tabular-nums">
                  {formatHoursDuration(previewHours)}
                </span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                Reason <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                value={unapprovedReason}
                onChange={(e) => setUnapprovedReason(e.target.value)}
                placeholder="Explain why you are taking an unapproved half day..."
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] resize-none"
              />
            </div>

            <div className="pt-4 flex items-center justify-end gap-3 border-t border-neutral-200 dark:border-[#222222]">
              <button
                type="button"
                onClick={() => setUnapprovedModalOpen(false)}
                className="px-4 py-2 text-sm font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmittingUnapproved || unapprovedLoadingStatus}
                className={`px-4 py-2 text-sm font-semibold text-white rounded-lg disabled:opacity-60 ${
                  isSecond || isThirdOrMore
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#0023BC] hover:bg-[#001C99]'
                }`}
              >
                {isSubmittingUnapproved
                  ? 'Saving...'
                  : isSecond || isThirdOrMore
                    ? 'Confirm & Start Unpaid Half Day'
                    : 'Confirm Unapproved Half Day'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  };

  // 0. Active Half Day Today (Approved Half Day Request OR Unapproved Half Day)
  if (isHalfDayToday) {
    const startDisplay =
      todayRecord?.checkInTime ?? approvedHalfDayToday?.startTime ?? null;
    const endDisplay =
      todayRecord?.checkOutTime ?? approvedHalfDayToday?.endTime ?? null;
    const isUnapproved = todayRecord?.isUnapprovedHalfDay === true;
    const isUnpaid =
      todayRecord?.status === 'Unpaid Half Day' ||
      approvedHalfDayToday?.status === 'Approved - Unpaid';
    const classificationLabel = isUnapproved
      ? isUnpaid
        ? 'Unapproved Half Day (Unpaid)'
        : 'Unapproved Half Day (Paid)'
      : isUnpaid
        ? 'Approved Half Day (Unpaid)'
        : 'Approved Half Day (Paid)';
    const detailText =
      todayRecord?.notes ??
      approvedHalfDayToday?.adminNote ??
      approvedHalfDayToday?.reason;

    return (
      <div className="space-y-4">
        {verifiedBanner && (
          <div
            role="status"
            className="px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-[#B8F00F] bg-emerald-50 dark:bg-[#B8F00F]/10 border border-emerald-200 dark:border-[#B8F00F]/30 rounded-lg flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{verifiedBanner}</span>
          </div>
        )}

        <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/25 p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                <Clock3 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#000000] dark:text-white">
                  You&apos;re on Half Day
                </h3>
                <p className="text-xs font-medium text-sky-700 dark:text-sky-300 mt-0.5">
                  {classificationLabel}
                </p>
              </div>
            </div>
            {todayRecord && <AttendanceStatusLabel status={todayRecord.status} />}
          </div>

          {startDisplay && endDisplay && (
            <div className="px-3 py-2 rounded-lg bg-white/80 dark:bg-[#0A0A0A] border border-sky-200/70 dark:border-[#222222] flex items-center justify-between text-xs">
              <span className="text-neutral-500 dark:text-neutral-400">
                Half-Day Window
              </span>
              <span className="font-mono font-semibold text-[#000000] dark:text-white tabular-nums">
                {formatTime12(startDisplay)} – {formatTime12(endDisplay)}
              </span>
            </div>
          )}

          {detailText && (
            <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
              {detailText}
            </p>
          )}

          <p className="text-[11px] text-neutral-500 dark:text-neutral-400 pt-1 border-t border-sky-200/60 dark:border-[#222222]">
            Late arrival and overtime are not counted on a Half Day.
          </p>
        </div>
      </div>
    );
  }

  // 1. Shift Completed (Checked In + Checked Out)
  if (hasCheckedIn && hasCheckedOut) {
    return (
      <div className="space-y-4">
        {verifiedBanner && (
          <div
            role="status"
            className="px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-[#B8F00F] bg-emerald-50 dark:bg-[#B8F00F]/10 border border-emerald-200 dark:border-[#B8F00F]/30 rounded-lg flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{verifiedBanner}</span>
          </div>
        )}

        <div className="rounded-xl border border-emerald-200 dark:border-[#B8F00F]/25 bg-emerald-50/50 dark:bg-[#B8F00F]/5 p-5 space-y-3">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-[#B8F00F] shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-[#000000] dark:text-white">
                Shift Completed
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Both check-in and check-out are verified for today.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-2 border-t border-emerald-200/60 dark:border-white/10 text-xs">
            <div>
              <p className="text-neutral-500 dark:text-neutral-400">Check-In</p>
              <p className="font-mono font-semibold text-[#000000] dark:text-white mt-0.5">
                {formatTime12(todayRecord?.checkInTime ?? null)}
              </p>
            </div>
            <div>
              <p className="text-neutral-500 dark:text-neutral-400">
                Check-Out
              </p>
              <p className="font-mono font-semibold text-[#000000] dark:text-white mt-0.5">
                {formatTime12(todayRecord?.checkOutTime ?? null)}
                {todayRecord?.isNextDayCheckout ? ' (+1d)' : ''}
              </p>
            </div>
            <div>
              <p className="text-neutral-500 dark:text-neutral-400">Duration</p>
              <p className="font-mono font-semibold text-[#000000] dark:text-white mt-0.5">
                {formatHoursDuration(todayRecord?.hoursWorked ?? 0)}
              </p>
            </div>
          </div>

          {((todayRecord?.overtimeMinutes ?? 0) > 0 ||
            ((todayRecord?.lateMinutes ?? 0) > 0 &&
              (todayRecord?.lateOffsetMinutes ?? 0) > 0)) && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-mono">
              {(todayRecord?.lateMinutes ?? 0) > 0 &&
                (todayRecord?.lateOffsetMinutes ?? 0) > 0 && (
                  <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-semibold">
                    {todayRecord?.lateOffsetMinutes}m late covered
                  </span>
                )}
              {(todayRecord?.overtimeMinutes ?? 0) > 0 && (
                <span className="px-2 py-0.5 rounded bg-[#B8F00F]/30 text-[#000000] dark:text-[#B8F00F] font-semibold">
                  {formatOvertimeDuration(todayRecord?.overtimeMinutes ?? 0)}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // 3. Checked-In State (not checked out yet)
  if (hasCheckedIn && !hasCheckedOut && !isCheckOutQrOpen) {
    return (
      <div className="space-y-4">
        {verifiedBanner && (
          <div
            role="status"
            className="px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-[#B8F00F] bg-emerald-50 dark:bg-[#B8F00F]/10 border border-emerald-200 dark:border-[#B8F00F]/30 rounded-lg flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{verifiedBanner}</span>
          </div>
        )}

        <div className="rounded-xl border border-neutral-200 dark:border-[#222222] bg-neutral-50/70 dark:bg-[#111111] p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                Checked In Today
              </p>
              <p className="font-mono text-lg font-bold text-[#000000] dark:text-white mt-0.5">
                {formatTime12(todayRecord?.checkInTime ?? null)}
              </p>
            </div>
            {todayRecord && <AttendanceStatusLabel status={todayRecord.status} />}
          </div>

          <button
            type="button"
            onClick={handleOpenCheckOutQr}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-[#000000] bg-[#B8F00F] rounded-lg hover:bg-[#A7DB0D] transition-colors cursor-pointer"
          >
            <QrCode className="w-4 h-4" />
            <span>Show Check-Out QR</span>
          </button>

          <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
            When you are ready to leave the office, generate a 5-minute
            Check-Out QR code and scan it with your phone within 50m.
          </p>

          {renderDirectActionBlock('check_out')}
          {renderUnapprovedHalfDayButton()}
        </div>
        {renderUnapprovedHalfDayModal()}
      </div>
    );
  }

  // 4. Active QR Display (Check-In auto-display OR on-demand Check-Out QR)
  const isCheckOutMode = hasCheckedIn && !hasCheckedOut && isCheckOutQrOpen;
  const headingText = isCheckOutMode ? 'Scan to Check Out' : 'Scan to Check In';

  return (
    <div className="space-y-4">
      {!hasCheckedIn && isOnLeaveToday && (
        <div
          role="status"
          className="px-3.5 py-2.5 text-xs font-medium text-[#0023BC] dark:text-[#B8F00F] bg-[#0023BC]/5 dark:bg-[#B8F00F]/10 border border-[#0023BC]/20 dark:border-[#B8F00F]/30 rounded-lg flex items-start gap-2"
        >
          <CalendarOff className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            You have an approved leave today. If you are working at the office,
            check in below to count today as a working day.
          </span>
        </div>
      )}

      {!hasCheckedIn && !isOnLeaveToday && isSundayToday && (
        <div
          role="status"
          className="px-3.5 py-2.5 text-xs font-medium text-[#0023BC] dark:text-[#6B8CFF] bg-[#0023BC]/5 dark:bg-[#0023BC]/15 border border-[#0023BC]/20 dark:border-[#0023BC]/40 rounded-lg flex items-start gap-2"
        >
          <Clock className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Sunday Work — Check in &amp; check out below to count today as a
            working day.
          </span>
        </div>
      )}

      {verifiedBanner && (
        <div
          role="status"
          className="px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-[#B8F00F] bg-emerald-50 dark:bg-[#B8F00F]/10 border border-emerald-200 dark:border-[#B8F00F]/30 rounded-lg flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{verifiedBanner}</span>
        </div>
      )}

      <div className="rounded-xl border border-neutral-200 dark:border-[#222222] bg-neutral-50/70 dark:bg-[#111111] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#000000] dark:text-white flex items-center gap-2">
              <QrCode className="w-4 h-4 text-[#0023BC] dark:text-[#B8F00F]" />
              <span>{headingText}</span>
            </h3>
            <p className="text-xs font-medium text-[#0023BC] dark:text-[#B8F00F] flex items-center gap-1 mt-0.5">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>Office Location Required — Within 50m</span>
            </p>
          </div>

          {qrData && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-[#2C2C2C] font-mono text-xs font-semibold text-[#000000] dark:text-white tabular-nums shrink-0">
              <Clock className="w-3.5 h-3.5 text-[#0023BC] dark:text-[#B8F00F]" />
              <span>{formatCountdown(secondsLeft)}</span>
            </div>
          )}
        </div>

        {/* Error state */}
        {generateError && !qrData && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 p-4 space-y-3"
          >
            <div className="flex items-start gap-2 text-xs font-medium text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{generateError}</span>
            </div>
            <button
              type="button"
              onClick={() => void generateQr()}
              disabled={isGenerating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Loading state (initial) */}
        {!qrData && !generateError && (
          <div className="py-10 flex flex-col items-center justify-center gap-2.5 text-center">
            <Loader2 className="w-8 h-8 text-[#0023BC] dark:text-[#B8F00F] animate-spin" />
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Generating 5-minute office QR code...
            </p>
          </div>
        )}

        {/* Active QR Code inside solid white container for dark-mode scan reliability */}
        {qrData && (
          <div className="flex flex-col items-center space-y-3">
            <div className="bg-white p-4 rounded-xl inline-block shadow-sm border border-neutral-200">
              <QRCodeSVG
                value={qrData.verificationUrl}
                size={220}
                level="M"
                includeMargin
              />
            </div>

            <p className="text-xs text-center text-neutral-500 dark:text-neutral-400 leading-relaxed max-w-xs">
              Scan with your phone camera — no phone login needed. Allow
              location access when prompted.
            </p>
          </div>
        )}

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-neutral-200/70 dark:border-[#222222]">
          <button
            type="button"
            onClick={() => void generateQr()}
            disabled={isGenerating}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-neutral-300 dark:border-[#333333] bg-white dark:bg-[#181818] hover:bg-neutral-100 dark:hover:bg-[#222222] text-xs font-semibold text-[#000000] dark:text-white transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isGenerating ? 'animate-spin' : ''}`}
            />
            <span>Generate New QR</span>
          </button>

          {isCheckOutMode && (
            <button
              type="button"
              onClick={handleHideCheckOutQr}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-neutral-300 dark:border-[#333333] bg-white dark:bg-[#181818] hover:bg-neutral-100 dark:hover:bg-[#222222] text-xs font-semibold text-neutral-600 dark:text-neutral-300 transition-colors cursor-pointer"
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span>Hide QR</span>
            </button>
          )}
        </div>

        {renderDirectActionBlock(isCheckOutMode ? 'check_out' : 'check_in')}
        {renderUnapprovedHalfDayButton()}
      </div>
      {renderUnapprovedHalfDayModal()}
    </div>
  );
}
