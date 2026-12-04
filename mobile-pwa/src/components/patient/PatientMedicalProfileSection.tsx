import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  Droplets,
  Edit3,
  Eye,
  HeartHandshake,
  HeartPulse,
  Lock,
  Mail,
  MapPin,
  Phone,
  Pill,
  Plus,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { EmergencyContactsSection } from './EmergencyContactsSection';
import { formatIndianDateTime, formatIndianPhone } from '../../utils/localization';

export interface HospitalDirectoryOption {
  id: string;
  name: string;
  city?: string | null;
  state?: string | null;
  address?: string | null;
  verificationState?: string | null;
  availableBeds?: number | null;
  emergencyBeds?: number | null;
}

export interface MedicalProfileFormValues {
  accountName: string;
  accountPhone: string;
  bloodGroup: string;
  allergies: string;
  medicalConditions: string;
  currentMedications: string;
  organDonorStatus: string;
  preferredHospital: string;
  medicalNotes: string;
  consentEmergencySharing: boolean;
}

export interface PatientMedicalProfileSectionProps {
  user: any;
  activeTrip: any;
  lat?: number | null;
  lng?: number | null;
  apiFetch: (url: string, options?: any) => Promise<any>;
  contacts: any[];
  onContactsChange: (contacts: any[]) => void;
  values: MedicalProfileFormValues;
  provenance: {
    bloodGroup: string;
    allergies: string;
    medicalConditions: string;
    medications: string;
  };
  emergencyAccessToken: string;
  profileUpdatedAt: string | null;
  savingProfile: boolean;
  deletingProfile: boolean;
  profileSuccess: string;
  profileError: string;
  onSaveProfile: (nextValues: MedicalProfileFormValues) => Promise<boolean>;
  onDeleteProfile: () => Promise<void>;
  onOpenMedicalId: () => void;
  onOpenAuditLogs: () => void;
  onNavigateToSos: () => void;
  onDirtyChange?: (isDirty: boolean) => void;
}

const BLOOD_GROUPS = ['UNKNOWN', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];

const COMMON_ALLERGENS = [
  'Penicillin',
  'Sulfa Drugs',
  'NSAIDs / Aspirin',
  'Latex',
  'Contrast Dye',
  'Peanuts',
  'Shellfish',
  'Dust / Pollen',
];

const COMMON_CONDITIONS = [
  'Hypertension',
  'Type 2 Diabetes',
  'Asthma',
  'Cardiac Condition',
  'Epilepsy / Seizures',
  'Thyroid Disorder',
  'Chronic Kidney Disease',
  'Pacemaker / Implant',
];

const ORGAN_DONOR_OPTIONS = [
  { value: 'NOT_SPECIFIED', label: 'Prefer not to specify' },
  { value: 'YES', label: 'Yes — Registered / Willing Organ Donor' },
  { value: 'NO', label: 'No — Do Not Donate Organs' },
];

function parseCsvTags(raw: string): string[] {
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function toggleCsvValue(raw: string, tag: string, noneLabel: string): string {
  const current = parseCsvTags(raw).filter((item) => item.toLowerCase() !== noneLabel.toLowerCase());
  const exists = current.some((item) => item.toLowerCase() === tag.toLowerCase());
  const next = exists
    ? current.filter((item) => item.toLowerCase() !== tag.toLowerCase())
    : [...current, tag];
  return next.join(', ');
}

function getInitials(name?: string | null): string {
  if (!name?.trim()) return 'PT';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const ProvenanceBadge: React.FC<{ provenance?: string; recorded?: boolean }> = ({
  provenance,
  recorded = true,
}) => {
  if (!recorded || provenance === 'UNKNOWN') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700/80">
        Not Recorded
      </span>
    );
  }
  if (provenance === 'VERIFIED_CLINICAL') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70">
        <ShieldCheck className="w-3 h-3" />
        Clinically Verified
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
      Self-Reported
    </span>
  );
};

interface CollapsibleCardProps {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  badge?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
  delay?: number;
}

const CollapsibleProfileCard: React.FC<CollapsibleCardProps> = ({
  title,
  subtitle,
  icon,
  badge,
  defaultOpen = true,
  children,
  delay = 0,
}) => {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay }}
      className="bg-white dark:bg-slate-950/90 border border-slate-200/90 dark:border-slate-800 rounded-3xl shadow-sm overflow-hidden transition-colors"
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full px-6 py-5 flex items-center justify-between gap-4 text-left hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors cursor-pointer"
        aria-expanded={open}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center justify-center shrink-0">
            {icon}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                {title}
              </h3>
              {badge}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {subtitle}
            </p>
          </div>
        </div>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.2 }}
          className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 text-slate-500 shrink-0"
        >
          <ChevronDown className="w-4 h-4" />
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <div className="px-6 pb-6 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
};

export const PatientMedicalProfileSection: React.FC<PatientMedicalProfileSectionProps> = ({
  user,
  activeTrip,
  lat,
  lng,
  apiFetch,
  contacts,
  onContactsChange,
  values,
  provenance,
  emergencyAccessToken,
  profileUpdatedAt,
  savingProfile,
  deletingProfile,
  profileSuccess,
  profileError,
  onSaveProfile,
  onDeleteProfile,
  onOpenMedicalId,
  onOpenAuditLogs,
  onNavigateToSos,
  onDirtyChange,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<MedicalProfileFormValues>(values);
  const [customAllergyInput, setCustomAllergyInput] = useState('');
  const [customConditionInput, setCustomConditionInput] = useState('');

  // Real searchable hospital directory state (/api/v1/hospitals)
  const [hospitalQuery, setHospitalQuery] = useState('');
  const [hospitalResults, setHospitalResults] = useState<HospitalDirectoryOption[]>([]);
  const [loadingHospitals, setLoadingHospitals] = useState(false);
  const [hospitalDropdownOpen, setHospitalDropdownOpen] = useState(false);
  const hospitalContainerRef = useRef<HTMLDivElement | null>(null);

  // Keep draft synchronized when saved values refresh from server and user isn't mid-edit
  useEffect(() => {
    if (!isEditing) {
      setDraft(values);
    }
  }, [values, isEditing]);

  const isDirty = useMemo(() => {
    return (
      draft.accountName.trim() !== values.accountName.trim() ||
      draft.accountPhone.trim() !== values.accountPhone.trim() ||
      draft.bloodGroup !== values.bloodGroup ||
      draft.allergies.trim() !== values.allergies.trim() ||
      draft.medicalConditions.trim() !== values.medicalConditions.trim() ||
      draft.currentMedications.trim() !== values.currentMedications.trim() ||
      draft.organDonorStatus !== values.organDonorStatus ||
      draft.preferredHospital.trim() !== values.preferredHospital.trim() ||
      draft.medicalNotes.trim() !== values.medicalNotes.trim() ||
      draft.consentEmergencySharing !== values.consentEmergencySharing
    );
  }, [draft, values]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  // Fetch real registered hospitals from LifeLink API
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoadingHospitals(true);
      try {
        const searchParam = hospitalQuery.trim()
          ? `&search=${encodeURIComponent(hospitalQuery.trim())}`
          : '';
        const res = await apiFetch(`/api/v1/hospitals?limit=25${searchParam}`);
        if (cancelled) return;
        const rows = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
        setHospitalResults(rows);
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to search registered hospitals:', err);
          setHospitalResults([]);
        }
      } finally {
        if (!cancelled) setLoadingHospitals(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [hospitalQuery, apiFetch]);

  // Close hospital selector dropdown when clicking outside
  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (
        hospitalContainerRef.current &&
        !hospitalContainerRef.current.contains(event.target as Node)
      ) {
        setHospitalDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Honest profile completion metric derived strictly from real saved fields
  const completionStats = useMemo(() => {
    const checklist = [
      Boolean(values.accountName.trim()),
      Boolean(user?.email),
      Boolean(values.accountPhone.trim()),
      Boolean(values.bloodGroup && values.bloodGroup !== 'UNKNOWN'),
      Boolean(values.allergies.trim()),
      Boolean(values.medicalConditions.trim()),
      Boolean(values.currentMedications.trim()),
      Boolean(values.organDonorStatus && values.organDonorStatus !== 'NOT_SPECIFIED'),
      Boolean(values.preferredHospital.trim()),
      contacts.length > 0,
    ];
    const completedCount = checklist.filter(Boolean).length;
    const totalCount = checklist.length;
    const percent = Math.round((completedCount / totalCount) * 100);
    return { completedCount, totalCount, percent };
  }, [values, user?.email, contacts.length]);

  // Honest emergency readiness checks from live saved data + contacts
  const readinessItems = useMemo(() => {
    const verifiedContactsCount = contacts.filter((c) => c.isVerified).length;
    return [
      {
        label: 'Emergency Contact',
        ready: contacts.length > 0,
        detail:
          contacts.length === 0
            ? 'No contact saved yet'
            : verifiedContactsCount > 0
            ? `${contacts.length} saved (${verifiedContactsCount} phone-verified)`
            : `${contacts.length} saved (phone unverified)`,
        isWarning: contacts.length > 0 && verifiedContactsCount === 0,
      },
      {
        label: 'Blood Group Recorded',
        ready: Boolean(values.bloodGroup && values.bloodGroup !== 'UNKNOWN'),
        detail:
          values.bloodGroup && values.bloodGroup !== 'UNKNOWN'
            ? `${values.bloodGroup} (${provenance.bloodGroup === 'VERIFIED_CLINICAL' ? 'Clinical' : 'Self-reported'})`
            : 'Unknown / not selected',
      },
      {
        label: 'Allergies & Conditions',
        ready: Boolean(values.allergies.trim() || values.medicalConditions.trim()),
        detail:
          values.allergies.trim() || values.medicalConditions.trim()
            ? 'Clinical context recorded'
            : 'None recorded yet',
      },
      {
        label: 'Preferred Hospital',
        ready: Boolean(values.preferredHospital.trim()),
        detail: values.preferredHospital.trim() || 'No destination hospital set',
      },
      {
        label: 'Emergency Sharing Consent',
        ready: Boolean(values.consentEmergencySharing),
        detail: values.consentEmergencySharing
          ? 'Enabled for active SOS responders'
          : 'Paused by patient',
      },
    ];
  }, [contacts, values, provenance.bloodGroup]);

  const readyCount = readinessItems.filter((item) => item.ready).length;

  const formattedLastUpdated = useMemo(() => {
    const rawDate = profileUpdatedAt || user?.updatedAt || null;
    if (!rawDate) return 'Not saved yet';
    try {
      return formatIndianDateTime(rawDate);
    } catch {
      return 'Not saved yet';
    }
  }, [profileUpdatedAt, user?.updatedAt]);

  const handleEnterEdit = () => {
    setDraft(values);
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setDraft(values);
    setCustomAllergyInput('');
    setCustomConditionInput('');
    setHospitalQuery('');
    setHospitalDropdownOpen(false);
    setIsEditing(false);
  };

  const handleSubmitForm = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const ok = await onSaveProfile(draft);
    if (ok) {
      setIsEditing(false);
      setCustomAllergyInput('');
      setCustomConditionInput('');
      setHospitalDropdownOpen(false);
    }
  };

  const handleImmediateConsentToggle = async () => {
    const nextValue = !draft.consentEmergencySharing;
    const nextDraft = { ...draft, consentEmergencySharing: nextValue };
    setDraft(nextDraft);
    // Persist consent toggle immediately even outside edit mode so privacy control is responsive
    if (!isEditing) {
      await onSaveProfile(nextDraft);
    }
  };

  const handleAddCustomAllergy = () => {
    const trimmed = customAllergyInput.trim();
    if (!trimmed) return;
    setDraft((prev) => {
      const existing = parseCsvTags(prev.allergies).filter(
        (item) => item.toLowerCase() !== 'no known allergies'
      );
      if (existing.some((item) => item.toLowerCase() === trimmed.toLowerCase())) {
        return prev;
      }
      return { ...prev, allergies: [...existing, trimmed].join(', ') };
    });
    setCustomAllergyInput('');
  };

  const handleAddCustomCondition = () => {
    const trimmed = customConditionInput.trim();
    if (!trimmed) return;
    setDraft((prev) => {
      const existing = parseCsvTags(prev.medicalConditions).filter(
        (item) => item.toLowerCase() !== 'no chronic conditions'
      );
      if (existing.some((item) => item.toLowerCase() === trimmed.toLowerCase())) {
        return prev;
      }
      return { ...prev, medicalConditions: [...existing, trimmed].join(', ') };
    });
    setCustomConditionInput('');
  };

  const selectedAllergyTags = parseCsvTags(draft.allergies);
  const selectedConditionTags = parseCsvTags(draft.medicalConditions);
  const displayName = values.accountName.trim() || user?.name || 'Patient';
  const donorLabel =
    ORGAN_DONOR_OPTIONS.find((opt) => opt.value === values.organDonorStatus)?.label ||
    'Prefer not to specify';

  return (
    <MotionConfig reducedMotion="user">
      <div className="w-full space-y-6">
        {/* Active SOS Banner */}
        {activeTrip && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 px-5 py-4 rounded-2xl flex flex-wrap items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping shrink-0" />
              <div>
                <p className="text-xs font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider">
                  Active Emergency Dispatch
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Status: <span className="font-semibold">{activeTrip.status}</span>
                  {activeTrip.hospital?.name ? ` • Destination: ${activeTrip.hospital.name}` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onNavigateToSos}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0"
            >
              View Live Map
            </button>
          </motion.div>
        )}

        {/* Premium Clinical Header */}
        <motion.header
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white dark:bg-slate-950/90 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 lg:p-7 shadow-sm"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            {/* Identity + Title */}
            <div className="flex items-start sm:items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-700 dark:from-rose-600 dark:to-rose-700 text-white font-bold text-lg flex items-center justify-center shadow-md shrink-0">
                {getInitials(displayName)}
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl lg:text-[26px] font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                    Medical Profile
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                    DPDP Act 2023
                  </span>
                  {isDirty ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                      Unsaved changes
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70">
                      <CheckCircle2 className="w-3 h-3" />
                      Saved
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Manage your health information and emergency care preferences.
                </p>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-1 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    Last updated: <strong className="text-slate-700 dark:text-slate-200 font-medium">{formattedLastUpdated}</strong>
                  </span>
                  <span>
                    {completionStats.completedCount} of {completionStats.totalCount} essentials recorded
                  </span>
                </div>
              </div>
            </div>

            {/* Completion Meter + Primary Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 lg:shrink-0">
              <div className="min-w-[190px] px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Profile completeness</span>
                  <span className="font-bold text-slate-900 dark:text-white font-mono">
                    {completionStats.percent}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${completionStats.percent}%` }}
                    transition={{ duration: 0.45, ease: 'easeOut' }}
                    className={`h-full rounded-full ${
                      completionStats.percent >= 80
                        ? 'bg-emerald-500'
                        : completionStats.percent >= 50
                        ? 'bg-teal-500'
                        : 'bg-rose-500'
                    }`}
                  />
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                {!isEditing ? (
                  <button
                    type="button"
                    onClick={handleEnterEdit}
                    className="px-5 py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-950 text-xs font-bold shadow-sm transition-all flex items-center gap-2 cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                    <span>Edit Profile</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleCancelEdit}
                      disabled={savingProfile}
                      className="px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSubmitForm()}
                      disabled={savingProfile}
                      className="px-5 py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md shadow-rose-600/20 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>{savingProfile ? 'Saving...' : 'Save Changes'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Animated Save Confirmation & Validation Feedback */}
          <AnimatePresence>
            {profileSuccess && (
              <motion.div
                initial={{ opacity: 0, y: -6, height: 0 }}
                animate={{ opacity: 1, y: 0, height: 'auto' }}
                exit={{ opacity: 0, y: -6, height: 0 }}
                className="mt-4 overflow-hidden"
              >
                <div className="px-4 py-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{profileSuccess}</span>
                </div>
              </motion.div>
            )}
            {profileError && (
              <motion.div
                initial={{ opacity: 0, y: -6, height: 0 }}
                animate={{ opacity: 1, y: 0, height: 'auto' }}
                exit={{ opacity: 0, y: -6, height: 0 }}
                className="mt-4 overflow-hidden"
              >
                <div className="px-4 py-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{profileError}</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.header>

        {/* Responsive 2-Column Workspace (~65% Left / ~35% Right on Desktop) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* LEFT COLUMN (~65% = 8 of 12 columns) */}
          <div className="xl:col-span-8 space-y-6 min-w-0">
            <form onSubmit={handleSubmitForm} className="space-y-6">
              {/* A. Personal & Verified Information */}
              <CollapsibleProfileCard
                title="Personal & Verified Information"
                subtitle="Legal patient identity and real account verification statuses."
                icon={<UserCheck className="w-5 h-5 text-teal-600 dark:text-teal-400" />}
                delay={0.04}
                badge={
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {isEditing ? 'Editing' : 'Read-only view'}
                  </span>
                }
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
                  {/* Full Name */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Full Legal Name
                    </label>
                    {isEditing ? (
                      <input
                        type="text"
                        value={draft.accountName}
                        onChange={(e) => setDraft({ ...draft, accountName: e.target.value })}
                        placeholder="Your full name"
                        className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all"
                      />
                    ) : (
                      <div className="px-4 py-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-white">
                        {values.accountName.trim() || 'Not provided'}
                      </div>
                    )}
                  </div>

                  {/* Mobile Number */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Mobile Number
                      </label>
                      {user?.isPhoneVerified ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3 h-3" />
                          Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                          Unverified
                        </span>
                      )}
                    </div>
                    {isEditing ? (
                      <div className="relative">
                        <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="tel"
                          value={draft.accountPhone}
                          onChange={(e) => setDraft({ ...draft, accountPhone: e.target.value })}
                          placeholder="+91 98765 43210"
                          className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all"
                        />
                      </div>
                    ) : (
                      <div className="px-4 py-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 text-sm font-mono text-slate-900 dark:text-white flex items-center gap-2">
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{values.accountPhone.trim() ? formatIndianPhone(values.accountPhone) : 'Not added yet'}</span>
                      </div>
                    )}
                  </div>

                  {/* Registered Email (Always read-only verified account anchor) */}
                  <div className="md:col-span-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Registered Email Address (Account Login Identifier)
                      </label>
                      {user?.isEmailVerified ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                          <CheckCircle2 className="w-3 h-3" />
                          Verified Email
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                          Not Verified
                        </span>
                      )}
                    </div>
                    <div className="px-4 py-2.5 rounded-xl bg-slate-100/70 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                        <span className="font-mono truncate">{user?.email || 'No email on file'}</span>
                      </div>
                      <span className="text-[11px] font-medium text-slate-400 shrink-0">Read-only</span>
                    </div>
                  </div>
                </div>
              </CollapsibleProfileCard>

              {/* B. Medical Information */}
              <CollapsibleProfileCard
                title="Medical & Clinical Information"
                subtitle="Blood group, allergies, chronic conditions, medications, and organ donor preferences."
                icon={<HeartPulse className="w-5 h-5 text-rose-600 dark:text-rose-400" />}
                delay={0.08}
                badge={
                  <ProvenanceBadge
                    provenance={provenance.bloodGroup}
                    recorded={values.bloodGroup !== 'UNKNOWN' || Boolean(values.allergies || values.medicalConditions)}
                  />
                }
              >
                <div className="space-y-6 pt-2">
                  {/* Top Row: Blood Group & Organ Donor */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {/* Blood Group */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                          <Droplets className="w-3.5 h-3.5 text-rose-500" />
                          Blood Group
                        </label>
                        <ProvenanceBadge
                          provenance={provenance.bloodGroup}
                          recorded={values.bloodGroup !== 'UNKNOWN'}
                        />
                      </div>
                      {isEditing ? (
                        <select
                          value={draft.bloodGroup}
                          onChange={(e) => setDraft({ ...draft, bloodGroup: e.target.value })}
                          className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                        >
                          {BLOOD_GROUPS.map((bg) => (
                            <option key={bg} value={bg}>
                              {bg === 'UNKNOWN' ? 'Unknown / Not tested' : bg}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="px-4 py-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
                          <span
                            className={`text-sm font-bold ${
                              values.bloodGroup !== 'UNKNOWN'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {values.bloodGroup === 'UNKNOWN' ? 'Unknown / Not Recorded' : values.bloodGroup}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Organ Donor Status */}
                    <div className="space-y-2">
                      <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                        <HeartHandshake className="w-3.5 h-3.5 text-teal-500" />
                        Organ Donor Preference
                      </label>
                      {isEditing ? (
                        <select
                          value={draft.organDonorStatus}
                          onChange={(e) => setDraft({ ...draft, organDonorStatus: e.target.value })}
                          className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                        >
                          {ORGAN_DONOR_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="px-4 py-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 text-sm font-medium text-slate-800 dark:text-slate-200">
                          {donorLabel}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Allergies & Sensitivities */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Allergies & Drug Sensitivities
                      </label>
                      <ProvenanceBadge
                        provenance={provenance.allergies}
                        recorded={Boolean(values.allergies.trim())}
                      />
                    </div>

                    {isEditing ? (
                      <div className="space-y-3 p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                allergies:
                                  prev.allergies.trim().toLowerCase() === 'no known allergies'
                                    ? ''
                                    : 'No Known Allergies',
                              }))
                            }
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                              draft.allergies.trim().toLowerCase() === 'no known allergies'
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                            }`}
                          >
                            No Known Allergies
                          </button>
                          {COMMON_ALLERGENS.map((allergen) => {
                            const active = selectedAllergyTags.some(
                              (item) => item.toLowerCase() === allergen.toLowerCase()
                            );
                            return (
                              <button
                                key={allergen}
                                type="button"
                                onClick={() =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    allergies: toggleCsvValue(prev.allergies, allergen, 'No Known Allergies'),
                                  }))
                                }
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                                    : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-rose-400'
                                }`}
                              >
                                {active ? '✓ ' : '+ '}
                                {allergen}
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={customAllergyInput}
                            onChange={(e) => setCustomAllergyInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddCustomAllergy();
                              }
                            }}
                            placeholder="Add custom allergy (e.g., Iodine, Bee sting) and press Add"
                            className="flex-1 px-3.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-500"
                          />
                          <button
                            type="button"
                            onClick={handleAddCustomAllergy}
                            className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-700 flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add
                          </button>
                        </div>

                        <input
                          type="text"
                          value={draft.allergies}
                          onChange={(e) => setDraft({ ...draft, allergies: e.target.value })}
                          placeholder="Allergies summary (comma-separated)"
                          className="w-full px-3.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-rose-500"
                        />
                      </div>
                    ) : (
                      <div className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800">
                        {parseCsvTags(values.allergies).length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {parseCsvTags(values.allergies).map((tag) => (
                              <span
                                key={tag}
                                className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                                  tag.toLowerCase() === 'no known allergies'
                                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60'
                                    : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60'
                                }`}
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">No allergies recorded yet</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Important Medical Conditions */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Important Medical Conditions
                      </label>
                      <ProvenanceBadge
                        provenance={provenance.medicalConditions}
                        recorded={Boolean(values.medicalConditions.trim())}
                      />
                    </div>

                    {isEditing ? (
                      <div className="space-y-3 p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                medicalConditions:
                                  prev.medicalConditions.trim().toLowerCase() === 'no chronic conditions'
                                    ? ''
                                    : 'No Chronic Conditions',
                              }))
                            }
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                              draft.medicalConditions.trim().toLowerCase() === 'no chronic conditions'
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                            }`}
                          >
                            No Chronic Conditions
                          </button>
                          {COMMON_CONDITIONS.map((cond) => {
                            const active = selectedConditionTags.some(
                              (item) => item.toLowerCase() === cond.toLowerCase()
                            );
                            return (
                              <button
                                key={cond}
                                type="button"
                                onClick={() =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    medicalConditions: toggleCsvValue(
                                      prev.medicalConditions,
                                      cond,
                                      'No Chronic Conditions'
                                    ),
                                  }))
                                }
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                                    : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-400'
                                }`}
                              >
                                {active ? '✓ ' : '+ '}
                                {cond}
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={customConditionInput}
                            onChange={(e) => setCustomConditionInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddCustomCondition();
                              }
                            }}
                            placeholder="Add other condition (e.g., Atrial Fibrillation, COPD)"
                            className="flex-1 px-3.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
                          />
                          <button
                            type="button"
                            onClick={handleAddCustomCondition}
                            className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-700 flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add
                          </button>
                        </div>

                        <input
                          type="text"
                          value={draft.medicalConditions}
                          onChange={(e) => setDraft({ ...draft, medicalConditions: e.target.value })}
                          placeholder="Conditions summary (comma-separated)"
                          className="w-full px-3.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-teal-500"
                        />
                      </div>
                    ) : (
                      <div className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800">
                        {parseCsvTags(values.medicalConditions).length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {parseCsvTags(values.medicalConditions).map((tag) => (
                              <span
                                key={tag}
                                className="px-3 py-1 rounded-lg text-xs font-semibold bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800/60"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">No medical conditions recorded yet</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Current Medications & Dosages */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                        <Pill className="w-3.5 h-3.5 text-indigo-500" />
                        Current Medications & Dosages
                      </label>
                      <ProvenanceBadge
                        provenance={provenance.medications}
                        recorded={Boolean(values.currentMedications.trim())}
                      />
                    </div>
                    {isEditing ? (
                      <textarea
                        rows={2}
                        value={draft.currentMedications}
                        onChange={(e) => setDraft({ ...draft, currentMedications: e.target.value })}
                        placeholder="e.g., Metformin 500mg twice daily, Ecosprin 75mg once daily, Salbutamol inhaler PRN"
                        className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 resize-none"
                      />
                    ) : (
                      <div className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                        {values.currentMedications.trim() || (
                          <span className="text-slate-400">No active medications recorded</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Other Clinically Relevant Notes */}
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Other Clinically Relevant Notes (Implants, Emergency Instructions, Language)
                    </label>
                    {isEditing ? (
                      <textarea
                        rows={2}
                        value={draft.medicalNotes}
                        onChange={(e) => setDraft({ ...draft, medicalNotes: e.target.value })}
                        placeholder="e.g., History of coronary angioplasty (2022), metallic stent; prefer communication in Hindi/English."
                        className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 resize-none"
                      />
                    ) : (
                      <div className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                        {values.medicalNotes.trim() || (
                          <span className="text-slate-400">No additional clinical notes recorded</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </CollapsibleProfileCard>

              {/* C. Emergency Hospital Preference (Real Hospitals Only) */}
              <CollapsibleProfileCard
                title="Emergency Hospital Preference"
                subtitle="Search and select a verified hospital registered in the LifeLink network."
                icon={<Building2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />}
                delay={0.12}
                badge={
                  values.preferredHospital.trim() ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                      Selected
                    </span>
                  ) : null
                }
              >
                <div className="space-y-3 pt-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Preferred Receiving Hospital
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Showing only live registered LifeLink hospitals
                    </span>
                  </div>

                  {isEditing ? (
                    <div ref={hospitalContainerRef} className="relative space-y-2">
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={hospitalDropdownOpen ? hospitalQuery : draft.preferredHospital}
                            onFocus={() => {
                              setHospitalDropdownOpen(true);
                              setHospitalQuery('');
                            }}
                            onChange={(e) => {
                              setHospitalDropdownOpen(true);
                              setHospitalQuery(e.target.value);
                            }}
                            placeholder="Search registered hospital by name or city..."
                            className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                          />
                        </div>
                        {draft.preferredHospital && (
                          <button
                            type="button"
                            onClick={() => {
                              setDraft({ ...draft, preferredHospital: '' });
                              setHospitalQuery('');
                            }}
                            className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-500 hover:text-rose-600 hover:border-rose-300 transition-colors cursor-pointer"
                            title="Clear hospital preference"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {hospitalDropdownOpen && (
                        <div className="mt-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 shadow-xl max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
                          {loadingHospitals ? (
                            <div className="p-4 text-xs text-slate-400 text-center">
                              Searching LifeLink hospital directory...
                            </div>
                          ) : hospitalResults.length === 0 ? (
                            <div className="p-4 text-xs text-slate-400 text-center">
                              No matching hospitals found in the LifeLink directory.
                            </div>
                          ) : (
                            hospitalResults.map((hosp) => {
                              const isSelected = draft.preferredHospital === hosp.name;
                              return (
                                <button
                                  key={hosp.id}
                                  type="button"
                                  onClick={() => {
                                    setDraft({ ...draft, preferredHospital: hosp.name });
                                    setHospitalDropdownOpen(false);
                                    setHospitalQuery('');
                                  }}
                                  className={`w-full px-4 py-3 text-left flex items-start justify-between gap-3 transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                                      : 'hover:bg-slate-50 dark:hover:bg-slate-900'
                                  }`}
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                        {hosp.name}
                                      </span>
                                      {hosp.verificationState === 'VERIFIED' && (
                                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                                          Verified
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate">
                                      <MapPin className="w-3 h-3 shrink-0" />
                                      {[hosp.address, hosp.city, hosp.state].filter(Boolean).join(', ') || 'Registered LifeLink Facility'}
                                    </p>
                                  </div>
                                  {typeof hosp.availableBeds === 'number' && (
                                    <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                                      {hosp.availableBeds} beds
                                    </span>
                                  )}
                                </button>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                          <Building2 className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {values.preferredHospital.trim() || 'No preferred hospital selected'}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {values.preferredHospital.trim()
                              ? 'Prioritized during emergency ambulance routing when reachable'
                              : 'Paramedics will route to the nearest available emergency hospital'}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </CollapsibleProfileCard>

              {/* Bottom Save Action Bar when editing */}
              <AnimatePresence>
                {isEditing && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    className="p-4 rounded-2xl bg-slate-900 dark:bg-slate-900 border border-slate-800 text-white flex flex-wrap items-center justify-between gap-3 shadow-lg"
                  >
                    <div className="text-xs">
                      <span className="font-bold block">
                        {isDirty ? 'You have unsaved changes' : 'Editing medical profile'}
                      </span>
                      <span className="text-slate-400">
                        Changes update your Emergency Medical ID and responder telemetry immediately upon save.
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleCancelEdit}
                        disabled={savingProfile}
                        className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
                      >
                        Discard
                      </button>
                      <button
                        type="submit"
                        disabled={savingProfile}
                        className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>{savingProfile ? 'Saving...' : 'Save Changes'}</span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </form>

            {/* D. Emergency Contacts Card */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: 0.16 }}
            >
              <EmergencyContactsSection
                apiFetch={apiFetch}
                currentLat={lat ?? undefined}
                currentLng={lng ?? undefined}
                onContactsChange={onContactsChange}
              />
            </motion.div>
          </div>

          {/* RIGHT COLUMN (~35% = 4 of 12 columns, sticky on desktop) */}
          <aside className="xl:col-span-4 space-y-6 xl:sticky xl:top-6">
            {/* 1. Emergency Medical ID Summary */}
            <motion.section
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: 0.06 }}
              className="bg-white dark:bg-slate-950/90 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                    <Sparkles className="w-3.5 h-3.5" />
                    Emergency Medical ID
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                    Responder Quick Access
                  </h3>
                </div>

                {emergencyAccessToken ? (
                  values.consentEmergencySharing ? (
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70">
                      Active ID
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70">
                      Sharing Paused
                    </span>
                  )
                ) : (
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                    Not Generated
                  </span>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 dark:from-slate-900 dark:to-slate-950 text-white border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[11px] uppercase tracking-wider text-slate-400 block">
                      Patient
                    </span>
                    <span className="text-sm font-bold">{displayName}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] uppercase tracking-wider text-slate-400 block">
                      Blood Group
                    </span>
                    <span className="text-base font-black text-rose-400 font-mono">
                      {values.bloodGroup === 'UNKNOWN' ? 'Unknown' : values.bloodGroup}
                    </span>
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-700/80 flex items-center justify-between text-xs text-slate-300">
                  <span>Contacts linked</span>
                  <span className="font-mono font-bold text-white">{contacts.length} / 3</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2.5">
                <button
                  type="button"
                  onClick={onOpenMedicalId}
                  className="w-full py-3 px-4 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md shadow-rose-600/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <QrCode className="w-4 h-4" />
                  <span>View Medical ID & QR</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenAuditLogs}
                  className="w-full py-2.5 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-800 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Eye className="w-4 h-4 text-sky-500" />
                  <span>View Access History</span>
                </button>
              </div>
            </motion.section>

            {/* 2. Emergency Readiness Checklist */}
            <motion.section
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: 0.1 }}
              className="bg-white dark:bg-slate-950/90 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                    Emergency Readiness
                  </h3>
                </div>
                <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300">
                  {readyCount}/{readinessItems.length}
                </span>
              </div>

              <div className="space-y-2.5">
                {readinessItems.map((item) => (
                  <div
                    key={item.label}
                    className="p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-800/80 flex items-start gap-2.5"
                  >
                    {item.ready ? (
                      <CheckCircle2
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          item.isWarning ? 'text-amber-500' : 'text-emerald-500'
                        }`}
                      />
                    ) : (
                      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-slate-400" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        {item.label}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 break-words">
                        {item.detail}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </motion.section>

            {/* 3. Privacy, Provenance & Data Control */}
            <motion.section
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: 0.14 }}
              className="bg-white dark:bg-slate-950/90 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-4"
            >
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-sky-500" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                  Privacy & Data Control
                </h3>
              </div>

              <div className="p-3.5 rounded-2xl bg-sky-50/70 dark:bg-sky-950/20 border border-sky-200/80 dark:border-sky-900/50 space-y-1.5 text-xs">
                <p className="font-semibold text-sky-800 dark:text-sky-300">
                  What responders can see
                </p>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-[11px]">
                  During an SOS dispatch or QR scan, LifeLink shares only your blood group, allergies, medical conditions, medications, preferred hospital, clinical notes, and emergency contacts — with every view logged in Access History.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 space-y-2 text-[11px] text-slate-600 dark:text-slate-300">
                <p className="font-semibold text-slate-800 dark:text-slate-100">
                  Clinical vs. Self-Reported Provenance
                </p>
                <p className="leading-relaxed">
                  Fields you enter are labeled <strong>Self-Reported</strong> until validated by an attending clinician (<strong>Clinically Verified</strong>). SOS dispatch always works even if optional medical fields remain blank.
                </p>
              </div>

              {/* Responder Sharing Consent Toggle */}
              <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Emergency Responder Sharing
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Share medical telemetry during active SOS trips
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.consentEmergencySharing}
                  onClick={handleImmediateConsentToggle}
                  className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                    draft.consentEmergencySharing
                      ? 'bg-emerald-500'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white shadow transform transition-transform mt-1 ${
                      draft.consentEmergencySharing ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* DPDP Right to Erasure */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
                <button
                  type="button"
                  onClick={onDeleteProfile}
                  disabled={deletingProfile}
                  className="w-full py-2.5 px-4 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/20 hover:bg-rose-100 dark:hover:bg-rose-950/40 text-rose-700 dark:text-rose-400 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{deletingProfile ? 'Erasing Profile...' : 'Erase Medical Profile (DPDP Sec. 12)'}</span>
                </button>
                <p className="text-[11px] text-slate-400 text-center">
                  Permanent deletion affects only voluntary health profile telemetry.
                </p>
              </div>
            </motion.section>
          </aside>
        </div>
      </div>
    </MotionConfig>
  );
};

