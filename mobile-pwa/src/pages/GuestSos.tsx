import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Ambulance,
  ArrowLeft,
  CheckCircle2,
  Clock,
  HeartPulse,
  MapPin,
  Navigation,
  PhoneCall,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { getApiBaseUrl } from '../config/apiConfig';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { HeartbeatLoader } from '../components/ui/HeartbeatLoader';

interface GuestRequestState {
  id: string;
  status: string;
  category?: string;
  urgencyLevel?: string;
  requiredAmbulanceType?: string;
  pickupLat: number;
  pickupLng: number;
  pickupAddress?: string | null;
  etaMinutes?: number | null;
  createdAt?: string;
  driver?: { name: string; phone?: string | null } | null;
  ambulance?: {
    vehicleNumber: string;
    ambulanceType: string;
    currentLat: number;
    currentLng: number;
  } | null;
  trip?: {
    status: string;
  } | null;
}

const TERMINAL_STATUSES = new Set(['COMPLETED', 'CANCELLED', 'NO_ELIGIBLE_AMBULANCE']);

export const GuestSos: React.FC = () => {
  const API_URL = getApiBaseUrl();

  const [checkingSession, setCheckingSession] = useState(true);
  const [activeRequest, setActiveRequest] = useState<GuestRequestState | null>(null);

  // Location & consent state
  const [locationConsent, setLocationConsent] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [pickupAddress, setPickupAddress] = useState('');

  // Minimal dispatch details (no medical profile, no account/password)
  const [category, setCategory] = useState<'GENERAL' | 'CARDIAC' | 'TRAUMA' | 'RESPIRATORY'>('GENERAL');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const fetchGuestStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/sos/guest/status`, {
        method: 'GET',
        credentials: 'include',
      });
      if (res.status === 401) {
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (data?.request) {
          setActiveRequest(data.request);
        }
      }
    } catch {
      // Keep current view on transient poll error
    }
  }, [API_URL]);

  useEffect(() => {
    fetchGuestStatus().finally(() => setCheckingSession(false));
  }, [fetchGuestStatus]);

  useEffect(() => {
    if (!activeRequest || TERMINAL_STATUSES.has(activeRequest.status)) {
      return;
    }
    const timer = setInterval(fetchGuestStatus, 3000);
    return () => clearInterval(timer);
  }, [activeRequest, fetchGuestStatus]);

  const handleCaptureLocation = () => {
    setError('');
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by this browser.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy),
        });
        setLocating(false);
      },
      (geoErr) => {
        setLocating(false);
        setError(
          geoErr.code === geoErr.PERMISSION_DENIED
            ? 'Location permission was denied. Please enable location access in browser settings (HTTPS required on mobile).'
            : 'Unable to acquire GPS fix. Please move to an open area and try again.',
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  };

  const handleSubmitSos = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusMessage('');

    if (!locationConsent) {
      setError('Please confirm consent to share your current location before requesting emergency help.');
      return;
    }

    if (!coords) {
      setError('Please capture your current GPS location first.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API_URL}/sos/guest/request`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locationConsent: true,
          pickupLat: coords.lat,
          pickupLng: coords.lng,
          pickupAccuracyMeters: coords.accuracy,
          pickupAddress: pickupAddress.trim() || undefined,
          category,
          contactName: contactName.trim() || undefined,
          contactPhone: contactPhone.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.message || 'Unable to submit emergency request. Dial 112 immediately for life-threatening emergencies.');
        return;
      }

      if (data?.request) {
        setActiveRequest(data.request);
        setStatusMessage(data.message || 'Emergency SOS submitted.');
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? `${err.message} — Unable to reach LifeLink dispatch. For immediate emergencies, dial 112.`
          : 'Network error submitting emergency request. Please dial 112.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelRequest = async () => {
    if (!activeRequest || cancelling) return;
    setCancelling(true);
    setError('');
    try {
      const res = await fetch(`${API_URL}/sos/guest/cancel`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.message || 'Unable to cancel request.');
        return;
      }
      setActiveRequest(data.request || { ...activeRequest, status: 'CANCELLED' });
      setStatusMessage('Emergency request cancelled.');
    } catch {
      setError('Network error while cancelling request.');
    } finally {
      setCancelling(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#0B0F14] flex items-center justify-center">
        <HeartbeatLoader size="large" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#0B0F14] text-slate-900 dark:text-slate-100 p-4 sm:p-8 transition-colors">
      <div className="mx-auto max-w-2xl space-y-5">
        {/* Header */}
        <header className="flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Home</span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-[11px] font-bold text-[#F20D3A] dark:border-rose-900/60 dark:bg-rose-950/50">
              <HeartPulse className="h-3.5 w-3.5" />
              <span>Public Emergency SOS</span>
            </span>
            <ThemeToggle variant="icon-toggle" />
          </div>
        </header>

        {/* 112 Safety Banner */}
        <div className="rounded-2xl border border-amber-300/80 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200 flex items-center justify-between gap-3">
          <span>
            <strong>Life-threatening emergency?</strong> Always dial official National Emergency Number <strong>112</strong> directly.
          </span>
          <a
            href="tel:112"
            className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700"
          >
            <PhoneCall className="h-3 w-3" />
            <span>Call 112</span>
          </a>
        </div>

        {/* Main Card */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-xl dark:border-slate-800 dark:bg-slate-900">
          {error && (
            <div className="mb-5 flex items-start gap-2.5 rounded-2xl border border-rose-300 bg-rose-50 p-3.5 text-xs font-medium text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {statusMessage && (
            <div className="mb-5 flex items-start gap-2.5 rounded-2xl border border-teal-300 bg-teal-50 p-3.5 text-xs font-medium text-teal-900 dark:border-teal-800/70 dark:bg-teal-950/40 dark:text-teal-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
              <span>{statusMessage}</span>
            </div>
          )}

          {!activeRequest ? (
            <form onSubmit={handleSubmitSos} className="space-y-5">
              <div>
                <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">
                  Request Emergency Help
                </h1>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  No account, password, or email verification required. Share your current location to dispatch the nearest available ambulance.
                </p>
              </div>

              {/* Location Consent + GPS Capture */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-800/40">
                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={locationConsent}
                    onChange={(e) => setLocationConsent(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-[#F20D3A] focus:ring-[#F20D3A]"
                  />
                  <span>
                    I consent to sharing my current GPS location with LifeLink dispatch and the assigned ambulance crew.
                  </span>
                </label>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={locating}
                    onClick={handleCaptureLocation}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-white dark:text-slate-900 cursor-pointer"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    <span>{locating ? 'Getting GPS...' : coords ? 'Refresh GPS Location' : 'Share Current Location'}</span>
                  </button>

                  {!coords && (
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setCoords({ lat: 21.1458, lng: 79.0882 });
                        if (!pickupAddress.trim()) {
                          setPickupAddress('Sitabuldi, Nagpur (Manual Pickup)');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                    >
                      <MapPin className="h-3.5 w-3.5 text-[#F20D3A]" />
                      <span>Use Nagpur Central Pickup (If GPS Blocked)</span>
                    </button>
                  )}

                  {coords && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-mono text-teal-700 dark:text-teal-300">
                      <MapPin className="h-3.5 w-3.5" />
                      {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
                      {coords.accuracy ? ` (±${coords.accuracy}m)` : ''}
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Landmark / Floor / Gate Details (Optional)
                  </label>
                  <input
                    type="text"
                    value={pickupAddress}
                    onChange={(e) => setPickupAddress(e.target.value)}
                    placeholder="e.g., Near Gate 2, Sitabuldi Main Road"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Emergency Category */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                  Emergency Type
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['GENERAL', 'CARDIAC', 'TRAUMA', 'RESPIRATORY'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                        category === cat
                          ? 'border-[#F20D3A] bg-[#F20D3A] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional Contact for Driver Callback */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Caller Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Your name"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Callback Phone (Optional)
                  </label>
                  <input
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="+91 9876543210"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Brief Situation Note (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any immediate details for the ambulance crew"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#F20D3A] px-5 py-3.5 text-sm font-black text-white shadow-lg shadow-[#F20D3A]/30 hover:bg-[#D90B34] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <HeartbeatLoader size="small" />
                    <span>Dispatching Emergency Help...</span>
                  </>
                ) : (
                  <>
                    <Ambulance className="h-4 w-4" />
                    <span>Send Emergency SOS</span>
                  </>
                )}
              </button>
            </form>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Guest Request Status
                  </span>
                  <h2 className="text-xl font-black text-slate-900 dark:text-white mt-0.5">
                    {activeRequest.status.replace(/_/g, ' ')}
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-mono font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  <Clock className="h-3.5 w-3.5 text-[#F20D3A]" />
                  <span>{activeRequest.category || 'GENERAL'}</span>
                </span>
              </div>

              {activeRequest.driver && (
                <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 space-y-1.5 dark:border-teal-800/60 dark:bg-teal-950/30">
                  <div className="text-xs font-bold text-teal-900 dark:text-teal-200 flex items-center gap-2">
                    <Ambulance className="h-4 w-4" />
                    <span>Assigned Ambulance &amp; Driver</span>
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {activeRequest.driver.name}
                    {activeRequest.ambulance ? ` • ${activeRequest.ambulance.vehicleNumber}` : ''}
                  </div>
                  {activeRequest.driver.phone && (
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      Driver Contact: {activeRequest.driver.phone}
                    </div>
                  )}
                  {activeRequest.etaMinutes !== null && activeRequest.etaMinutes !== undefined && (
                    <div className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                      Estimated Arrival: ~{activeRequest.etaMinutes} min
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                  <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
                  <span>Private Guest Session</span>
                </div>
                <p>
                  This browser session can view only this emergency request. No patient medical profile was created.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {!TERMINAL_STATUSES.has(activeRequest.status) && (
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={handleCancelRequest}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300 cursor-pointer"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>{cancelling ? 'Cancelling...' : 'Cancel Request'}</span>
                  </button>
                )}
                {TERMINAL_STATUSES.has(activeRequest.status) && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRequest(null);
                      setStatusMessage('');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#F20D3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#D90B34] cursor-pointer"
                  >
                    <span>Start New Emergency Request</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default GuestSos;
