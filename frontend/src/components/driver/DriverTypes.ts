export type DriverTab = 'DASHBOARD' | 'DISPATCH' | 'PROFILE' | 'VEHICLE' | 'MORE_INFO';

export type GpsPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported' | 'unknown';

export type GpsStatus = 'UNAVAILABLE' | 'DENIED' | 'IDLE' | 'ACTIVE';

export type VerificationState =
  | 'VERIFIED'
  | 'PENDING_REVIEW'
  | 'PENDING_DOCS'
  | 'REJECTED'
  | 'SUSPENDED'
  | string;

export interface OnboardingChecklist {
  accountActive: boolean;
  phoneVerified: boolean;
  licenseSubmitted: boolean;
  driverVerified: boolean;
  organizationApproved: boolean;
  vehicleAssigned: boolean;
}

export interface OnboardingStatus {
  status: string;
  role: 'DRIVER' | string;
  verificationState: VerificationState;
  membershipStatus: string;
  isDispatchEligible: boolean;
  checklist: OnboardingChecklist;
  missingSteps: string[];
}

export interface DriverOrganization {
  id: string;
  name: string;
  phone?: string;
  contactNumber?: string;
  email?: string;
  address?: string;
  operatorType?: string;
}

export interface DriverApplicationDocuments {
  licenseDoc?: string | null;
  identityDoc?: string | null;
  registrationDoc?: string | null;
  insuranceDoc?: string | null;
  fitnessDoc?: string | null;
  vehicleDetails?: {
    registrationNumber?: string;
    ambulanceType?: string;
  } | null;
  updatedAt?: string;
}

export interface DriverApplicationState {
  id?: string;
  status?: string;
  reviewerNotes?: string | null;
  rejectionReason?: string | null;
  badgeNumber?: string | null;
  documents?: DriverApplicationDocuments | null;
}

export interface DriverTripHistoryItem {
  id: string;
  status: string;
  emergencyType?: string | null;
  ambulanceType?: string | null;
  priority?: string | null;
  pickupAddress?: string | null;
  destinationAddress?: string | null;
  createdAt?: string;
  updatedAt?: string;
  completedAt?: string | null;
  patient?: {
    id: string;
    name: string;
  } | null;
  hospital?: {
    id: string;
    name: string;
    address?: string;
    city?: string;
  } | null;
  ambulance?: {
    id: string;
    vehicleNumber: string;
    ambulanceType?: string;
  } | null;
  trip?: {
    id: string;
    status: string;
    startedAt?: string | null;
    pickedUpAt?: string | null;
    completedAt?: string | null;
    cancelledAt?: string | null;
    pickupAddress?: string | null;
    destinationAddress?: string | null;
  } | null;
}

export interface DriverProfileData {
  id?: string;
  userId?: string;
  licenseNumber?: string;
  licenseExpiry?: string | null;
  licenseDoc?: string | null;
  verificationState?: VerificationState;
  membershipStatus?: string;
  organizationType?: string;
  hospitalId?: string | null;
  operatorId?: string | null;
  hospital?: DriverOrganization | null;
  operator?: DriverOrganization | null;
  rejectionReason?: string | null;
}

export interface PendingOffer {
  id: string;
  requestId: string;
  ambulanceId?: string;
  attemptNumber?: number;
  status: string;
  isDemo?: boolean;
  expiresAt?: string | null;
  distanceKm?: number | null;
  createdAt?: string;
  request?: {
    id: string;
    patientId?: string;
    isDemo?: boolean;
    emergencyType?: string;
    type?: string;
    severityScore?: number;
    pickupLat?: number;
    pickupLng?: number;
    pickupAddress?: string | null;
    symptoms?: string | null;
    createdAt?: string;
    patient?: {
      name?: string;
      phone?: string;
      patientProfile?: {
        bloodGroup?: string | null;
        allergies?: string[] | null;
        medicalNotes?: string | null;
      } | null;
    };
    hospital?: {
      id: string;
      name: string;
      address?: string;
      lat?: number;
      lng?: number;
      phone?: string;
      icuBedsFree?: number;
      generalBedsFree?: number;
    } | null;
  };
}

export interface ActiveDispatch {
  source: 'TRIP' | 'REQUEST' | 'SOCKET';
  id: string; // tripId when source === 'TRIP', otherwise requestId
  requestId: string;
  tripId?: string;
  status: string;
  isDemo?: boolean;
  emergencyType?: string;
  priorityScore?: number;
  createdAt?: string;
  pickupLat: number;
  pickupLng: number;
  pickupAddress?: string | null;
  destinationAddress?: string | null;
  notes?: string | null;
  patient?: {
    name?: string | null;
    phone?: string | null;
    bloodGroup?: string | null;
    allergies?: string[] | null;
    medicalNotes?: string | null;
  };
  hospital?: {
    id?: string;
    name: string;
    address?: string;
    lat?: number;
    lng?: number;
    phone?: string;
    icuBedsFree?: number;
    generalBedsFree?: number;
  } | null;
}

export interface DriverFleetVehicle {
  id: string;
  registrationIdentifier?: string;
  vehicleNumber: string;
  type?: string;
  verificationState?: VerificationState;
  verificationStatus?: string;
  registrationDoc?: string | null;
  licenseDoc?: string | null;
  licenseNumber?: string | null;
  owningOrganization?: {
    type?: string;
    name?: string;
    phone?: string;
  } | null;
  serviceCategory?: {
    type?: string;
    equipmentCapabilities?: string[];
    capacityInfo?: {
      stretcherCapacity: number;
      attendantSeats: number;
      oxygenEquipped: boolean;
      aisStandard: string;
    };
  };
  operationalAvailability?: {
    isAvailable: boolean;
    maintenanceStatus?: string;
    movementStatus?: string;
    speedKmH?: number;
  };
  lastKnownLocation?: {
    lat?: number | null;
    lng?: number | null;
    lastUpdated?: string | null;
    freshnessSeconds?: number | null;
    isLocationStale?: boolean;
  };
  currentCommitment?: {
    activeTripId?: string;
    status?: string;
  } | null;
}

export interface VerificationBadgeMeta {
  label: string;
  tone: 'verified' | 'pending' | 'rejected' | 'neutral';
  description: string;
}

export function getVerificationBadgeMeta(state?: VerificationState | null): VerificationBadgeMeta {
  switch (state) {
    case 'VERIFIED':
      return {
        label: 'Verified Driver',
        tone: 'verified',
        description: 'Driver credentials verified by operations administration.',
      };
    case 'PENDING_REVIEW':
      return {
        label: 'Pending Verification',
        tone: 'pending',
        description: 'Credentials submitted and awaiting administrative review.',
      };
    case 'PENDING_DOCS':
      return {
        label: 'Documents Required',
        tone: 'pending',
        description: 'Upload your driving license and complete profile credentials.',
      };
    case 'REJECTED':
      return {
        label: 'Verification Rejected',
        tone: 'rejected',
        description: 'Submission needs correction and re-upload before dispatch.',
      };
    case 'SUSPENDED':
      return {
        label: 'Suspended',
        tone: 'rejected',
        description: 'Account access restricted by system administrator.',
      };
    default:
      return {
        label: 'Unverified',
        tone: 'neutral',
        description: 'Verification status pending synchronization.',
      };
  }
}

export function formatExactDateTime(iso?: string | number | null): string {
  if (!iso) return 'Not recorded';
  const date = typeof iso === 'number' ? new Date(iso) : new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Not recorded';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

