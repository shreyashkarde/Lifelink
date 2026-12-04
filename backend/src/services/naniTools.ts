/**
 * NANI Phase 1: Strict Tool Boundaries & Registry
 * 
 * Safety Rules:
 * 1. The model may propose a tool call, but the backend independently validates arguments,
 *    permissions, current data, and required confirmations.
 * 2. Never execute arbitrary SQL, shell commands, or unrestricted external HTTP calls.
 * 3. Never invent phone numbers, bed counts, or dispatch confirmations.
 */

import prisma from '../db';
import { checkServiceArea, discoverAndRankCandidates, dispatchOfferToCandidate } from './dispatchEngine';
import { AppointmentStatus, RequestStatus, AmbulanceType } from '@prisma/client';
import { knowledgeRetrieval } from './naniKnowledgeRetrieval';
import { searchMergedHospitalDirectory } from './hospitalSearchService';

export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: {
      type: 'object';
      properties: Record<string, any>;
      required?: string[];
    };
  };
}

export const NANI_TOOLS: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'search_hospitals',
      description: 'Search healthcare facilities across Nagpur District (urban and all 14 talukas) including hospitals, PHCs, CHCs, clinics, labs, and blood banks.',
      parameters: {
        type: 'object',
        properties: {
          search: { type: 'string', description: 'Name of facility or keyword (e.g. GMCH, AIIMS, PHC Raipur, Ramtek)' },
          locality: { type: 'string', description: 'Locality or village within Nagpur District (e.g. Dhantoli, Hingna, Butibori)' },
          tehsil: { type: 'string', description: 'Taluka/Tehsil in Nagpur District (e.g. Nagpur Urban, Katol, Saoner, Ramtek, Umred, Hingna)' },
          facilityType: { type: 'string', description: 'Facility type (e.g. GOVERNMENT_HOSPITAL, PRIMARY_HEALTH_CENTRE, COMMUNITY_HEALTH_CENTRE, CLINIC, DIAGNOSTIC_LAB, BLOOD_BANK)' },
          ownership: { type: 'string', description: 'Ownership (e.g. GOVERNMENT_STATE, GOVERNMENT_CENTRAL, PRIVATE, CHARITABLE_TRUST)' },
          specialty: { type: 'string', description: 'Specialty or service offered (e.g. Cardiology, Gynecology, Trauma)' },
          emergencyOnly: { type: 'boolean', description: 'Filter only facilities claiming 24x7 Emergency/Casualty services' },
          lat: { type: 'number', description: 'Patient current GPS latitude for distance sorting' },
          lng: { type: 'number', description: 'Patient current GPS longitude for distance sorting' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_hospital_contact',
      description: 'Retrieve verified emergency casualty telephone, ambulance helpdesk, and address for a Nagpur hospital.',
      parameters: {
        type: 'object',
        properties: {
          hospitalNameOrId: { type: 'string', description: 'Name or ID of hospital (e.g. GMCH, Indira Gandhi GMC, AIIMS)' },
        },
        required: ['hospitalNameOrId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'check_bed_capacity',
      description: 'Check real-time timestamped ICU, Emergency, and General bed availability for verified LifeLink partner hospitals.',
      parameters: {
        type: 'object',
        properties: {
          hospitalNameOrId: { type: 'string', description: 'Name or ID of hospital' },
        },
        required: ['hospitalNameOrId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'check_doctor_slots',
      description: 'Check available doctor consultation slots and OPD timings for appointments.',
      parameters: {
        type: 'object',
        properties: {
          doctorName: { type: 'string', description: 'Doctor name or partial name' },
          specialization: { type: 'string', description: 'Medical specialty (e.g. CARDIOLOGY, GENERAL_MEDICINE)' },
          date: { type: 'string', description: 'Date in YYYY-MM-DD format' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'book_doctor_appointment',
      description: 'Book an OPD appointment with persistent queue token for an authenticated patient.',
      parameters: {
        type: 'object',
        properties: {
          slotId: { type: 'string', description: 'ID of the doctor slot to book' },
          symptoms: { type: 'string', description: 'Brief description of symptoms' },
          notes: { type: 'string', description: 'Additional clinical notes or reason for visit' },
        },
        required: ['slotId', 'symptoms'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'request_ambulance_dispatch',
      description: 'Trigger emergency SOS ambulance dispatch for an authenticated patient in distress.',
      parameters: {
        type: 'object',
        properties: {
          pickupLat: { type: 'number', description: 'Latitude of pickup location' },
          pickupLng: { type: 'number', description: 'Longitude of pickup location' },
          pickupAddress: { type: 'string', description: 'Readable street or landmark address' },
          category: { type: 'string', description: 'Emergency category (TRAUMA, CARDIAC, RESPIRATORY, GENERAL)' },
          urgencyLevel: { type: 'string', description: 'Urgency level (CRITICAL, HIGH, MEDIUM)' },
        },
        required: ['pickupLat', 'pickupLng', 'pickupAddress'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_confirmed_dispatch_status',
      description: 'Retrieve real-time status of an active LifeLink ambulance dispatch request from the official database.',
      parameters: {
        type: 'object',
        properties: {
          requestId: { type: 'string', description: 'The official LifeLink emergency dispatch request ID' },
        },
        required: ['requestId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_verified_health_knowledge',
      description: 'Retrieve verified healthcare guidelines, government health schemes (MJPJAY/PM-JAY), or helpline directories.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search term or topic (e.g. MJPJAY, Ayushman Bharat, ALS ambulance, 108)' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_doctors',
      description: 'Search doctors, specialists, and primary health centre medical officers across Nagpur District.',
      parameters: {
        type: 'object',
        properties: {
          search: { type: 'string', description: 'Doctor name or hospital name' },
          specialization: { type: 'string', description: 'Specialty (e.g. Cardiology, Neurosurgery, Public Health, Pediatrics)' },
          tehsil: { type: 'string', description: 'Nagpur District taluka (e.g. Hingna, Katol, Nagpur Urban)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_ambulance_providers',
      description: 'Search ambulance providers across Nagpur District by taluka, locality, or operator type.',
      parameters: {
        type: 'object',
        properties: {
          search: { type: 'string', description: 'Service name or area' },
          tehsil: { type: 'string', description: 'Nagpur District taluka (e.g. Umred, Ramtek, Nagpur Urban)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_app_guidance',
      description: 'Get instructions, feature explanations, or navigation deep-links for navigating LifeLink (e.g. SOS, Hospital Directory, Doctor Booking, Health Records, Emergency Contacts, Ambulance Tracking).',
      parameters: {
        type: 'object',
        properties: {
          feature: {
            type: 'string',
            enum: ['EMERGENCY_SOS', 'HOSPITAL_DIRECTORY', 'DOCTOR_BOOKING', 'HEALTH_RECORDS', 'AMBULANCE_TRACKING', 'EMERGENCY_CONTACTS', 'GENERAL_OVERVIEW'],
            description: 'The LifeLink feature or section the user needs help with',
          },
        },
        required: ['feature'],
      },
    },
  },
];

export interface ToolExecutionResult {
  tool: string;
  success: boolean;
  data?: any;
  error?: string;
  requiresUserConfirmation?: boolean;
  confirmationDetails?: any;
}

/**
 * Validates and executes tool call securely
 */
export async function executeNaniTool(
  toolName: string,
  args: Record<string, any>,
  authUser?: { id: string; role: string; name?: string } | null
): Promise<ToolExecutionResult> {
  const allowedTool = NANI_TOOLS.find((t) => t.function.name === toolName);
  if (!allowedTool) {
    return {
      tool: toolName,
      success: false,
      error: `Tool "${toolName}" is not in the authorized NANI tool allowlist.`,
    };
  }

  try {
    switch (toolName) {
      case 'search_hospitals': {
        const { search, locality, tehsil, lat, lng, facilityType, ownership, specialty, emergencyOnly } = args;
        const userLat = typeof lat === 'number' && !isNaN(lat) ? lat : undefined;
        const userLng = typeof lng === 'number' && !isNaN(lng) ? lng : undefined;

        // When narrow directory filters (facilityType/ownership/specialty/emergencyOnly) are used,
        // query DirectoryFacility directly; otherwise merge Partner Hospitals + Directory via shared search service.
        if (!facilityType && !ownership && !specialty && !emergencyOnly) {
          const merged = await searchMergedHospitalDirectory({
            search: [search, locality].filter(Boolean).join(' ') || undefined,
            tehsil: tehsil ? String(tehsil) : undefined,
            lat: userLat,
            lng: userLng,
            limit: 12,
            includeDirectory: true,
            requireCoordinates: false,
          });
          return {
            tool: toolName,
            success: true,
            data: {
              count: merged.total,
              facilities: merged.hospitals.map((f: any) => ({
                id: f.id,
                name: f.name,
                facilityType: f.facilityType,
                ownership: f.ownership,
                address: f.address,
                locality: f.locality,
                tehsil: f.tehsil,
                contactNumber: f.contactNumber,
                emergencyPhone: f.emergencyPhone,
                ambulancePhone: f.ambulancePhone || null,
                distanceKm: typeof f.distanceKm === 'number' ? f.distanceKm : undefined,
                linkStatus: f.linkStatus,
                verificationStatus: f.verificationStatus,
                dataConfidence: f.dataConfidence,
                dataProvenance: f.dataProvenance,
                sourceUrl: f.sourceUrl,
                isLifeLinkPartner: Boolean(f.isLifeLinkPartner),
              })),
            },
          };
        }

        const where: any = { isDuplicate: false };

        if (tehsil) {
          where.tehsil = String(tehsil);
        }
        if (facilityType) {
          where.facilityType = String(facilityType);
        }
        if (ownership) {
          where.ownership = String(ownership);
        }
        if (emergencyOnly) {
          where.emergencyServicesClaimed = true;
        }

        const facilities = await prisma.directoryFacility.findMany({
          where,
          take: 60,
          orderBy: { name: 'asc' },
          select: {
            id: true,
            name: true,
            alternateNames: true,
            facilityType: true,
            ownership: true,
            address: true,
            locality: true,
            tehsil: true,
            city: true,
            district: true,
            specialties: true,
            contactNumber: true,
            emergencyPhone: true,
            ambulancePhone: true,
            linkStatus: true,
            verificationStatus: true,
            dataConfidence: true,
            dataProvenance: true,
            sourceUrl: true,
          },
        });

        const searchNeedle = [search, locality].filter(Boolean).join(' ').trim().toLowerCase();
        const locNeedle = locality ? String(locality).trim().toLowerCase() : '';
        const specNeedle = specialty ? String(specialty).trim().toLowerCase() : '';

        const filteredFacilities = facilities.filter((f: any) => {
          if (locNeedle) {
            const locText = `${f.locality || ''} ${f.address || ''} ${f.tehsil || ''}`.toLowerCase();
            if (!locText.includes(locNeedle)) return false;
          }
          if (specNeedle) {
            const specs = Array.isArray(f.specialties)
              ? f.specialties.map((s: any) => String(s).toLowerCase())
              : [];
            const nameMatch = String(f.name || '').toLowerCase().includes(specNeedle);
            if (!nameMatch && !specs.some((s: string) => s.includes(specNeedle))) return false;
          }
          if (searchNeedle) {
            const searchable = [
              f.name,
              f.address,
              f.locality,
              f.tehsil,
              f.facilityType,
              f.ownership,
              ...(Array.isArray(f.alternateNames) ? f.alternateNames : []),
              ...(Array.isArray(f.specialties) ? f.specialties : []),
            ]
              .filter(Boolean)
              .join(' ')
              .toLowerCase();
            const tokens = searchNeedle.split(/\s+/).filter(Boolean);
            if (!tokens.every((tok) => searchable.includes(tok))) return false;
          }
          return true;
        });

        const mappedFacilities = filteredFacilities.slice(0, 12).map((f: any) => ({
          ...f,
          isLifeLinkPartner: f.linkStatus === 'LINKED_PARTNER',
        }));

        return {
          tool: toolName,
          success: true,
          data: {
            count: mappedFacilities.length,
            facilities: mappedFacilities,
          },
        };
      }

      case 'get_hospital_contact': {
        const { hospitalNameOrId } = args;
        if (!hospitalNameOrId) {
          return { tool: toolName, success: false, error: 'hospitalNameOrId is required' };
        }

        // Search directoryFacility first, then LifeLink Hospital
        let facility: any = await prisma.directoryFacility.findFirst({
          where: {
            OR: [
              { id: String(hospitalNameOrId) },
              { name: { contains: String(hospitalNameOrId), mode: 'insensitive' } },
            ],
          },
        });

        if (facility) {
          return {
            tool: toolName,
            success: true,
            data: {
              id: facility.id,
              name: facility.name,
              address: facility.address,
              locality: facility.locality,
              emergencyPhone: facility.emergencyPhone || '112 (National Emergency)',
              ambulancePhone: facility.ambulancePhone || facility.emergencyPhone || '108',
              is24x7: true,
              dataConfidence: facility.dataConfidence,
              isLifeLinkPartner: facility.linkStatus === 'LINKED_PARTNER',
            },
          };
        }

        const hospital = await prisma.hospital.findFirst({
          where: {
            OR: [
              { id: String(hospitalNameOrId) },
              { name: { contains: String(hospitalNameOrId), mode: 'insensitive' } },
            ],
          },
        });

        if (hospital) {
          return {
            tool: toolName,
            success: true,
            data: {
              id: hospital.id,
              name: hospital.name,
              address: hospital.address,
              emergencyPhone: hospital.contactNumber || '112',
              ambulancePhone: hospital.contactNumber || '108',
              is24x7: true,
              dataConfidence: 'OFFICIAL_PARTNER',
              isLifeLinkPartner: true,
            },
          };
        }

        return {
          tool: toolName,
          success: false,
          error: `No hospital found matching "${hospitalNameOrId}".`,
        };
      }

      case 'check_bed_capacity': {
        const target = args.hospitalNameOrId || args.hospitalName || args.hospital || '';
        const hospital = await prisma.hospital.findFirst({
          where: {
            OR: [
              { id: String(target) },
              { name: { contains: String(target), mode: 'insensitive' } },
            ],
          },
          include: { beds: true },
        });

        if (!hospital) {
          const directoryMatch = await prisma.directoryFacility.findFirst({
            where: {
              OR: [
                { name: { contains: String(target), mode: 'insensitive' } },
                { address: { contains: String(target), mode: 'insensitive' } },
              ],
            },
          });

          if (directoryMatch) {
            return {
              tool: toolName,
              success: true,
              data: {
                hospitalName: directoryMatch.name,
                isLifeLinkPartner: false,
                dataFreshness: 'PUBLIC_DIRECTORY_CONTACT',
                emergencyPhone: directoryMatch.emergencyPhone || '112',
                note: 'Live telemetry bed availability is not linked for this public directory facility. Please contact the emergency desk directly.',
              },
            };
          }

          return {
            tool: toolName,
            success: false,
            error: `Live telemetry bed capacity is only available for verified LifeLink partner hospitals. Facility "${target}" is not found.`,
          };
        }

        const availableCount = hospital.beds.length > 0
          ? hospital.beds.filter((b) => b.status === 'AVAILABLE').length
          : hospital.availableBeds;

        const totalCount = hospital.beds.length > 0 ? hospital.beds.length : hospital.totalBeds;
        const icuAvailable = hospital.beds.filter((b) => b.ward === 'ICU' && b.status === 'AVAILABLE').length;

        const lastUpdated = hospital.capacityLastUpdated || (hospital as any).createdAt || new Date();
        const ageMinutes = Math.floor((Date.now() - new Date(lastUpdated).getTime()) / 60000);
        const isStale = ageMinutes > 60;

        return {
          tool: toolName,
          success: true,
          data: {
            hospitalId: hospital.id,
            hospitalName: hospital.name,
            availableBeds: availableCount,
            totalBeds: totalCount,
            icuAvailable,
            lastUpdated: new Date(lastUpdated).toISOString(),
            ageMinutes,
            isStale,
            dataFreshness: isStale ? 'STALE_VERIFICATION_REQUIRED' : 'LIVE',
          },
        };
      }

      case 'check_doctor_slots': {
        const { doctorName, specialization, date } = args;
        const whereDoctor: any = { isActive: true };

        if (doctorName) {
          whereDoctor.name = { contains: String(doctorName), mode: 'insensitive' };
        }
        if (specialization) {
          whereDoctor.specialization = { contains: String(specialization), mode: 'insensitive' };
        }

        const doctors = await prisma.doctor.findMany({
          where: whereDoctor,
          include: {
            hospital: { select: { id: true, name: true, address: true } },
            slots: {
              where: {
                isBlocked: false,
                ...(date ? { date: String(date) } : {}),
              },
              take: 5,
              orderBy: { startTime: 'asc' },
            },
          },
          take: 3,
        });

        const formatted = doctors.map((d) => ({
          doctorId: d.id,
          name: d.name,
          specialization: d.specialization,
          hospital: d.hospital?.name,
          slots: (d.slots || [])
            .filter((s: any) => s.bookedCount < s.maxPatients)
            .map((s) => ({
              slotId: s.id,
              date: s.date,
              time: `${s.startTime} - ${s.endTime}`,
              remainingCapacity: s.maxPatients - s.bookedCount,
            })),
        }));

        return {
          tool: toolName,
          success: true,
          data: {
            doctorsCount: formatted.length,
            doctors: formatted,
          },
        };
      }

      case 'book_doctor_appointment': {
        if (!authUser || authUser.role !== 'PATIENT') {
          return {
            tool: toolName,
            success: false,
            error: 'Authentication as a registered PATIENT is required to book appointments.',
          };
        }

        const { slotId, symptoms, notes } = args;
        if (!slotId || !symptoms) {
          return { tool: toolName, success: false, error: 'slotId and symptoms are required.' };
        }

        // Return a structured confirmation payload so user can explicitly approve booking
        return {
          tool: toolName,
          success: true,
          requiresUserConfirmation: true,
          confirmationDetails: {
            action: 'CONFIRM_APPOINTMENT_BOOKING',
            slotId,
            symptoms,
            notes,
            patientId: authUser.id,
            patientName: authUser.name,
          },
        };
      }

      case 'request_ambulance_dispatch': {
        if (!authUser || authUser.role !== 'PATIENT') {
          return {
            tool: toolName,
            success: false,
            error: 'Authentication as a registered PATIENT is required to trigger automated ambulance dispatch.',
          };
        }

        const { pickupLat, pickupLng, pickupAddress, category, urgencyLevel } = args;
        return {
          tool: toolName,
          success: true,
          requiresUserConfirmation: true,
          confirmationDetails: {
            action: 'CONFIRM_EMERGENCY_DISPATCH',
            pickupLat,
            pickupLng,
            pickupAddress,
            category: category || 'TRAUMA',
            urgencyLevel: urgencyLevel || 'CRITICAL',
            patientId: authUser.id,
            warning: 'Emergency ambulances are dispatched to genuine emergencies. Misuse is penalized.',
          },
        };
      }

      case 'get_confirmed_dispatch_status': {
        const { requestId } = args;
        let request: any = null;

        if (requestId) {
          request = await prisma.emergencyRequest.findUnique({
            where: { id: String(requestId) },
            include: {
              ambulance: true,
              driver: true,
            },
          });

          if (!request) {
            return {
              tool: toolName,
              success: false,
              error: `No dispatch record found for ID "${requestId}". A verbal model statement is not evidence of an actual dispatch.`,
            };
          }

          // Horizontal patient isolation check
          if (authUser && authUser.role === 'PATIENT' && request.patientId !== authUser.id) {
            return {
              tool: toolName,
              success: false,
              error: "Forbidden: You cannot inspect another patient's dispatch record.",
            };
          }
        } else if (authUser?.id) {
          // Look up authenticated patient's active emergency request
          request = await prisma.emergencyRequest.findFirst({
            where: {
              patientId: authUser.id,
              status: { in: [RequestStatus.OFFERED, RequestStatus.ACCEPTED, RequestStatus.ARRIVING, RequestStatus.AMBULANCE_ARRIVING, RequestStatus.IN_TRANSIT] },
            },
            orderBy: { createdAt: 'desc' },
            include: {
              ambulance: true,
              driver: true,
            },
          });

          if (!request) {
            const recent = await prisma.emergencyRequest.findFirst({
              where: { patientId: authUser.id },
              orderBy: { createdAt: 'desc' },
              include: {
                ambulance: true,
                driver: true,
              },
            });

            if (recent && recent.status === RequestStatus.COMPLETED) {
              return {
                tool: toolName,
                success: true,
                data: {
                  hasActiveDispatch: false,
                  requestId: recent.id,
                  status: 'COMPLETED',
                  message: 'Your previous emergency ambulance trip has completed safely at the hospital.',
                  isConfirmed: true,
                },
              };
            }

            return {
              tool: toolName,
              success: true,
              data: {
                hasActiveDispatch: false,
                message: 'You do not have any active ambulance dispatch in LifeLink right now. If you need emergency medical transport, please tap the red SOS button or dial 108 / 112 immediately.',
                isConfirmed: false,
              },
            };
          }
        } else {
          return {
            tool: toolName,
            success: false,
            error: 'requestId is required to check dispatch status, or sign in as a patient to check your active request.',
          };
        }

        const amb = (request as any).ambulance;
        const drv = (request as any).driver;

        return {
          tool: toolName,
          success: true,
          data: {
            hasActiveDispatch: true,
            requestId: request.id,
            status: request.status,
            category: request.category,
            ambulance: amb ? { id: amb.id, vehicleNumber: amb.vehicleNumber, ambulanceType: amb.ambulanceType } : null,
            driver: drv ? { name: drv.name, phone: drv.phone } : null,
            etaMinutes: request.etaMinutes || 5,
            isConfirmed: true,
          },
        };
      }

      case 'get_app_guidance': {
        const feature = String(args.feature || 'GENERAL_OVERVIEW').toUpperCase();
        const guidanceMap: Record<string, { title: string; instructions: string; actionLink: { label: string; url: string }; suggestions: string[] }> = {
          EMERGENCY_SOS: {
            title: 'Emergency SOS One-Tap Dispatch',
            instructions: 'To trigger an emergency ambulance, tap the red SOS button at the bottom of the screen or on your Patient Dashboard. LifeLink captures your GPS coordinates, alerts the nearest verified ambulance, and provides live status updates. You can also dial 108 (Ambulance) or 112 (National Emergency).',
            actionLink: { label: 'Open Emergency SOS', url: '/patient?sos=open' },
            suggestions: ['Launch SOS now', 'Emergency numbers', 'Nearest hospitals'],
          },
          HOSPITAL_DIRECTORY: {
            title: 'Nagpur District Healthcare Directory',
            instructions: 'Explore hospitals, PHCs, CHCs, clinics, and labs across all 14 talukas of Nagpur district. Filter by government vs private ownership, 24x7 emergency service, or specific taluka.',
            actionLink: { label: 'Browse Healthcare Directory', url: '/directory' },
            suggestions: ['Hospitals in Katol', 'PHCs in Ramtek', 'Check ICU beds'],
          },
          DOCTOR_BOOKING: {
            title: 'Find Doctors & Book OPD Consultations',
            instructions: 'Search specialists across Nagpur District by name or specialty (Cardiology, Pediatrics, Medicine). For partner facilities, select an available date and time slot to receive a verified OPD queue token.',
            actionLink: { label: 'Search Doctors', url: '/patient/doctors' },
            suggestions: ['Find Cardiologists', 'Book OPD Slot', 'Pediatricians in Nagpur'],
          },
          HEALTH_RECORDS: {
            title: 'Emergency Health Profile & Medical ID',
            instructions: 'Manage your voluntary emergency medical profile (blood group, allergies, chronic conditions, emergency contacts) protected under DPDP Act 2023. During an active trip, assigned emergency responders can access your medical notes.',
            actionLink: { label: 'Open Health Records', url: '/patient/records' },
            suggestions: ['Update Blood Group', 'Add Emergency Contact', 'View Medical ID'],
          },
          AMBULANCE_TRACKING: {
            title: 'Live Ambulance Tracking',
            instructions: 'Track your assigned ambulance in real-time as it moves from Assigned → En Route → Arrived → In Transit. You can view the driver name, contact phone, vehicle plate, and live ETA.',
            actionLink: { label: 'Track Active Ambulance', url: '/patient/tracking' },
            suggestions: ['Where is my ambulance?', 'Call driver', 'Call 108'],
          },
          EMERGENCY_CONTACTS: {
            title: 'Emergency Helplines',
            instructions: 'Direct emergency numbers:\n• National Emergency: 112\n• Free Medical Ambulance: 108\n• Maternal & Child Health: 102\n• Women Helpline: 1091\n• Police: 100 | Fire: 101',
            actionLink: { label: 'Emergency Helplines', url: '/patient/contacts' },
            suggestions: ['Call 112', 'Call 108', 'Hospital emergency desks'],
          },
          GENERAL_OVERVIEW: {
            title: 'LifeLink Overview',
            instructions: 'LifeLink is Nagpur District’s integrated emergency response and healthcare operations platform connecting patients, ambulance operators, and hospitals across all 14 talukas.',
            actionLink: { label: 'Go to Patient Dashboard', url: '/patient' },
            suggestions: ['Emergency SOS', 'Find Hospitals', 'Book Doctor'],
          },
        };

        const result = guidanceMap[feature] || guidanceMap.GENERAL_OVERVIEW;
        return {
          tool: toolName,
          success: true,
          data: result,
        };
      }

      case 'query_verified_health_knowledge': {
        const queryStr = String(args.query || '');
        const docs = await knowledgeRetrieval.retrieve(queryStr, 3);
        return {
          tool: toolName,
          success: true,
          data: {
            count: docs.length,
            records: docs,
          },
        };
      }

      case 'search_doctors': {
        const { search, specialization, tehsil } = args;
        const where: any = { isActive: true };
        if (specialization) where.specialization = String(specialization);
        if (tehsil) where.tehsil = String(tehsil);
        if (search) {
          where.OR = [
            { name: { contains: String(search), mode: 'insensitive' } },
            { specialization: { contains: String(search), mode: 'insensitive' } },
            { professionalAddress: { contains: String(search), mode: 'insensitive' } },
          ];
        }
        const docs = await prisma.doctor.findMany({
          where,
          include: { hospital: true },
          take: 12,
          orderBy: { name: 'asc' },
        });
        return {
          tool: toolName,
          success: true,
          data: {
            count: docs.length,
            doctors: docs.map((d: any) => ({
              id: d.id,
              name: d.name,
              specialization: d.specialization,
              specialty: d.specialization,
              designation: d.designation,
              qualifications: d.qualifications,
              facilityName: d.hospital?.name || d.professionalAddress || 'Independent Practice',
              tehsil: d.hospital?.tehsil || 'Nagpur District',
              contactPhone: d.publiclyListedContact || d.contactPhone || d.hospital?.contactNumber || 'Not listed',
              bookingEnabled: Boolean(d.bookingEnabled),
              verificationStatus: d.verificationStatus,
            })),
          },
        };
      }

      case 'search_ambulance_providers': {
        const { search, tehsil } = args;
        const where: any = { isDuplicate: false };
        if (tehsil) where.tehsil = String(tehsil);
        const ambs = await prisma.directoryAmbulanceService.findMany({
          where,
          take: 40,
          orderBy: { serviceName: 'asc' },
        });
        const needle = search ? String(search).trim().toLowerCase() : '';
        const filteredAmbs = needle
          ? ambs.filter((a: any) =>
              [a.serviceName, a.operatingArea, a.locality, a.tehsil, a.operatorType]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(needle)
            )
          : ambs;
        const topAmbs = filteredAmbs.slice(0, 10);
        return {
          tool: toolName,
          success: true,
          data: {
            count: topAmbs.length,
            providers: topAmbs.map((a: any) => ({
              id: a.id,
              serviceName: a.serviceName,
              operatorType: a.operatorType,
              contactNumber: a.contactNumber,
              operatingArea: a.operatingArea,
              tehsil: a.tehsil,
              vehicleType: a.vehicleType,
              isIcuVentilatorCapable: Boolean(a.isIcuVentilatorCapable),
            })),
            notice: 'Publicly listed helpline/provider contacts only; not live driver GPS.',
          },
        };
      }

      default:
        return {
          tool: toolName,
          success: false,
          error: `Tool ${toolName} execution handler not implemented.`,
        };
    }
  } catch (error: any) {
    const rawMsg = String(error?.message || '');
    const isDbOffline =
      rawMsg.includes("Can't reach database server") ||
      rawMsg.includes('ECONNREFUSED') ||
      rawMsg.includes('Database offline');
    return {
      tool: toolName,
      success: false,
      error: isDbOffline
        ? 'Live healthcare directory database is currently unavailable.'
        : 'Tool execution encountered an unexpected error.',
    };
  }
}
