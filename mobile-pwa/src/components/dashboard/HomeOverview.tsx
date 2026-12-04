import React, { useEffect, useMemo, useState } from 'react';
import {
  ShieldAlert,
  CalendarCheck,
  Building2,
  Bed,
  ArrowRight,
  Sparkles,
  MessageCircle,
  Mic,
  MapPin,
  Phone,
  Navigation,
  Search,
  AlertTriangle,
  RefreshCw,
  Truck,
  ShieldCheck,
  Loader2,
  LocateFixed,
} from 'lucide-react';
import { LeafletMap } from '../LeafletMap';
import { calculateHaversineDistanceKm } from '../../utils/routingAdapter';
import { isValidCoordinate } from '../../services/locationService';

interface HomeOverviewProps {
  userName: string;
  onNavigateTab: (tab: any) => void;
  onOpenNani: (initialPrompt?: string) => void;
  userLat?: number | null;
  userLng?: number | null;
  gpsAccuracy?: number | null;
  geoPermission?: 'PROMPT' | 'GRANTED' | 'DENIED' | 'UNAVAILABLE';
  locLoading?: boolean;
  locError?: string | null;
  loadingHospitals?: boolean;
  hospitalsError?: string | null;
  onRequestLocation?: () => void;
  onRetryHospitals?: () => void;
  onQuickSearchNavigate?: (type: 'hospital' | 'doctor' | 'ambulance', query: string) => void;
  apiFetch?: (path: string, options?: any) => Promise<any>;
  hospitals?: any[];
  ambulances?: any[];
  ambulanceProviders?: any[];
}

export const HomeOverview: React.FC<HomeOverviewProps> = ({
  userName,
  onNavigateTab,
  onOpenNani,
  userLat,
  userLng,
  gpsAccuracy = null,
  geoPermission = 'PROMPT',
  locLoading = false,
  locError = null,
  loadingHospitals = false,
  hospitalsError = null,
  onRequestLocation,
  onRetryHospitals,
  onQuickSearchNavigate,
  apiFetch,
  hospitals = [],
  ambulances = [],
  ambulanceProviders = [],
}) => {
  const [hospitalCategory, setHospitalCategory] = useState<'ALL' | 'MULTI' | 'GOVT' | 'PRIVATE' | 'EMERGENCY'>('ALL');
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);
  const [homeQuery, setHomeQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ hospitals: any[]; doctors: any[] }>({
    hospitals: [],
    doctors: [],
  });
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);

  // Unified search for hospitals, doctors, and healthcare services
  useEffect(() => {
    const trimmed = homeQuery.trim();
    if (!apiFetch || trimmed.length < 2) {
      setSearchResults({ hospitals: [], doctors: [] });
      setSearchError(null);
      setSearchLoading(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchLoading(true);
      setSearchError(null);
      try {
        const res = await apiFetch(`/directory/search?q=${encodeURIComponent(trimmed)}&limit=6`);
        if (!cancelled) {
          setSearchResults({
            hospitals: Array.isArray(res?.hospitals) ? res.hospitals : [],
            doctors: Array.isArray(res?.doctors) ? res.doctors : [],
          });
          setShowSearchDropdown(true);
        }
      } catch (err: any) {
        if (!cancelled) {
          setSearchError(err?.message || 'Unable to search healthcare directory.');
          setShowSearchDropdown(true);
        }
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 260);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [homeQuery, apiFetch]);

  // Time-based greeting
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 18) return 'Good Afternoon';
    return 'Good Evening';
  };

  // Compute real Haversine distance using actual coordinates and filter real API records
  const enrichedHospitals = useMemo(() => {
    const hasUserLocation = isValidCoordinate(userLat, userLng);
    return (hospitals || [])
      .map((h: any) => {
        const hasValidCoords = typeof h.lat === 'number' && typeof h.lng === 'number' && isValidCoordinate(h.lat, h.lng);
        const computedDistKm = hasUserLocation && hasValidCoords
          ? Number(calculateHaversineDistanceKm(userLat!, userLng!, h.lat, h.lng).toFixed(1))
          : null;
        return {
          ...h,
          computedDistKm:
            typeof h.distanceKm === 'number' && geoPermission === 'GRANTED'
              ? Number(h.distanceKm.toFixed(1))
              : computedDistKm,
        };
      })
      .sort((a: any, b: any) => {
        if (a.computedDistKm !== null && b.computedDistKm !== null) {
          return a.computedDistKm - b.computedDistKm;
        }
        return String(a.name || '').localeCompare(String(b.name || ''));
      });
  }, [hospitals, userLat, userLng, geoPermission]);

  const filteredHospitals = useMemo(() => {
    return enrichedHospitals
      .filter((h: any) => {
        if (hospitalCategory === 'ALL') return true;
        if (hospitalCategory === 'MULTI') {
          const catStr = `${h.facilityType || ''} ${h.category || ''} ${(h.specialties || []).join(' ')}`.toLowerCase();
          return catStr.includes('multi') || catStr.includes('super') || catStr.includes('tertiary');
        }
        if (hospitalCategory === 'GOVT') {
          return String(h.ownership || h.category || '').toUpperCase().includes('GOVERNMENT');
        }
        if (hospitalCategory === 'PRIVATE') {
          return String(h.ownership || h.category || '').toUpperCase().includes('PRIVATE');
        }
        if (hospitalCategory === 'EMERGENCY') {
          return (
            Boolean(h.emergencyServices) ||
            Boolean(h.ambulanceAvailable) ||
            Boolean(h.tags?.includes('24/7 Emergency')) ||
            Boolean(h.advertisedServiceTypes?.includes('EMERGENCY_ER'))
          );
        }
        return true;
      })
      .slice(0, 6);
  }, [enrichedHospitals, hospitalCategory]);

  const enrichedProviders = useMemo(() => {
    const hasUserLocation = isValidCoordinate(userLat, userLng);
    return (ambulanceProviders || [])
      .map((p: any) => {
        const hasValidCoords = typeof p.lat === 'number' && typeof p.lng === 'number' && isValidCoordinate(p.lat, p.lng);
        const dist = hasUserLocation && hasValidCoords
          ? Number(calculateHaversineDistanceKm(userLat!, userLng!, p.lat, p.lng).toFixed(1))
          : null;
        return { ...p, computedDistKm: dist };
      })
      .sort((a: any, b: any) => {
        if (a.computedDistKm !== null && b.computedDistKm !== null) {
          return a.computedDistKm - b.computedDistKm;
        }
        return String(a.name || '').localeCompare(String(b.name || ''));
      })
      .slice(0, 4);
  }, [ambulanceProviders, userLat, userLng]);

  const displayHospitals = enrichedHospitals.slice(0, 20);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* 1. HERO SECTION WITH HOSPITAL CURVES & EMBEDDED NANI ASSISTANT */}
      <div className="relative overflow-hidden rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl shadow-slate-950/5">
        {/* Modern architectural background curves */}
        <div
          className="absolute inset-0 bg-cover bg-right opacity-15 dark:opacity-10 pointer-events-none"
          style={{ backgroundImage: `url('/hospital_hero.png')` }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-white via-white/90 to-transparent dark:from-slate-900 dark:via-slate-900/90 dark:to-transparent pointer-events-none" />

        <div className="relative p-4 sm:p-5 flex flex-col items-stretch justify-between gap-5 z-10">
          {/* Left Greeting & Mission */}
          <div className="w-full min-w-0">
            <span className="text-xs font-semibold tracking-wide text-teal-700 dark:text-teal-400 block mb-1.5">
              LifeLink Emergency OS · Nagpur
            </span>
            <h1 className="text-2xl font-bold leading-snug tracking-tight text-slate-900 dark:text-slate-100 break-words">
              {getGreeting()}, <span className="text-teal-600 dark:text-teal-400">{userName || 'Patient'}</span>
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Your health, our priority. Verified care across Nagpur district.
            </p>

            {/* Real Location Status Banner */}
            <div className="mt-4">
              {locLoading ? (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-xs font-semibold text-teal-700 dark:text-teal-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Detecting your live GPS coordinates...</span>
                </div>
              ) : geoPermission === 'DENIED' || locError ? (
                <div className="p-3 rounded-2xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">Location access unavailable — showing Nagpur center reference</p>
                      <p className="text-[11px] text-amber-700 dark:text-amber-300/90">
                        {locError || 'Enable browser GPS permission for exact door-to-hospital distance.'}
                      </p>
                    </div>
                  </div>
                  {onRequestLocation && (
                    <button
                      type="button"
                      onClick={onRequestLocation}
                      className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <LocateFixed className="w-3.5 h-3.5" />
                      <span>Enable GPS</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300">
                  <MapPin className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  <span className="font-medium">
                    {isValidCoordinate(userLat, userLng) ? (
                      <>
                        {geoPermission === 'GRANTED' ? 'Live GPS: ' : 'Manual Pin: '}
                        <span className="font-mono text-xs">{userLat!.toFixed(4)}, {userLng!.toFixed(4)}</span>
                        {geoPermission === 'GRANTED' && gpsAccuracy ? ` (±${gpsAccuracy}m)` : ''}
                      </>
                    ) : (
                      'Location Not Set — GPS or manual selection needed'
                    )}
                  </span>
                  {onRequestLocation && (
                    <button
                      type="button"
                      onClick={onRequestLocation}
                      className="ml-1 text-[11px] font-bold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      {geoPermission === 'GRANTED' ? 'Refresh GPS' : 'Locate Me'}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Unified Real Search: Hospitals, Doctors & Ambulance Services */}
            <div className="mt-4 relative">
              <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 shadow-sm focus-within:ring-2 focus-within:ring-teal-500/40 focus-within:border-teal-500 min-w-0">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={homeQuery}
                  onFocus={() => homeQuery.trim().length >= 2 && setShowSearchDropdown(true)}
                  onChange={(e) => {
                    setHomeQuery(e.target.value);
                    if (e.target.value.trim().length < 2) setShowSearchDropdown(false);
                  }}
                  placeholder="Search hospitals, doctors, ambulance..."
                  aria-label="Search hospitals, doctors, specialties, or ambulance"
                  className="w-full min-w-0 bg-transparent text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                />
                {searchLoading && <Loader2 className="w-4 h-4 animate-spin text-teal-600 shrink-0" />}
                {homeQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setHomeQuery('');
                      setShowSearchDropdown(false);
                    }}
                    className="text-[11px] font-bold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              {showSearchDropdown && homeQuery.trim().length >= 2 && (
                <div className="mt-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-3 space-y-3 z-30 relative">
                  {searchError ? (
                    <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{searchError}</p>
                  ) : searchResults.hospitals.length === 0 && searchResults.doctors.length === 0 && !searchLoading ? (
                    <div className="text-center py-3">
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        No hospitals or doctors matched “{homeQuery.trim()}”.
                      </p>
                      <div className="mt-2 flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowSearchDropdown(false);
                            onQuickSearchNavigate?.('hospital', homeQuery.trim());
                          }}
                          className="text-[11px] font-bold text-teal-600 hover:underline cursor-pointer"
                        >
                          Search full Nagpur directory
                        </button>
                        <span className="text-slate-300">•</span>
                        <button
                          type="button"
                          onClick={() => {
                            setShowSearchDropdown(false);
                            onNavigateTab('SOS');
                          }}
                          className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                        >
                          Book Ambulance
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {searchResults.hospitals.length > 0 && (
                        <div>
                          <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-1.5">
                            Hospitals & Clinics ({searchResults.hospitals.length})
                          </p>
                          <div className="space-y-1">
                            {searchResults.hospitals.slice(0, 4).map((item: any) => (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  setShowSearchDropdown(false);
                                  onQuickSearchNavigate
                                    ? onQuickSearchNavigate('hospital', item.name)
                                    : onNavigateTab('DIRECTORY');
                                }}
                                className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                    {item.name}
                                  </p>
                                  <p className="text-[11px] text-slate-500 truncate">
                                    {item.locality || item.address || 'Nagpur'}
                                  </p>
                                </div>
                                <span className="text-[10px] font-bold text-teal-600 shrink-0">View</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {searchResults.doctors.length > 0 && (
                        <div>
                          <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-1.5">
                            Verified Doctors ({searchResults.doctors.length})
                          </p>
                          <div className="space-y-1">
                            {searchResults.doctors.slice(0, 4).map((doc: any) => (
                              <button
                                key={doc.id}
                                type="button"
                                onClick={() => {
                                  setShowSearchDropdown(false);
                                  onQuickSearchNavigate
                                    ? onQuickSearchNavigate('doctor', doc.name)
                                    : onNavigateTab('APPOINTMENTS');
                                }}
                                className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                    {doc.name}
                                  </p>
                                  <p className="text-[11px] text-slate-500 truncate">
                                    {doc.specialization || 'Specialist'} {doc.hospital?.name ? `• ${doc.hospital.name}` : ''}
                                  </p>
                                </div>
                                <span className="text-[10px] font-bold text-blue-600 shrink-0">Doctor Profile</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigateTab('SOS')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs uppercase tracking-wider shadow-md shadow-teal-600/20 active:scale-[0.99] transition-all cursor-pointer"
              >
                <span>SOS & Ambulance Booking</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('DIRECTORY')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-bold text-xs transition-all cursor-pointer"
              >
                <Building2 className="w-3.5 h-3.5 text-teal-600" />
                <span>Explore Nagpur Directory</span>
              </button>
            </div>
          </div>

          {/* Right NANI Assistant Spotlight Box */}
          <div className="w-full lg:w-96 p-5 rounded-2xl bg-white/90 dark:bg-slate-850/90 backdrop-blur-md border border-slate-200/90 dark:border-slate-750 shadow-lg shadow-slate-950/5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-3">
                <div className="relative">
                  <img
                    src="/nani_avatar.png"
                    alt="NANI AI Assistant"
                    className="w-11 h-11 rounded-full object-cover border-2 border-teal-500 shadow-sm"
                    onError={(e) => {
                      // Fallback avatar icon
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                  <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <span>NANI</span>
                    <Sparkles className="w-3.5 h-3.5 text-teal-500" />
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Your AI Health Assistant</p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Online
              </span>
            </div>

            {/* Chat Bubble Prompt */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed mb-3 border border-slate-100 dark:border-slate-700/60">
              “How can I help you today? You can ask about hospitals, book appointments, check bed availability, or get emergency help.”
            </div>

            {/* Quick Action Chips */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => onOpenNani('Chat')}
                className="py-1.5 px-2.5 rounded-lg bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 text-teal-700 dark:text-teal-300 font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-teal-100 dark:border-teal-900"
              >
                <MessageCircle className="w-3.5 h-3.5 text-teal-600" />
                <span>Chat</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenNani('Voice')}
                className="py-1.5 px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5 text-teal-500" />
                <span>Voice</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('APPOINTMENTS')}
                className="py-1.5 px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <CalendarCheck className="w-3.5 h-3.5 text-blue-500" />
                <span>Find Doctors</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('SOS')}
                className="py-1.5 px-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 text-rose-700 dark:text-rose-300 font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-rose-100 dark:border-rose-900"
              >
                <ShieldAlert className="w-3.5 h-3.5 text-rose-500" />
                <span>Emergency Help</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 2. FOUR LUXURY QUICK ACTION CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Emergency SOS */}
        <button
          type="button"
          onClick={() => onNavigateTab('SOS')}
          className="group p-5 rounded-2xl bg-gradient-to-br from-rose-500 to-rose-600 text-white shadow-lg shadow-rose-600/20 hover:shadow-xl hover:shadow-rose-600/30 active:scale-[0.99] transition-all text-left flex flex-col justify-between h-36 cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center text-white">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <ArrowRight className="w-4 h-4 text-white/80 group-hover:translate-x-1 transition-transform" />
          </div>
          <div>
            <h4 className="text-base font-extrabold tracking-tight">Emergency SOS</h4>
            <p className="text-xs text-rose-100 mt-0.5">Get immediate medical dispatch</p>
          </div>
        </button>

        {/* 2. Book Doctor */}
        <button
          type="button"
          onClick={() => onNavigateTab('APPOINTMENTS')}
          className="group p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md hover:border-blue-400/80 active:scale-[0.99] transition-all text-left flex flex-col justify-between h-36 cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <CalendarCheck className="w-5 h-5" />
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:translate-x-1 transition-transform" />
          </div>
          <div>
            <h4 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-slate-100">Book Doctor</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Find & book verified slots</p>
          </div>
        </button>

        {/* 3. Find Hospitals */}
        <button
          type="button"
          onClick={() => onNavigateTab('DIRECTORY')}
          className="group p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md hover:border-emerald-400/80 active:scale-[0.99] transition-all text-left flex flex-col justify-between h-36 cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Building2 className="w-5 h-5" />
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:translate-x-1 transition-transform" />
          </div>
          <div>
            <h4 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-slate-100">Find Hospitals</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Nearby facilities & directory</p>
          </div>
        </button>

        {/* 4. Available Beds */}
        <button
          type="button"
          onClick={() => onNavigateTab('HOSPITAL_BEDS')}
          className="group p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md hover:border-indigo-400/80 active:scale-[0.99] transition-all text-left flex flex-col justify-between h-36 cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <Bed className="w-5 h-5" />
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:translate-x-1 transition-transform" />
          </div>
          <div>
            <h4 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-slate-100">Available Beds</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Real-time ICU & ward status</p>
          </div>
        </button>
      </div>

      {/* 3. LOWER TWO-COLUMN SECTION */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Nearby Hospitals in Nagpur (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                Nearby Hospitals in Nagpur
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Verified facilities nearest to your current location
              </p>
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {[
                { id: 'ALL', label: 'All' },
                { id: 'MULTI', label: 'Multi-speciality' },
                { id: 'GOVT', label: 'Government' },
                { id: 'PRIVATE', label: 'Private' },
                { id: 'EMERGENCY', label: '24/7 Emergency' },
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setHospitalCategory(pill.id as any)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    hospitalCategory === pill.id
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          {/* Hospital Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {loadingHospitals ? (
              <div className="col-span-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 flex flex-col items-center justify-center text-center">
                <Loader2 className="w-6 h-6 animate-spin text-teal-600 mb-2" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Loading nearby Nagpur hospitals...
                </p>
              </div>
            ) : hospitalsError ? (
              <div className="col-span-full rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/40 p-6 text-center space-y-2">
                <p className="text-sm font-bold text-rose-700 dark:text-rose-300">
                  Unable to load nearby hospitals
                </p>
                <p className="text-xs text-rose-600 dark:text-rose-400">{hospitalsError}</p>
                {onRetryHospitals && (
                  <button
                    type="button"
                    onClick={onRetryHospitals}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            ) : filteredHospitals.length === 0 ? (
              <div className="col-span-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-8 text-center">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  No matching hospitals available right now
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Adjust your category filter or open Find Hospitals to browse verified facilities.
                </p>
              </div>
            ) : (
            filteredHospitals.map((h: any) => {
              const isSelected = selectedHospitalId === h.id;
              const distanceLabel =
                h.computedDistKm !== null && h.computedDistKm !== undefined
                  ? `${h.computedDistKm} km away`
                  : 'Detect location for distance';
              return (
                <div
                  key={h.id}
                  onClick={() => setSelectedHospitalId(isSelected ? null : h.id)}
                  className={`p-4 rounded-2xl border transition-all flex flex-col justify-between shadow-sm cursor-pointer group ${
                    isSelected
                      ? 'border-teal-500 bg-teal-50/40 dark:bg-teal-950/30 ring-2 ring-teal-500/30 shadow-md'
                      : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:border-teal-400/80'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <h3 className="font-extrabold text-sm text-slate-900 dark:text-slate-100 line-clamp-1 group-hover:text-teal-600 transition-colors">
                        {h.name}
                      </h3>
                      <span className="text-[11px] font-bold text-teal-600 dark:text-teal-400 whitespace-nowrap font-mono">
                        {distanceLabel}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300">
                        <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
                        <span>{h.ownership || h.category || 'Verified'}</span>
                      </span>
                      <span>•</span>
                      <span className="truncate">{h.locality || h.address}</span>
                    </div>

                    {/* Real specialties / tags */}
                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {(h.tags || (Array.isArray(h.specialties) ? h.specialties.slice(0, 3) : [])).map(
                        (tag: string, tidx: number) => (
                          <span
                            key={tidx}
                            className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                          >
                            {tag}
                          </span>
                        )
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickSearchNavigate
                          ? onQuickSearchNavigate('doctor', h.name)
                          : onNavigateTab('APPOINTMENTS');
                      }}
                      className="flex-1 py-1.5 rounded-lg bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 text-teal-700 dark:text-teal-300 font-bold text-xs transition-colors cursor-pointer text-center"
                    >
                      Doctors
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickSearchNavigate
                          ? onQuickSearchNavigate('hospital', h.name)
                          : onNavigateTab('DIRECTORY');
                      }}
                      className="py-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 text-slate-700 dark:text-slate-300 font-semibold text-xs transition-colors cursor-pointer"
                    >
                      Details
                    </button>
                  </div>
                </div>
              );
            })
            )}
          </div>
        </div>

        {/* Right: Live Emergency Network Map Preview & Verified Ambulance Providers (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xl shadow-slate-950/5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <h3 className="font-extrabold text-sm text-slate-900 dark:text-slate-100">
                    Live Emergency Network
                  </h3>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300 font-mono">
                  {geoPermission === 'GRANTED' && isValidCoordinate(userLat, userLng)
                    ? 'Live GPS'
                    : isValidCoordinate(userLat, userLng)
                    ? 'Manual Location'
                    : 'Location Pending'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                Interactive Leaflet + OpenStreetMap view of Nagpur facilities and registered operators.
              </p>

              {/* Real Telemetry stats pills */}
              <div className="flex flex-wrap items-center gap-2 mb-3">
                {ambulances && ambulances.length > 0 ? (
                  <span className="px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/60 dark:border-emerald-800 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    <span>{ambulances.length} Live Fleet Unit{ambulances.length === 1 ? '' : 's'} Online</span>
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Live Fleet Feed: Standby
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  {enrichedProviders.length} Verified Provider{enrichedProviders.length === 1 ? '' : 's'} Nearby
                </span>
              </div>

              {/* Leaflet Map Widget with OpenStreetMap Standard */}
              <div className="h-60 sm:h-64 rounded-2xl overflow-hidden border border-slate-200/90 dark:border-slate-800 relative shadow-inner">
                <LeafletMap
                  center={isValidCoordinate(userLat, userLng) ? [userLat!, userLng!] : undefined}
                  zoom={12}
                  patientLoc={isValidCoordinate(userLat, userLng) ? [userLat!, userLng!] : null}
                  hospitals={displayHospitals}
                  ambulances={ambulances}
                  ambulanceProviders={ambulanceProviders}
                  selectedHospitalId={selectedHospitalId || undefined}
                  onSelectHospital={(id) => setSelectedHospitalId(id)}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab('SOS')}
              className="mt-4 w-full h-10 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs uppercase tracking-wider transition-all shadow-md shadow-teal-600/20 active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>Book Ambulance / Emergency SOS</span>
            </button>
          </div>

          {/* Verified Ambulance Providers */}
          <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-slate-100">
                  Verified Ambulance Providers
                </h4>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('SOS')}
                className="text-[11px] font-bold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
              >
                Dispatch All
              </button>
            </div>

            {enrichedProviders.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                {loadingHospitals ? 'Loading verified ambulance operators...' : 'No ambulance providers returned for this area yet.'}
              </p>
            ) : (
              <div className="space-y-2">
                {enrichedProviders.map((prov: any) => (
                  <div
                    key={prov.id}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {prov.name}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {prov.locality || prov.address || 'Nagpur'}
                        {prov.computedDistKm !== null ? ` • ${prov.computedDistKm} km` : ''}
                      </p>
                    </div>
                    {prov.phone || prov.contactNumber ? (
                      <a
                        href={`tel:${prov.phone || prov.contactNumber}`}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                      >
                        <Phone className="w-3 h-3" />
                        <span>Call</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onNavigateTab('SOS')}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[11px] font-bold shrink-0 cursor-pointer"
                      >
                        Request
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

