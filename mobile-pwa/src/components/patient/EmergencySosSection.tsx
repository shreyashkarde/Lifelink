import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldAlert,
  Phone,
  MapPin,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Building2,
  Sparkles,
  Send,
  Info,
  X,
  Maximize2,
  Minimize2,
  ShieldCheck,
  AlertCircle,
  Activity,
  Heart,
  User,
  Radio,
  Compass,
  Navigation,
  Ambulance,
  PhoneCall,
  FlaskConical,
  Check,
  ExternalLink,
  MessageSquare,
  PhoneForwarded,
  Copy,
  AlertOctagon,
  CheckSquare,
  Square,
  FileText,
} from 'lucide-react';
import { LeafletMap, type AmbulanceProviderMarkerItem } from '../LeafletMap';
import { isValidCoordinate, NAGPUR_VERIFIED_LANDMARKS } from '../../services/locationService';
import { HeartbeatLoader } from '../ui/HeartbeatLoader';
import { searchAddress, type GeocodingResult } from '../../utils/geocodingAdapter';
import { calculateHaversineDistanceKm } from '../../utils/routingAdapter';
import { useAuth } from '../../context/AuthContext';

interface EmergencySosSectionProps {
  user: any;
  lat?: number | null;
  lng?: number | null;
  gpsAccuracy?: number | null;
  locLoading: boolean;
  geoPermission?: 'PROMPT' | 'GRANTED' | 'DENIED' | 'UNAVAILABLE';
  locError?: string | null;
  locationSource?: 'NONE' | 'DEVICE_GPS' | 'MANUAL';
  onDetectLocation: () => void;
  onRequestLocation: () => void;
  onSetCoords: (lat: number, lng: number) => void;
  onEmergencyCreated?: () => Promise<void> | void;
  activeTrip: any;
  driverLocation: [number, number] | null;
  driverLocationStatus: 'LIVE' | 'STALE' | 'OFFLINE';
  driverLocationTimestamp: number | null;
  isSimulatedLocation?: boolean;
  nearbyHospitals: any[];
  nearbyAmbulances: any[];
  loadingHospitals: boolean;
  selectedHospital: any;
  onSelectHospital: (hospitalId: string) => void;
  initialSubTab?: 'SOS' | 'BOOK_AMBULANCE' | 'AI_TRIAGE' | 'RADAR';
  initialDestinationHospitalId?: string | null;
  socket: any;
  socketConnected?: boolean;
  onRetryConnection?: () => Promise<void> | void;
  apiFetch: (url: string, options?: RequestInit) => Promise<any>;
  onCancelTrip: () => Promise<void>;
}

export const EmergencySosSection: React.FC<EmergencySosSectionProps> = ({
  user,
  lat,
  lng,
  gpsAccuracy = null,
  locLoading,
  geoPermission,
  locError = null,
  locationSource,
  onDetectLocation,
  onRequestLocation,
  onSetCoords,
  onEmergencyCreated,
  activeTrip,
  driverLocation,
  driverLocationStatus,
  driverLocationTimestamp,
  isSimulatedLocation = false,
  nearbyHospitals,
  nearbyAmbulances,
  loadingHospitals,
  selectedHospital,
  onSelectHospital,
  initialSubTab = 'SOS',
  initialDestinationHospitalId = null,
  socket,
  socketConnected = true,
  onRetryConnection,
  apiFetch,
  onCancelTrip,
}) => {
  const effectiveLocationSource: 'NONE' | 'DEVICE_GPS' | 'MANUAL' =
    locationSource ?? (isValidCoordinate(lat, lng) ? 'MANUAL' : 'NONE');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancellingTrip, setCancellingTrip] = useState(false);
  const [retryingConn, setRetryingConn] = useState(false);
  // Navigation / Tab inside SOS
  const [sosSubTab, setSosSubTab] = useState<'SOS' | 'BOOK_AMBULANCE' | 'AI_TRIAGE' | 'RADAR'>(initialSubTab);
  const [bookingHospitalId, setBookingHospitalId] = useState<string>(initialDestinationHospitalId || '');

  useEffect(() => {
    if (initialSubTab) setSosSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (initialDestinationHospitalId) {
      setBookingHospitalId(initialDestinationHospitalId);
      setSosSubTab('BOOK_AMBULANCE');
      onSelectHospital(initialDestinationHospitalId);
    }
  }, [initialDestinationHospitalId]);

  // Simplified One-Button SOS Test Configuration (+918669202393)
  const EMERGENCY_TEST_PHONE = import.meta.env.VITE_EMERGENCY_TEST_CONTACT_PHONE || '+918669202393';
  const [isTestModeActive, setIsTestModeActive] = useState(false);
  const [testGpsLoading, setTestGpsLoading] = useState(false);
  const [testGpsError, setTestGpsError] = useState<{
    kind: 'INSECURE_CONTEXT' | 'PERMISSION_DENIED' | 'POSITION_UNAVAILABLE' | 'TIMEOUT' | 'UNKNOWN';
    title: string;
    message: string;
    instruction: string;
    contextHint?: string;
  } | null>(null);
  const [testStep, setTestStep] = useState<'IDLE' | 'CALL_STEP'>('IDLE');
  const [testLocation, setTestLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [testCallInitiated, setTestCallInitiated] = useState(false);

  // Ambulance Dispatch Configuration
  const [emergencyCategory, setEmergencyCategory] = useState<'GENERAL' | 'CARDIAC' | 'TRAUMA' | 'RESPIRATORY'>('GENERAL');
  const [ambulanceTier, setAmbulanceTier] = useState<'BASIC_LIFE_SUPPORT' | 'ADVANCED_LIFE_SUPPORT' | 'OXYGEN_SUPPORT'>(
    'BASIC_LIFE_SUPPORT'
  );
  const [includeMedicalProfile, setIncludeMedicalProfile] = useState(true);
  const [customDispatchNote, setCustomDispatchNote] = useState('');
  const { demoModeEnabled } = useAuth();
  const isDemoUser = Boolean(
    user?.isDemoSession ||
    user?.email?.toLowerCase().endsWith('@lifelink.demo') ||
    user?.email?.toLowerCase().startsWith('demo.') ||
    user?.name?.toLowerCase().includes('demo patient')
  );
  const isGuestInLocalDemo = Boolean(
    demoModeEnabled &&
    (user?.isGuestSession || user?.email?.toLowerCase().endsWith('@lifelink.guest'))
  );
  const [isDemoSimulation, setIsDemoSimulation] = useState(isDemoUser || isGuestInLocalDemo);
  useEffect(() => {
    if (isDemoUser || isGuestInLocalDemo) {
      setIsDemoSimulation(true);
    }
  }, [isDemoUser, isGuestInLocalDemo]);

  // Countdown & Dispatch State Machine: 'IDLE' | 'COUNTDOWN' | 'DISPATCHING' | 'ERROR'
  const [dispatchPhase, setDispatchPhase] = useState<'IDLE' | 'COUNTDOWN' | 'DISPATCHING' | 'ERROR'>('IDLE');
  const [countdownSeconds, setCountdownSeconds] = useState(10);
  const [dispatchError, setDispatchError] = useState<string | null>(null);
  const countdownTimerRef = useRef<any>(null);
  const watchdogTimerRef = useRef<any>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);

  // Verified Ambulance Providers State
  const [ambulanceProviders, setAmbulanceProviders] = useState<AmbulanceProviderMarkerItem[]>([]);
  const [loadingAmbulanceProviders, setLoadingAmbulanceProviders] = useState(false);
  const [selectedAmbulanceProviderId, setSelectedAmbulanceProviderId] = useState<string | null>(null);
  const [facilityViewTab, setFacilityViewTab] = useState<'HOSPITALS' | 'AMBULANCE_DESKS'>('HOSPITALS');

  useEffect(() => {
    let isMounted = true;
    const fetchAmbulanceProviders = async () => {
      setLoadingAmbulanceProviders(true);
      try {
        const queryLat = typeof lat === 'number' && !isNaN(lat) ? lat : 21.1458;
        const queryLng = typeof lng === 'number' && !isNaN(lng) ? lng : 79.0882;
        const res = await apiFetch(`/directory/ambulances?city=Nagpur&lat=${queryLat}&lng=${queryLng}&limit=50`);
        const items = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
        if (isMounted) {
          const mapped: AmbulanceProviderMarkerItem[] = items
            .filter((item: any) => typeof item.lat === 'number' && typeof item.lng === 'number')
            .map((item: any) => {
              let distLabel = 'Distance unavailable';
              let distKm: number | null = null;
              if (typeof lat === 'number' && typeof lng === 'number' && item.lat && item.lng) {
                distKm = calculateHaversineDistanceKm(lat, lng, item.lat, item.lng);
                distLabel = `Straight-line: ${distKm} km from you`;
              }
              const isHelpline = ['108', '112', '102'].includes(item.contactNumber);
              return {
                id: item.id,
                name: item.serviceName || item.name,
                operatorType: item.operatorType || 'PRIVATE_OPERATOR',
                operatorTypeLabel: item.categoryLabel || item.operatorType,
                contactNumber: item.contactNumber || item.publicBusinessPhone,
                alternateNumber: item.alternateContact || item.alternatePublicPhone,
                address: item.address || item.businessAddress,
                locality: item.locality || 'Nagpur',
                tehsil: item.tehsil || 'Nagpur Urban',
                lat: item.lat,
                lng: item.lng,
                distanceKm: distKm,
                distanceLabel: distLabel,
                advertisedServiceTypes: item.advertisedServiceTypes,
                advertisedIcuOrVentilatorCapability: item.advertisedIcuOrVentilatorCapability,
                dataConfidence: item.dataConfidence,
                isHelpline,
                isHospitalAffiliated: Boolean(item.linkedHospitalId),
                linkedHospitalName: item.linkedHospitalName,
                coverageGroup: item.coverageGroup,
              };
            });
          setAmbulanceProviders(mapped);
        }
      } catch (err) {
        console.error('Failed to load ambulance providers in SOS section:', err);
      } finally {
        if (isMounted) setLoadingAmbulanceProviders(false);
      }
    };

    fetchAmbulanceProviders();
    return () => {
      isMounted = false;
    };
  }, [lat, lng, apiFetch]);

  const handleSelectHospital = (hId: string) => {
    onSelectHospital(hId);
    setSelectedAmbulanceProviderId(null);
    setTimeout(() => {
      mapContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const handleSelectFromMap = (hId: string) => {
    onSelectHospital(hId);
    setSelectedAmbulanceProviderId(null);
    setFacilityViewTab('HOSPITALS');
    setTimeout(() => {
      document.getElementById(`sos-hospital-${hId}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 80);
  };

  const handleSelectAmbulanceFromMap = (ambId: string) => {
    setSelectedAmbulanceProviderId(ambId);
    setFacilityViewTab('AMBULANCE_DESKS');
    setTimeout(() => {
      document.getElementById(`sos-ambulance-${ambId}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 80);
  };

  const handleSelectAmbulanceCard = (ambId: string) => {
    setSelectedAmbulanceProviderId(ambId);
    setTimeout(() => {
      mapContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  // Address Geocoding Search
  const [addressQuery, setAddressQuery] = useState('');
  const [addressResults, setAddressResults] = useState<GeocodingResult[]>([]);
  const [searchingAddress, setSearchingAddress] = useState(false);
  const [addressError, setAddressError] = useState('');
  const [showAddressInput, setShowAddressInput] = useState(false);

  // Fullscreen map modal state
  const [isMapExpanded, setIsMapExpanded] = useState(false);

  // AI Symptom Router states
  const [symptomInput, setSymptomInput] = useState('');
  const [triageLoading, setTriageLoading] = useState(false);
  const [triageResult, setTriageResult] = useState<any>(null);

  // Audio Siren
  const playEmergencyTone = () => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(440, audioCtx.currentTime);

      for (let i = 0; i < 4; i += 0.5) {
        osc.frequency.linearRampToValueAtTime(880, audioCtx.currentTime + i + 0.25);
        osc.frequency.linearRampToValueAtTime(440, audioCtx.currentTime + i + 0.5);
      }

      gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 4.0);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 4.0);
    } catch {
      // Audio autoplay may be disabled by browser policy
    }
  };

  // 1. Trigger SOS Countdown Confirmation
  const startSosCountdown = () => {
    if (activeTrip || dispatchPhase !== 'IDLE') return;
    setDispatchError(null);
    setCountdownSeconds(10);
    setDispatchPhase('COUNTDOWN');
  };

  // 2. Cancel Countdown
  const cancelSosCountdown = () => {
    if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
    setDispatchPhase('IDLE');
    setCountdownSeconds(10);
  };

  // Countdown timer effect
  useEffect(() => {
    if (dispatchPhase !== 'COUNTDOWN') return;

    countdownTimerRef.current = setInterval(() => {
      setCountdownSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(countdownTimerRef.current);
          executeFinalDispatch('SOS');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
    };
  }, [dispatchPhase]);

  // Keyboard Escape listener to cancel countdown
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dispatchPhase === 'COUNTDOWN') {
        cancelSosCountdown();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dispatchPhase]);

  // 3. Execute Authoritative Backend Dispatch (REST with Idempotency + Realtime updates)
  const executeFinalDispatch = async (tripType: 'SOS' | 'STANDARD' = 'SOS', overrideHospitalId?: string, overrideTier?: string) => {
    setDispatchPhase('DISPATCHING');
    setDispatchError(null);
    playEmergencyTone();

    if (!navigator.onLine) {
      setDispatchPhase('ERROR');
      setDispatchError(
        'Your device appears offline. Unable to reach LifeLink dispatch servers. Please dial 112 directly.'
      );
      return;
    }

    if (effectiveLocationSource === 'NONE' || typeof lat !== 'number' || typeof lng !== 'number' || isNaN(lat) || isNaN(lng)) {
      setDispatchPhase('ERROR');
      setShowAddressInput(true);
      setDispatchError(
        'Pickup location is required before dispatching. Retry GPS, search your address, or pick a Nagpur landmark / map pin below. For a life-threatening emergency, call 112.'
      );
      return;
    }

    const idempotencyKey = `${tripType.toLowerCase()}_${user?.id || 'anon'}_${Date.now()}`;
    const chosenHospitalId = isDemoSimulation ? undefined : (overrideHospitalId || bookingHospitalId || selectedHospital?.id || undefined);
    const chosenHospitalObj = isDemoSimulation ? null : ((nearbyHospitals || []).find((h: any) => h.id === chosenHospitalId) || selectedHospital);
    const chosenTier = overrideTier || ambulanceTier;

    try {
      const res = await apiFetch('/sos/request', {
        method: 'POST',
        body: JSON.stringify({
          pickupLat: lat,
          pickupLng: lng,
          pickupAccuracyMeters: gpsAccuracy,
          pickupAddress: addressQuery.trim() || undefined,
          destinationLat: chosenHospitalObj?.lat ?? undefined,
          destinationLng: chosenHospitalObj?.lng ?? undefined,
          destinationAddress: chosenHospitalObj?.address || chosenHospitalObj?.name || undefined,
          tripType,
          category: emergencyCategory,
          urgencyLevel:
            tripType === 'STANDARD'
              ? 'MODERATE'
              : emergencyCategory === 'CARDIAC' || emergencyCategory === 'TRAUMA'
                ? 'CRITICAL'
                : 'HIGH',
          requiredAmbulanceType: chosenTier,
          hospitalId: chosenHospitalId,
          notes: customDispatchNote.trim() || undefined,
          idempotencyKey,
          isDemo: isDemoSimulation,
        }),
      });

      if (res?.code === 'NO_ELIGIBLE_AMBULANCE') {
        await onEmergencyCreated?.();
        setDispatchPhase('ERROR');
        setDispatchError(
          res?.message ||
          (isDemoSimulation
            ? 'No eligible demo ambulance unit is currently available. Ensure demo.driver@lifelink.test is On Duty, or dial 112 for real emergencies.'
            : 'No eligible LifeLink ambulances are currently available nearby. Please dial 112 immediately.')
        );
        return;
      }

      await onEmergencyCreated?.();
      setDispatchPhase('IDLE');
      return;
    } catch (err: any) {
      const errMsg = err?.message || 'Failed to create ambulance dispatch request.';
      if (errMsg.toLowerCase().includes('already have an active')) {
        await onEmergencyCreated?.();
        setDispatchPhase('IDLE');
        return;
      }
      setDispatchPhase('ERROR');
      setDispatchError(`${errMsg} If this is life-threatening, dial 112 immediately.`);
      return;
    }
  };

  // Reset dispatch state when active trip arrives or ends
  useEffect(() => {
    if (activeTrip) {
      setDispatchPhase('IDLE');
      if (watchdogTimerRef.current) clearTimeout(watchdogTimerRef.current);
    }
  }, [activeTrip]);

  // Address search autocomplete
  const handleAddressSearch = async (val: string) => {
    setAddressQuery(val);
    if (val.trim().length < 3) {
      setAddressResults([]);
      return;
    }
    setSearchingAddress(true);
    setAddressError('');
    try {
      const res = await searchAddress(val);
      setAddressResults(res.results);
      if (res.results.length === 0 && res.error) {
        setAddressError(res.error);
      }
    } catch {
      setAddressError('Geocoding service unavailable. You can click on the map to set location.');
    } finally {
      setSearchingAddress(false);
    }
  };

  const handleSelectAddress = (item: GeocodingResult) => {
    onSetCoords(item.lat, item.lng);
    setAddressQuery(item.displayName.split(',')[0]);
    setAddressResults([]);
    setShowAddressInput(false);
  };

  // AI Symptom Triage Submission
  const handleSymptomTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!symptomInput.trim()) return;
    setTriageLoading(true);
    setTriageResult(null);
    try {
      const result = await apiFetch('/requests/symptom-triage', {
        method: 'POST',
        body: JSON.stringify({ symptoms: symptomInput, lat, lng }),
      });
      setTriageResult(result);
    } catch (err: any) {
      setDispatchError(err.message || 'Symptom routing failed. Please use standard ambulance request.');
    } finally {
      setTriageLoading(false);
    }
  };

  // Simplified One-Button SOS Test Interaction (+918669202393)
  const executeSimpleSosTest = () => {
    setTestGpsLoading(true);
    setTestGpsError(null);
    setTestCallInitiated(false);

    // 1. Strict Secure Context Check (W3C Geolocation Mandate)
    const isSecure = typeof window !== 'undefined' ? window.isSecureContext : true;
    const isLocalhost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    if (!isSecure && !isLocalhost) {
      setTestGpsLoading(false);
      setTestGpsError({
        kind: 'INSECURE_CONTEXT',
        title: 'Insecure Context (HTTP LAN)',
        message: `Browsers strictly block Geolocation on local network HTTP addresses (${window.location.host}). GPS access requires a secure HTTPS connection or localhost.`,
        instruction: `• For PC testing: Open LifeLink on http://localhost:5173\n• For Mobile LAN testing: Run 'npm run dev:https' and open https://${window.location.hostname}:5173 on your phone, or run 'npm run tunnel' for a trusted HTTPS URL.`,
        contextHint: `Current connection: ${window.location.protocol}//${window.location.host} (isSecureContext = false)`,
      });
      return;
    }

    if (!navigator.geolocation) {
      setTestGpsLoading(false);
      setTestGpsError({
        kind: 'INSECURE_CONTEXT',
        title: 'Geolocation API Unavailable',
        message: 'The Geolocation API is not available in this browser environment. This typically occurs when accessing over an unencrypted HTTP local network address.',
        instruction: `Connect using HTTPS (https://${window.location.hostname}:5173) or open http://localhost:5173 on your PC.`,
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setTestGpsLoading(false);
        const uLat = pos?.coords?.latitude;
        const uLng = pos?.coords?.longitude;

        // 2. Strict Verification: Ensure real, valid coordinates were acquired before generating link
        if (
          typeof uLat !== 'number' ||
          typeof uLng !== 'number' ||
          isNaN(uLat) ||
          isNaN(uLng) ||
          (uLat === 0 && uLng === 0)
        ) {
          setTestGpsError({
            kind: 'POSITION_UNAVAILABLE',
            title: 'Invalid Coordinates Captured',
            message: 'Device returned empty or invalid GPS coordinates.',
            instruction: 'Ensure GPS is enabled and tap Retry.',
          });
          return;
        }

        onSetCoords(uLat, uLng);
        setTestLocation({ lat: uLat, lng: uLng });

        const mapsUrl = `https://www.google.com/maps?q=${uLat},${uLng}`;
        const message = `LIFELINK SOS TEST\n\nMy current location:\n${mapsUrl}\n\nThis is a test emergency alert.`;

        // Direct WhatsApp format addressed to +918669202393
        const waPhone = EMERGENCY_TEST_PHONE.replace(/[^0-9]/g, '');
        const waUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`;

        // Open WhatsApp in new window/app
        window.open(waUrl, '_blank');

        // Transition to Step 2 Call Action
        setTestStep('CALL_STEP');

        // Persist demo event in Supabase backend asynchronously
        apiFetch('/sos/test-workflow/initiate', {
          method: 'POST',
          body: JSON.stringify({
            pickupLat: uLat,
            pickupLng: uLng,
            gpsPermission: 'GRANTED',
            gpsAccuracy: pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null,
            notes: 'Simplified one-button SOS test drill',
          }),
        }).catch(() => {
          // Ignore background logging errors
        });
      },
      (err) => {
        setTestGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setTestGpsError({
            kind: 'PERMISSION_DENIED',
            title: 'Location Permission Denied',
            message: 'Access to your device GPS location was denied by the browser or user.',
            instruction: `• iPhone (Safari): Tap 'AA' in the address bar > Website Settings > Location > 'Allow'. (Or Settings > Privacy > Location Services > Safari)\n• Android (Chrome): Tap the tune/lock icon in address bar > Permissions > Location > 'Allow'.\n• PC: Click the tune/lock icon to the left of the URL > Location > 'Allow', then tap Retry below.`,
          });
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setTestGpsError({
            kind: 'POSITION_UNAVAILABLE',
            title: 'GPS Position Unavailable',
            message: 'Your device hardware or cellular network could not acquire a satellite/cellular position fix.',
            instruction: 'Ensure Location Services / GPS is switched ON in your phone quick settings and that you are not in Airplane mode.',
          });
        } else if (err.code === err.TIMEOUT) {
          setTestGpsError({
            kind: 'TIMEOUT',
            title: 'Location Request Timed Out',
            message: 'GPS satellite fix could not be acquired within the 10-second window.',
            instruction: 'Move closer to a window or outdoors with open sky, ensure Wi-Fi or cellular network is active, and tap Retry.',
          });
        } else {
          setTestGpsError({
            kind: 'UNKNOWN',
            title: 'GPS Acquisition Error',
            message: err.message || 'An unexpected error occurred while requesting device coordinates.',
            instruction: 'Please ensure location permission is allowed and tap Retry.',
          });
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleReopenWhatsApp = () => {
    if (!testLocation) return;
    const mapsUrl = `https://www.google.com/maps?q=${testLocation.lat},${testLocation.lng}`;
    const message = `LIFELINK SOS TEST\n\nMy current location:\n${mapsUrl}\n\nThis is a test emergency alert.`;
    const waPhone = EMERGENCY_TEST_PHONE.replace(/[^0-9]/g, '');
    window.open(`https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`, '_blank');
  };

  const resetTestState = () => {
    setTestStep('IDLE');
    setTestGpsError(null);
    setTestCallInitiated(false);
  };

  // Medical profile summary
  const medProfile = user?.patientProfile;
  const hasMedicalNotes = Boolean(medProfile?.bloodGroup || medProfile?.allergies || medProfile?.emergencyContactName);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* 1. OFFICIAL INDIA 112 NATIONAL EMERGENCY BANNER */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-rose-600 text-white font-mono font-black text-sm flex items-center justify-center shrink-0 shadow-sm shadow-rose-600/30">
            112
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                Official National Emergency Services (India)
              </span>
              <span className="hidden sm:inline-block text-[10px] font-semibold px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900">
                Police • Fire • Medical
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
              For immediate life-threatening crises, dial 112 directly. LifeLink coordinates with private & partner hospital fleets and operates concurrently.
            </p>
          </div>
        </div>
        <a
          href="tel:112"
          className="w-full md:w-auto px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider rounded-xl shadow-md shadow-rose-600/20 active:scale-[0.99] transition-all flex items-center justify-center gap-2 shrink-0 cursor-pointer"
        >
          <Phone className="w-3.5 h-3.5" />
          <span>Call 112</span>
        </a>
      </div>

      {/* 2. EMERGENCY ASSISTANCE HEADER & REAL-TIME LOCATION BAR */}
      <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xl shadow-slate-950/5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse"></span>
              <span className="text-xs font-bold uppercase tracking-widest text-rose-600 dark:text-rose-400">
                Immediate Response Protocol
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
              Emergency Assistance
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              Get the right help when every second matters.
            </p>
          </div>

          {/* Location Badge & Accuracy */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2.5">
            <div className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center gap-2.5">
              <MapPin className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
              <div className="text-left">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200 font-mono">
                    {effectiveLocationSource !== 'NONE' && isValidCoordinate(lat, lng)
                      ? `${lat!.toFixed(4)}, ${lng!.toFixed(4)}`
                      : 'Location Required'}
                  </span>
                  <span
                    className={`text-[9px] font-bold px-1.5 py-0.2 rounded ${effectiveLocationSource === 'DEVICE_GPS' && geoPermission === 'GRANTED'
                      ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                      : effectiveLocationSource === 'MANUAL' && isValidCoordinate(lat, lng)
                        ? 'bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300'
                        : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                      }`}
                  >
                    {effectiveLocationSource === 'DEVICE_GPS' && geoPermission === 'GRANTED' && isValidCoordinate(lat, lng)
                      ? `Live GPS${gpsAccuracy ? ` (±${gpsAccuracy}m)` : ''}`
                      : effectiveLocationSource === 'MANUAL' && isValidCoordinate(lat, lng)
                        ? 'Manual Pickup Pin'
                        : geoPermission === 'DENIED'
                          ? 'GPS Permission Denied'
                          : 'Location Unconfirmed'}
                  </span>
                </div>
                <span className="text-[10px] text-slate-400 block truncate max-w-[200px]">
                  {effectiveLocationSource !== 'NONE'
                    ? addressQuery || (effectiveLocationSource === 'DEVICE_GPS' ? 'Verified device GPS' : 'Selected pickup coordinates')
                    : 'Share GPS or select a pickup location'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={onRequestLocation}
                disabled={locLoading}
                className="flex-1 sm:flex-initial px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                title="Refresh GPS Coordinates"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${locLoading ? 'animate-spin text-teal-600' : ''}`} />
                <span>{locLoading ? 'Locating...' : 'Refresh GPS'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAddressInput(!showAddressInput)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
              >
                {showAddressInput ? 'Close' : 'Edit Location'}
              </button>
            </div>
          </div>
        </div>

        {/* Location Permission Denied / Unconfirmed Pickup Recovery Banner */}
        {!activeTrip && (geoPermission === 'DENIED' || geoPermission === 'UNAVAILABLE' || locError || effectiveLocationSource === 'NONE') && (
          <div className="mt-4 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-800/80 space-y-3 text-left">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-amber-900 dark:text-amber-200">
                    {geoPermission === 'DENIED'
                      ? 'Browser Location Permission Denied'
                      : geoPermission === 'UNAVAILABLE'
                        ? 'Device GPS Position Unavailable'
                        : 'Confirm Your Pickup Location'}
                  </h4>
                  <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90 mt-0.5 leading-relaxed">
                    {locError ||
                      'Enable browser location access and tap Retry GPS, OR intentionally select your pickup address/landmark below before requesting an ambulance. In a life-threatening emergency, call 112 immediately.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onRequestLocation}
                  disabled={locLoading}
                  className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3 h-3 ${locLoading ? 'animate-spin' : ''}`} />
                  <span>{locLoading ? 'Locating...' : 'Retry GPS'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddressInput(true)}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-[11px] font-bold cursor-pointer"
                >
                  Search Address
                </button>
                <a
                  href="tel:112"
                  className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <Phone className="w-3 h-3" />
                  <span>Call 112</span>
                </a>
              </div>
            </div>

            <div className="pt-2 border-t border-amber-200/70 dark:border-amber-800/60">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 block mb-1.5">
                Quick Verified Nagpur Pickup Landmarks (or tap map below):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {NAGPUR_VERIFIED_LANDMARKS.slice(0, 6).map((lm) => (
                  <button
                    key={lm.id}
                    type="button"
                    onClick={() => {
                      onSetCoords(lm.lat, lm.lng);
                      setAddressQuery(lm.name);
                      setDispatchError(null);
                      if (dispatchPhase === 'ERROR') setDispatchPhase('IDLE');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 hover:border-teal-500 text-[11px] font-semibold text-slate-800 dark:text-slate-200 cursor-pointer transition-colors"
                  >
                    {lm.name.split('/')[0].trim()}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Address Manual Autocomplete Bar (Collapsible) */}
        {showAddressInput && (
          <div className="pt-4 pb-2 animate-in fade-in duration-200">
            <div className="relative max-w-xl">
              <div className="relative">
                <input
                  type="text"
                  value={addressQuery}
                  onChange={(e) => handleAddressSearch(e.target.value)}
                  placeholder="Type an address or locality in Nagpur (e.g. Sitabuldi, Mankapur, Dhantoli)..."
                  className="w-full h-10 pl-9 pr-24 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
                />
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                {searchingAddress && (
                  <span className="text-[10px] text-slate-400 absolute right-3 top-3 font-semibold">Searching...</span>
                )}
              </div>

              {addressResults.length > 0 && (
                <div className="absolute top-12 left-0 right-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl p-1 z-30 max-h-56 overflow-y-auto">
                  {addressResults.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSelectAddress(item)}
                      className="w-full text-left p-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 text-xs transition-colors cursor-pointer block"
                    >
                      <p className="font-bold text-slate-800 dark:text-slate-200 truncate">{item.displayName}</p>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {item.lat.toFixed(4)}, {item.lng.toFixed(4)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {addressError && <p className="text-[11px] text-amber-500 mt-1">{addressError}</p>}
            </div>
          </div>
        )}

        {/* Sub-navigation tabs: SOS Action vs Book Ambulance vs AI Symptom Router vs Live Map */}
        <div className="pt-3">
          <div className="grid grid-cols-2 gap-2 w-full">
            <button
              type="button"
              onClick={() => setSosSubTab('SOS')}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${sosSubTab === 'SOS'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
            >
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span className="truncate">Emergency SOS</span>
            </button>

            <button
              type="button"
              onClick={() => setSosSubTab('BOOK_AMBULANCE')}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${sosSubTab === 'BOOK_AMBULANCE'
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
            >
              <Ambulance className="w-4 h-4 shrink-0" />
              <span className="truncate">Book Ambulance</span>
            </button>

            <button
              type="button"
              onClick={() => setSosSubTab('AI_TRIAGE')}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${sosSubTab === 'AI_TRIAGE'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span className="truncate">Symptom Router</span>
            </button>

            <button
              type="button"
              onClick={() => setSosSubTab('RADAR')}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${sosSubTab === 'RADAR'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
            >
              <Radio className="w-4 h-4 shrink-0" />
              <span className="truncate">Live Map</span>
            </button>
          </div>
        </div>
      </div>

      {/* 3. ACTIVE TRIP VIEW (When an emergency is actively running) */}
      {activeTrip && (() => {
        const statusUpper = String(activeTrip.status || 'SEARCHING').toUpperCase();
        const isPendingAssignment = ['SEARCHING', 'OFFERED', 'PENDING', 'REQUESTED'].includes(statusUpper);
        const isDemoTrip = Boolean(activeTrip.isDemo);
        const hasConfirmedDriverLoc = Array.isArray(driverLocation) && isValidCoordinate(driverLocation[0], driverLocation[1]);
        const confirmedPlate = activeTrip.ambulance?.vehicleNumber || activeTrip.driver?.ambulance?.vehicleNumber;
        const canCancel = !['PATIENT_PICKED_UP', 'IN_TRANSIT', 'AT_HOSPITAL', 'AT_DESTINATION', 'COMPLETED', 'CANCELLED'].includes(statusUpper);
        const stepOrder = ['REQUESTED', 'ACCEPTED', 'ARRIVING', 'IN_TRANSIT', 'AT_ER'];
        const activeStepIdx = isPendingAssignment
          ? 0
          : statusUpper === 'ACCEPTED' || statusUpper === 'DISPATCHED'
            ? 1
            : statusUpper === 'ARRIVING' || statusUpper === 'AMBULANCE_ARRIVING'
              ? 2
              : statusUpper === 'PATIENT_PICKED_UP' || statusUpper === 'IN_TRANSIT'
                ? 3
                : 4;

        return (
          <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-slate-900 border-2 border-rose-500/40 shadow-2xl shadow-rose-600/10 space-y-6 animate-in slide-in-from-top-4 duration-300">
            {isDemoTrip && (
              <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border-2 border-amber-400 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2.5">
                <FlaskConical className="w-4 h-4 text-amber-600 shrink-0" />
                <div>
                  <strong className="uppercase tracking-wider">Test / Demo Dispatch Mode</strong>
                  <span className="block text-[11px] opacity-90">
                    Isolated to verified demo driver &amp; demo vehicle units with genuine browser GPS when permitted. Real ambulance operators and alerts are never contacted. For a real emergency, call 112.
                  </span>
                </div>
              </div>
            )}

            {!socketConnected && (
              <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Realtime socket disconnected — automatically reconnecting and polling server state. For a life-threatening emergency, call 112.
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {onRetryConnection && (
                    <button
                      type="button"
                      disabled={retryingConn}
                      onClick={async () => {
                        setRetryingConn(true);
                        try {
                          await onRetryConnection();
                        } finally {
                          setRetryingConn(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3 h-3 ${retryingConn ? 'animate-spin' : ''}`} />
                      <span>Retry Sync</span>
                    </button>
                  )}
                  <a
                    href="tel:112"
                    className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold"
                  >
                    Call 112
                  </a>
                </div>
              </div>
            )}

            {cancelError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
                <span>{cancelError}</span>
                <button type="button" onClick={() => setCancelError(null)} className="font-bold underline cursor-pointer">
                  Dismiss
                </button>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-xs font-extrabold mb-2">
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping"></span>
                  <span>{isDemoTrip ? 'Simulated Test Dispatch' : isPendingAssignment ? 'Dispatch Request Active' : 'Confirmed Emergency Dispatch'}</span>
                  <span className="font-mono opacity-80">#{activeTrip.id?.slice(0, 8)}</span>
                </div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                  {isPendingAssignment
                    ? statusUpper === 'OFFERED'
                      ? 'Offer Sent — Awaiting Driver Confirmation'
                      : 'Searching Nearest Eligible Verified Ambulance'
                    : statusUpper === 'AMBULANCE_ARRIVING' || statusUpper === 'ARRIVING'
                      ? 'Ambulance Arriving at Pickup'
                      : statusUpper === 'PATIENT_PICKED_UP' || statusUpper === 'IN_TRANSIT'
                        ? 'Patient In Transit to Destination ER'
                        : statusUpper === 'AT_DESTINATION' || statusUpper === 'AT_HOSPITAL'
                          ? 'Arrived at Emergency Entrance'
                          : 'Confirmed Ambulance En Route'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {activeTrip.category ? `Emergency Type: ${activeTrip.category} • ` : ''}
                  {activeTrip.pickupAccuracyMeters ? `Pickup GPS ±${Math.round(activeTrip.pickupAccuracyMeters)}m` : 'Confirmed Pickup Coordinates'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                  Status: <span className="text-rose-600 dark:text-rose-400 uppercase">{statusUpper.replace(/_/g, ' ')}</span>
                </div>
                {activeTrip.hospitalAcknowledgedAt ? (
                  <div className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-xs font-bold text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    ER Acknowledged
                  </div>
                ) : activeTrip.hospitalId ? (
                  <div className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950 text-xs font-bold text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                    Awaiting ER Ack
                  </div>
                ) : null}
                {hasConfirmedDriverLoc && isValidCoordinate(activeTrip.pickupLat ?? lat, activeTrip.pickupLng ?? lng) ? (
                  <div className="px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950 text-xs font-mono font-bold text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                    Straight-line approx: {calculateHaversineDistanceKm(activeTrip.pickupLat || lat!, activeTrip.pickupLng || lng!, driverLocation![0], driverLocation![1])} km ({isSimulatedLocation ? 'SIMULATED DEMO' : driverLocationStatus})
                  </div>
                ) : !isPendingAssignment ? (
                  <div className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300">
                    Awaiting live driver GPS fix
                  </div>
                ) : null}
                {activeTrip.etaMinutes && !isPendingAssignment && (
                  <div className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    Est. ~{activeTrip.etaMinutes} min
                  </div>
                )}
              </div>
            </div>

            {/* 5-Stage Real-Time Lifecycle Stepper */}
            <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
              {stepOrder.map((label, idx) => {
                const done = idx < activeStepIdx;
                const current = idx === activeStepIdx;
                const niceLabels = ['Offer Sent', 'Accepted', 'Arriving', 'In Transit', 'At Hospital'];
                return (
                  <div
                    key={label}
                    className={`px-2 py-2 rounded-xl border text-center transition-colors ${current
                        ? 'bg-rose-600 text-white border-rose-600 font-bold shadow-xs'
                        : done
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 font-semibold'
                          : 'bg-slate-50 dark:bg-slate-800/50 text-slate-400 border-slate-200 dark:border-slate-800'
                      }`}
                  >
                    <span className="text-[10px] sm:text-xs block truncate">{niceLabels[idx]}</span>
                  </div>
                );
              })}
            </div>

            {/* Assigned Bay / Doctor Notification */}
            {activeTrip.assignedBay && (
              <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-4 text-emerald-900 dark:text-emerald-200">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-900 flex items-center justify-center font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                    🏥
                  </div>
                  <div>
                    <span className="text-xs font-bold block uppercase tracking-wide">
                      Hospital Trauma Bay Allocated: {activeTrip.assignedBay}
                    </span>
                    <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                      Physician Team: {activeTrip.doctorName || 'Emergency Trauma Team on Standby'}
                    </span>
                  </div>
                </div>
                <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200">
                  ER READY
                </span>
              </div>
            )}

            {/* Real-time Map tracking */}
            <div className="h-72 sm:h-80 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-inner">
              <LeafletMap
                patientLoc={
                  isValidCoordinate(activeTrip.pickupLat, activeTrip.pickupLng)
                    ? [activeTrip.pickupLat, activeTrip.pickupLng]
                    : isValidCoordinate(lat, lng)
                      ? [lat!, lng!]
                      : null
                }
                driverLoc={hasConfirmedDriverLoc ? driverLocation : null}
                hospitalLoc={activeTrip.hospital && isValidCoordinate(activeTrip.hospital.lat, activeTrip.hospital.lng) ? [activeTrip.hospital.lat, activeTrip.hospital.lng] : null}
                status={activeTrip.status}
                zoom={13}
              />
            </div>

            {/* Driver contact & vehicle summary */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className={`w-11 h-11 rounded-xl ${isPendingAssignment ? 'bg-amber-600' : 'bg-blue-600'} text-white flex items-center justify-center font-bold text-lg shrink-0`}>
                  🚑
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isPendingAssignment
                      ? 'Awaiting Driver Acceptance'
                      : activeTrip.driver?.name || 'Confirmed Driver'}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isPendingAssignment
                      ? 'An offer has been sent to the closest eligible verified driver.'
                      : `Plate: ${confirmedPlate || 'Assigned Unit'} • ${activeTrip.hospital?.name || 'Nearest Verified Hospital'}`}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                {!isPendingAssignment && activeTrip.driver?.phone && (
                  <a
                    href={`tel:${activeTrip.driver.phone}`}
                    className="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Call Driver ({activeTrip.driver.phone})</span>
                  </a>
                )}
                <a
                  href="tel:112"
                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Call 112</span>
                </a>
                {canCancel ? (
                  <button
                    type="button"
                    disabled={cancellingTrip}
                    onClick={async () => {
                      if (window.confirm('Are you sure you want to cancel this emergency ambulance request?')) {
                        setCancelError(null);
                        setCancellingTrip(true);
                        try {
                          await onCancelTrip();
                        } catch (err: any) {
                          setCancelError(err?.message || 'Unable to cancel request cleanly.');
                        } finally {
                          setCancellingTrip(false);
                        }
                      }
                    }}
                    className="flex-1 sm:flex-initial px-4 py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950 font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {cancellingTrip ? 'Cancelling...' : 'Cancel Emergency'}
                  </button>
                ) : (
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-2">
                    Transport in progress
                  </span>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* 4. MAIN WORKFLOW: SUB-TAB 'SOS' (When no active trip is running) */}
      {!activeTrip && sosSubTab === 'SOS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN: PRIMARY SOS DISPATCH CONTROL (7 COLS) */}
          <div className="lg:col-span-7 p-6 sm:p-8 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xl shadow-slate-950/5 flex flex-col justify-between space-y-6">
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Primary Emergency Trigger
                </span>
                <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  Encrypted Dispatch
                </span>
              </div>

              {/* Error Alert if any */}
              {dispatchError && (
                <div className="mb-4 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                  <div className="leading-relaxed">
                    <strong className="block font-bold">Dispatch Notice:</strong>
                    {dispatchError}
                  </div>
                </div>
              )}

              {/* Categorized GPS Acquisition Error with Step-by-Step Guidance */}
              {testGpsError && testStep === 'IDLE' && (
                <div className="mb-4 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-2.5 text-left max-w-md mx-auto animate-in fade-in duration-200">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 font-bold text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                      <span>{testGpsError.title}</span>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-200/60 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 font-bold uppercase tracking-wider">
                      {testGpsError.kind}
                    </span>
                  </div>

                  <p className="text-[11px] leading-relaxed text-slate-700 dark:text-slate-300 font-medium">
                    {testGpsError.message}
                  </p>

                  <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-amber-200/80 dark:border-amber-900/60 text-[11px] text-slate-600 dark:text-slate-400 space-y-1.5">
                    <strong className="block text-slate-800 dark:text-slate-200 text-3xs uppercase tracking-wider font-extrabold">
                      How to fix & enable:
                    </strong>
                    <div className="whitespace-pre-line text-2xs leading-relaxed font-sans">
                      {testGpsError.instruction}
                    </div>
                  </div>

                  {testGpsError.contextHint && (
                    <p className="text-[10px] text-amber-800/80 dark:text-amber-300/80 font-mono">
                      {testGpsError.contextHint}
                    </p>
                  )}

                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={executeSimpleSosTest}
                      className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry Location Capture</span>
                    </button>
                    {testGpsError.kind === 'INSECURE_CONTEXT' && (
                      <a
                        href="http://localhost:5173"
                        className="px-3 py-1.5 rounded-xl border border-amber-400 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-amber-900 dark:text-amber-200 text-xs font-bold transition-colors"
                      >
                        Open Localhost
                      </a>
                    )}
                  </div>
                </div>
              )}

              {/* STATE 1: IDLE */}
              {dispatchPhase === 'IDLE' && (
                <div className="text-center py-4 space-y-6">
                  {testStep === 'CALL_STEP' && testLocation ? (
                    /* Step 2: Compact Call Action after WhatsApp Trigger */
                    <div className="max-w-md mx-auto p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 shadow-sm space-y-4 animate-in fade-in duration-200 text-left">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-700">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          <FlaskConical className="w-3.5 h-3.5 text-amber-500" />
                          <span>Emergency SOS Test</span>
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 font-bold">
                          {EMERGENCY_TEST_PHONE}
                        </span>
                      </div>

                      {/* Step 1 Status */}
                      <div className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            Step 1: WhatsApp opened with location link
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            Prepared message addressed to {EMERGENCY_TEST_PHONE}. Review and send the message in WhatsApp.
                          </p>
                          <span className="inline-block mt-1 font-mono text-[10px] text-teal-600 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/50 px-2 py-0.5 rounded border border-teal-200 dark:border-teal-800">
                            GPS: {testLocation.lat.toFixed(5)}, {testLocation.lng.toFixed(5)}
                          </span>
                        </div>
                      </div>

                      {/* Step 2 Call Action */}
                      <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/60 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            Step 2: Initiate Phone Call
                          </span>
                          <span className="text-[10px] text-slate-400">Explicit confirmation</span>
                        </div>
                        <a
                          href={`tel:${EMERGENCY_TEST_PHONE}`}
                          onClick={() => setTestCallInitiated(true)}
                          className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                        >
                          <PhoneCall className="w-4 h-4" />
                          <span>Call Test Number ({EMERGENCY_TEST_PHONE})</span>
                        </a>
                        <p className="text-[10px] text-slate-400 text-center">
                          Clicking opens device dialer. LifeLink never places automatic phone calls.
                        </p>

                        {testCallInitiated && (
                          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs flex items-center gap-2">
                            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>Dialer opened on your device. Complete call in phone app.</span>
                          </div>
                        )}
                      </div>

                      {/* Footer Controls */}
                      <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between text-xs">
                        <button
                          type="button"
                          onClick={handleReopenWhatsApp}
                          className="text-teal-600 dark:text-teal-400 font-semibold hover:underline cursor-pointer flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Re-open WhatsApp</span>
                        </button>
                        <button
                          type="button"
                          onClick={resetTestState}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer"
                        >
                          Done / Reset
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Standard Main SOS Button Interface */
                    <div>
                      {testGpsLoading ? (
                        <div className="py-6 space-y-3">
                          <HeartbeatLoader size="large" strokeColor="#e11d48" />
                          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Acquiring high-accuracy GPS coordinates...
                          </p>
                          <span className="text-[11px] text-slate-400">
                            Please approve browser location permission if prompted.
                          </span>
                        </div>
                      ) : (
                        <>
                          <div>
                            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-slate-100">
                              {isTestModeActive ? 'Emergency SOS (Test Mode)' : 'Tap to Initiate Code Red Dispatch'}
                            </h2>
                            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 max-w-md mx-auto leading-relaxed">
                              {isTestModeActive
                                ? `Captures GPS, opens WhatsApp with location link to ${EMERGENCY_TEST_PHONE}, and offers phone call. Real ambulance operators are never notified.`
                                : 'Transmits high-priority emergency alert with your GPS coordinates and medical record to the nearest ambulance and hospital ER trauma team.'}
                            </p>
                          </div>

                          {/* Existing Main SOS Button */}
                          <div className="flex justify-center py-2">
                            <button
                              type="button"
                              onClick={isTestModeActive ? executeSimpleSosTest : startSosCountdown}
                              disabled={testGpsLoading}
                              className="group relative w-48 h-48 sm:w-52 sm:h-52 rounded-full bg-gradient-to-tr from-rose-700 via-rose-600 to-red-500 text-white flex flex-col items-center justify-center shadow-2xl shadow-rose-600/35 hover:shadow-rose-600/50 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 cursor-pointer border-4 border-white/20 select-none"
                              aria-label={isTestModeActive ? 'Activate Emergency SOS Test' : 'Activate Emergency SOS'}
                            >
                              {/* Subtle pulse ring */}
                              <span className="absolute inset-0 rounded-full bg-rose-500/20 animate-ping pointer-events-none"></span>

                              <div className="w-14 h-14 rounded-2xl bg-white/15 flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
                                <ShieldAlert className="w-8 h-8 text-white" />
                              </div>
                              <span className="text-3xl font-black tracking-widest uppercase font-mono">SOS</span>
                              <span className="text-[10px] uppercase font-bold tracking-wider text-rose-100 mt-1">
                                {isTestModeActive ? 'Test Mode (+918669202393)' : 'Tap for Help'}
                              </span>
                            </button>
                          </div>

                          <p className="text-[11px] text-slate-400 dark:text-slate-500">
                            {isTestModeActive
                              ? 'Safe Test Mode Active: Opens WhatsApp & offers dialer link. Zero real ambulance dispatches.'
                              : 'Includes a 10-second cancellable safety window before live broadcast.'}
                          </p>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* STATE 2: 10-SECOND CANCELLABLE CONFIRMATION COUNTDOWN */}
              {dispatchPhase === 'COUNTDOWN' && (
                <div className="text-center py-6 space-y-5 animate-in zoom-in-95 duration-200">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-extrabold">
                    <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></span>
                    <span>Safety Delay Active</span>
                  </div>

                  <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100">
                    Broadcasting Emergency in {countdownSeconds}s
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                    Press Cancel below or tap <kbd className="px-1.5 py-0.5 bg-slate-200 dark:bg-slate-800 rounded font-mono text-[10px]">Esc</kbd> if this was triggered accidentally.
                  </p>

                  {/* Circular countdown visual */}
                  <div className="flex justify-center my-4">
                    <div className="w-32 h-32 rounded-full bg-rose-50 dark:bg-rose-950/50 border-4 border-rose-500 flex flex-col items-center justify-center shadow-lg shadow-rose-500/20">
                      <span className="text-4xl font-black text-rose-600 dark:text-rose-400 font-mono">
                        {countdownSeconds}
                      </span>
                      <span className="text-[10px] font-bold uppercase text-slate-400">Seconds</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-center gap-3 max-w-xs mx-auto">
                    <button
                      type="button"
                      onClick={cancelSosCountdown}
                      className="w-full h-11 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <X className="w-4 h-4" />
                      <span>Cancel (Stop Dispatch)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => executeFinalDispatch('SOS')}
                      className="w-full h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-1.5 shadow-md shadow-rose-600/20"
                    >
                      <span>Dispatch Now</span>
                    </button>
                  </div>
                </div>
              )}

              {/* STATE 3: DISPATCHING */}
              {dispatchPhase === 'DISPATCHING' && (
                <div className="text-center py-10 space-y-4">
                  <div className="flex justify-center">
                    <HeartbeatLoader size="large" />
                  </div>
                  <h3 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
                    Transmitting Emergency Packet...
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                    Contacting nearest certified ambulance rigs and alerting trauma centers. Please keep LifeLink open.
                  </p>
                </div>
              )}

              {/* STATE 4: ERROR / OFFLINE FALLBACK */}
              {dispatchPhase === 'ERROR' && (
                <div className="text-center py-8 space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
                    <AlertCircle className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                    Dispatch Could Not Be Completed
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                    {dispatchError || 'Unable to confirm ambulance dispatch. Please retry or call 112 directly.'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDispatchError(null);
                        setDispatchPhase('IDLE');
                      }}
                      className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-bold text-xs uppercase tracking-wider cursor-pointer"
                    >
                      Try Again
                    </button>
                    <a
                      href="tel:112"
                      className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider"
                    >
                      Call 112 Emergency
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom: Demo Mode Toggle and Verification Integrity */}
            {isDemoSimulation && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200 flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  <strong>TEST / DEMO DISPATCH ENABLED:</strong> SOS offers route strictly to isolated demo drivers &amp; vehicles (never real ambulance operators). Location reflects genuine browser GPS when permitted.
                </span>
              </div>
            )}

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isDemoSimulation}
                  disabled={isDemoUser}
                  onChange={(e) => {
                    if (!isDemoUser) setIsDemoSimulation(e.target.checked);
                  }}
                  className="rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer disabled:opacity-60"
                />
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Safe Demo Dispatch Mode (demo drivers &amp; vehicles only — never use for real emergencies)
                </span>
              </label>

              <span className="text-[11px] font-semibold text-slate-400 font-mono">
                Protocol: ISO-22320 Emergency
              </span>
            </div>
          </div>

          {/* RIGHT COLUMN: STRUCTURED AMBULANCE REQUEST PANEL (5 COLS) */}
          <div className="lg:col-span-5 p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xl shadow-slate-950/5 flex flex-col justify-between space-y-5">
            <div>
              <div className="mb-4">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                    Emergency Category
                  </h3>
                  <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                    Prioritizes Fleet Matching
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(['GENERAL', 'CARDIAC', 'TRAUMA', 'RESPIRATORY'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setEmergencyCategory(cat);
                        if (cat === 'CARDIAC' || cat === 'TRAUMA') setAmbulanceTier('ADVANCED_LIFE_SUPPORT');
                        else if (cat === 'RESPIRATORY') setAmbulanceTier('OXYGEN_SUPPORT');
                      }}
                      className={`px-2 py-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${emergencyCategory === cat
                        ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-700 dark:text-rose-300'
                        : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                  Ambulance Support Tier
                </h3>
                <span className="text-[10px] font-semibold text-teal-600 dark:text-teal-400">
                  Select Required Care Level
                </span>
              </div>

              {/* Ambulance Category Cards */}
              <div className="space-y-2.5">
                {[
                  {
                    tier: 'BASIC_LIFE_SUPPORT' as const,
                    title: 'Basic Life Support (BLS)',
                    desc: 'Emergency stretcher, vital signs monitoring, basic fracture splints & certified EMT.',
                    badge: 'Standard Emergency',
                    accent: 'border-teal-500 text-teal-600',
                  },
                  {
                    tier: 'ADVANCED_LIFE_SUPPORT' as const,
                    title: 'Advanced Life Support (ALS)',
                    desc: 'Ventilator, defibrillator, cardiac ECG monitor & specialized critical care paramedic.',
                    badge: 'Cardiac & Trauma',
                    accent: 'border-rose-500 text-rose-600',
                  },
                  {
                    tier: 'OXYGEN_SUPPORT' as const,
                    title: 'Oxygen Support Vehicle',
                    desc: 'Continuous flow medical oxygen, nebulizer & pulse oximetry respiratory technician.',
                    badge: 'Respiratory Critical',
                    accent: 'border-blue-500 text-blue-600',
                  },
                ].map((item) => {
                  const isSelected = ambulanceTier === item.tier;
                  return (
                    <div
                      key={item.tier}
                      onClick={() => setAmbulanceTier(item.tier)}
                      className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${isSelected
                        ? 'border-teal-500 bg-teal-50/40 dark:bg-teal-950/30 ring-2 ring-teal-500/20 shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40'
                        }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </span>
                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border ${isSelected ? item.accent : 'border-slate-200 dark:border-slate-700 text-slate-500'}`}>
                          {item.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Medical Profile Consent Attachment */}
              <div className="mt-4 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-teal-600" />
                    <span>Attach Emergency Medical Record</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={includeMedicalProfile}
                    onChange={(e) => setIncludeMedicalProfile(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer"
                  />
                </div>

                {hasMedicalNotes ? (
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
                    <div>
                      <span className="text-[10px] text-slate-400 block">Blood Group:</span>
                      <strong className="text-slate-800 dark:text-slate-200 font-bold">{medProfile?.bloodGroup || 'Not recorded'}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Known Allergies:</span>
                      <strong className="text-slate-800 dark:text-slate-200 font-bold truncate block">{medProfile?.allergies || 'None reported'}</strong>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 pt-1">
                    No voluntary medical conditions on file. You can configure this in your Medical Profile.
                  </p>
                )}
              </div>

              {/* Optional brief accessibility note */}
              <div className="mt-3">
                <input
                  type="text"
                  value={customDispatchNote}
                  onChange={(e) => setCustomDispatchNote(e.target.value)}
                  placeholder="Optional note for paramedics (e.g. 2nd floor, wheelchair needed)..."
                  className="w-full h-9 px-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-teal-500"
                />
              </div>
            </div>

            {/* Standard Request Ambulance Action */}
            <div className="pt-3">
              <button
                type="button"
                onClick={() => setSosSubTab('BOOK_AMBULANCE')}
                disabled={dispatchPhase !== 'IDLE'}
                className="w-full h-11 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 font-bold text-xs uppercase tracking-wider transition-all shadow-md active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <span>Structured Ambulance Booking</span>
                <Send className="w-3.5 h-3.5" />
              </button>
              <p className="text-[10px] text-center text-slate-400 mt-2">
                Set pickup pin, destination hospital &amp; dispatch tier.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 4.5 SUB-TAB 'BOOK_AMBULANCE': STRUCTURED PATIENT AMBULANCE BOOKING */}
      {!activeTrip && sosSubTab === 'BOOK_AMBULANCE' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 p-6 sm:p-7 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xl shadow-slate-950/5 space-y-5">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-teal-600 dark:text-teal-400 block">
                  Scheduled / Non-SOS Medical Transport
                </span>
                <h2 className="text-xl font-extrabold text-slate-900 dark:text-slate-100 mt-0.5">
                  Book Verified Ambulance
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Select pickup point, destination hospital, and required equipment tier.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSosSubTab('SOS')}
                className="text-xs font-bold text-rose-600 hover:underline cursor-pointer shrink-0"
              >
                Need Instant SOS?
              </button>
            </div>

            {dispatchPhase === 'ERROR' && dispatchError && (
              <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2 flex-1">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-2">
                    <p className="font-bold">{dispatchError}</p>
                    <a
                      href="tel:112"
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold"
                    >
                      <Phone className="w-3 h-3" />
                      <span>Call 112 Emergency</span>
                    </a>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDispatchPhase('IDLE');
                    setDispatchError(null);
                  }}
                  className="text-[11px] font-bold underline cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Step 1: Pickup Location */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  1. Pickup Coordinates / Address
                </label>
                <button
                  type="button"
                  onClick={onRequestLocation}
                  disabled={locLoading}
                  className="text-[11px] font-bold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  {locLoading ? 'Detecting GPS...' : 'Use Live GPS'}
                </button>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                    {isValidCoordinate(lat, lng) ? `${lat!.toFixed(5)}, ${lng!.toFixed(5)}` : 'Location not set'}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500">
                    {geoPermission === 'GRANTED' ? 'GPS Verified' : 'Map / Address Pin'}
                  </span>
                </div>
                <input
                  type="text"
                  value={addressQuery}
                  onChange={(e) => handleAddressSearch(e.target.value)}
                  placeholder="Search Nagpur locality or street pickup (or click the map on the right)..."
                  className="w-full h-9 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-teal-500"
                />
                {addressResults.length > 0 && (
                  <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                    {addressResults.map((item, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSelectAddress(item)}
                        className="w-full text-left p-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">{item.displayName}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Step 2: Destination Hospital */}
            <div className="space-y-1.5">
              <label className="text-xs font-extrabold uppercase tracking-wider text-slate-500 block">
                2. Destination Hospital (Optional)
              </label>
              <select
                value={bookingHospitalId}
                onChange={(e) => {
                  const id = e.target.value;
                  setBookingHospitalId(id);
                  if (id) onSelectHospital(id);
                }}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-none focus:border-teal-500"
              >
                <option value="">Nearest Eligible Hospital (Automatic)</option>
                {(nearbyHospitals || []).map((hosp: any) => (
                  <option key={hosp.id} value={hosp.id}>
                    {hosp.name} {hosp.locality ? `— ${hosp.locality}` : ''}
                    {hosp.distanceKm !== undefined && hosp.distanceKm !== null ? ` (${hosp.distanceKm} km)` : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Step 3: Care Tier & Notes */}
            <div className="space-y-2">
              <label className="text-xs font-extrabold uppercase tracking-wider text-slate-500 block">
                3. Ambulance Care Tier
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'BASIC_LIFE_SUPPORT', title: 'BLS Unit', sub: 'Basic transport' },
                  { id: 'ADVANCED_LIFE_SUPPORT', title: 'ALS ICU', sub: 'Ventilator & cardiac' },
                  { id: 'OXYGEN_SUPPORT', title: 'O2 Support', sub: 'Oxygen cylinder' },
                ].map((tier) => (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => setAmbulanceTier(tier.id as any)}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${ambulanceTier === tier.id
                      ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200 ring-1 ring-teal-500'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                      }`}
                  >
                    <p className="text-xs font-extrabold">{tier.title}</p>
                    <p className="text-[10px] opacity-80">{tier.sub}</p>
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={customDispatchNote}
                onChange={(e) => setCustomDispatchNote(e.target.value)}
                placeholder="Patient mobility note, floor number, or stretcher request..."
                className="w-full h-9 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-teal-500"
              />
            </div>

            <button
              type="button"
              onClick={() => executeFinalDispatch('STANDARD', bookingHospitalId || undefined, ambulanceTier)}
              disabled={dispatchPhase !== 'IDLE'}
              className="w-full h-11 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-extrabold text-xs uppercase tracking-wider transition-all shadow-lg shadow-teal-600/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Ambulance className="w-4 h-4" />
              <span>{dispatchPhase === 'DISPATCHING' ? 'Dispatching Unit...' : 'Confirm Ambulance Booking'}</span>
            </button>
          </div>

          {/* Interactive Pin-on-Map & Destination Preview */}
          <div className="lg:col-span-6 p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                  Interactive Pickup & Destination Map
                </h3>
                <p className="text-[11px] text-slate-500">
                  Click anywhere on the map to adjust your pickup pin.
                </p>
              </div>
              <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                Pin: {isValidCoordinate(lat, lng) ? `${lat!.toFixed(4)}, ${lng!.toFixed(4)}` : 'Pending'}
              </span>
            </div>
            <div className="h-80 sm:h-96 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
              <LeafletMap
                center={isValidCoordinate(lat, lng) ? [lat!, lng!] : undefined}
                zoom={13}
                patientLoc={isValidCoordinate(lat, lng) ? [lat!, lng!] : null}
                hospitals={nearbyHospitals || []}
                ambulances={nearbyAmbulances || []}
                ambulanceProviders={ambulanceProviders}
                selectedHospitalId={bookingHospitalId || selectedHospital?.id || undefined}
                onSelectHospital={(hId) => {
                  setBookingHospitalId(hId);
                  onSelectHospital(hId);
                }}
                onMapClick={(coords) => {
                  onSetCoords(coords.lat, coords.lng);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* 5. SUB-TAB 'AI_TRIAGE': AI SYMPTOM-SPECIALIST ROUTER */}
      {!activeTrip && sosSubTab === 'AI_TRIAGE' && (
        <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xl shadow-slate-950/5 space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span className="text-xs font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400">
                  Intelligent Clinical Routing
                </span>
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                Symptom-Specialist & Hospital Matcher
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Analyze acute symptoms to direct your transport to a hospital with matching specialist departments and available ICU beds.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSosSubTab('SOS')}
              className="text-xs font-semibold text-slate-500 hover:underline"
            >
              Back to Emergency SOS
            </button>
          </div>

          <form onSubmit={handleSymptomTriage} className="space-y-4 max-w-2xl">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Describe Current Symptoms
              </label>
              <textarea
                required
                rows={3}
                value={symptomInput}
                onChange={(e) => setSymptomInput(e.target.value)}
                placeholder="Describe your condition in detail (e.g. intense crushing chest pressure for 20 mins, radiating to left arm, sweating, shortness of breath)..."
                className="w-full p-3.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={triageLoading || !symptomInput.trim()}
                className="h-10 px-5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs uppercase tracking-wider transition-all shadow-md shadow-teal-600/20 active:scale-[0.99] flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {triageLoading ? (
                  <>
                    <HeartbeatLoader size="small" strokeColor="#ffffff" />
                    <span>Analyzing Clinical Guidelines...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Match Specialty & Hospital</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setSymptomInput('')}
                className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Clear
              </button>
            </div>
          </form>

          {/* Clinical Triage Result Card */}
          {triageResult && (
            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-4 max-w-2xl animate-in fade-in duration-200">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 dark:border-slate-700/60">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Identified Medical Specialty
                </span>
                <span className="text-xs font-mono font-extrabold px-2.5 py-1 rounded bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-200 border border-teal-200 dark:border-teal-800">
                  {triageResult.specialty || 'Emergency Medicine'}
                </span>
              </div>

              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed italic">
                {triageResult.analysis}
              </p>

              {/* Recommended Hospital */}
              {triageResult.hospitals && triageResult.hospitals.length > 0 ? (
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 space-y-2">
                  <div className="flex items-center justify-between">
                    <strong className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Recommended Destination: {triageResult.hospitals[0].name}
                    </strong>
                    <span className="text-xs font-mono font-bold text-teal-600">
                      {triageResult.hospitals[0].distanceKm} km away
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Available Verified Beds: {triageResult.hospitals[0].availableBeds} • Mapped Specialty Coverage Active
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      executeFinalDispatch('SOS', triageResult.hospitals[0].id, triageResult.recommendedTier)
                    }
                    className="w-full h-10 mt-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider transition-all shadow-md shadow-rose-600/20 active:scale-[0.99] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Dispatch Emergency Transport to {triageResult.hospitals[0].name}</span>
                  </button>
                </div>
              ) : (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  No verified partner hospital currently reporting open beds for this specialty within the pilot perimeter. Please use the 112 hotline.
                </p>
              )}

              <p className="text-[10px] text-slate-400 leading-tight">
                Disclaimer: LifeLink AI Symptom Router supports triage coordination based on emergency medicine guidelines. It is not a substitute for clinical diagnosis.
              </p>
            </div>
          )}
        </div>
      )}

      {/* 6. VERIFIED HOSPITAL NETWORK & AMBULANCE RADAR */}
      {!activeTrip && (
        <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xl shadow-slate-950/5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <h3 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                  Verified Hospital Network & Ambulance Radar
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Real-time OpenStreetMap grid of certified trauma centers and active ambulance rigs.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsMapExpanded(!isMapExpanded)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {isMapExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                <span>{isMapExpanded ? 'Collapse Map' : 'Expand Map'}</span>
              </button>
            </div>
          </div>

          {/* Interactive Leaflet Map Container */}
          <div ref={mapContainerRef} className={`w-full rounded-2xl overflow-hidden border border-slate-200/90 dark:border-slate-800 shadow-inner transition-all duration-300 ${isMapExpanded ? 'h-[500px]' : 'h-80 sm:h-96'}`}>
            <LeafletMap
              patientLoc={isValidCoordinate(lat, lng) ? [lat!, lng!] : null}
              hospitals={nearbyHospitals}
              ambulances={nearbyAmbulances}
              ambulanceProviders={ambulanceProviders}
              selectedHospitalId={selectedHospital?.id}
              selectedAmbulanceProviderId={selectedAmbulanceProviderId || undefined}
              onSelectHospital={handleSelectFromMap}
              onSelectAmbulanceProvider={handleSelectAmbulanceFromMap}
              onMapClick={(coords) => onSetCoords(coords.lat, coords.lng)}
              zoom={13}
            />
          </div>

          {/* Facilities and Ambulance Stations List below map */}
          <div className="pt-2">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-3">
              {/* Category Tab Switch */}
              <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={() => setFacilityViewTab('HOSPITALS')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${facilityViewTab === 'HOSPITALS'
                    ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                >
                  <Building2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Verified Hospitals ({nearbyHospitals.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFacilityViewTab('AMBULANCE_DESKS')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${facilityViewTab === 'AMBULANCE_DESKS'
                    ? 'bg-white dark:bg-slate-900 text-purple-700 dark:text-purple-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                >
                  <Ambulance className="w-3.5 h-3.5 text-purple-600" />
                  <span>Ambulance Stations ({ambulanceProviders.length})</span>
                </button>
              </div>

              <span className="text-[10px] text-slate-400 font-mono">
                Click any card to focus map at Zoom 16 street view
              </span>
            </div>

            {/* TAB CONTENT: HOSPITALS */}
            {facilityViewTab === 'HOSPITALS' && (
              <>
                {loadingHospitals ? (
                  <div className="py-8 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                    <HeartbeatLoader size="small" />
                    <span>Scanning verified hospital directory...</span>
                  </div>
                ) : nearbyHospitals.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-center text-xs text-slate-400">
                    No hospitals detected within 35 km of current pin. Click anywhere on the map to set a new location.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-72 overflow-y-auto pr-1">
                    {nearbyHospitals.map((h: any) => {
                      const isSelected = selectedHospital?.id === h.id;
                      const isPartner = h.isLifeLinkPartner !== false;
                      const hasValidCoords =
                        typeof h.lat === 'number' &&
                        typeof h.lng === 'number' &&
                        !isNaN(h.lat) &&
                        !isNaN(h.lng) &&
                        h.lat !== 0 &&
                        h.lng !== 0;

                      const straightLineDist =
                        hasValidCoords && typeof lat === 'number' && typeof lng === 'number'
                          ? calculateHaversineDistanceKm(lat, lng, h.lat, h.lng)
                          : null;

                      return (
                        <div
                          id={`sos-hospital-${h.id}`}
                          key={h.id}
                          onClick={() => handleSelectHospital(h.id)}
                          className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${isSelected
                            ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/30 ring-2 ring-emerald-500/20 shadow-md'
                            : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700'
                            }`}
                        >
                          <div>
                            {isSelected && (
                              <div className="mb-2 bg-emerald-600 text-white text-4xs font-black uppercase tracking-wider px-2 py-0.5 rounded-md flex items-center gap-1 w-fit">
                                <MapPin className="w-2.5 h-2.5" />
                                <span>Selected • Zoom 16</span>
                              </div>
                            )}
                            <div className="flex items-start justify-between gap-1 mb-1">
                              <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 line-clamp-1">
                                {h.name}
                              </h4>
                            </div>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1 mb-1.5">
                              {h.address || h.locality}
                            </p>
                            <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 mb-2">
                              {straightLineDist !== null
                                ? `Straight-line: ${straightLineDist} km from your pin`
                                : 'Distance unavailable'}
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-slate-700/60 text-[10px]">
                            <span className={`font-semibold ${isPartner ? 'text-emerald-600 dark:text-emerald-400' : 'text-blue-600 dark:text-blue-400'}`}>
                              {isPartner ? `Beds: ${h.availableBeds ?? 'Available'}` : 'Directory Listed'}
                            </span>
                            {h.contactNumber && (
                              <a
                                href={`tel:${h.contactNumber}`}
                                onClick={(e) => e.stopPropagation()}
                                className="font-bold text-teal-600 dark:text-teal-400 hover:underline"
                              >
                                Call ER
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* TAB CONTENT: AMBULANCE DISPATCH DESKS */}
            {facilityViewTab === 'AMBULANCE_DESKS' && (
              <div className="space-y-3">
                {/* 108 MEMS Emergency Call Banner */}
                <div className="p-3.5 rounded-2xl bg-gradient-to-r from-red-600 to-rose-700 text-white shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                      <PhoneCall className="w-5 h-5 text-white animate-pulse" />
                    </div>
                    <div>
                      <div className="text-xs font-black tracking-wide uppercase flex items-center gap-2">
                        <span>Free Government 108 Emergency Helpline</span>
                        <span className="text-[9px] bg-white text-red-700 font-extrabold px-1.5 py-0.5 rounded-md">24x7 TOLL FREE</span>
                      </div>
                      <p className="text-2xs text-red-100 mt-0.5">
                        Maharashtra Emergency Medical Services (MEMS) central control room dispatch across all 14 tehsils.
                      </p>
                    </div>
                  </div>
                  <a
                    href="tel:108"
                    className="px-4 py-2 rounded-xl bg-white text-red-700 hover:bg-red-50 text-xs font-black shadow-sm flex items-center gap-1.5 transition-all self-end sm:self-center shrink-0 cursor-pointer"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Call 108 Now</span>
                  </a>
                </div>

                {loadingAmbulanceProviders ? (
                  <div className="py-8 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                    <HeartbeatLoader size="small" />
                    <span>Loading verified ambulance dispatch desks...</span>
                  </div>
                ) : ambulanceProviders.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-center text-xs text-slate-400">
                    No verified ambulance providers loaded.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-72 overflow-y-auto pr-1">
                    {ambulanceProviders.map((amb) => {
                      const isSelected = selectedAmbulanceProviderId === amb.id;
                      const isHelpline = amb.isHelpline;

                      return (
                        <div
                          id={`sos-ambulance-${amb.id}`}
                          key={amb.id}
                          onClick={() => handleSelectAmbulanceCard(amb.id)}
                          className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${isSelected
                            ? 'border-purple-500 bg-purple-50/40 dark:bg-purple-950/30 ring-2 ring-purple-500/20 shadow-md'
                            : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700'
                            }`}
                        >
                          <div>
                            {isSelected && (
                              <div className="mb-2 bg-purple-600 text-white text-4xs font-black uppercase tracking-wider px-2 py-0.5 rounded-md flex items-center gap-1 w-fit">
                                <MapPin className="w-2.5 h-2.5" />
                                <span>Selected Station • Zoom 16</span>
                              </div>
                            )}
                            <div className="flex items-start justify-between gap-1 mb-1">
                              <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 line-clamp-1">
                                {amb.name}
                              </h4>
                            </div>
                            <div className="flex items-center gap-1.5 mb-1">
                              <span className={`text-4xs font-bold px-1.5 py-0.5 rounded ${isHelpline
                                ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                : amb.operatorType === 'HOSPITAL_OPERATED'
                                  ? 'bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300'
                                  : amb.operatorType === 'NGO_CHARITABLE'
                                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                }`}>
                                {isHelpline ? 'Govt Helpline' : amb.operatorType === 'HOSPITAL_OPERATED' ? 'Hospital Fleet' : amb.operatorType === 'NGO_CHARITABLE' ? 'NGO / Charitable' : 'Private 24x7'}
                              </span>
                              <span className="text-3xs text-slate-400 truncate">
                                {amb.locality}
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1 mb-1">
                              {amb.address}
                            </p>
                            <div className="text-[10px] font-semibold text-purple-600 dark:text-purple-400 mb-2">
                              {amb.distanceLabel || 'Distance unavailable'}
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-slate-700/60 text-[10px]">
                            <span className="font-semibold text-slate-500 dark:text-slate-400 truncate max-w-[120px]">
                              {amb.advertisedIcuOrVentilatorCapability ? '✓ ICU / Ventilator' : '✓ Basic Transport'}
                            </span>
                            <a
                              href={`tel:${amb.contactNumber}`}
                              onClick={(e) => e.stopPropagation()}
                              className="font-bold px-2 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white flex items-center gap-1 transition-all shadow-xs"
                            >
                              <Phone className="w-3 h-3" />
                              <span>Call {amb.contactNumber}</span>
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default EmergencySosSection;

