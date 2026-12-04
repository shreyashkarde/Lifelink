import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { DriverHeader } from '../components/driver/DriverHeader';
import { DriverOverviewSection } from '../components/driver/DriverOverviewSection';
import { DriverDispatchSection } from '../components/driver/DriverDispatchSection';
import { DriverProfileSection } from '../components/driver/DriverProfileSection';
import { DriverVehicleSection } from '../components/driver/DriverVehicleSection';
import { DriverMoreInfoSection } from '../components/driver/DriverMoreInfoSection';
import type {
  ActiveDispatch,
  DriverFleetVehicle,
  DriverProfileData,
  DriverTab,
  DriverTripHistoryItem,
  GpsPermissionState,
  GpsStatus,
  OnboardingStatus,
  PendingOffer,
} from '../components/driver/DriverTypes';

function playSirenBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(520, ctx.currentTime + 0.32);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignore autoplay / AudioContext blocks cleanly
  }
}

export const DriverDashboard: React.FC = () => {
  const { user, token, logout, updateUser, refreshUser, apiFetch } = useAuth();
  const { socket, connected: socketConnected, reconnect: reconnectSocket } = useSocket();
  const { isOnline, isServerReachable, lastSyncFormatted, checkConnection } = useNetworkStatus();

  const [activeTab, setActiveTab] = useState<DriverTab>('DISPATCH');

  // Authoritative backend operational state
  const [driverProfile, setDriverProfile] = useState<DriverProfileData | null>(
    (user?.driverProfile as DriverProfileData | undefined) ?? null
  );
  const [onboardingStatus, setOnboardingStatus] = useState<OnboardingStatus | null>(null);
  const [fleetVehicle, setFleetVehicle] = useState<DriverFleetVehicle | null>(null);
  const [pendingOffers, setPendingOffers] = useState<PendingOffer[]>([]);
  const [socketOfferRequest, setSocketOfferRequest] = useState<PendingOffer | null>(null);
  const [activeDispatch, setActiveDispatch] = useState<ActiveDispatch | null>(null);
  const [bayAssignment, setBayAssignment] = useState<{ hospitalName: string; bayName: string } | null>(null);

  const [isOnDuty, setIsOnDuty] = useState<boolean>(Boolean(user?.ambulance?.isAvailable));
  const [dutyUpdating, setDutyUpdating] = useState(false);
  const [dutyError, setDutyError] = useState<string | null>(null);

  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Verified Trip History (genuine records only)
  const [tripHistory, setTripHistory] = useState<DriverTripHistoryItem[]>([]);
  const [tripHistoryLoading, setTripHistoryLoading] = useState(false);

  // Genuine device GPS state (never simulated or hardcoded)
  const [driverLoc, setDriverLoc] = useState<[number, number] | null>(null);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [gpsLastUpdated, setGpsLastUpdated] = useState<number | null>(null);
  const [gpsPermission, setGpsPermission] = useState<GpsPermissionState>('unknown');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsUploadError, setGpsUploadError] = useState<string | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);

  const lastGpsPushRef = useRef<number>(0);
  const bufferedFixRef = useRef<{ lat: number; lng: number; speedMps: number | null; accuracy?: number | null } | null>(null);
  const lastDispatchedSyncIdRef = useRef<string | null>(null);
  const pushGpsRef = useRef<(lat: number, lng: number, speedMps: number | null, accuracyMeters?: number | null, force?: boolean) => void>(() => {});

  const gpsStatus: GpsStatus = useMemo(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return 'UNAVAILABLE';
    if (gpsPermission === 'denied') return 'DENIED';
    if (driverLoc) return 'ACTIVE';
    return 'IDLE';
  }, [driverLoc, gpsPermission]);

  const mapTripToActiveDispatch = useCallback((trip: any): ActiveDispatch | null => {
    if (!trip || !trip.request) return null;
    const req = trip.request;
    const prof = req.patient?.patientProfile;
    const hosp = trip.hospital || req.hospital || null;
    return {
      source: 'TRIP',
      id: trip.id,
      tripId: trip.id,
      requestId: trip.requestId || req.id,
      status: trip.status || req.status || 'ACCEPTED',
      isDemo: Boolean(trip.isDemo || req.isDemo),
      emergencyType: req.emergencyType || req.type,
      priorityScore: req.severityScore,
      createdAt: trip.createdAt || req.createdAt,
      pickupLat: req.pickupLat,
      pickupLng: req.pickupLng,
      pickupAddress: req.pickupAddress,
      destinationAddress: trip.destinationAddress || req.destinationAddress || null,
      notes: req.symptoms,
      patient: req.patient
        ? {
          name: req.patient.name,
          phone: req.patient.phone,
          bloodGroup: prof?.bloodGroup,
          allergies: prof?.allergies,
          medicalNotes: prof?.medicalNotes,
        }
        : undefined,
      hospital: hosp,
    };
  }, []);

  const mapRequestToActiveDispatch = useCallback((req: any): ActiveDispatch | null => {
    if (!req) return null;
    const prof = req.patient?.patientProfile;
    return {
      source: 'REQUEST',
      id: req.id,
      requestId: req.id,
      status: req.status || 'ACCEPTED',
      isDemo: Boolean(req.isDemo),
      emergencyType: req.emergencyType || req.type,
      createdAt: req.createdAt,
      pickupLat: req.pickupLat,
      pickupLng: req.pickupLng,
      pickupAddress: req.pickupAddress,
      destinationAddress: req.destinationAddress || null,
      notes: req.notes,
      patient: req.patient
        ? {
          name: req.patient.name,
          phone: req.patient.phone,
          bloodGroup: prof?.bloodGroup,
          allergies: prof?.allergies,
          medicalNotes: prof?.medicalNotes,
        }
        : undefined,
      hospital: req.hospital || null,
    };
  }, []);

  const syncDriverOperations = useCallback(async () => {
    if (!user) return;
    setRefreshing(true);
    setTripHistoryLoading(true);
    try {
      const [dashboardRes, onboardingRes, fleetRes, activeReqRes, historyRes] = await Promise.allSettled([
        apiFetch('/v1/sos/driver/dashboard'),
        apiFetch('/v1/auth/onboarding-status'),
        apiFetch('/v1/ambulances'),
        apiFetch('/v1/requests/active'),
        apiFetch('/v1/requests/history?includeAll=true'),
      ]);

      if (historyRes.status === 'fulfilled' && Array.isArray(historyRes.value)) {
        setTripHistory(historyRes.value);
      }

      let fallbackVehicle: DriverFleetVehicle | null = null;

      if (dashboardRes.status === 'fulfilled' && dashboardRes.value) {
        const dash = dashboardRes.value;
        if (dash.profile) {
          setDriverProfile(dash.profile);
        }
        if (Array.isArray(dash.pendingOffers)) {
          setPendingOffers(dash.pendingOffers);
        }
        if (dash.ambulance) {
          setIsOnDuty(Boolean(dash.ambulance.isAvailable));
          fallbackVehicle = {
            id: dash.ambulance.id,
            vehicleNumber: dash.ambulance.vehicleNumber,
            type: dash.ambulance.ambulanceType,
            verificationState: dash.ambulance.verificationState,
            verificationStatus: dash.ambulance.verificationStatus,
            registrationDoc: dash.ambulance.registrationDoc,
            licenseDoc: dash.ambulance.licenseDoc,
            licenseNumber: dash.ambulance.licenseNumber,
            owningOrganization: dash.ambulance.hospital
              ? { type: 'HOSPITAL', name: dash.ambulance.hospital.name, phone: dash.ambulance.hospital.phone }
              : dash.ambulance.operator
                ? {
                  type: 'OPERATOR',
                  name: dash.ambulance.operator.name,
                  phone: dash.ambulance.operator.contactNumber || dash.ambulance.operator.phone,
                }
                : null,
            operationalAvailability: {
              isAvailable: Boolean(dash.ambulance.isAvailable),
              maintenanceStatus: dash.ambulance.maintenanceStatus,
              movementStatus: dash.ambulance.movementStatus,
              speedKmH: dash.ambulance.speedKmH,
            },
          };
        }
        if (dash.activeTrip) {
          setActiveDispatch(mapTripToActiveDispatch(dash.activeTrip));
        } else if (activeReqRes.status === 'fulfilled' && activeReqRes.value) {
          setActiveDispatch(mapRequestToActiveDispatch(activeReqRes.value));
        } else {
          setActiveDispatch(null);
        }
      } else if (activeReqRes.status === 'fulfilled') {
        setActiveDispatch(activeReqRes.value ? mapRequestToActiveDispatch(activeReqRes.value) : null);
      }

      if (onboardingRes.status === 'fulfilled' && onboardingRes.value) {
        setOnboardingStatus(onboardingRes.value as OnboardingStatus);
      }

      if (fleetRes.status === 'fulfilled' && Array.isArray(fleetRes.value?.fleet) && fleetRes.value.fleet.length > 0) {
        const firstRig = fleetRes.value.fleet[0] as DriverFleetVehicle;
        setFleetVehicle(firstRig);
        if (typeof firstRig.operationalAvailability?.isAvailable === 'boolean') {
          setIsOnDuty(firstRig.operationalAvailability.isAvailable);
        }
      } else {
        setFleetVehicle(fallbackVehicle);
      }
    } finally {
      setRefreshing(false);
      setTripHistoryLoading(false);
    }
  }, [apiFetch, mapRequestToActiveDispatch, mapTripToActiveDispatch, user]);

  useEffect(() => {
    syncDriverOperations();
  }, [syncDriverOperations]);

  useEffect(() => {
    const handleReconnect = () => {
      syncDriverOperations();
    };
    window.addEventListener('lifelink:reconnected', handleReconnect);
    return () => window.removeEventListener('lifelink:reconnected', handleReconnect);
  }, [syncDriverOperations]);

  // Monitor genuine browser Geolocation Permission & stream GPS fixes when granted
  const pushGpsToBackend = useCallback(
    (lat: number, lng: number, speedMps: number | null, accuracyMeters?: number | null, force = false) => {
      // Duty / Active Dispatch Policy:
      // Live coordinates are only transmitted when on active duty or during an active emergency assignment.
      if (!isOnDuty && !activeDispatch) {
        return;
      }

      const now = Date.now();
      if (!force && now - lastGpsPushRef.current < 4000) return;
      lastGpsPushRef.current = now;

      const cleanAccuracy =
        typeof accuracyMeters === 'number' && !isNaN(accuracyMeters) && accuracyMeters >= 0
          ? Math.round(accuracyMeters)
          : undefined;
      const cleanSpeedKmH = speedMps && speedMps > 0 ? Math.round(speedMps * 3.6) : 0;

      bufferedFixRef.current = { lat, lng, speedMps, accuracy: cleanAccuracy };

      if (socket && socket.connected && user) {
        // Identity derived from verified socket auth token on server
        socket.emit('driver:location_update', {
          requestId: activeDispatch?.requestId,
          lat,
          lng,
          accuracy: cleanAccuracy,
          speedKmH: cleanSpeedKmH,
        });
      }

      if (fleetVehicle || user?.ambulance) {
        apiFetch('/v1/ambulances/location', {
          method: 'PUT',
          body: JSON.stringify({ lat, lng, accuracy: cleanAccuracy, speedKmH: cleanSpeedKmH }),
        })
          .then(() => setGpsUploadError(null))
          .catch(() => {
            setGpsUploadError('Ambulance telemetry sync failed: retrying when online.');
          });
      }

      if (activeDispatch?.tripId) {
        apiFetch(`/v1/sos/trips/${activeDispatch.tripId}/location`, {
          method: 'POST',
          body: JSON.stringify({
            lat,
            lng,
            gpsAccuracy: cleanAccuracy,
            speedKmH: cleanSpeedKmH,
          }),
        })
          .then(() => setGpsUploadError(null))
          .catch(() => {
            setGpsUploadError('Trip route telemetry upload pending connection.');
          });
      }
    },
    [activeDispatch, apiFetch, fleetVehicle, isOnDuty, socket, user]
  );

  useEffect(() => {
    pushGpsRef.current = pushGpsToBackend;
  }, [pushGpsToBackend]);

  // Immediately synchronize an already-permitted GPS fix whenever a new dispatch becomes active
  useEffect(() => {
    const dispatchKey = activeDispatch?.tripId || activeDispatch?.requestId || null;
    if (!dispatchKey) {
      lastDispatchedSyncIdRef.current = null;
      return;
    }
    if (lastDispatchedSyncIdRef.current === dispatchKey) return;
    if (gpsPermission === 'granted' && driverLoc) {
      lastDispatchedSyncIdRef.current = dispatchKey;
      pushGpsToBackend(driverLoc[0], driverLoc[1], bufferedFixRef.current?.speedMps ?? null, gpsAccuracy, true);
    }
  }, [activeDispatch?.tripId, activeDispatch?.requestId, gpsPermission, driverLoc, gpsAccuracy, pushGpsToBackend]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsPermission('unsupported');
      return;
    }

    let watchId: number | null = null;
    let permStatus: PermissionStatus | null = null;

    const startWatch = () => {
      if (watchId !== null) return;
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const coords: [number, number] = [pos.coords.latitude, pos.coords.longitude];
          setDriverLoc(coords);
          setGpsAccuracy(pos.coords.accuracy);
          setGpsLastUpdated(Date.now());
          setGpsError(null);
          setGpsPermission('granted');
          pushGpsRef.current(coords[0], coords[1], pos.coords.speed, pos.coords.accuracy);
        },
        (err) => {
          if (err.code === 1) {
            setGpsPermission('denied');
            setDriverLoc(null);
            setGpsLastUpdated(null);
            setGpsError('Location permission denied. Enable browser location access to transmit real GPS.');
          } else {
            setGpsError(err.message || 'Unable to read GPS signal from device.');
          }
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
      );
    };

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((status) => {
          permStatus = status;
          setGpsPermission(status.state as GpsPermissionState);
          if (status.state !== 'denied') {
            startWatch();
          } else {
            setDriverLoc(null);
            setGpsLastUpdated(null);
            setGpsError('Location permission denied. Enable browser location access in settings.');
          }
          status.onchange = () => {
            setGpsPermission(status.state as GpsPermissionState);
            if (status.state === 'granted') {
              setGpsError(null);
              startWatch();
            } else if (status.state === 'denied') {
              if (watchId !== null) {
                navigator.geolocation.clearWatch(watchId);
                watchId = null;
              }
              setDriverLoc(null);
              setGpsLastUpdated(null);
              setGpsError('Location permission denied. Enable browser location access to transmit real GPS.');
            }
          };
        })
        .catch(() => {
          startWatch();
        });
    } else {
      startWatch();
    }

    return () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
      }
      if (permStatus) {
        permStatus.onchange = null;
      }
    };
  }, []);

  const handleRequestLocate = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsPermission('unsupported');
      setGpsError('Browser Geolocation API is unavailable in this environment.');
      return;
    }
    setLocatingGps(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        setDriverLoc(coords);
        setGpsAccuracy(pos.coords.accuracy);
        setGpsLastUpdated(Date.now());
        setGpsPermission('granted');
        setLocatingGps(false);
        pushGpsToBackend(coords[0], coords[1], pos.coords.speed, pos.coords.accuracy);
      },
      (err) => {
        setLocatingGps(false);
        if (err.code === 1) {
          setGpsPermission('denied');
          setGpsError('Location permission denied in browser settings.');
        } else {
          setGpsError(err.message || 'Unable to acquire device GPS coordinate.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }, [pushGpsToBackend]);

  // Real-time Socket.IO Dispatch Event Handlers
  useEffect(() => {
    if (!socket) return;

    const handleNewRequest = (req: any) => {
      const reqId = req?.id || req?.requestId;
      if (!reqId) return;
      playSirenBeep();
      setSocketOfferRequest({
        id: `socket-${reqId}`,
        requestId: reqId,
        status: 'PENDING',
        isDemo: Boolean(req.isDemo),
        createdAt: req.createdAt,
        request: {
          id: reqId,
          isDemo: Boolean(req.isDemo),
          emergencyType: req.emergencyType || req.type || req.tripType || 'Emergency SOS',
          pickupLat: req.pickupLat,
          pickupLng: req.pickupLng,
          pickupAddress: req.pickupAddress,
          createdAt: req.createdAt,
          patient: req.patient || (req.patientName ? { name: req.patientName, phone: req.patientPhone } : undefined),
          hospital: req.hospital || (req.hospitalName ? { id: req.hospitalId || '', name: req.hospitalName } : undefined),
        },
      });
    };

    const handleDispatchOffer = () => {
      playSirenBeep();
      syncDriverOperations();
    };

    const handleOfferRevoked = () => {
      syncDriverOperations();
    };

    const handleRequestClaimed = (data: { requestId?: string }) => {
      if (data?.requestId) {
        setSocketOfferRequest((prev) => (prev?.requestId === data.requestId ? null : prev));
      }
      syncDriverOperations();
    };

    const handleAcceptSuccess = (data: any) => {
      const req = data?.request || data;
      setActionLoading(false);
      setSocketOfferRequest(null);
      setActiveDispatch(mapRequestToActiveDispatch(req));
      syncDriverOperations();
    };

    const handleAcceptError = (data: { message?: string }) => {
      setActionLoading(false);
      setActionError(data?.message || 'Dispatch could not be accepted.');
      setSocketOfferRequest(null);
      syncDriverOperations();
    };

    const handleTripStatusSuccess = (data: any) => {
      const req = data?.request || data;
      setActionLoading(false);
      if (req?.status === 'COMPLETED') {
        setActiveDispatch(null);
        setBayAssignment(null);
        syncDriverOperations();
      } else if (req) {
        setActiveDispatch((prev) => (prev ? { ...prev, status: req.status } : mapRequestToActiveDispatch(req)));
      }
    };

    const handleCancelled = () => {
      setActiveDispatch(null);
      setSocketOfferRequest(null);
      setBayAssignment(null);
      syncDriverOperations();
    };

    const handleBayAssigned = (data: { hospitalName: string; bayName?: string; assignedBay?: string }) => {
      setBayAssignment({
        hospitalName: data.hospitalName,
        bayName: data.assignedBay || data.bayName || 'ER Bay Assigned',
      });
    };

    const handleHospitalAcknowledged = (data: { hospitalName?: string }) => {
      setBayAssignment((prev) =>
        prev || {
          hospitalName: data.hospitalName || 'Destination Hospital',
          bayName: 'ER Readiness Confirmed',
        }
      );
    };

    const handleTerminalReset = () => {
      setActiveDispatch(null);
      setSocketOfferRequest(null);
      setBayAssignment(null);
      syncDriverOperations();
    };

    socket.on('request:new', handleNewRequest);
    socket.on('dispatch:offer', handleDispatchOffer);
    socket.on('driver_notified', handleDispatchOffer);
    socket.on('dispatch:revoked', handleOfferRevoked);
    socket.on('request:claimed', handleRequestClaimed);
    socket.on('request:accept_success', handleAcceptSuccess);
    socket.on('request:accept_error', handleAcceptError);
    socket.on('trip:status_success', handleTripStatusSuccess);
    socket.on('emergency:cancelled', handleCancelled);
    socket.on('emergency_cancelled', handleTerminalReset);
    socket.on('emergency_completed', handleTerminalReset);
    socket.on('hospital:bay_assigned', handleBayAssigned);
    socket.on('hospital_acknowledged', handleHospitalAcknowledged);

    return () => {
      socket.off('request:new', handleNewRequest);
      socket.off('dispatch:offer', handleDispatchOffer);
      socket.off('driver_notified', handleDispatchOffer);
      socket.off('dispatch:revoked', handleOfferRevoked);
      socket.off('request:claimed', handleRequestClaimed);
      socket.off('request:accept_success', handleAcceptSuccess);
      socket.off('request:accept_error', handleAcceptError);
      socket.off('trip:status_success', handleTripStatusSuccess);
      socket.off('emergency:cancelled', handleCancelled);
      socket.off('emergency_cancelled', handleTerminalReset);
      socket.off('emergency_completed', handleTerminalReset);
      socket.off('hospital:bay_assigned', handleBayAssigned);
      socket.off('hospital_acknowledged', handleHospitalAcknowledged);
    };
  }, [mapRequestToActiveDispatch, socket, syncDriverOperations]);

  const handleToggleDuty = async (targetDuty: boolean) => {
    setDutyError(null);
    setDutyUpdating(true);
    try {
      const updatedAmb = await apiFetch('/v1/ambulances/availability', {
        method: 'PUT',
        body: JSON.stringify({ isAvailable: targetDuty }),
      });
      setIsOnDuty(Boolean(updatedAmb?.isAvailable));
      await Promise.allSettled([refreshUser(), syncDriverOperations()]);
    } catch (err: any) {
      const missing = Array.isArray(err?.data?.missingRequirements)
        ? ` (${err.data.missingRequirements.join(', ')})`
        : '';
      setDutyError(`${err?.message || 'Unable to update duty status.'}${missing}`);
    } finally {
      setDutyUpdating(false);
    }
  };

  const handleAcceptOffer = async (offer: PendingOffer) => {
    setActionError(null);
    setActionLoading(true);
    try {
      if (offer.id.startsWith('socket-')) {
        if (!socket || !socket.connected || !user) {
          throw new Error('Live socket connection unavailable to confirm offer.');
        }
        // Server derives driver identity from verified socket auth token
        socket.emit('request:accept', { requestId: offer.requestId });
        return;
      }

      const res = await apiFetch(`/v1/sos/offers/${offer.id}/accept`, {
        method: 'POST',
      });
      if (res?.trip) {
        setActiveDispatch(mapTripToActiveDispatch(res.trip));
      }
      setSocketOfferRequest(null);
      await syncDriverOperations();
      setActionLoading(false);
    } catch (err: any) {
      setActionLoading(false);
      setActionError(err?.message || 'Failed to accept emergency dispatch offer.');
    }
  };

  const handleDeclineOffer = async (offer: PendingOffer) => {
    setActionError(null);
    setActionLoading(true);
    try {
      if (offer.id.startsWith('socket-')) {
        if (socket && socket.connected && user) {
          socket.emit('request:reject', {
            requestId: offer.requestId,
            reason: 'DRIVER_DECLINED',
          });
        }
        setSocketOfferRequest(null);
        setActionLoading(false);
        return;
      }

      await apiFetch(`/v1/sos/offers/${offer.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'DRIVER_DECLINED' }),
      });
      await syncDriverOperations();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to decline offer.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleAdvanceTripStatus = async (nextStatus: string) => {
    if (!activeDispatch) return;
    setActionError(null);
    setActionLoading(true);
    try {
      if (activeDispatch.source === 'TRIP' && activeDispatch.tripId) {
        const res = await apiFetch(`/v1/sos/trips/${activeDispatch.tripId}/status`, {
          method: 'POST',
          body: JSON.stringify({ status: nextStatus }),
        });
        if (nextStatus === 'COMPLETED') {
          setActiveDispatch(null);
          setBayAssignment(null);
        } else if (res?.trip) {
          setActiveDispatch(mapTripToActiveDispatch(res.trip));
        } else {
          setActiveDispatch((prev) => (prev ? { ...prev, status: nextStatus } : null));
        }
        await syncDriverOperations();
        setActionLoading(false);
        return;
      }

      if (!socket || !socket.connected || !user) {
        throw new Error('Live socket connection unavailable to update dispatch stage.');
      }
      socket.emit('trip:status_update', {
        requestId: activeDispatch.requestId,
        status: nextStatus,
      });
    } catch (err: any) {
      setActionLoading(false);
      setActionError(err?.message || 'Failed to update dispatch phase.');
    }
  };

  const handleSaveProfile = async (payload: {
    name: string;
    phone: string;
    licenseNumber: string;
    licenseExpiry?: string;
    licenseDoc?: string | null;
    registrationDoc?: string | null;
    identityDoc?: string | null;
  }) => {
    const res = await apiFetch('/v1/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });

    if (payload.identityDoc || payload.licenseDoc || payload.registrationDoc) {
      await apiFetch('/v1/onboarding/driver/documents', {
        method: 'PUT',
        body: JSON.stringify({
          identityDoc: payload.identityDoc,
          licenseDoc: payload.licenseDoc,
          registrationDoc: payload.registrationDoc,
        }),
      }).catch(() => {});
    }

    if (res?.user) {
      updateUser({
        name: res.user.name,
        phone: res.user.phone,
        driverProfile: res.driverProfile ?? user?.driverProfile,
        ambulance: res.ambulance ?? user?.ambulance,
      });
    }
    if (res?.driverProfile) {
      setDriverProfile(res.driverProfile);
    }
    await syncDriverOperations();
  };

  const handleRefreshSync = useCallback(async () => {
    reconnectSocket();
    await Promise.allSettled([checkConnection(), syncDriverOperations()]);
  }, [checkConnection, reconnectSocket, syncDriverOperations]);

  // Fallback polling when driver is On Duty or has an active dispatch and socket is temporarily down
  useEffect(() => {
    if (!user || (socketConnected && isOnline && isServerReachable)) return;
    if (!isOnDuty && !activeDispatch && pendingOffers.length === 0) return;

    const timer = setInterval(() => {
      syncDriverOperations();
    }, 8000);
    return () => clearInterval(timer);
  }, [user, socketConnected, isOnline, isServerReachable, isOnDuty, activeDispatch, pendingOffers.length, syncDriverOperations]);

  if (!user) return null;

  const hasActiveAlert = Boolean(activeDispatch || pendingOffers.length > 0 || socketOfferRequest);
  const effectiveVerificationState =
    onboardingStatus?.verificationState || driverProfile?.verificationState || user.driverProfile?.verificationState;

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 pb-20 md:pb-8 transition-colors">
      {(user?.isDemoSession || user?.email?.toLowerCase().endsWith('@lifelink.demo')) && (
        <div className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-300 dark:border-amber-800 px-3 py-2 text-[11px] text-amber-950 dark:text-amber-200 flex items-center justify-start gap-2.5 text-left font-medium leading-snug">
          <span className="px-2 py-0.5 rounded-md bg-amber-200 dark:bg-amber-900 font-bold uppercase tracking-wider text-[10px] shrink-0 whitespace-nowrap">
            Demo Mode
          </span>
          <span className="min-w-0">
            Demo Ambulance Driver session — isolated synthetic dispatch unit only. Not real emergency data.
          </span>
        </div>
      )}
      <DriverHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        driverName={user.name}
        verificationState={effectiveVerificationState}
        vehicleNumber={fleetVehicle?.vehicleNumber || user.ambulance?.vehicleNumber || null}
        isOnDuty={isOnDuty}
        dutyUpdating={dutyUpdating}
        dutyError={dutyError}
        onClearDutyError={() => setDutyError(null)}
        onToggleDuty={handleToggleDuty}
        isOnline={isOnline}
        isServerReachable={isServerReachable}
        socketConnected={socketConnected}
        lastSyncFormatted={lastSyncFormatted}
        onRefreshSync={handleRefreshSync}
        refreshing={refreshing}
        hasActiveAlert={hasActiveAlert}
        isDispatchEligible={Boolean(onboardingStatus?.isDispatchEligible)}
        onLogout={logout}
      />

      <main className="pb-[calc(6.5rem+env(safe-area-inset-bottom))] min-w-0">
        {activeTab === 'DASHBOARD' && (
          <DriverOverviewSection
            driverName={user.name}
            driverProfile={driverProfile}
            onboardingStatus={onboardingStatus}
            vehicle={fleetVehicle}
            isOnDuty={isOnDuty}
            dutyUpdating={dutyUpdating}
            onToggleDuty={handleToggleDuty}
            activeDispatch={activeDispatch}
            pendingOffers={pendingOffers}
            gpsStatus={gpsStatus}
            gpsAccuracy={gpsAccuracy}
            gpsLastUpdated={gpsLastUpdated}
            socketConnected={socketConnected}
            isServerReachable={isServerReachable}
            lastSyncFormatted={lastSyncFormatted}
            tripHistory={tripHistory}
            tripHistoryLoading={tripHistoryLoading}
            onNavigateTab={setActiveTab}
          />
        )}

        {activeTab === 'DISPATCH' && (
          <DriverDispatchSection
            driverLoc={driverLoc}
            gpsStatus={gpsStatus}
            gpsPermission={gpsPermission}
            gpsAccuracy={gpsAccuracy}
            gpsLastUpdated={gpsLastUpdated}
            gpsError={gpsError}
            gpsUploadError={gpsUploadError}
            locatingGps={locatingGps}
            onRequestLocate={handleRequestLocate}
            isOnDuty={isOnDuty}
            onboardingStatus={onboardingStatus}
            socketConnected={socketConnected}
            isOnline={isOnline}
            isServerReachable={isServerReachable}
            onRetryConnection={handleRefreshSync}
            activeDispatch={activeDispatch}
            pendingOffers={pendingOffers}
            socketOfferRequest={socketOfferRequest}
            bayAssignment={bayAssignment}
            actionLoading={actionLoading}
            actionError={actionError}
            onClearActionError={() => setActionError(null)}
            onAcceptOffer={handleAcceptOffer}
            onDeclineOffer={handleDeclineOffer}
            onAdvanceTripStatus={handleAdvanceTripStatus}
            onNavigateTab={setActiveTab}
          />
        )}

        {activeTab === 'PROFILE' && (
          <DriverProfileSection
            userId={user.id}
            initialName={user.name}
            initialPhone={user.phone || ''}
            email={user.email}
            driverProfile={driverProfile}
            onboardingStatus={onboardingStatus}
            vehicle={fleetVehicle}
            token={token}
            onSaveProfile={handleSaveProfile}
          />
        )}

        {activeTab === 'VEHICLE' && (
          <DriverVehicleSection
            vehicle={fleetVehicle}
            driverProfile={driverProfile}
            token={token}
            onNavigateTab={setActiveTab}
          />
        )}

        {activeTab === 'MORE_INFO' && (
          <DriverMoreInfoSection
            gpsStatus={gpsStatus}
            gpsPermission={gpsPermission}
            driverLoc={driverLoc}
            gpsAccuracy={gpsAccuracy}
            gpsLastUpdated={gpsLastUpdated}
            socketConnected={socketConnected}
            isOnline={isOnline}
            isServerReachable={isServerReachable}
            lastSyncFormatted={lastSyncFormatted}
            driverProfile={driverProfile}
            vehicle={fleetVehicle}
          />
        )}
      </main>
    </div>
  );
};

export default DriverDashboard;
