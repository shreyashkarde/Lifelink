import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import prisma, { inMemoryDb } from '../db';
import logger from '../utils/logger';
import {
  calculateHaversineDistanceKm,
  calculateNameSimilarity,
  classifyAdministrativeScope,
  NAGPUR_14_TALUKAS,
  normalizeIndianDirectoryPhone,
  normalizeTextForMatching,
  validateNagpurCoordinates,
} from './directoryPipelineService';

export interface TalukaMeta {
  name: (typeof NAGPUR_14_TALUKAS)[number];
  scope: 'URBAN' | 'RURAL';
  centerLat: number;
  centerLng: number;
  pinPrefixes: string[];
  keywords: string[];
}

export const NAGPUR_TALUKA_CATALOG: TalukaMeta[] = [
  {
    name: 'Nagpur Urban',
    scope: 'URBAN',
    centerLat: 21.1458,
    centerLng: 79.0882,
    pinPrefixes: ['4400'],
    keywords: [
      'nagpur urban', 'sitabuldi', 'dharampeth', 'dhantoli', 'ramdaspeth', 'sadar', 'civil lines',
      'ajni', 'nandanvan', 'sakkardara', 'manish nagar', 'jaripatka', 'itwari', 'mahal', 'lakadganj',
      'pratap nagar', 'laxmi nagar', 'bajaj nagar', 'gandhibagh', 'mankapur', 'seminary hills',
      'shankar nagar', 'trimurti nagar', 'pardi', 'kalmana', 'khamla', 'chatrapati', 'chhatrapati',
      'medical square', 'hanuman nagar', 'tukdoji', 'congress nagar', 'rbi square', 'gokulpeth',
      'wardhaman nagar', 'ca road', 'ambazari', 'telangkhedi', 'byramji town', 'chhaoni',
      'indora', 'kamal chowk', 'vaishali nagar', 'dighori', 'subhash nagar', 'mihan', 'chinchbhavan',
      'beltarodi', 'besa', 'manewada', 'jaitala', 'sonegaon', 'narendra nagar', 'ashirwad nagar',
    ],
  },
  {
    name: 'Nagpur Rural',
    scope: 'RURAL',
    centerLat: 21.02,
    centerLng: 79.05,
    pinPrefixes: ['441108', '441111'],
    keywords: ['nagpur rural', 'butibori', 'koradi', 'bokhara', 'lonara', 'mahadula', 'pipla', 'godhani', 'fetri', 'bazargaon', 'hudkeshwar', 'dongargaon'],
  },
  {
    name: 'Kamptee',
    scope: 'RURAL',
    centerLat: 21.222,
    centerLng: 79.193,
    pinPrefixes: ['441001', '441002'],
    keywords: ['kamptee', 'kanhan', 'yerkheda', 'bhilgaon', 'new kamptee', 'khairi', 'kapsi', 'ranala'],
  },
  {
    name: 'Hingna',
    scope: 'RURAL',
    centerLat: 21.08,
    centerLng: 78.96,
    pinPrefixes: ['441110', '440016', '440019', '440023'],
    keywords: ['hingna', 'wanadongri', 'digdoh', 'wadi', 'takalghat', 'raipur hingna', 'kanholibara', 'gumgaon', 'jamtha', 'nildoh', 'adegaon'],
  },
  {
    name: 'Kalmeshwar',
    scope: 'RURAL',
    centerLat: 21.23,
    centerLng: 78.918,
    pinPrefixes: ['441501'],
    keywords: ['kalmeshwar', 'mohpa', 'gondkhairi', 'ubali', 'kohali', 'bramhani', 'dhapewada'],
  },
  {
    name: 'Katol',
    scope: 'RURAL',
    centerLat: 21.27,
    centerLng: 78.587,
    pinPrefixes: ['441302', '441103'],
    keywords: ['katol', 'kondhali', 'ridhora', 'paradsinga', 'metpanjra', ' Kachari sawanga', 'dingrajwadi'],
  },
  {
    name: 'Narkhed',
    scope: 'RURAL',
    centerLat: 21.466,
    centerLng: 78.528,
    pinPrefixes: ['441304', '441301', '441305'],
    keywords: ['narkhed', 'jalalkheda', 'mowad', 'sawargaon', 'bharsingi', 'mendhla'],
  },
  {
    name: 'Saoner',
    scope: 'RURAL',
    centerLat: 21.387,
    centerLng: 78.918,
    pinPrefixes: ['441107', '441112', '441113'],
    keywords: ['saoner', 'savner', 'khapa', 'patansaongi', 'wakodi', 'adasa', 'umri', 'kothurna', 'kelwad'],
  },
  {
    name: 'Parseoni',
    scope: 'RURAL',
    centerLat: 21.38,
    centerLng: 79.15,
    pinPrefixes: ['441105'],
    keywords: ['parseoni', 'parsioni', 'mahuli', 'singori', 'nayakund', 'tekadi', 'aamgaon'],
  },
  {
    name: 'Ramtek',
    scope: 'RURAL',
    centerLat: 21.394,
    centerLng: 79.327,
    pinPrefixes: ['441106'],
    keywords: ['ramtek', 'deolapar', 'nagardhan', 'chorbauli', 'paoni', 'ambala', 'hiwara'],
  },
  {
    name: 'Mouda',
    scope: 'RURAL',
    centerLat: 21.158,
    centerLng: 79.389,
    pinPrefixes: ['441104'],
    keywords: ['mouda', 'mauda', 'khat', 'kodamendhi', 'dhanla', 'tarodi', 'mathani', 'nimkheda', 'aroali', 'aroli'],
  },
  {
    name: 'Umred',
    scope: 'RURAL',
    centerLat: 20.854,
    centerLng: 79.324,
    pinPrefixes: ['441203', '441204'],
    keywords: ['umred', 'umrer', 'bela', 'sirsi', 'makardhokda', 'mangrul', 'chanoda'],
  },
  {
    name: 'Kuhi',
    scope: 'RURAL',
    centerLat: 21.016,
    centerLng: 79.373,
    pinPrefixes: ['441202'],
    keywords: ['kuhi', 'pachgaon', 'mandhal', 'titur', 'weltur', 'chichghat', 'tirkhedi'],
  },
  {
    name: 'Bhiwapur',
    scope: 'RURAL',
    centerLat: 20.766,
    centerLng: 79.521,
    pinPrefixes: ['441201'],
    keywords: ['bhiwapur', 'jawali', 'besur', 'tas', 'nand', 'adya'],
  },
];

const OUT_OF_DISTRICT_MARKERS = [
  'wardha', 'bhandara', 'gondia', 'chandrapur', 'amravati', 'chhindwara', 'seoni',
  'pandhurna', 'sausar', 'hinganghat', 'pulgaon', 'tumsar', 'warora', 'pauni',
];

export interface NormalizedFacilityCandidate {
  name: string;
  alternateNames: string[];
  facilityType: string;
  ownership: string;
  address: string;
  locality: string;
  village?: string | null;
  tehsil: string;
  district: string;
  state: string;
  city: string;
  pincode: string | null;
  lat: number | null;
  lng: number | null;
  isGeocoded: boolean;
  contactNumber: string;
  emergencyPhone: string | null;
  ambulancePhone: string | null;
  alternatePhones: string[];
  website: string | null;
  email: string | null;
  registrationNumber: string | null;
  specialties: string[];
  emergencyServicesClaimed: boolean;
  dataSourceId: string;
  sourceRecordId: string | null;
  sourceUrl: string;
  sourceName: string;
  sourceType: string;
  license: string | null;
  permittedUsage: string | null;
  verificationStatus: string;
  contactVerificationStatus: string;
  dataConfidence: string;
  coverageGroup: string;
  notes?: string | null;
}

export interface NormalizedDoctorCandidate {
  name: string;
  specialization: string;
  designation?: string | null;
  qualifications?: string | null;
  experienceYears?: number | null;
  registrationNumber?: string | null;
  registrationAuthority?: string | null;
  contactPhone?: string | null;
  publiclyListedContact?: string | null;
  professionalAddress?: string | null;
  hospitalId?: string | null;
  facilityNameHint?: string | null;
  tehsil?: string | null;
  profileUrl?: string | null;
  imageUrl?: string | null;
  sourceUrl: string;
  dataSourceId?: string | null;
  verificationStatus?: string;
  bookingEnabled?: boolean;
  officialBookingUrl?: string | null;
  specialtiesList?: string[];
  secondaryHospitalIds?: string[];
}

export interface NormalizedAmbulanceCandidate {
  serviceName: string;
  operatorType: string;
  contactNumber: string;
  alternatePhones: string[];
  address: string;
  locality: string;
  village?: string | null;
  tehsil: string;
  district: string;
  city: string;
  operatingArea: string;
  lat: number | null;
  lng: number | null;
  serviceTypes: string[];
  vehicleType: string;
  isIcuVentilatorCapable: boolean;
  emergencyServicesClaimed: boolean;
  website: string | null;
  dataSourceId: string;
  sourceRecordId: string | null;
  sourceUrl: string;
  sourceName: string;
  sourceType: string;
  license: string | null;
  verificationStatus: string;
  dataConfidence: string;
  coverageGroup: string;
  notes?: string | null;
}

export interface IngestionSourceStats {
  sourceKey: string;
  sourceName: string;
  status: 'COMPLETED' | 'PARTIAL' | 'FAILED';
  recordsDiscovered: number;
  recordsInserted: number;
  recordsUpdated: number;
  recordsSkipped: number;
  recordsFlaggedDuplicate: number;
  doctorsImported: number;
  ambulancesImported: number;
  errorMessage?: string;
}

export function decodeHtmlEntities(input: string): string {
  return String(input || '')
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&ndash;|&#8211;|&mdash;/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveNagpurTaluka(input: {
  tehsil?: string | null;
  address?: string | null;
  locality?: string | null;
  city?: string | null;
  pincode?: string | null;
  lat?: number | null;
  lng?: number | null;
}): string {
  const combined = `${input.tehsil || ''} ${input.locality || ''} ${input.city || ''} ${input.address || ''}`.toLowerCase();

  // Direct canonical taluka match
  if (input.tehsil) {
    const cleanT = input.tehsil.trim().toLowerCase();
    for (const meta of NAGPUR_TALUKA_CATALOG) {
      if (cleanT === meta.name.toLowerCase() || (meta.name === 'Nagpur Urban' && cleanT === 'nagpur')) {
        return meta.name;
      }
    }
  }

  // Keyword match (check specific rural talukas first so 'hingna nagpur' becomes Hingna)
  for (const meta of NAGPUR_TALUKA_CATALOG.slice(1)) {
    for (const kw of meta.keywords) {
      const re = new RegExp(`\\b${kw.trim().replace(/\s+/g, '\\s+')}\\b`, 'i');
      if (re.test(combined)) {
        return meta.name;
      }
    }
  }

  for (const kw of NAGPUR_TALUKA_CATALOG[0].keywords) {
    const re = new RegExp(`\\b${kw.trim().replace(/\s+/g, '\\s+')}\\b`, 'i');
    if (re.test(combined)) {
      return 'Nagpur Urban';
    }
  }

  // PIN prefix match
  const pin = (input.pincode || '').replace(/\D/g, '');
  if (pin.length === 6) {
    for (const meta of NAGPUR_TALUKA_CATALOG.slice(1)) {
      if (meta.pinPrefixes.some((p) => pin.startsWith(p))) {
        return meta.name;
      }
    }
    if (pin.startsWith('4400')) {
      return 'Nagpur Urban';
    }
  }

  // Valid coordinates centroid fallback ONLY for missing tehsil tag (never creates coordinates)
  if (typeof input.lat === 'number' && typeof input.lng === 'number') {
    const coordCheck = validateNagpurCoordinates(input.lat, input.lng);
    if (coordCheck.isValid) {
      if (!coordCheck.isDistrictWide && combined.includes('nagpur')) {
        return 'Nagpur Urban';
      }
      let best = NAGPUR_TALUKA_CATALOG[0];
      let minDist = Number.POSITIVE_INFINITY;
      for (const meta of NAGPUR_TALUKA_CATALOG) {
        const d = calculateHaversineDistanceKm(input.lat, input.lng, meta.centerLat, meta.centerLng);
        if (d < minDist) {
          minDist = d;
          best = meta;
        }
      }
      return best.name;
    }
  }

  if (combined.includes('nagpur')) {
    return 'Nagpur Urban';
  }
  return 'Nagpur Rural';
}

export function isLikelyNagpurDistrictRecord(text: string, lat?: number | null, lng?: number | null): boolean {
  const lower = String(text || '').toLowerCase();
  for (const outside of OUT_OF_DISTRICT_MARKERS) {
    if (new RegExp(`\\b${outside}\\b`, 'i').test(lower) && !lower.includes('nagpur')) {
      return false;
    }
  }
  if (lat !== null && lat !== undefined && lng !== null && lng !== undefined) {
    return validateNagpurCoordinates(lat, lng).isValid;
  }
  return true;
}

export function parsePhoneCandidates(rawPhone?: string | null): {
  primary: string;
  alternates: string[];
  isValid: boolean;
} {
  if (!rawPhone || !String(rawPhone).trim()) {
    return { primary: 'Not listed', alternates: [], isValid: false };
  }
  const tokens = String(rawPhone)
    .split(/[;\/,\|]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const valid: string[] = [];
  for (const token of tokens) {
    const res = normalizeIndianDirectoryPhone(token);
    if (res.type !== 'INVALID' && res.normalized && !valid.includes(res.normalized)) {
      valid.push(res.normalized);
    }
  }

  if (valid.length === 0) {
    return { primary: 'Not listed', alternates: [], isValid: false };
  }
  return {
    primary: valid[0],
    alternates: valid.slice(1),
    isValid: true,
  };
}

export function classifyOsmFacility(tags: Record<string, string>): {
  includeAsFacility: boolean;
  includeAsDoctor: boolean;
  includeAsAmbulance: boolean;
  facilityType: string;
  ownership: string;
} {
  const nameLower = (tags.name || tags['name:en'] || '').toLowerCase();
  const amenity = (tags.amenity || '').toLowerCase();
  const healthcare = (tags.healthcare || '').toLowerCase();
  const operatorType = (tags['operator:type'] || tags.operator || '').toLowerCase();

  // Exclude standalone commercial retail pharmacies unless explicitly flagged as clinic/dispensary
  if (amenity === 'pharmacy' && !healthcare.match(/clinic|hospital|centre|doctor/) && !nameLower.match(/clinic|hospital|dispensary|phc|chc/)) {
    return {
      includeAsFacility: false,
      includeAsDoctor: false,
      includeAsAmbulance: false,
      facilityType: 'PHARMACY',
      ownership: 'PRIVATE',
    };
  }

  let ownership = 'PRIVATE';
  if (
    operatorType.includes('government') ||
    operatorType.includes('public') ||
    nameLower.match(/\b(government|govt|gmch|iggmc|aiims|primary health|phc|sub centre|sub-centre|chc|rural hospital|rh |cantonment|municipal|nmc|esic|daga|cottage|civil|ayushman arogya)\b/i)
  ) {
    ownership = nameLower.includes('aiims') || nameLower.includes('esic') || nameLower.includes('central') || nameLower.includes('railway') || nameLower.includes('cantonment')
      ? 'GOVERNMENT_CENTRAL'
      : nameLower.includes('nmc') || nameLower.includes('municipal')
        ? 'GOVERNMENT_MUNICIPAL'
        : 'GOVERNMENT_STATE';
  } else if (operatorType.includes('charit') || operatorType.includes('trust') || nameLower.match(/\b(trust|charitable|mission|ramakrishna|seva|matru seva)\b/i)) {
    ownership = 'CHARITABLE_TRUST';
  }

  if (healthcare === 'ambulance_station' || amenity === 'ambulance_station' || nameLower.includes('ambulance station')) {
    return {
      includeAsFacility: false,
      includeAsDoctor: false,
      includeAsAmbulance: true,
      facilityType: 'AMBULANCE_STATION',
      ownership,
    };
  }

  const hasDoctorTag = healthcare === 'doctor' || amenity === 'doctors';
  let facilityType = 'CLINIC';

  if (nameLower.match(/\b(aiims|medical college|gmch|iggmc|nkpsims|lata mangeshkar|datta meghe)\b/i)) {
    facilityType = 'MEDICAL_COLLEGE';
  } else if (nameLower.match(/\b(community health cent|rural hospital|\bchc\b)\b/i)) {
    facilityType = 'COMMUNITY_HEALTH_CENTRE';
  } else if (nameLower.match(/\b(primary health cent|\bphc\b|\buphc\b)\b/i)) {
    facilityType = 'PRIMARY_HEALTH_CENTRE';
  } else if (nameLower.match(/\b(ayushman arogya|health and wellness)\b/i)) {
    facilityType = 'AYUSHMAN_AROGYA_MANDIR';
  } else if (nameLower.match(/\b(sub ?cent|sub-cent)\b/i)) {
    facilityType = 'SUB_CENTRE';
  } else if (healthcare === 'blood_donation' || amenity === 'blood_bank' || nameLower.includes('blood bank') || nameLower.includes('blood centre')) {
    facilityType = 'BLOOD_BANK';
  } else if (healthcare === 'laboratory' || nameLower.match(/\b(diagnostic|pathology|imaging|mri|ct scan|x-ray|sonography|lab)\b/i)) {
    facilityType = nameLower.match(/\b(imaging|mri|ct scan|radiology|x-ray)\b/i) ? 'IMAGING_CENTRE' : 'DIAGNOSTIC_LAB';
  } else if (healthcare === 'dialysis' || nameLower.includes('dialysis')) {
    facilityType = 'DIALYSIS_CENTRE';
  } else if (healthcare === 'physiotherapist' || nameLower.includes('physio')) {
    facilityType = 'PHYSIOTHERAPY_CENTRE';
  } else if (healthcare === 'rehabilitation' || nameLower.includes('rehab')) {
    facilityType = 'REHABILITATION_CENTRE';
  } else if (amenity === 'dentist' || healthcare === 'dentist' || nameLower.match(/\bdental|dentist\b/i)) {
    facilityType = 'DENTAL_CLINIC';
  } else if (nameLower.includes('nursing home')) {
    facilityType = 'NURSING_HOME';
  } else if (nameLower.match(/\b(eye|netra|ophthalm)\b/i)) {
    facilityType = 'EYE_HOSPITAL';
  } else if (nameLower.match(/\b(maternity|prasuti|gynaec|obgyn|mother)\b/i)) {
    facilityType = 'MATERNITY_HOSPITAL';
  } else if (nameLower.match(/\b(dispensary|dawakhana)\b/i)) {
    facilityType = 'DISPENSARY';
  } else if (healthcare === 'alternative' || nameLower.match(/\b(ayurved|homeopath|homoeo|unani)\b/i)) {
    facilityType = nameLower.includes('hospital') ? 'AYURVEDIC_HOSPITAL' : 'CLINIC';
  } else if (amenity === 'hospital' || healthcare === 'hospital') {
    if (ownership.startsWith('GOVERNMENT')) {
      facilityType = 'GOVERNMENT_HOSPITAL';
    } else if (nameLower.match(/\b(super ?special|multi ?special|heart|cancer|neuro|ortho)\b/i)) {
      facilityType = 'PRIVATE_MULTISPECIALTY';
    } else {
      facilityType = 'PRIVATE_HOSPITAL';
    }
  } else if (amenity === 'clinic' || healthcare === 'clinic' || healthcare === 'centre') {
    facilityType = 'CLINIC';
  }

  return {
    includeAsFacility: true,
    includeAsDoctor: hasDoctorTag || /^dr\.?\s+/i.test(tags.name || ''),
    includeAsAmbulance: false,
    facilityType,
    ownership,
  };
}

async function ensureDataSource(params: {
  sourceKey: string;
  name: string;
  sourceType: string;
  url: string;
  license?: string;
  permittedUsage?: string;
  refreshFrequency?: string;
  status?: string;
  notes?: string;
}) {
  return prisma.dataSource.upsert({
    where: { sourceKey: params.sourceKey },
    create: {
      sourceKey: params.sourceKey,
      sourceName: params.name,
      sourceType: params.sourceType,
      sourceUrl: params.url,
      license: params.license || 'Public Attribution',
      permittedUsage: params.permittedUsage || null,
      updateFrequency: params.refreshFrequency || 'DAILY',
      ingestionStatus: params.status || 'ACTIVE',
      lastError: params.notes || null,
      retrievalDate: new Date(),
    },
    update: {
      sourceName: params.name,
      sourceUrl: params.url,
      license: params.license || 'Public Attribution',
      permittedUsage: params.permittedUsage || null,
      ingestionStatus: params.status || 'ACTIVE',
      lastError: params.notes || null,
      retrievalDate: new Date(),
    },
  });
}

function isProtectedVerified(status?: string | null): boolean {
  return status === 'VERIFIED' || status === 'ACTIVE_PARTNER' || status === 'REJECTED';
}

export async function upsertFacilityWithDedup(
  candidate: NormalizedFacilityCandidate,
  cache: any[],
  actorId: string
): Promise<{ action: 'INSERTED' | 'UPDATED' | 'SKIPPED_VERIFIED' | 'FLAGGED_DUPLICATE'; id: string }> {
  const normName = normalizeTextForMatching(candidate.name);
  const coordOk = candidate.lat !== null && candidate.lng !== null && validateNagpurCoordinates(candidate.lat, candidate.lng).isValid;
  const lat = coordOk ? candidate.lat : null;
  const lng = coordOk ? candidate.lng : null;

  let exactMatch: any = null;
  let fuzzyCandidate: any = null;
  let bestFuzzyScore = 0;

  for (const existing of cache) {
    if (candidate.sourceRecordId && existing.sourceRecordId && existing.sourceRecordId === candidate.sourceRecordId) {
      exactMatch = existing;
      break;
    }
    if (
      candidate.registrationNumber &&
      existing.registrationNumber &&
      existing.registrationNumber.trim().toLowerCase() === candidate.registrationNumber.trim().toLowerCase()
    ) {
      exactMatch = existing;
      break;
    }

    const sim = calculateNameSimilarity(candidate.name, existing.name);
    const sameNorm = normName && normalizeTextForMatching(existing.name) === normName;
    const sameTehsil = existing.tehsil && candidate.tehsil && existing.tehsil.toLowerCase() === candidate.tehsil.toLowerCase();
    const distKm =
      lat !== null && lng !== null && existing.lat !== null && existing.lng !== null
        ? calculateHaversineDistanceKm(lat, lng, existing.lat, existing.lng)
        : null;

    const nonGenericPhone =
      candidate.contactNumber &&
      candidate.contactNumber !== 'Not listed' &&
      !['108', '102', '112'].includes(candidate.contactNumber);
    const samePhone = nonGenericPhone && existing.contactNumber === candidate.contactNumber;

    if (
      (sameNorm && sameTehsil) ||
      (sim >= 0.90 && (sameTehsil || (distKm !== null && distKm <= 0.35))) ||
      (samePhone && sim >= 0.55)
    ) {
      exactMatch = existing;
      break;
    }

    if (sim >= 0.68 && (sameTehsil || samePhone || (distKm !== null && distKm <= 0.6))) {
      if (sim > bestFuzzyScore) {
        bestFuzzyScore = sim;
        fuzzyCandidate = existing;
      }
    }
  }

  if (exactMatch) {
    if (isProtectedVerified(exactMatch.verificationStatus) && candidate.verificationStatus !== 'VERIFIED') {
      // Only fill missing optional fields on verified records without mutating authoritative core fields
      const patch: any = {};
      if (!exactMatch.pincode && candidate.pincode) patch.pincode = candidate.pincode;
      if (!exactMatch.website && candidate.website) patch.website = candidate.website;
      if (!exactMatch.publicEmail && candidate.email) patch.publicEmail = candidate.email;
      if (!exactMatch.registrationNumber && candidate.registrationNumber) patch.registrationNumber = candidate.registrationNumber;
      if (!exactMatch.lat && lat !== null) {
        patch.lat = lat;
        patch.lng = lng;
        patch.isGeocoded = true;
      }
      if (Object.keys(patch).length > 0) {
        const updated = await prisma.directoryFacility.update({ where: { id: exactMatch.id }, data: patch });
        Object.assign(exactMatch, updated);
      }
      return { action: 'SKIPPED_VERIFIED', id: exactMatch.id };
    }

    const mergedSpecialties = Array.from(new Set([...(Array.isArray(exactMatch.specialties) ? exactMatch.specialties : []), ...(candidate.specialties || [])]));
    const updateData: any = {
      address: candidate.address && candidate.address.length > (exactMatch.address || '').length ? candidate.address : exactMatch.address,
      locality: exactMatch.locality || candidate.locality,
      village: exactMatch.village || candidate.village || undefined,
      tehsil: exactMatch.tehsil || candidate.tehsil,
      pincode: exactMatch.pincode || candidate.pincode || undefined,
      lat: exactMatch.lat ?? lat,
      lng: exactMatch.lng ?? lng,
      isGeocoded: (exactMatch.lat ?? lat) !== null && (exactMatch.lng ?? lng) !== null,
      contactNumber:
        exactMatch.contactNumber && exactMatch.contactNumber !== 'Not listed'
          ? exactMatch.contactNumber
          : candidate.contactNumber,
      emergencyPhone: exactMatch.emergencyPhone || candidate.emergencyPhone || undefined,
      ambulancePhone: exactMatch.ambulancePhone || candidate.ambulancePhone || undefined,
      alternateNumber: exactMatch.alternateNumber || (candidate.alternatePhones?.length ? candidate.alternatePhones.join(', ') : undefined),
      website: exactMatch.website || candidate.website || undefined,
      publicEmail: exactMatch.publicEmail || candidate.email || undefined,
      registrationNumber: exactMatch.registrationNumber || candidate.registrationNumber || undefined,
      specialties: mergedSpecialties,
      dataSourceId: exactMatch.dataSourceId || candidate.dataSourceId || undefined,
      sourceRecordId: exactMatch.sourceRecordId || candidate.sourceRecordId || undefined,
      sourceRetrievedAt: new Date(),
    };

    if (candidate.verificationStatus === 'VERIFIED' && exactMatch.verificationStatus !== 'REJECTED') {
      updateData.verificationStatus = 'VERIFIED';
      updateData.dataConfidence = candidate.dataConfidence;
    }

    const updated = await prisma.directoryFacility.update({
      where: { id: exactMatch.id },
      data: updateData,
    });
    Object.assign(exactMatch, updated);
    return { action: 'UPDATED', id: exactMatch.id };
  }

  const isDuplicate = Boolean(fuzzyCandidate);
  const verificationStatus = isDuplicate
    ? 'DUPLICATE_REVIEW'
    : candidate.verificationStatus || 'IMPORTED_SOURCE_FOUND';

  const createPayload = {
    id: candidate.sourceRecordId && candidate.sourceRecordId.startsWith('fac-') ? candidate.sourceRecordId : `fac-${crypto.randomUUID().slice(0, 12)}`,
    name: candidate.name.trim(),
    alternateNames: candidate.alternateNames || [],
    facilityType: candidate.facilityType,
    ownership: candidate.ownership,
    address: candidate.address.trim() || `${candidate.locality || candidate.tehsil}, Nagpur District, Maharashtra`,
    locality: candidate.locality || candidate.tehsil,
    village: candidate.village || null,
    tehsil: candidate.tehsil,
    district: candidate.district || 'Nagpur',
    state: candidate.state || 'Maharashtra',
    city: candidate.city || (candidate.tehsil === 'Nagpur Urban' ? 'Nagpur' : candidate.tehsil),
    pincode: candidate.pincode || null,
    lat,
    lng,
    isGeocoded: lat !== null && lng !== null,
    contactNumber: candidate.contactNumber || 'Not listed',
    emergencyPhone: candidate.emergencyPhone || null,
    ambulancePhone: candidate.ambulancePhone || null,
    alternateNumber: candidate.alternatePhones?.length ? candidate.alternatePhones.join(', ') : null,
    website: candidate.website || null,
    publicEmail: candidate.email || null,
    registrationNumber: candidate.registrationNumber || null,
    specialties: candidate.specialties || [],
    emergencyServicesClaimed: candidate.emergencyServicesClaimed,
    dataSourceId: candidate.dataSourceId,
    sourceRecordId: candidate.sourceRecordId,
    sourceUrl: candidate.sourceUrl,
    dataProvenance: `${candidate.sourceName}${candidate.permittedUsage ? ` (${candidate.permittedUsage})` : ''}`,
    sourceType: candidate.sourceType,
    sourceRetrievedAt: new Date(),
    license: candidate.license || null,
    permittedUsage: candidate.permittedUsage || null,
    verificationStatus,
    contactVerificationStatus: candidate.contactNumber && candidate.contactNumber !== 'Not listed' ? candidate.contactVerificationStatus : 'UNVERIFIED',
    dataConfidence: candidate.dataConfidence,
    coverageGroup: candidate.coverageGroup || classifyAdministrativeScope(candidate.locality, candidate.tehsil),
    isDuplicate,
    duplicateOfId: fuzzyCandidate ? fuzzyCandidate.id : null,
    notes: candidate.notes || null,
  };

  const created = await prisma.directoryFacility.create({ data: createPayload });
  cache.push(created);

  if (isDuplicate && fuzzyCandidate) {
    await prisma.directoryReviewIssue.create({
      data: {
        entityType: 'FACILITY',
        entityId: created.id,
        issueType: 'POTENTIAL_DUPLICATE',
        severity: 'MEDIUM',
        description: `Potential duplicate (${Math.round(bestFuzzyScore * 100)}% similarity) of '${fuzzyCandidate.name}' [${fuzzyCandidate.id}]`,
        status: 'OPEN',
        reportedBy: actorId,
      },
    });
    return { action: 'FLAGGED_DUPLICATE', id: created.id };
  }

  return { action: 'INSERTED', id: created.id };
}

export async function upsertAmbulanceWithDedup(
  candidate: NormalizedAmbulanceCandidate,
  cache: any[]
): Promise<'INSERTED' | 'UPDATED' | 'SKIPPED_VERIFIED'> {
  let existing: any = null;
  for (const item of cache) {
    if (candidate.sourceRecordId && item.sourceRecordId === candidate.sourceRecordId) {
      existing = item;
      break;
    }
    const sim = calculateNameSimilarity(candidate.serviceName, item.serviceName);
    const samePhone =
      candidate.contactNumber !== 'Not listed' &&
      !['108', '102', '112'].includes(candidate.contactNumber) &&
      item.contactNumber === candidate.contactNumber;
    if (sim >= 0.88 || (samePhone && sim >= 0.5)) {
      existing = item;
      break;
    }
  }

  if (existing) {
    if (isProtectedVerified(existing.verificationStatus) && candidate.verificationStatus !== 'VERIFIED') {
      return 'SKIPPED_VERIFIED';
    }
    const updated = await prisma.directoryAmbulanceService.update({
      where: { id: existing.id },
      data: {
        tehsil: existing.tehsil || candidate.tehsil,
        locality: existing.locality || candidate.locality,
        village: existing.village || candidate.village || null,
        dataSourceId: existing.dataSourceId || candidate.dataSourceId,
        sourceRecordId: existing.sourceRecordId || candidate.sourceRecordId,
        sourceRetrievedAt: new Date(),
      },
    });
    Object.assign(existing, updated);
    return 'UPDATED';
  }

  const created = await prisma.directoryAmbulanceService.create({
    data: {
      id: candidate.sourceRecordId && candidate.sourceRecordId.startsWith('amb-') ? candidate.sourceRecordId : `amb-${crypto.randomUUID().slice(0, 12)}`,
      serviceName: candidate.serviceName,
      operatorType: candidate.operatorType,
      contactNumber: candidate.contactNumber,
      alternateContact: candidate.alternatePhones.join(', ') || null,
      publicBusinessPhone: candidate.contactNumber,
      alternatePublicPhone: candidate.alternatePhones[0] || null,
      address: candidate.address,
      businessAddress: candidate.address,
      locality: candidate.locality,
      village: candidate.village || null,
      tehsil: candidate.tehsil,
      district: candidate.district || 'Nagpur',
      city: candidate.city || 'Nagpur',
      operatingArea: candidate.operatingArea,
      serviceArea: candidate.operatingArea,
      lat: candidate.lat,
      lng: candidate.lng,
      isGeocoded: candidate.lat !== null && candidate.lng !== null,
      advertisedServiceTypes: candidate.serviceTypes,
      advertisedIcuOrVentilatorCapability: candidate.isIcuVentilatorCapable,
      website: candidate.website,
      dataSourceId: candidate.dataSourceId,
      sourceRecordId: candidate.sourceRecordId,
      sourceUrl: candidate.sourceUrl,
      dataProvenance: candidate.sourceName,
      sourceType: candidate.sourceType,
      license: candidate.license || null,
      sourceRetrievedAt: new Date(),
      verificationStatus: candidate.verificationStatus,
      contactVerificationStatus: candidate.contactNumber !== 'Not listed' ? 'UNVERIFIED' : 'UNVERIFIED',
      dataConfidence: candidate.dataConfidence,
      coverageGroup: candidate.coverageGroup,
      notes: candidate.notes || null,
    },
  });
  cache.push(created);
  return 'INSERTED';
}

export async function upsertDoctorWithDedup(
  doc: NormalizedDoctorCandidate,
  doctorCache: any[]
): Promise<'INSERTED' | 'UPDATED'> {
  const normDocName = normalizeTextForMatching(doc.name.replace(/^dr\.?\s+/i, ''));
  let existing: any = null;
  for (const item of doctorCache) {
    if (doc.registrationNumber && item.registrationNumber && item.registrationNumber === doc.registrationNumber) {
      existing = item;
      break;
    }
    const existingNorm = normalizeTextForMatching(String(item.name || '').replace(/^dr\.?\s+/i, ''));
    if (
      existingNorm &&
      normDocName === existingNorm &&
      ((doc.hospitalId && item.hospitalId === doc.hospitalId) ||
        (doc.sourceUrl && item.sourceUrl === doc.sourceUrl) ||
        (doc.professionalAddress && item.professionalAddress === doc.professionalAddress))
    ) {
      existing = item;
      break;
    }
  }

  if (existing) {
    const updated = await prisma.doctor.update({
      where: { id: existing.id },
      data: {
        professionalAddress: existing.professionalAddress || doc.professionalAddress || undefined,
        publiclyListedContact: existing.publiclyListedContact || doc.publiclyListedContact || doc.contactPhone || undefined,
        dataSourceId: existing.dataSourceId || doc.dataSourceId || undefined,
        lastVerifiedAt: new Date(),
      },
    });
    Object.assign(existing, updated);
    return 'UPDATED';
  }

  const created = await prisma.doctor.create({
    data: {
      name: doc.name.trim(),
      specialization: doc.specialization || 'General Medicine',
      designation: doc.designation || null,
      qualifications: doc.qualifications || null,
      experienceYears: doc.experienceYears || null,
      registrationNumber: doc.registrationNumber || null,
      registrationAuthority: doc.registrationAuthority || null,
      publiclyListedContact: doc.publiclyListedContact || doc.contactPhone || null,
      professionalAddress: doc.professionalAddress || null,
      hospitalId: doc.hospitalId || 'fac-nagpur-district-directory',
      profileUrl: doc.profileUrl || doc.officialBookingUrl || undefined,
      imageUrl: doc.imageUrl || undefined,
      sourceUrl: doc.sourceUrl,
      sourceRetrievedAt: new Date(),
      lastVerifiedAt: new Date(),
      dataSourceId: doc.dataSourceId || undefined,
      verificationStatus: doc.verificationStatus || 'IMPORTED_SOURCE_FOUND',
      bookingEnabled: Boolean(doc.bookingEnabled),
      specialtiesList: doc.specialtiesList || [doc.specialization || 'General Medicine'],
      isActive: true,
    },
  });
  doctorCache.push(created);

  if (doc.hospitalId) {
    await prisma.hospitalDoctor.upsert({
      where: { hospitalId_doctorId: { hospitalId: doc.hospitalId, doctorId: created.id } },
      create: {
        hospitalId: doc.hospitalId,
        doctorId: created.id,
        affiliationStatus: 'AFFILIATED',
        affiliationSource: doc.verificationStatus === 'PUBLIC_DIRECTORY_LISTED' ? 'OFFICIAL_HOSPITAL_DIRECTORY' : 'OSM_OR_GOV_DIRECTORY',
      },
      update: { lastVerifiedAt: new Date() },
    });
  }
  return 'INSERTED';
}

export async function executeDoctorImport(
  records: any[],
  actorId: string = 'system-admin'
): Promise<{ inserted: number; updated: number; issuesRecorded: number }> {
  let inserted = 0;
  let updated = 0;
  let issuesRecorded = 0;

  const doctorCache = await prisma.doctor.findMany();

  for (const item of records) {
    const outcome = await upsertDoctorWithDedup(item, doctorCache);
    if (outcome === 'INSERTED') inserted++;
    else if (outcome === 'UPDATED') updated++;

    if (item.isDuplicate) {
      await prisma.directoryReviewIssue.create({
        data: {
          entityType: 'DOCTOR',
          entityId: item.id || `doc-${Date.now()}`,
          issueType: 'POTENTIAL_DUPLICATE',
          severity: 'MEDIUM',
          description: `Doctor '${item.name}' flagged as potential duplicate of ${item.duplicateOf}`,
          status: 'OPEN',
          reportedBy: actorId,
        },
      });
      issuesRecorded++;
    }
  }

  logger.logOperation('DIRECTORY_IMPORT', `Imported ${inserted} doctors, updated ${updated}`, 'SUCCESS', {
    metadata: { inserted, updated, issuesRecorded, actorId },
  });

  return { inserted, updated, issuesRecorded };
}

// -----------------------------------------------------------------------------
// Live Collectors
// -----------------------------------------------------------------------------

async function collectFromOverpass(
  sourceId: string,
  facilityCache: any[],
  ambulanceCache: any[],
  doctorCache: any[],
  actorId: string
): Promise<IngestionSourceStats> {
  const stats: IngestionSourceStats = {
    sourceKey: 'SRC-OSM-OVERPASS',
    sourceName: 'OpenStreetMap Overpass API (Nagpur District)',
    status: 'COMPLETED',
    recordsDiscovered: 0,
    recordsInserted: 0,
    recordsUpdated: 0,
    recordsSkipped: 0,
    recordsFlaggedDuplicate: 0,
    doctorsImported: 0,
    ambulancesImported: 0,
  };

  const query = `
[out:json][timeout:60];
(
  nwr["amenity"~"hospital|clinic|doctors|dentist|ambulance_station|blood_bank"](20.45,78.35,21.75,79.75);
  nwr["healthcare"](20.45,78.35,21.75,79.75);
);
out center tags;
`.trim();

  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  ];

  const snapshotCandidates = [
    path.resolve(process.cwd(), '..', 'data', 'imports', 'nagpur', 'osm_nagpur_raw.json'),
    path.resolve(process.cwd(), 'data', 'imports', 'nagpur', 'osm_nagpur_raw.json'),
    path.resolve(process.cwd(), 'life link', 'data', 'imports', 'nagpur', 'osm_nagpur_raw.json'),
  ];
  const snapshotWritePath =
    snapshotCandidates.find((p) => fs.existsSync(path.resolve(p, '..', '..', '..'))) || snapshotCandidates[0];

  let payload: any = null;
  let lastError = '';
  let usedEndpoint = '';
  for (const endpoint of endpoints) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 75000);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': 'LifeLink-Nagpur-Directory-Sync/1.0',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) {
        lastError = `HTTP ${res.status} from ${endpoint}`;
        continue;
      }
      payload = await res.json();
      if (payload && Array.isArray(payload.elements)) {
        usedEndpoint = endpoint;
        break;
      }
    } catch (err: any) {
      lastError = err?.message || `Request error at ${endpoint}`;
    }
  }

  if (payload && Array.isArray(payload.elements)) {
    try {
      const dir = path.dirname(snapshotWritePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        snapshotWritePath,
        JSON.stringify(
          {
            retrievedAt: new Date().toISOString(),
            endpoint: usedEndpoint,
            elementsCount: payload.elements.length,
            elements: payload.elements,
          },
          null,
          2
        ),
        'utf8'
      );
    } catch {
      // Non-fatal snapshot persistence error
    }
  } else {
    const existingSnap = snapshotCandidates.find((p) => fs.existsSync(p));
    if (existingSnap) {
      try {
        const snap = JSON.parse(fs.readFileSync(existingSnap, 'utf8'));
        if (snap && Array.isArray(snap.elements)) {
          payload = snap;
          stats.status = 'PARTIAL';
          stats.errorMessage = `Live Overpass mirrors failed (${lastError}); loaded captured snapshot from ${snap.retrievedAt || 'disk'}`;
        }
      } catch {
        // Ignore corrupt snapshot
      }
    }
  }

  if (!payload || !Array.isArray(payload.elements)) {
    stats.status = 'FAILED';
    stats.errorMessage = lastError || 'Overpass API unavailable';
    return stats;
  }

  const seenOsmIds = new Set<string>();
  for (const el of payload.elements) {
    const osmKey = `${el.type}:${el.id}`;
    if (seenOsmIds.has(osmKey)) continue;
    seenOsmIds.add(osmKey);

    const tags: Record<string, string> = el.tags || {};
    const rawName = (tags['name:en'] || tags.name || '').trim();
    if (!rawName || rawName.length < 2) continue;

    const lat = typeof el.lat === 'number' ? el.lat : typeof el.center?.lat === 'number' ? el.center.lat : null;
    const lng = typeof el.lon === 'number' ? el.lon : typeof el.center?.lon === 'number' ? el.center.lon : null;

    const addrParts = [
      tags['addr:housenumber'],
      tags['addr:street'],
      tags['addr:suburb'] || tags['addr:neighbourhood'] || tags['addr:place'] || tags['addr:village'],
      tags['addr:city'] || tags['addr:town'],
      tags['addr:district'],
      tags['addr:postcode'],
    ].filter(Boolean);
    const addressText = tags['addr:full'] || addrParts.join(', ') || `${rawName}, Nagpur District, Maharashtra`;
    const checkScopeText = `${rawName} ${addressText} ${tags['addr:city'] || ''} ${tags['addr:district'] || ''}`;

    if (!isLikelyNagpurDistrictRecord(checkScopeText, lat, lng)) {
      continue;
    }

    const classified = classifyOsmFacility(tags);
    if (!classified.includeAsFacility && !classified.includeAsAmbulance) continue;

    stats.recordsDiscovered++;

    const rawPhone = tags.phone || tags['contact:phone'] || tags['contact:mobile'] || tags.mobile || '';
    const phoneParsed = parsePhoneCandidates(rawPhone);
    const emergencyPhone = parsePhoneCandidates(tags['emergency:phone'] || tags['phone:emergency']).primary;
    const locality =
      tags['addr:suburb'] ||
      tags['addr:neighbourhood'] ||
      tags['addr:village'] ||
      tags['addr:town'] ||
      tags['addr:city'] ||
      '';
    const pincode = tags['addr:postcode'] ? String(tags['addr:postcode']).replace(/\D/g, '').slice(0, 6) : null;
    const tehsil = resolveNagpurTaluka({
      tehsil: tags['addr:subdistrict'] || tags['addr:tehsil'] || null,
      address: addressText,
      locality,
      city: tags['addr:city'] || tags['addr:town'] || null,
      pincode,
      lat,
      lng,
    });

    const sourceUrl = `https://www.openstreetmap.org/${el.type}/${el.id}`;
    const specialties = (tags['healthcare:speciality'] || tags.speciality || '')
      .split(/[;,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (classified.includeAsAmbulance) {
      const ambRes = await upsertAmbulanceWithDedup(
        {
          serviceName: rawName,
          operatorType: classified.ownership.startsWith('GOVERNMENT')
            ? 'PUBLIC_EMERGENCY_SERVICE'
            : classified.ownership === 'CHARITABLE_TRUST'
              ? 'CHARITABLE_TRUST'
              : 'PRIVATE_OPERATOR',
          contactNumber: phoneParsed.primary,
          alternatePhones: phoneParsed.alternates,
          address: addressText,
          locality: locality || tehsil,
          village: tags['addr:village'] || null,
          tehsil,
          district: 'Nagpur',
          city: tehsil === 'Nagpur Urban' ? 'Nagpur' : tehsil,
          operatingArea: `${tehsil}, Nagpur District`,
          lat,
          lng,
          serviceTypes: ['EMERGENCY_RESPONSE'],
          vehicleType: 'EMERGENCY_AMBULANCE',
          isIcuVentilatorCapable: false,
          emergencyServicesClaimed: true,
          website: tags.website || tags['contact:website'] || null,
          dataSourceId: sourceId,
          sourceRecordId: `osm-${el.type}-${el.id}`,
          sourceUrl,
          sourceName: 'OpenStreetMap Contributors',
          sourceType: 'OSM_OVERPASS_API',
          license: 'ODbL 1.0',
          verificationStatus: 'IMPORTED_SOURCE_FOUND',
          dataConfidence: 'EXTERNAL_VERIFIED',
          coverageGroup: tehsil === 'Nagpur Urban' ? 'NAGPUR_CITY' : 'NAGPUR_DISTRICT',
        },
        ambulanceCache
      );
      if (ambRes !== 'SKIPPED_VERIFIED') stats.ambulancesImported++;
      continue;
    }

    const res = await upsertFacilityWithDedup(
      {
        name: rawName,
        alternateNames: tags['short_name'] ? [tags['short_name']] : [],
        facilityType: classified.facilityType,
        ownership: classified.ownership,
        address: addressText,
        locality: locality || tehsil,
        village: tags['addr:village'] || null,
        tehsil,
        district: 'Nagpur',
        state: 'Maharashtra',
        city: tehsil === 'Nagpur Urban' ? 'Nagpur' : tehsil,
        pincode: pincode && pincode.length === 6 ? pincode : null,
        lat,
        lng,
        isGeocoded: lat !== null && lng !== null,
        contactNumber: phoneParsed.primary,
        emergencyPhone: emergencyPhone !== 'Not listed' ? emergencyPhone : null,
        ambulancePhone: null,
        alternatePhones: phoneParsed.alternates,
        website: tags.website || tags['contact:website'] || null,
        email: tags.email || tags['contact:email'] || null,
        registrationNumber: tags['ref:rohini'] || tags.ref || null,
        specialties,
        emergencyServicesClaimed: tags.emergency === 'yes' || classified.facilityType.includes('HOSPITAL') || classified.facilityType === 'COMMUNITY_HEALTH_CENTRE',
        dataSourceId: sourceId,
        sourceRecordId: `osm-${el.type}-${el.id}`,
        sourceUrl,
        sourceName: 'OpenStreetMap Contributors',
        sourceType: 'OSM_OVERPASS_API',
        license: 'ODbL 1.0',
        permittedUsage: 'OpenStreetMap ODbL attribution directory usage',
        verificationStatus: 'IMPORTED_SOURCE_FOUND',
        contactVerificationStatus: phoneParsed.isValid ? 'UNVERIFIED' : 'UNVERIFIED',
        dataConfidence: 'EXTERNAL_VERIFIED',
        coverageGroup: tehsil === 'Nagpur Urban' ? 'NAGPUR_CITY' : 'NAGPUR_DISTRICT',
      },
      facilityCache,
      actorId
    );

    if (res.action === 'INSERTED') stats.recordsInserted++;
    else if (res.action === 'UPDATED') stats.recordsUpdated++;
    else if (res.action === 'SKIPPED_VERIFIED') stats.recordsSkipped++;
    else if (res.action === 'FLAGGED_DUPLICATE') stats.recordsFlaggedDuplicate++;

    if (classified.includeAsDoctor && /^dr\.?\s+/i.test(rawName)) {
      const docAction = await upsertDoctorWithDedup(
        {
          name: rawName.replace(/\s*\(.*?\)\s*/g, '').trim(),
          specialization: specialties[0] || (classified.facilityType === 'DENTAL_CLINIC' ? 'Dental Surgery' : 'General Medicine'),
          contactPhone: phoneParsed.primary !== 'Not listed' ? phoneParsed.primary : null,
          publiclyListedContact: phoneParsed.primary !== 'Not listed' ? phoneParsed.primary : null,
          professionalAddress: addressText,
          hospitalId: res.id,
          tehsil,
          sourceUrl,
          dataSourceId: sourceId,
          verificationStatus: 'IMPORTED_SOURCE_FOUND',
          bookingEnabled: false,
          specialtiesList: specialties.length > 0 ? specialties : ['General Consultation'],
        },
        doctorCache
      );
      if (docAction) stats.doctorsImported++;
    }
  }

  return stats;
}

async function collectFromNagpurGovHospitals(
  sourceId: string,
  facilityCache: any[],
  actorId: string
): Promise<IngestionSourceStats> {
  const url = 'https://nagpur.gov.in/public-utility-category/hospitals/';
  const stats: IngestionSourceStats = {
    sourceKey: 'SRC-GOV-NAGPUR-NIC-HOSPITALS',
    sourceName: 'District Administration Nagpur NIC — Public Utility Hospitals',
    status: 'COMPLETED',
    recordsDiscovered: 0,
    recordsInserted: 0,
    recordsUpdated: 0,
    recordsSkipped: 0,
    recordsFlaggedDuplicate: 0,
    doctorsImported: 0,
    ambulancesImported: 0,
  };

  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'LifeLink-Nagpur-Directory-Sync/1.0' } });
    if (!res.ok) {
      stats.status = 'FAILED';
      stats.errorMessage = `HTTP ${res.status} from ${url}`;
      return stats;
    }
    const html = await res.text();
    const cardMatches = [...html.matchAll(/<li class="public-utlty-catg[^"]*">([\s\S]*?)<\/li>\s*(?=<li class="public-utlty-catg|<\/ul>)/gi)];

    for (let idx = 0; idx < cardMatches.length; idx++) {
      const block = cardMatches[idx][1];
      const heading = decodeHtmlEntities((block.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)?.[1] || '').replace(/<[^>]+>/g, ''));
      if (!heading || heading.length < 3) continue;

      const listItems = [...block.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((m) =>
        decodeHtmlEntities(m[1].replace(/<svg[\s\S]*?<\/svg>/gi, '').replace(/<[^>]+>/g, ' '))
      );

      const addressItem = listItems.find((x) => /nagpur|road|square|chowk|maharashtra|440/i.test(x) && !x.includes('@') && !/^https?:/i.test(x)) || 'Nagpur, Maharashtra';
      const phoneItem = listItems.find((x) => /\d{7,}/.test(x.replace(/\D/g, '')) && !/@/.test(x)) || '';
      const emailItem = listItems.find((x) => /@|\[at\]|\[dot\]/i.test(x)) || null;
      const websiteMatch = block.match(/href=['"](https?:\/\/[^'"]+)['"]/i)?.[1] || null;
      const pinMatch = addressItem.match(/\b(44[01]\d{3})\b/)?.[1] || null;

      stats.recordsDiscovered++;
      const parsedPhone = parsePhoneCandidates(phoneItem);
      const tehsil = resolveNagpurTaluka({ address: addressItem, pincode: pinMatch });

      const result = await upsertFacilityWithDedup(
        {
          name: heading,
          alternateNames: [],
          facilityType: heading.toLowerCase().includes('ayurvedic')
            ? 'AYURVEDIC_HOSPITAL'
            : heading.toLowerCase().includes('college')
              ? 'MEDICAL_COLLEGE'
              : 'GOVERNMENT_HOSPITAL',
          ownership: 'GOVERNMENT_STATE',
          address: addressItem,
          locality: 'Nagpur',
          tehsil,
          district: 'Nagpur',
          state: 'Maharashtra',
          city: 'Nagpur',
          pincode: pinMatch,
          lat: null,
          lng: null,
          isGeocoded: false,
          contactNumber: parsedPhone.primary,
          emergencyPhone: null,
          ambulancePhone: null,
          alternatePhones: parsedPhone.alternates,
          website: websiteMatch,
          email: emailItem ? emailItem.replace(/\[at\]/gi, '@').replace(/\[dot\]/gi, '.') : null,
          registrationNumber: null,
          specialties: ['Government Tertiary / Public Utility Care'],
          emergencyServicesClaimed: true,
          dataSourceId: sourceId,
          sourceRecordId: `nagpur-gov-util-${normalizeTextForMatching(heading).replace(/\s+/g, '-')}`,
          sourceUrl: url,
          sourceName: 'District Administration Nagpur (NIC)',
          sourceType: 'OFFICIAL_GOVERNMENT_PORTAL',
          license: 'Indian Government Public Utility Portal',
          permittedUsage: 'Public directory attribution',
          verificationStatus: 'IMPORTED_SOURCE_FOUND',
          contactVerificationStatus: parsedPhone.isValid ? 'UNVERIFIED' : 'UNVERIFIED',
          dataConfidence: 'GOVERNMENT_CONFIRMED',
          coverageGroup: 'NAGPUR_CITY',
        },
        facilityCache,
        actorId
      );

      if (result.action === 'INSERTED') stats.recordsInserted++;
      else if (result.action === 'UPDATED') stats.recordsUpdated++;
      else if (result.action === 'SKIPPED_VERIFIED') stats.recordsSkipped++;
      else if (result.action === 'FLAGGED_DUPLICATE') stats.recordsFlaggedDuplicate++;
    }
  } catch (err: any) {
    stats.status = 'FAILED';
    stats.errorMessage = err?.message || 'Failed to fetch nagpur.gov.in hospitals';
  }
  return stats;
}

function parseHtmlTableWithRowspan(tableHtml: string): string[][] {
  const rowMatches = [...tableHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  const rows: string[][] = [];
  const activeSpans: Array<{ remaining: number; value: string } | null> = [];

  for (const rowMatch of rowMatches) {
    const cells = [...rowMatch[1].matchAll(/<(t[hd])([^>]*)>([\s\S]*?)<\/\1>/gi)];
    const rowOut: string[] = [];
    let colIdx = 0;

    const flushPendingSpans = () => {
      while (activeSpans[colIdx] && activeSpans[colIdx]!.remaining > 0) {
        rowOut.push(activeSpans[colIdx]!.value);
        activeSpans[colIdx]!.remaining -= 1;
        if (activeSpans[colIdx]!.remaining <= 0) activeSpans[colIdx] = null;
        colIdx++;
      }
    };

    for (const cell of cells) {
      flushPendingSpans();
      const attrs = cell[2] || '';
      const rawText = decodeHtmlEntities(cell[3].replace(/<[^>]+>/g, ' '));
      const rowspan = Math.max(1, parseInt(attrs.match(/rowspan=['"]?(\d+)/i)?.[1] || '1', 10));
      rowOut.push(rawText);
      if (rowspan > 1) {
        activeSpans[colIdx] = { remaining: rowspan - 1, value: rawText };
      }
      colIdx++;
    }
    flushPendingSpans();
    rows.push(rowOut);
  }
  return rows;
}

async function collectFromNagpurGovPhcTable(
  sourceId: string,
  facilityCache: any[],
  doctorCache: any[],
  actorId: string
): Promise<IngestionSourceStats> {
  const url = 'https://nagpur.gov.in/health/';
  const stats: IngestionSourceStats = {
    sourceKey: 'SRC-GOV-NAGPUR-NIC-PHC',
    sourceName: 'District Administration Nagpur NIC — Rural Primary Health Centres (PHCs)',
    status: 'COMPLETED',
    recordsDiscovered: 0,
    recordsInserted: 0,
    recordsUpdated: 0,
    recordsSkipped: 0,
    recordsFlaggedDuplicate: 0,
    doctorsImported: 0,
    ambulancesImported: 0,
  };

  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'LifeLink-Nagpur-Directory-Sync/1.0' } });
    if (!res.ok) {
      stats.status = 'FAILED';
      stats.errorMessage = `HTTP ${res.status} from ${url}`;
      return stats;
    }
    const html = await res.text();
    const tableMatch = html.match(/<table[^>]*>([\s\S]*?)<\/table>/i);
    if (!tableMatch) {
      stats.status = 'FAILED';
      stats.errorMessage = 'No PHC directory table found on nagpur.gov.in/health/';
      return stats;
    }

    const parsedRows = parseHtmlTableWithRowspan(tableMatch[1]);
    for (let rIdx = 1; rIdx < parsedRows.length; rIdx++) {
      const row = parsedRows[rIdx];
      if (!row || row.length < 4) continue;
      // Columns: [Sr.No., Name of Taluka, Name of PHC, Address, E-mail Address, Office No., Name of MO -1, Name of MO -2]
      const rawTaluka = row[1]?.trim() || '';
      const rawPhc = row[2]?.trim() || '';
      const rawAddress = row[3]?.trim() || '';
      const rawEmail = row[4]?.trim() || '';
      const rawPhone = row[5]?.trim() || '';
      const mo1 = row[6]?.trim() || '';
      const mo2 = row[7]?.trim() || '';

      if (!rawPhc || rawPhc === '-' || rawPhc.length < 2) continue;
      stats.recordsDiscovered++;

      const taluka = resolveNagpurTaluka({ tehsil: rawTaluka, address: `${rawAddress} ${rawPhc}` });
      const phcDisplayName = /phc|primary health/i.test(rawPhc) ? rawPhc : `Primary Health Centre (PHC) ${rawPhc}`;
      const cleanEmail = rawEmail && rawEmail.includes('@') || /\[at\]|\[dot\]/i.test(rawEmail)
        ? rawEmail.replace(/\[at\]/gi, '@').replace(/\[dot\]/gi, '.').trim()
        : null;
      const phoneParsed = parsePhoneCandidates(rawPhone);

      const upsertRes = await upsertFacilityWithDedup(
        {
          name: phcDisplayName,
          alternateNames: [`PHC ${rawPhc}`, `${rawPhc} Primary Health Centre`],
          facilityType: 'PRIMARY_HEALTH_CENTRE',
          ownership: 'GOVERNMENT_STATE',
          address: rawAddress && rawAddress !== '-' ? `${rawAddress}, Taluka ${taluka}, Nagpur District, Maharashtra` : `Taluka ${taluka}, Nagpur District, Maharashtra`,
          locality: rawPhc,
          village: rawPhc,
          tehsil: taluka,
          district: 'Nagpur',
          state: 'Maharashtra',
          city: taluka,
          pincode: null,
          lat: null,
          lng: null,
          isGeocoded: false,
          contactNumber: phoneParsed.primary,
          emergencyPhone: null,
          ambulancePhone: null,
          alternatePhones: phoneParsed.alternates,
          website: url,
          email: cleanEmail && cleanEmail !== '-' ? cleanEmail : null,
          registrationNumber: null,
          specialties: ['Primary Health Care', 'Maternal & Child Health', 'Immunization'],
          emergencyServicesClaimed: false,
          dataSourceId: sourceId,
          sourceRecordId: `nic-phc-${normalizeTextForMatching(`${taluka}-${rawPhc}`).replace(/\s+/g, '-')}`,
          sourceUrl: url,
          sourceName: 'District Health Office Nagpur (NIC)',
          sourceType: 'OFFICIAL_GOVERNMENT_PORTAL',
          license: 'Indian Government District Portal',
          permittedUsage: 'Public directory usage with source citation',
          verificationStatus: 'IMPORTED_SOURCE_FOUND',
          contactVerificationStatus: phoneParsed.isValid ? 'UNVERIFIED' : 'UNVERIFIED',
          dataConfidence: 'GOVERNMENT_CONFIRMED',
          coverageGroup: 'NAGPUR_DISTRICT',
        },
        facilityCache,
        actorId
      );

      if (upsertRes.action === 'INSERTED') stats.recordsInserted++;
      else if (upsertRes.action === 'UPDATED') stats.recordsUpdated++;
      else if (upsertRes.action === 'SKIPPED_VERIFIED') stats.recordsSkipped++;
      else if (upsertRes.action === 'FLAGGED_DUPLICATE') stats.recordsFlaggedDuplicate++;

      for (const moName of [mo1, mo2]) {
        if (!moName || moName === '-' || moName.length < 4 || /vacant/i.test(moName)) continue;
        const formattedName = /^dr\.?\s+/i.test(moName) ? moName : `Dr. ${moName}`;
        await upsertDoctorWithDedup(
          {
            name: formattedName,
            specialization: 'Public Health & Primary Care',
            designation: 'Medical Officer (PHC)',
            hospitalId: upsertRes.id,
            professionalAddress: `${phcDisplayName}, ${taluka}, Nagpur District`,
            publiclyListedContact: phoneParsed.primary !== 'Not listed' ? phoneParsed.primary : null,
            tehsil: taluka,
            sourceUrl: url,
            dataSourceId: sourceId,
            verificationStatus: 'IMPORTED_SOURCE_FOUND',
            bookingEnabled: false,
            specialtiesList: ['Primary Health Care', 'General Medicine'],
          },
          doctorCache
        );
        stats.doctorsImported++;
      }
    }
  } catch (err: any) {
    stats.status = 'FAILED';
    stats.errorMessage = err?.message || 'Failed to parse nagpur.gov.in PHC table';
  }
  return stats;
}

async function probeExternalPortalSource(
  sourceKey: string,
  name: string,
  url: string,
  noteOnProbe: (status: number, contentType: string | null) => string
): Promise<IngestionSourceStats> {
  const stats: IngestionSourceStats = {
    sourceKey,
    sourceName: name,
    status: 'PARTIAL',
    recordsDiscovered: 0,
    recordsInserted: 0,
    recordsUpdated: 0,
    recordsSkipped: 0,
    recordsFlaggedDuplicate: 0,
    doctorsImported: 0,
    ambulancesImported: 0,
  };
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'LifeLink-Nagpur-Directory-Sync/1.0' } });
    const ctype = res.headers.get('content-type');
    stats.status = res.ok ? 'PARTIAL' : 'FAILED';
    stats.errorMessage = noteOnProbe(res.status, ctype);
  } catch (err: any) {
    stats.status = 'FAILED';
    stats.errorMessage = err?.message || `Unreachable: ${url}`;
  }
  return stats;
}

async function collectCuratedInstitutionalDatasets(
  sourceId: string,
  facilityCache: any[],
  ambulanceCache: any[],
  doctorCache: any[],
  actorId: string
): Promise<IngestionSourceStats> {
  const stats: IngestionSourceStats = {
    sourceKey: 'SRC-INST-NAGPUR-CURATED',
    sourceName: 'Verified Institutional & Municipal Datasets (Nagpur Data Directory)',
    status: 'COMPLETED',
    recordsDiscovered: 0,
    recordsInserted: 0,
    recordsUpdated: 0,
    recordsSkipped: 0,
    recordsFlaggedDuplicate: 0,
    doctorsImported: 0,
    ambulancesImported: 0,
  };

  const candidateDirs = [
    path.resolve(process.cwd(), '..', 'data', 'nagpur'),
    path.resolve(process.cwd(), 'data', 'nagpur'),
    path.resolve(process.cwd(), 'life link', 'data', 'nagpur'),
    path.resolve(process.cwd(), '..', '..', 'data', 'nagpur'),
  ];
  const resolvedDir = candidateDirs.find((d) => fs.existsSync(d)) || candidateDirs[0];

  const hospitalsPath = path.join(resolvedDir, 'hospitals.json');
  if (fs.existsSync(hospitalsPath)) {
    const rawHospitals: any[] = JSON.parse(fs.readFileSync(hospitalsPath, 'utf8'));
    for (const h of rawHospitals) {
      stats.recordsDiscovered++;
      const phone = parsePhoneCandidates(h.main_phone);
      const tehsil = resolveNagpurTaluka({
        tehsil: h.tehsil,
        address: h.address,
        locality: h.locality,
        pincode: h.pin_code,
        lat: h.latitude,
        lng: h.longitude,
      });
      const res = await upsertFacilityWithDedup(
        {
          name: h.facility_name,
          alternateNames: h.aliases || [],
          facilityType: h.facility_type || 'PRIVATE_HOSPITAL',
          ownership: h.ownership_type || 'PRIVATE',
          address: h.address,
          locality: h.locality || tehsil,
          tehsil,
          district: h.district || 'Nagpur',
          state: 'Maharashtra',
          city: tehsil === 'Nagpur Urban' ? 'Nagpur' : tehsil,
          pincode: h.pin_code || null,
          lat: typeof h.latitude === 'number' ? h.latitude : null,
          lng: typeof h.longitude === 'number' ? h.longitude : null,
          isGeocoded: typeof h.latitude === 'number' && typeof h.longitude === 'number',
          contactNumber: phone.primary,
          emergencyPhone: h.emergency_phone || null,
          ambulancePhone: h.ambulance_phone || null,
          alternatePhones: [],
          website: h.website || null,
          email: h.public_email || null,
          registrationNumber: h.registration_number || null,
          specialties: h.specialties || [],
          emergencyServicesClaimed: Boolean(h.emergency_services_claimed),
          dataSourceId: sourceId,
          sourceRecordId: h.record_id || null,
          sourceUrl: h.source_url || 'https://nagpur.gov.in',
          sourceName: h.source_type || 'VERIFIED_INSTITUTIONAL_DATASET',
          sourceType: h.source_type || 'OFFICIAL_GOVERNMENT_PORTAL',
          license: 'Public Record Attribution',
          permittedUsage: 'Verified institutional dataset attribution',
          verificationStatus: h.verification_status || 'VERIFIED',
          contactVerificationStatus: h.contact_verified_at ? 'VERIFIED' : 'UNVERIFIED',
          dataConfidence: h.data_confidence || 'GOVERNMENT_CONFIRMED',
          coverageGroup: h.coverage_group || (tehsil === 'Nagpur Urban' ? 'NAGPUR_CITY' : 'NAGPUR_DISTRICT'),
          notes: h.notes || null,
        },
        facilityCache,
        actorId
      );
      if (res.action === 'INSERTED') stats.recordsInserted++;
      else if (res.action === 'UPDATED') stats.recordsUpdated++;
      else if (res.action === 'SKIPPED_VERIFIED') stats.recordsSkipped++;
      else if (res.action === 'FLAGGED_DUPLICATE') stats.recordsFlaggedDuplicate++;
    }
  }

  const ambPath = path.join(resolvedDir, 'ambulance_providers.json');
  if (fs.existsSync(ambPath)) {
    const rawAmbs: any[] = JSON.parse(fs.readFileSync(ambPath, 'utf8'));
    for (const a of rawAmbs) {
      const phone = parsePhoneCandidates(a.public_business_phone);
      const tehsil = resolveNagpurTaluka({
        tehsil: a.tehsil,
        address: a.business_address,
        locality: a.locality,
        lat: a.lat,
        lng: a.lng,
      });
      const r = await upsertAmbulanceWithDedup(
        {
          serviceName: a.provider_name,
          operatorType: a.provider_name.toLowerCase().includes('government') || ['108', '102'].includes(phone.primary)
            ? 'PUBLIC_EMERGENCY_SERVICE'
            : a.provider_name.toLowerCase().includes('trust') || a.provider_name.toLowerCase().includes('red cross')
              ? 'CHARITABLE_TRUST'
              : 'PRIVATE_OPERATOR',
          contactNumber: phone.primary,
          alternatePhones: a.alternate_public_phone ? [a.alternate_public_phone] : [],
          address: a.business_address,
          locality: a.locality || tehsil,
          tehsil,
          district: 'Nagpur',
          city: tehsil === 'Nagpur Urban' ? 'Nagpur' : tehsil,
          operatingArea: a.service_area || `${tehsil}, Nagpur District`,
          lat: typeof a.lat === 'number' ? a.lat : null,
          lng: typeof a.lng === 'number' ? a.lng : null,
          serviceTypes: a.advertised_service_types || ['BASIC_LIFE_SUPPORT'],
          vehicleType: a.advertised_icu_or_ventilator_capability ? 'ALS_ICU' : 'BLS_STANDARD',
          isIcuVentilatorCapable: Boolean(a.advertised_icu_or_ventilator_capability),
          emergencyServicesClaimed: true,
          website: a.website || null,
          dataSourceId: sourceId,
          sourceRecordId: a.record_id || null,
          sourceUrl: a.source_url || 'https://arogya.maharashtra.gov.in',
          sourceName: 'Verified Ambulance Registry',
          sourceType: 'OFFICIAL_GOVERNMENT_PORTAL',
          license: 'Public Record Attribution',
          verificationStatus: a.verification_status || 'VERIFIED',
          dataConfidence: a.data_confidence || 'GOVERNMENT_CONFIRMED',
          coverageGroup: a.coverage_group || (tehsil === 'Nagpur Urban' ? 'NAGPUR_CITY' : 'NAGPUR_DISTRICT'),
          notes: a.notes || null,
        },
        ambulanceCache
      );
      if (r !== 'SKIPPED_VERIFIED') stats.ambulancesImported++;
    }
  }

  const docsPath = path.join(resolvedDir, 'doctors.json');
  if (fs.existsSync(docsPath)) {
    const rawDocs: any[] = JSON.parse(fs.readFileSync(docsPath, 'utf8'));
    for (const d of rawDocs) {
      let linkedHospitalId = d.hospitalId || null;
      if (linkedHospitalId && inMemoryDb.hospitals.size > 0) {
        const hospAliasMap: Record<string, string> = {
          'fac-gmch-nagpur': 'hosp-gmch-nagpur',
          'fac-iggmc-mayo-nagpur': 'hosp-mayo-nagpur',
        };
        if (hospAliasMap[linkedHospitalId] && inMemoryDb.hospitals.has(hospAliasMap[linkedHospitalId])) {
          linkedHospitalId = hospAliasMap[linkedHospitalId];
        }
      }
      await upsertDoctorWithDedup(
        {
          name: d.name,
          specialization: d.specialization || 'General Medicine',
          designation: d.designation || null,
          qualifications: d.qualifications || null,
          experienceYears: d.experienceYears || null,
          registrationNumber: d.registrationNumber || null,
          registrationAuthority: d.registrationAuthority || null,
          contactPhone: d.contactPhone || null,
          publiclyListedContact: d.contactPhone || null,
          professionalAddress: d.hospitalName ? `${d.hospitalName}, Nagpur` : 'Nagpur, Maharashtra',
          hospitalId: linkedHospitalId,
          profileUrl: d.profileUrl || null,
          imageUrl: d.imageUrl || null,
          sourceUrl: d.sourceUrl || 'https://nagpur.gov.in',
          dataSourceId: sourceId,
          verificationStatus: d.verificationStatus || 'PUBLIC_DIRECTORY_LISTED',
          bookingEnabled: Boolean(d.bookingEnabled),
          officialBookingUrl: d.officialBookingUrl || null,
          specialtiesList: d.specialtiesList || [d.specialization || 'General Medicine'],
        },
        doctorCache
      );
      stats.doctorsImported++;
    }
  }

  return stats;
}

// -----------------------------------------------------------------------------
// Full District Multi-Source Orchestrator
// -----------------------------------------------------------------------------

export async function runFullNagpurDistrictIngestion(options?: {
  actorId?: string;
  includeOverpass?: boolean;
  includeGovPortals?: boolean;
}): Promise<{
  totalDurationMs: number;
  sources: IngestionSourceStats[];
  analytics: Awaited<ReturnType<typeof computeDistrictAnalytics>>;
}> {
  const startedAt = Date.now();
  const actorId = options?.actorId || 'system-ingestion';
  const includeOverpass = options?.includeOverpass !== false;
  const includeGovPortals = options?.includeGovPortals !== false;

  const sourcesReport: IngestionSourceStats[] = [];

  await inMemoryDb.runBatch(async () => {
    const facilityCache = await prisma.directoryFacility.findMany();
    const ambulanceCache = await prisma.directoryAmbulanceService.findMany();
    const doctorCache = await prisma.doctor.findMany();

    // 1. Curated Institutional & Government Verified Seed Data first (establishes VERIFIED baseline)
    const curatedSrc = await ensureDataSource({
      sourceKey: 'SRC-INST-NAGPUR-CURATED',
      name: 'Verified Institutional & Municipal Datasets (Nagpur)',
      sourceType: 'OFFICIAL_REGISTRY_FILE',
      url: 'https://nagpur.gov.in',
      license: 'Public Attribution',
      permittedUsage: 'Hospital, Doctor, and Ambulance Directory Verification',
    });
    const curatedStats = await collectCuratedInstitutionalDatasets(curatedSrc.id, facilityCache, ambulanceCache, doctorCache, actorId);
    sourcesReport.push(curatedStats);
    await prisma.directoryImportLog.create({
      data: {
        sourceId: curatedSrc.id,
        sourceName: curatedStats.sourceName,
        entityType: 'MULTI',
        importCompletedAt: new Date(),
        status: curatedStats.status,
        importedCount: curatedStats.recordsInserted,
        updatedCount: curatedStats.recordsUpdated,
        duplicateCount: curatedStats.recordsFlaggedDuplicate,
        rejectedCount: curatedStats.recordsSkipped,
        errorDetails: { doctorsImported: curatedStats.doctorsImported, ambulancesImported: curatedStats.ambulancesImported, recordsDiscovered: curatedStats.recordsDiscovered },
        triggeredBy: actorId,
      },
    });

    // 2. Official Nagpur District Administration NIC Portals (Hospitals + All-Taluka PHC Directory)
    if (includeGovPortals) {
      const nicHospSrc = await ensureDataSource({
        sourceKey: 'SRC-GOV-NAGPUR-NIC-HOSPITALS',
        name: 'District Administration Nagpur NIC — Hospitals',
        sourceType: 'GOVERNMENT_HTML',
        url: 'https://nagpur.gov.in/public-utility-category/hospitals/',
        license: 'Government Open Portal',
        permittedUsage: 'Public Utility Attribution',
      });
      const nicHospStats = await collectFromNagpurGovHospitals(nicHospSrc.id, facilityCache, actorId);
      sourcesReport.push(nicHospStats);
      await prisma.directoryImportLog.create({
        data: {
          sourceId: nicHospSrc.id,
          sourceName: nicHospStats.sourceName,
          entityType: 'FACILITY',
          importCompletedAt: new Date(),
          status: nicHospStats.status,
          importedCount: nicHospStats.recordsInserted,
          updatedCount: nicHospStats.recordsUpdated,
          duplicateCount: nicHospStats.recordsFlaggedDuplicate,
          rejectedCount: nicHospStats.recordsSkipped,
          errorDetails: nicHospStats.errorMessage ? { errorMessage: nicHospStats.errorMessage, recordsDiscovered: nicHospStats.recordsDiscovered } : { recordsDiscovered: nicHospStats.recordsDiscovered },
          triggeredBy: actorId,
        },
      });

      const nicPhcSrc = await ensureDataSource({
        sourceKey: 'SRC-GOV-NAGPUR-NIC-PHC',
        name: 'District Administration Nagpur NIC — Rural PHCs & Medical Officers',
        sourceType: 'GOVERNMENT_HTML',
        url: 'https://nagpur.gov.in/health/',
        license: 'Government Open Portal',
        permittedUsage: 'Rural Primary Health Centre Directory',
      });
      const nicPhcStats = await collectFromNagpurGovPhcTable(nicPhcSrc.id, facilityCache, doctorCache, actorId);
      sourcesReport.push(nicPhcStats);
      await prisma.directoryImportLog.create({
        data: {
          sourceId: nicPhcSrc.id,
          sourceName: nicPhcStats.sourceName,
          entityType: 'MULTI',
          importCompletedAt: new Date(),
          status: nicPhcStats.status,
          importedCount: nicPhcStats.recordsInserted,
          updatedCount: nicPhcStats.recordsUpdated,
          duplicateCount: nicPhcStats.recordsFlaggedDuplicate,
          rejectedCount: nicPhcStats.recordsSkipped,
          errorDetails: { errorMessage: nicPhcStats.errorMessage || null, doctorsImported: nicPhcStats.doctorsImported, recordsDiscovered: nicPhcStats.recordsDiscovered },
          triggeredBy: actorId,
        },
      });

      // Probe NMC & data.gov.in honestly without faking success
      const nmcSrc = await ensureDataSource({
        sourceKey: 'SRC-GOV-NMC-PORTAL',
        name: 'Nagpur Municipal Corporation (NMC) Health & Registration Portal',
        sourceType: 'GOVERNMENT_PDF_AND_PORTAL',
        url: 'https://www.nmcnagpur.gov.in/',
        license: 'Municipal Portal',
        status: 'PARTIAL',
        notes: 'Publishes Zone-wise UPHC/Ayushman Arogya Mandir PDF & ASP.NET Hospital Registration shell.',
      });
      const nmcStats = await probeExternalPortalSource(
        'SRC-GOV-NMC-PORTAL',
        nmcSrc.sourceName,
        'https://nmcnagpur.gov.in/assets/300/2025/09/mediafiles/Zone_wise_List_of_Urban_primary_health_centres_and_Aayushman_aarogya_Mandir.pdf',
        (st, ctype) =>
          st === 200
            ? `Official UPHC & Ayushman Arogya Mandir PDF reachable (HTTP 200, ${ctype}); HTML RegistrationList returns SPA shell. Structured CSV upload supported.`
            : `HTTP ${st}`
      );
      sourcesReport.push(nmcStats);
      await prisma.directoryImportLog.create({
        data: {
          sourceId: nmcSrc.id,
          sourceName: nmcStats.sourceName,
          entityType: 'FACILITY',
          importCompletedAt: new Date(),
          status: nmcStats.status,
          importedCount: 0,
          errorDetails: nmcStats.errorMessage ? { errorMessage: nmcStats.errorMessage } : undefined,
          triggeredBy: actorId,
        },
      });

      const dataGovSrc = await ensureDataSource({
        sourceKey: 'SRC-GOV-DATAGOV-IN',
        name: 'Open Government Data Platform (data.gov.in)',
        sourceType: 'OPEN_DATA_API',
        url: 'https://api.data.gov.in/',
        license: 'GODL-India',
        status: 'PARTIAL',
        notes: 'Requires catalog resource UUID and API key when queried programmatically.',
      });
      const dataGovStats = await probeExternalPortalSource(
        'SRC-GOV-DATAGOV-IN',
        dataGovSrc.sourceName,
        'https://api.data.gov.in/',
        (st) => `Direct root endpoint returned HTTP ${st}; requires resource UUID / API key.`
      );
      sourcesReport.push(dataGovStats);
      await prisma.directoryImportLog.create({
        data: {
          sourceId: dataGovSrc.id,
          sourceName: dataGovStats.sourceName,
          entityType: 'FACILITY',
          importCompletedAt: new Date(),
          status: dataGovStats.status,
          importedCount: 0,
          errorDetails: dataGovStats.errorMessage ? { errorMessage: dataGovStats.errorMessage } : undefined,
          triggeredBy: actorId,
        },
      });
    }

    // 3. Live OpenStreetMap Overpass API across Nagpur District (Cities + Rural Talukas + Villages)
    if (includeOverpass) {
      const osmSrc = await ensureDataSource({
        sourceKey: 'SRC-OSM-OVERPASS',
        name: 'OpenStreetMap Overpass API — Nagpur District',
        sourceType: 'OSM_OVERPASS_API',
        url: 'https://overpass-api.de/api/interpreter',
        license: 'ODbL 1.0',
        permittedUsage: 'Commercial & non-commercial directory usage with © OpenStreetMap attribution',
      });
      const osmStats = await collectFromOverpass(osmSrc.id, facilityCache, ambulanceCache, doctorCache, actorId);
      sourcesReport.push(osmStats);
      await prisma.directoryImportLog.create({
        data: {
          sourceId: osmSrc.id,
          sourceName: osmStats.sourceName,
          entityType: 'MULTI',
          importCompletedAt: new Date(),
          status: osmStats.status,
          importedCount: osmStats.recordsInserted,
          updatedCount: osmStats.recordsUpdated,
          duplicateCount: osmStats.recordsFlaggedDuplicate,
          rejectedCount: osmStats.recordsSkipped,
          errorDetails: { errorMessage: osmStats.errorMessage || null, doctorsImported: osmStats.doctorsImported, ambulancesImported: osmStats.ambulancesImported, recordsDiscovered: osmStats.recordsDiscovered },
          triggeredBy: actorId,
        },
      });
    }
  });

  const analytics = await computeDistrictAnalytics();
  logger.logOperation('NAGPUR_DISTRICT_INGESTION', `Completed Nagpur district sync in ${Date.now() - startedAt}ms`, 'SUCCESS', {
    metadata: {
      totalFacilities: analytics.totalFacilities,
      totalDoctors: analytics.totalDoctors,
      totalAmbulanceProviders: analytics.totalAmbulanceProviders,
    },
  });

  return {
    totalDurationMs: Date.now() - startedAt,
    sources: sourcesReport,
    analytics,
  };
}

// -----------------------------------------------------------------------------
// Source-Specific Adapters & Schema Converters
// -----------------------------------------------------------------------------

export function convertPmjayRowToFacilityCandidate(
  row: Record<string, any>,
  dataSourceId: string = 'SRC-PMJAY-NHA'
): NormalizedFacilityCandidate {
  const name = String(row['Hospital Name'] || row.hospital_name || row.name || '').trim();
  const rawType = String(row['Hospital Type'] || row.hospital_type || row.facility_type || '').toUpperCase();
  const rawName = name.toUpperCase();
  const facilityType =
    rawType.includes('SUB-DISTRICT') || rawName.includes('SUB-DISTRICT') || rawName.includes('SUB DISTRICT')
      ? 'SUB_DISTRICT_HOSPITAL'
      : rawType.includes('RURAL') || rawName.includes('RURAL HOSPITAL')
        ? 'RURAL_HOSPITAL'
        : rawType.includes('GOV') || rawType.includes('PUBLIC')
          ? 'GOVERNMENT_HOSPITAL'
          : rawType.includes('MULTI')
            ? 'PRIVATE_MULTISPECIALTY'
            : rawType.includes('COLLEGE')
              ? 'MEDICAL_COLLEGE'
              : 'GENERAL_HOSPITAL';
  const ownership = rawType.includes('GOV') || rawType.includes('PUBLIC') ? 'GOVERNMENT_STATE' : 'PRIVATE_CORPORATE';
  const address = String(row['Address'] || row.address || '').trim() || 'Nagpur, Maharashtra';
  const pinMatch = address.match(/\b(44[01]\d{3})\b/)?.[1] || null;
  const rawPhone = String(row['Contact No'] || row['Contact Number'] || row.contact_number || row.phone || '');
  const phone = parsePhoneCandidates(rawPhone);
  const tehsil = resolveNagpurTaluka({ tehsil: row.tehsil || row.taluka, address, pincode: pinMatch });
  const rawSpecs = row['Specialities Empanelled'] || row.specialties || '';
  const specialties = Array.isArray(rawSpecs)
    ? rawSpecs
    : String(rawSpecs).split(/[,;]+/).map((s) => s.trim()).filter(Boolean);

  return {
    name,
    alternateNames: [],
    facilityType,
    ownership,
    address,
    locality: tehsil,
    tehsil,
    district: 'Nagpur',
    state: 'Maharashtra',
    city: tehsil === 'Nagpur Urban' ? 'Nagpur' : tehsil,
    pincode: pinMatch,
    lat: typeof row.lat === 'number' ? row.lat : null,
    lng: typeof row.lng === 'number' ? row.lng : null,
    isGeocoded: typeof row.lat === 'number' && typeof row.lng === 'number',
    contactNumber: phone.primary,
    emergencyPhone: null,
    ambulancePhone: null,
    alternatePhones: phone.alternates,
    website: row.website || null,
    email: row.email || null,
    registrationNumber: row.registration_number || row['Hospital ID'] || null,
    specialties,
    emergencyServicesClaimed: true,
    dataSourceId,
    sourceRecordId: row['Hospital ID'] || `pmjay-${normalizeTextForMatching(name).replace(/\s+/g, '-')}`,
    sourceUrl: 'https://hospitals.pmjay.gov.in',
    sourceName: 'National Health Authority (PMJAY Empanelled Registry)',
    sourceType: 'OFFICIAL_REGISTRY_FILE',
    license: 'Government Public Health Empanelment',
    permittedUsage: 'Public directory healthcare attribution',
    verificationStatus: 'VERIFIED',
    contactVerificationStatus: phone.isValid ? 'VERIFIED' : 'UNVERIFIED',
    dataConfidence: 'GOVERNMENT_CONFIRMED',
    coverageGroup: tehsil === 'Nagpur Urban' ? 'NAGPUR_CITY' : 'NAGPUR_DISTRICT',
    notes: 'Empanelled under Ayushman Bharat Pradhan Mantri Jan Arogya Yojana (AB-PMJAY).',
  };
}

export function convertDhsRowToFacilityCandidate(
  row: Record<string, any>,
  dataSourceId: string = 'SRC-DHS-MAHA'
): NormalizedFacilityCandidate {
  const rawName = String(row['Facility Name'] || row.facility_name || row.name || '').trim();
  const rawLevel = String(row['Facility Level'] || row['Facility Type'] || row.facility_type || '').toUpperCase();
  const facilityType = rawLevel.includes('PHC') || rawLevel.includes('PRIMARY')
    ? 'PRIMARY_HEALTH_CENTRE'
    : rawLevel.includes('CHC') || rawLevel.includes('COMMUNITY')
      ? 'COMMUNITY_HEALTH_CENTRE'
      : rawLevel.includes('SDH') || rawLevel.includes('SUB-DISTRICT')
        ? 'SUB_DISTRICT_HOSPITAL'
        : rawLevel.includes('RH') || rawLevel.includes('RURAL')
          ? 'RURAL_HOSPITAL'
          : rawLevel.includes('AYUSH')
            ? 'AYUSHMAN_AROGYA_MANDIR'
            : 'GOVERNMENT_HOSPITAL';
  const address = String(row['Address'] || row.address || '').trim() || 'Nagpur District, Maharashtra';
  const pinMatch = address.match(/\b(44[01]\d{3})\b/)?.[1] || null;
  const rawPhone = String(row['Phone'] || row['Contact Number'] || row.contact_number || row.office_no || '');
  const phone = parsePhoneCandidates(rawPhone);
  const tehsil = resolveNagpurTaluka({ tehsil: row['Taluka'] || row.taluka || row.tehsil, address, pincode: pinMatch });

  return {
    name: rawName,
    alternateNames: [],
    facilityType,
    ownership: 'GOVERNMENT_STATE',
    address,
    locality: row['Village'] || row.village || tehsil,
    village: row['Village'] || row.village || null,
    tehsil,
    district: 'Nagpur',
    state: 'Maharashtra',
    city: tehsil === 'Nagpur Urban' ? 'Nagpur' : tehsil,
    pincode: pinMatch,
    lat: typeof row.lat === 'number' ? row.lat : null,
    lng: typeof row.lng === 'number' ? row.lng : null,
    isGeocoded: typeof row.lat === 'number' && typeof row.lng === 'number',
    contactNumber: phone.primary,
    emergencyPhone: null,
    ambulancePhone: null,
    alternatePhones: phone.alternates,
    website: 'https://arogya.maharashtra.gov.in',
    email: row['Email'] || row.email || null,
    registrationNumber: row['MIS Code'] || row.mis_code || null,
    specialties: ['Public Health Administration', 'Immunization', 'Maternal & Child Health'],
    emergencyServicesClaimed: facilityType === 'RURAL_HOSPITAL' || facilityType === 'SUB_DISTRICT_HOSPITAL',
    dataSourceId,
    sourceRecordId: row['MIS Code'] || `dhs-${normalizeTextForMatching(`${tehsil}-${rawName}`).replace(/\s+/g, '-')}`,
    sourceUrl: 'https://arogya.maharashtra.gov.in',
    sourceName: 'Directorate of Health Services (DHS Maharashtra)',
    sourceType: 'OFFICIAL_GOVERNMENT_PORTAL',
    license: 'State Public Health Department Publication',
    permittedUsage: 'Public health directory attribution',
    verificationStatus: 'IMPORTED_SOURCE_FOUND',
    contactVerificationStatus: phone.isValid ? 'VERIFIED' : 'UNVERIFIED',
    dataConfidence: 'GOVERNMENT_CONFIRMED',
    coverageGroup: tehsil === 'Nagpur Urban' ? 'NAGPUR_CITY' : 'NAGPUR_DISTRICT',
    notes: 'Official statutory health facility under DHS Maharashtra / Zilla Parishad Nagpur.',
  };
}

export function convertMmcRowToDoctorCandidate(
  row: Record<string, any>,
  dataSourceId: string = 'SRC-MMC-REGISTRY'
): NormalizedDoctorCandidate {
  const rawName = String(row['Doctor Name'] || row.doctor_name || row.name || '').trim();
  const name = /^dr\.?\s+/i.test(rawName) ? rawName : `Dr. ${rawName}`;
  const rawReg = String(row['Registration Number'] || row['Reg No'] || row.registration_number || row.reg_no || '').trim() || null;
  const spec = String(row['Speciality'] || row['Specialization'] || row.specialization || row.specialty || 'General Medicine').trim();
  const quals = String(row['Qualification'] || row.qualifications || '').trim() || null;
  const phone = parsePhoneCandidates(row['Phone'] || row['Contact Number'] || row.contact_number || row.phone);
  const hosp = String(row['Hospital / Clinic'] || row.hospital_name || row.professionalAddress || 'Nagpur, Maharashtra').trim();

  return {
    name,
    specialization: spec,
    designation: row.designation || null,
    qualifications: quals,
    experienceYears: row.experienceYears ? Number(row.experienceYears) : null,
    registrationNumber: rawReg,
    registrationAuthority: 'Maharashtra Medical Council',
    contactPhone: phone.primary !== 'Not listed' ? phone.primary : null,
    publiclyListedContact: phone.primary !== 'Not listed' ? phone.primary : null,
    professionalAddress: hosp,
    hospitalId: row.hospitalId || null,
    profileUrl: row.profileUrl || null,
    sourceUrl: 'https://www.maharashtramedicalcouncil.org',
    dataSourceId,
    verificationStatus: 'PUBLIC_DIRECTORY_LISTED',
    bookingEnabled: false,
    specialtiesList: [spec],
  };
}

// -----------------------------------------------------------------------------
// Coverage Analytics (All 14 Talukas)
// -----------------------------------------------------------------------------

export async function computeDistrictAnalytics() {
  const facilities = await prisma.directoryFacility.findMany();
  const ambulanceServices = await prisma.directoryAmbulanceService.findMany();
  const vehiclesCount = await prisma.ambulance.count();
  const doctorsCount = await prisma.doctor.count({ where: { isActive: true } });
  const liveLocationsCount = await (prisma as any).liveAmbulanceLocation?.count?.() || inMemoryDb.liveAmbulanceLocations.size;

  const isHospitalType = (ft: string) =>
    [
      'GOVERNMENT_HOSPITAL',
      'PRIVATE_MULTISPECIALTY',
      'PRIVATE_HOSPITAL',
      'MEDICAL_COLLEGE',
      'TRUST_HOSPITAL',
      'SPECIALTY_HOSPITAL',
      'EYE_HOSPITAL',
      'MATERNITY_HOSPITAL',
      'AYURVEDIC_HOSPITAL',
      'SUB_DISTRICT_HOSPITAL',
      'RURAL_HOSPITAL',
      'GOVERNMENT_SPECIALTY',
      'TRAUMA_CENTRE',
      'CANCER_CENTRE',
      'GENERAL_HOSPITAL',
    ].includes(ft);

  const hospitals = facilities.filter((f: any) => isHospitalType(f.facilityType));
  const governmentHospitals = hospitals.filter((f: any) => String(f.ownership || '').startsWith('GOVERNMENT'));
  const privateHospitals = hospitals.filter((f: any) => !String(f.ownership || '').startsWith('GOVERNMENT'));
  const phcs = facilities.filter((f: any) => f.facilityType === 'PRIMARY_HEALTH_CENTRE' || f.facilityType === 'AYUSHMAN_AROGYA_MANDIR');
  const chcs = facilities.filter((f: any) => f.facilityType === 'COMMUNITY_HEALTH_CENTRE' || f.facilityType === 'SUB_CENTRE');
  const clinics = facilities.filter((f: any) => ['CLINIC', 'DENTAL_CLINIC', 'DISPENSARY'].includes(f.facilityType));
  const nursingHomes = facilities.filter((f: any) => f.facilityType === 'NURSING_HOME');
  const diagnostics = facilities.filter((f: any) => ['DIAGNOSTIC_LAB', 'IMAGING_CENTRE', 'BLOOD_BANK', 'DIALYSIS_CENTRE', 'PHYSIOTHERAPY_CENTRE', 'REHABILITATION_CENTRE'].includes(f.facilityType));

  const verifiedRecords = facilities.filter((f: any) => f.verificationStatus === 'VERIFIED' || f.verificationStatus === 'ACTIVE_PARTNER').length;
  const pendingVerificationRecords = facilities.filter((f: any) =>
    ['IMPORTED_SOURCE_FOUND', 'PENDING_VERIFICATION', 'INCOMPLETE', 'UNVERIFIED'].includes(f.verificationStatus)
  ).length;
  const duplicateCandidates = facilities.filter((f: any) => f.isDuplicate || f.verificationStatus === 'DUPLICATE_REVIEW').length;
  const missingCoordinates = facilities.filter((f: any) => !f.isGeocoded || f.lat === null || f.lng === null).length;
  const missingContactInfo = facilities.filter((f: any) => !f.contactNumber || f.contactNumber === 'Not listed').length;

  const talukaCoverage = NAGPUR_TALUKA_CATALOG.map((meta) => {
    const inTaluka = facilities.filter((f: any) => (f.tehsil || '').toLowerCase() === meta.name.toLowerCase());
    const inTalukaHosp = inTaluka.filter((f: any) => isHospitalType(f.facilityType));
    const inTalukaPhcChc = inTaluka.filter((f: any) => ['PRIMARY_HEALTH_CENTRE', 'COMMUNITY_HEALTH_CENTRE', 'SUB_CENTRE', 'AYUSHMAN_AROGYA_MANDIR'].includes(f.facilityType));
    const inTalukaOther = inTaluka.filter((f: any) => !isHospitalType(f.facilityType) && !['PRIMARY_HEALTH_CENTRE', 'COMMUNITY_HEALTH_CENTRE', 'SUB_CENTRE', 'AYUSHMAN_AROGYA_MANDIR'].includes(f.facilityType));
    const verified = inTaluka.filter((f: any) => f.verificationStatus === 'VERIFIED' || f.verificationStatus === 'ACTIVE_PARTNER').length;
    const geocoded = inTaluka.filter((f: any) => f.isGeocoded && f.lat !== null && f.lng !== null).length;
    const withPhone = inTaluka.filter((f: any) => f.contactNumber && f.contactNumber !== 'Not listed').length;
    const ambs = ambulanceServices.filter((a: any) => (a.tehsil || '').toLowerCase() === meta.name.toLowerCase()).length;

    const total = inTaluka.length;
    const unverified = total - verified;
    const missingCoordinatesInTaluka = total - geocoded;
    const missingPhoneInTaluka = total - withPhone;
    const duplicatesInTaluka = inTaluka.filter((f: any) => f.isDuplicate || f.verificationStatus === 'DUPLICATE_REVIEW').length;

    // Completeness index: weighted percentage of geocoded + valid contact info + source verification among discovered records in this taluka
    const completenessPct = total === 0 ? 0 : Math.round(((geocoded / total) * 40 + (withPhone / total) * 40 + (verified / total) * 20));

    return {
      taluka: meta.name,
      scope: meta.scope,
      totalFacilities: total,
      hospitals: inTalukaHosp.length,
      phcsAndChcs: inTalukaPhcChc.length,
      clinicsLabsAndOther: inTalukaOther.length,
      ambulanceProviders: ambs,
      verifiedCount: verified,
      unverifiedCount: unverified,
      geocodedCount: geocoded,
      missingCoordinatesCount: missingCoordinatesInTaluka,
      withPhoneCount: withPhone,
      missingPhoneCount: missingPhoneInTaluka,
      duplicateCount: duplicatesInTaluka,
      completenessPct,
    };
  });

  const allSources = await prisma.dataSource.findMany();
  const sourceCoverageBreakdown = allSources.map((s: any) => {
    const facilitiesFromSource = facilities.filter(
      (f: any) => f.dataSourceId === s.id || f.sourceUrl === s.sourceUrl || f.sourceName === s.sourceName
    ).length;
    const ambsFromSource = ambulanceServices.filter(
      (a: any) => a.dataSourceId === s.id || a.sourceUrl === s.sourceUrl || a.sourceName === s.sourceName
    ).length;
    return {
      sourceId: s.id,
      sourceKey: s.sourceKey,
      sourceName: s.sourceName,
      sourceType: s.sourceType,
      recordsCount: facilitiesFromSource + ambsFromSource || s.recordsImported || 0,
      facilitiesCount: facilitiesFromSource,
      ambulancesCount: ambsFromSource,
      status: s.ingestionStatus,
      lastSyncAt: s.lastSyncAt || s.retrievalDate,
      license: s.license,
      notes: s.notes,
    };
  });

  return {
    totalFacilities: facilities.length,
    hospitalsCount: hospitals.length,
    governmentHospitalsCount: governmentHospitals.length,
    privateHospitalsCount: privateHospitals.length,
    phcCount: phcs.length,
    chcCount: chcs.length,
    clinicsCount: clinics.length,
    nursingHomesCount: nursingHomes.length,
    diagnosticCentresCount: diagnostics.length,
    totalDoctors: doctorsCount,
    totalAmbulanceProviders: ambulanceServices.length,
    registeredAmbulanceVehicles: vehiclesCount,
    liveAmbulanceLocations: liveLocationsCount,
    verifiedRecords,
    pendingVerificationRecords,
    missingCoordinates,
    missingContactInfo,
    duplicateCandidates,
    talukasCoveredCount: talukaCoverage.filter((t) => t.totalFacilities > 0).length,
    totalTalukasCount: NAGPUR_TALUKA_CATALOG.length,
    completenessFormula: '40% geocoded + 40% valid contact + 20% admin verified among discovered records per taluka',
    talukaCoverage,
    sourceCoverageBreakdown,
  };
}

// -----------------------------------------------------------------------------
// RFC-4180 CSV & JSON Parsing / Validation / Export / Retry
// -----------------------------------------------------------------------------

export function parseCsvText(csvContent: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvContent.length; i++) {
    const ch = csvContent[i];
    if (inQuotes) {
      if (ch === '"' && csvContent[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && csvContent[i + 1] === '\n') i++;
      row.push(field.trim());
      field = '';
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.replace(/^\uFEFF/, '').trim());
  const out: Array<Record<string, string>> = [];
  for (let r = 1; r < rows.length; r++) {
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = rows[r][c] || '';
    }
    out.push(obj);
  }
  return out;
}

export async function exportFacilitiesToCsv(): Promise<string> {
  const facilities = await prisma.directoryFacility.findMany({ orderBy: { tehsil: 'asc' } });
  const headers = [
    'id', 'name', 'facilityType', 'ownership', 'address', 'locality', 'village', 'tehsil',
    'district', 'pincode', 'lat', 'lng', 'isGeocoded', 'contactNumber', 'emergencyPhone',
    'website', 'registrationNumber', 'specialties', 'verificationStatus', 'sourceName', 'sourceUrl',
  ];
  const esc = (v: any) => {
    const str = Array.isArray(v) ? v.join('; ') : v === null || v === undefined ? '' : String(v);
    return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const lines = [headers.join(',')];
  for (const f of facilities) {
    lines.push(headers.map((h) => esc((f as any)[h])).join(','));
  }
  return lines.join('\n');
}

export async function retryImportLogById(logId: string, actorId: string) {
  const existing = await prisma.directoryImportLog.findUnique({ where: { id: logId } });
  if (!existing) throw new Error('Import log not found');
  const src = await prisma.dataSource.findUnique({ where: { id: existing.sourceId } });
  if (!src) throw new Error('Associated DataSource not found');

  const facilityCache = await prisma.directoryFacility.findMany();
  const ambulanceCache = await prisma.directoryAmbulanceService.findMany();
  const doctorCache = await prisma.doctor.findMany();

  let stats: IngestionSourceStats;
  if (src.sourceKey === 'SRC-OSM-OVERPASS') {
    stats = await collectFromOverpass(src.id, facilityCache, ambulanceCache, doctorCache, actorId);
  } else if (src.sourceKey === 'SRC-GOV-NAGPUR-NIC-HOSPITALS') {
    stats = await collectFromNagpurGovHospitals(src.id, facilityCache, actorId);
  } else if (src.sourceKey === 'SRC-GOV-NAGPUR-NIC-PHC') {
    stats = await collectFromNagpurGovPhcTable(src.id, facilityCache, doctorCache, actorId);
  } else {
    stats = await collectCuratedInstitutionalDatasets(src.id, facilityCache, ambulanceCache, doctorCache, actorId);
  }

  return prisma.directoryImportLog.create({
    data: {
      sourceId: src.id,
      sourceName: src.sourceName,
      entityType: 'MULTI',
      importCompletedAt: new Date(),
      status: stats.status,
      importedCount: stats.recordsInserted,
      updatedCount: stats.recordsUpdated,
      duplicateCount: stats.recordsFlaggedDuplicate,
      rejectedCount: stats.recordsSkipped,
      errorDetails: { errorMessage: stats.errorMessage || null, retriedFromLogId: logId, recordsDiscovered: stats.recordsDiscovered },
      triggeredBy: actorId,
    },
  });
}
