import { VerificationState } from '@prisma/client';
import prisma from '../db';
import { calculateHaversineDistanceKm } from './directoryPipelineService';
import { formatFacilityCategory } from '../utils/directoryLabels';

export function normalizeHospitalSearchQuery(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim();
}

function normalizeJsonStringArray(val: any): string[] {
  if (!val) return [];
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.map((v) => String(v).trim()).filter(Boolean);
    } catch {
      // treat as single or comma-separated string
    }
    return val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Matches a hospital or directory facility against a query string across all
 * persisted descriptive fields: name, alternateNames/aliases, locality, tehsil,
 * village, city, district, address, pincode, facilityType, ownership, specialties,
 * and affiliated doctor names/specializations.
 */
export function matchesFacilitySearchQuery(record: any, rawQuery?: string | null): boolean {
  const q = normalizeHospitalSearchQuery(rawQuery).toLowerCase();
  if (!q) return true;

  const aliases = [
    ...normalizeJsonStringArray(record.aliases),
    ...normalizeJsonStringArray(record.alternateNames),
  ];
  const specialties = normalizeJsonStringArray(record.specialties);
  const doctorStrings = Array.isArray(record.doctors)
    ? record.doctors.flatMap((d: any) => [
        d?.name,
        d?.specialization,
        d?.designation,
        ...normalizeJsonStringArray(d?.specialtiesList),
      ])
    : [];

  const formattedCat = formatFacilityCategory(
    record.facilityType || record.category || '',
    false,
    false,
    false
  );

  const searchableChunks = [
    record.name,
    record.address,
    record.locality,
    record.village,
    record.tehsil,
    record.city,
    record.district,
    record.pincode,
    record.facilityType,
    formattedCat,
    record.ownership,
    record.registrationNumber,
    record.dataProvenance,
    ...aliases,
    ...specialties,
    ...doctorStrings,
  ]
    .filter(Boolean)
    .map((v) => String(v).toLowerCase());

  const combined = searchableChunks.join(' ');
  if (combined.includes(q)) return true;

  // Multi-word AND match (handles extra spaces / reordered terms like "Max Nagpur" or "GMC Hospital")
  const tokens = q.split(' ').filter(Boolean);
  if (tokens.length > 1 && tokens.every((tok) => combined.includes(tok))) {
    return true;
  }

  return false;
}

/**
 * Ranks higher relevance matches first so primary name/alias hits like
 * "Max Super Speciality Hospital" and "Maxcare Hospital" rank above
 * incidental substring matches in long addresses or clinic names.
 */
export function computeSearchRelevanceScore(record: any, rawQuery?: string | null): number {
  const q = normalizeHospitalSearchQuery(rawQuery).toLowerCase();
  if (!q) return 0;

  const name = String(record.name || '').toLowerCase();
  const aliases = [
    ...normalizeJsonStringArray(record.aliases),
    ...normalizeJsonStringArray(record.alternateNames),
  ].map((a) => a.toLowerCase());
  const locality = String(record.locality || '').toLowerCase();
  const tehsil = String(record.tehsil || '').toLowerCase();
  const specialties = normalizeJsonStringArray(record.specialties).map((s) => s.toLowerCase());

  let score = 0;
  if (name === q) score += 100;
  else if (name.startsWith(q)) score += 70;
  else if (new RegExp(`\\b${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(name)) score += 55;
  else if (name.includes(q)) score += 40;

  if (aliases.some((a) => a.includes(q))) score += 35;
  if (specialties.some((s) => s.includes(q))) score += 25;
  if (locality.includes(q) || tehsil.includes(q)) score += 20;
  if (record.isLifeLinkPartner) score += 10;
  if (record.verificationStatus === 'VERIFIED') score += 5;

  return score;
}

export interface MergedHospitalSearchOptions {
  search?: string;
  lat?: number | null;
  lng?: number | null;
  radiusKm?: number | null;
  includeDirectory?: boolean;
  zoneFilter?: string;
  tehsil?: string;
  city?: string;
  district?: string;
  limit?: number;
  page?: number;
  requireCoordinates?: boolean;
}

/**
 * Unified hospital directory search service shared by Book Doctor (/api/hospitals/nearby),
 * Find Hospitals (/api/v1/directory/hospitals), Global Search (/api/v1/directory/search),
 * and NANI tool lookups.
 *
 * Separates facility discovery from appointment slot availability or verified doctor count.
 * When `search` is provided, GPS is used only for optional distance sorting and NEVER drops
 * matching hospitals outside a narrow proximity radius.
 */
export async function searchMergedHospitalDirectory(options: MergedHospitalSearchOptions) {
  const cleanSearch = normalizeHospitalSearchQuery(options.search);
  const userLat = typeof options.lat === 'number' && !isNaN(options.lat) ? options.lat : null;
  const userLng = typeof options.lng === 'number' && !isNaN(options.lng) ? options.lng : null;
  const hasLocation = userLat !== null && userLng !== null;
  const limit = Math.min(250, Math.max(1, options.limit || 50));
  const page = Math.max(1, options.page || 1);
  const skip = (page - 1) * limit;

  // Query active/verified LifeLink partner hospitals cleanly
  let partnerHospitals = await prisma.hospital.findMany({
    where: {
      verificationState: { notIn: [VerificationState.SUSPENDED, VerificationState.REJECTED] },
    },
    include: {
      doctors: {
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          specialization: true,
          designation: true,
          experienceYears: true,
          consultationFee: true,
          bookingEnabled: true,
          verificationStatus: true,
          profileUrl: true,
          imageUrl: true,
          sourceUrl: true,
        },
      },
    },
    orderBy: { name: 'asc' },
  });

  // Load all active non-duplicate DirectoryFacility records (including IMPORTED_SOURCE_FOUND)
  const dirWhere: any = {
    isDuplicate: false,
    ...(options.district && options.district.toUpperCase() !== 'ALL' ? { district: options.district } : {}),
    ...(options.city && options.city.toUpperCase() !== 'ALL' ? { city: options.city } : {}),
    ...(options.tehsil && options.tehsil.toUpperCase() !== 'ALL' ? { tehsil: options.tehsil } : {}),
  };

  let combinedHospitals: any[] = partnerHospitals.map((h: any) => ({
    ...h,
    aliases: normalizeJsonStringArray(h.aliases),
    alternateNames: normalizeJsonStringArray(h.alternateNames),
    specialties: normalizeJsonStringArray(h.specialties),
    isLifeLinkPartner: true,
    linkStatus: h.linkStatus || 'LINKED_PARTNER',
    facilityType: h.facilityType || 'MULTISPECIALTY_HOSPITAL',
    coverageZone:
      h.coverageZone ||
      (h.locality?.toLowerCase().includes('rural') || h.address?.toLowerCase().includes('rural')
        ? 'NAGPUR_DISTRICT_RURAL'
        : 'NAGPUR_CITY'),
    coverageGroup: h.coverageGroup || 'NAGPUR_CITY',
    verificationStatus: h.verificationState || 'VERIFIED',
  }));

  if (options.includeDirectory !== false) {
    const dirFacilities = await prisma.directoryFacility.findMany({
      where: dirWhere,
      orderBy: { name: 'asc' },
    });

    // Exclude rejected or marked-duplicate status entries safely in code too (handles InMemory & Postgres)
    const activeDirFacilities = dirFacilities.filter(
      (df: any) =>
        df.isDuplicate !== true &&
        df.recordStatus !== 'DUPLICATE' &&
        df.recordStatus !== 'INACTIVE' &&
        df.verificationStatus !== 'REJECTED'
    );

    // Preload active doctors indexed by hospitalId for O(1) attachment
    const allDoctors = await prisma.doctor.findMany({
      where: { isActive: true },
      select: {
        id: true,
        hospitalId: true,
        name: true,
        specialization: true,
        designation: true,
        experienceYears: true,
        consultationFee: true,
        bookingEnabled: true,
        verificationStatus: true,
        profileUrl: true,
        imageUrl: true,
        sourceUrl: true,
        specialtiesList: true,
      },
    });
    const docsByHospital = new Map<string, any[]>();
    for (const d of allDoctors) {
      const list = docsByHospital.get(d.hospitalId) || [];
      list.push(d);
      docsByHospital.set(d.hospitalId, list);
    }

    for (const df of activeDirFacilities) {
      const dfAny = df as any;
      const existingIdx = combinedHospitals.findIndex(
        (h) =>
          h.id === df.linkedHospitalId ||
          h.id === df.id ||
          String(h.name || '').toLowerCase() === String(df.name || '').toLowerCase()
      );

      const dfAliases = [
        ...normalizeJsonStringArray(dfAny.alternateNames),
        ...normalizeJsonStringArray(dfAny.aliases),
      ];
      const dfSpecs = normalizeJsonStringArray(df.specialties);

      if (existingIdx >= 0) {
        const existing = combinedHospitals[existingIdx];
        if (!existing.locality && df.locality) existing.locality = df.locality;
        if (!existing.tehsil && df.tehsil) existing.tehsil = df.tehsil;
        if ((!existing.aliases || existing.aliases.length === 0) && dfAliases.length > 0) {
          existing.aliases = dfAliases;
        }
        if ((!existing.specialties || existing.specialties.length === 0) && dfSpecs.length > 0) {
          existing.specialties = dfSpecs;
        }
        if (!existing.website && df.website) existing.website = df.website;
        if (!existing.sourceUrl && df.sourceUrl) existing.sourceUrl = df.sourceUrl;
        if (!existing.dataProvenance && df.dataProvenance) existing.dataProvenance = df.dataProvenance;
        if (!existing.coverageZone && df.coverageGroup) existing.coverageZone = df.coverageGroup;
      } else {
        const hasValidCoords =
          typeof df.lat === 'number' &&
          typeof df.lng === 'number' &&
          !isNaN(df.lat) &&
          !isNaN(df.lng) &&
          df.lat >= -90 &&
          df.lat <= 90 &&
          df.lng >= -180 &&
          df.lng <= 180;

        if (options.requireCoordinates && !hasValidCoords) {
          continue;
        }

        const resolvedZone =
          df.coverageGroup ||
          (df.locality?.toLowerCase().includes('rural') ||
          df.address?.toLowerCase().includes('rural') ||
          (df.tehsil && df.tehsil !== 'Nagpur Urban')
            ? 'NAGPUR_DISTRICT_RURAL'
            : 'NAGPUR_CITY');

        combinedHospitals.push({
          id: df.id,
          name: df.name,
          address: df.address,
          locality: df.locality || null,
          village: df.village || null,
          tehsil: df.tehsil || null,
          city: df.city || null,
          district: df.district || 'Nagpur',
          aliases: dfAliases,
          alternateNames: dfAliases,
          specialties: dfSpecs,
          contactNumber: df.contactNumber || null,
          emergencyPhone: df.emergencyPhone || df.emergencyHelpline || null,
          lat: hasValidCoords ? df.lat : null,
          lng: hasValidCoords ? df.lng : null,
          isGeocoded: Boolean(hasValidCoords),
          availableBeds: 0,
          totalBeds: 0,
          isLifeLinkPartner: df.linkStatus === 'LINKED_PARTNER',
          linkStatus: df.linkStatus || 'UNLINKED',
          facilityType: df.facilityType,
          categoryLabel: formatFacilityCategory(df.facilityType, false, false, false),
          ownership: df.ownership,
          coverageZone: resolvedZone,
          coverageGroup: resolvedZone,
          verificationStatus: df.verificationStatus || 'IMPORTED_SOURCE_FOUND',
          dataConfidence: df.dataConfidence || 'DIRECTORY_LISTED',
          dataProvenance: df.dataProvenance || null,
          sourceUrl: df.sourceUrl || null,
          website: df.website || null,
          doctors: docsByHospital.get(df.id) || [],
        });
      }
    }
  }

  // Optional zone / tehsil / city filters
  if (options.zoneFilter) {
    const normalizedZone = options.zoneFilter.trim().toUpperCase();
    combinedHospitals = combinedHospitals.filter(
      (h) => h.coverageZone === normalizedZone || h.coverageGroup === normalizedZone
    );
  }
  if (options.tehsil && options.tehsil.toUpperCase() !== 'ALL') {
    const tehLower = options.tehsil.trim().toLowerCase();
    combinedHospitals = combinedHospitals.filter(
      (h) => String(h.tehsil || '').toLowerCase() === tehLower
    );
  }
  if (options.city && options.city.toUpperCase() !== 'ALL') {
    const cityLower = options.city.trim().toLowerCase();
    combinedHospitals = combinedHospitals.filter(
      (h) => String(h.city || '').toLowerCase() === cityLower
    );
  }

  // Filter by normalized query if present
  if (cleanSearch) {
    combinedHospitals = combinedHospitals.filter((h) => matchesFacilitySearchQuery(h, cleanSearch));
  }

  // Enrich distance ONLY if user coordinates and hospital coordinates are both valid
  const radius =
    typeof options.radiusKm === 'number' && !isNaN(options.radiusKm) && options.radiusKm > 0
      ? Math.min(100, Math.max(1, options.radiusKm))
      : null;

  let enriched = combinedHospitals.map((h) => {
    const validFacilityCoords =
      typeof h.lat === 'number' &&
      typeof h.lng === 'number' &&
      !isNaN(h.lat) &&
      !isNaN(h.lng);
    if (hasLocation && validFacilityCoords) {
      const dist = haversineKm(userLat!, userLng!, h.lat, h.lng);
      return {
        ...h,
        distanceKm: Math.round(dist * 100) / 100,
        distanceUnit: 'km',
        distanceType: 'STRAIGHT_LINE_HAVERSINE',
        distanceLabel: `${(Math.round(dist * 10) / 10).toFixed(1)} km away (straight-line geographic distance)`,
      };
    }
    return {
      ...h,
      distanceKm: null,
      distanceUnit: 'km',
      distanceType: 'UNKNOWN',
      distanceLabel: hasLocation ? 'Coordinates pending verification' : 'Distance unavailable (location not provided)',
    };
  });

  // CRITICAL SEARCH & GEOSPATIAL INVARIANT:
  // - When browsing nearby WITH coordinates and WITHOUT a search query: enforce strict radius & require valid coords
  //   so nearby geospatial views don't plot ungeocoded markers or include distant results outside the requested radius.
  // - When an explicit text search query is provided (or GPS is unavailable): never drop matching hospitals by radius!
  if (hasLocation && !cleanSearch) {
    enriched = enriched.filter(
      (h) => h.distanceKm !== null && (radius === null || h.distanceKm <= radius)
    );
  } else if (options.requireCoordinates) {
    enriched = enriched.filter((h) => h.lat !== null && h.lng !== null);
  }

  // Sort by search relevance when searching; otherwise prioritize partner hospitals sorted by distance
  enriched.sort((a, b) => {
    if (cleanSearch) {
      const scoreDiff = computeSearchRelevanceScore(b, cleanSearch) - computeSearchRelevanceScore(a, cleanSearch);
      if (scoreDiff !== 0) return scoreDiff;
    }
    if (a.isLifeLinkPartner !== b.isLifeLinkPartner) {
      return a.isLifeLinkPartner ? -1 : 1;
    }
    if (hasLocation) {
      if (a.distanceKm !== null && b.distanceKm !== null) {
        return a.distanceKm - b.distanceKm;
      }
      if (a.distanceKm !== null) return -1;
      if (b.distanceKm !== null) return 1;
    }
    return String(a.name || '').localeCompare(String(b.name || ''));
  });

  const total = enriched.length;
  const paginated = enriched.slice(skip, skip + limit);

  return {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit) || 1,
    hasLocation,
    hospitals: paginated,
  };
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  return calculateHaversineDistanceKm(lat1, lon1, lat2, lon2);
}

/**
 * Shared Global Search endpoint across facilities (Hospitals, PHCs, Clinics, Labs) and Doctors.
 */
export async function searchGlobalHealthcareCatalog(rawQuery: string, limitPerGroup = 6) {
  const clean = normalizeHospitalSearchQuery(rawQuery);
  if (!clean) {
    return { hospitals: [], doctors: [], total: 0 };
  }

  const hospitalResult = await searchMergedHospitalDirectory({
    search: clean,
    limit: limitPerGroup,
    includeDirectory: true,
    requireCoordinates: false,
  });

  const allDoctors = await prisma.doctor.findMany({
    where: { isActive: true },
    include: { hospital: true },
    orderBy: { name: 'asc' },
  });

  const qLower = clean.toLowerCase();
  const matchedDoctors = allDoctors
    .filter((d: any) => {
      const haystack = [
        d.name,
        d.specialization,
        d.designation,
        d.qualifications,
        d.hospital?.name,
        d.hospital?.tehsil,
        d.professionalAddress,
        ...normalizeJsonStringArray(d.specialtiesList),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(qLower) || qLower.split(' ').every((t) => haystack.includes(t));
    })
    .slice(0, limitPerGroup)
    .map((d: any) => ({
      id: d.id,
      name: d.name,
      specialization: d.specialization,
      designation: d.designation,
      hospitalName: d.hospital?.name || d.professionalAddress || 'Nagpur District Directory',
      tehsil: d.hospital?.tehsil || null,
      bookingEnabled: Boolean(d.bookingEnabled),
      verificationStatus: d.verificationStatus,
    }));

  return {
    query: clean,
    hospitals: hospitalResult.hospitals,
    doctors: matchedDoctors,
    total: hospitalResult.total + matchedDoctors.length,
  };
}
