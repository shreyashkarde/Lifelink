import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Award,
  Bell,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  FileText,
  Heart,
  LogOut,
  MapPin,
  Pill,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Stethoscope,
  Trash2,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { HeartbeatLoader } from '../components/ui/HeartbeatLoader';

export const DoctorDashboard: React.FC = () => {
  const { user, token, logout, apiFetch } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<
    'overview' | 'appointments' | 'patients' | 'schedule' | 'affiliations' | 'emergencies' | 'profile'
  >('overview');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Doctor Data
  const [doctorProfile, setDoctorProfile] = useState<any>(null);
  const [metrics, setMetrics] = useState<any>({});
  const [todaySchedule, setTodaySchedule] = useState<any[]>([]);
  const [weeklyOverview, setWeeklyOverview] = useState<any[]>([]);
  const [emergencyAlerts, setEmergencyAlerts] = useState<any[]>([]);

  // Appointments Tab
  const [appointments, setAppointments] = useState<any[]>([]);
  const [apptStatusFilter, setApptStatusFilter] = useState('ALL');
  const [apptSearch, setApptSearch] = useState('');

  // Active Selected Patient / Consultation
  const [selectedPatient, setSelectedPatient] = useState<any>(null);
  const [patientLoading, setPatientLoading] = useState(false);
  const [consultModalOpen, setConsultModalOpen] = useState(false);
  const [activeConsultAppointment, setActiveConsultAppointment] = useState<any>(null);

  // Consultation Form State
  const [consultDiagnosis, setConsultDiagnosis] = useState('');
  const [consultSymptoms, setConsultSymptoms] = useState('');
  const [consultClinicalNotes, setConsultClinicalNotes] = useState('');
  const [consultVitals, setConsultVitals] = useState({
    bloodPressure: '120/80',
    heartRate: '72',
    temperature: '98.4',
    spO2: '99',
  });
  const [consultPrescriptions, setConsultPrescriptions] = useState<
    Array<{ medicine: string; dosage: string; frequency: string; duration: string; instructions: string }>
  >([{ medicine: '', dosage: '', frequency: 'Twice daily', duration: '5 days', instructions: 'After meals' }]);
  const [consultFollowUpDate, setConsultFollowUpDate] = useState('');
  const [consultFollowUpNotes, setConsultFollowUpNotes] = useState('');
  const [submittingConsult, setSubmittingConsult] = useState(false);

  // Slot Management State
  const [slotDate, setSlotDate] = useState(() => {
    const tomorrow = new Date(Date.now() + 86400000);
    return tomorrow.toISOString().split('T')[0];
  });
  const [slotStartTime, setSlotStartTime] = useState('09:00');
  const [slotEndTime, setSlotEndTime] = useState('12:00');
  const [slotDuration, setSlotDuration] = useState('20');
  const [creatingSlots, setCreatingSlots] = useState(false);
  const [createdSlotsList, setCreatedSlotsList] = useState<any[]>([]);

  // Affiliations Tab
  const [affiliations, setAffiliations] = useState<any[]>([]);
  const [affiliationModalOpen, setAffiliationModalOpen] = useState(false);
  const [reqHospitalId, setReqHospitalId] = useState('fac-gmch-nagpur');
  const [reqDepartment, setReqDepartment] = useState('');
  const [reqNotes, setReqNotes] = useState('');
  const [submittingAffiliation, setSubmittingAffiliation] = useState(false);

  // Profile Form State
  const [editBio, setEditBio] = useState('');
  const [editFee, setEditFee] = useState('600');
  const [editClinicAddress, setEditClinicAddress] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Load Dashboard Data
  const loadDashboard = async () => {
    try {
      setRefreshing(true);
      const res = await apiFetch('/api/v1/doctor/dashboard');
      if (res.status === 'success') {
        setDoctorProfile(res.doctor);
        setMetrics(res.metrics || {});
        setTodaySchedule(res.todaySchedule || []);
        setWeeklyOverview(res.weeklyOverview || []);
        setEmergencyAlerts(res.emergencyAlerts || []);
        setEditBio(res.doctor?.bio || '');
        setEditFee(String(res.doctor?.consultationFee || 600));
        setEditClinicAddress(res.doctor?.clinicAddress || '');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to fetch doctor dashboard metrics.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Load Appointments
  const loadAppointments = async () => {
    try {
      let query = '/api/v1/doctor/appointments?limit=50';
      if (apptStatusFilter !== 'ALL') {
        query += `&status=${apptStatusFilter}`;
      }
      if (apptSearch.trim()) {
        query += `&search=${encodeURIComponent(apptSearch.trim())}`;
      }
      const res = await apiFetch(query);
      if (res.status === 'success') {
        setAppointments(res.appointments || []);
      }
    } catch (err: any) {
      console.error(err);
    }
  };

  // Load Affiliations
  const loadAffiliations = async () => {
    try {
      const res = await apiFetch('/api/v1/doctor/affiliations');
      if (res.status === 'success') {
        setAffiliations(res.affiliations || []);
      }
    } catch (err: any) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  useEffect(() => {
    if (activeTab === 'appointments' || activeTab === 'overview') {
      loadAppointments();
    }
    if (activeTab === 'affiliations') {
      loadAffiliations();
    }
  }, [activeTab, apptStatusFilter]);

  // Handle Availability Toggle
  const toggleAvailability = async () => {
    if (!doctorProfile) return;
    const current = Boolean(doctorProfile.isActive && doctorProfile.bookingEnabled);
    const nextVal = !current;
    try {
      const res = await apiFetch('/api/v1/doctor/availability', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isAvailable: nextVal }),
      });
      if (res.status === 'success') {
        setDoctorProfile((prev: any) => ({
          ...prev,
          isActive: nextVal,
          bookingEnabled: nextVal,
        }));
        setSuccessMsg(`Availability updated: You are now ${nextVal ? 'Available for Consultations' : 'Offline / Away'}.`);
        setTimeout(() => setSuccessMsg(''), 4000);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to update availability.');
    }
  };

  // Update Appointment Status
  const handleUpdateApptStatus = async (appointmentId: string, newStatus: string) => {
    try {
      const res = await apiFetch(`/api/v1/doctor/appointments/${appointmentId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.status === 'success') {
        setSuccessMsg(`Appointment status updated to ${newStatus}.`);
        setTimeout(() => setSuccessMsg(''), 4000);
        loadAppointments();
        loadDashboard();
      }
    } catch (err: any) {
      setError(err.message || 'Failed to update appointment.');
    }
  };

  // Open Patient Medical Records
  const handleViewPatient = async (patientId: string, linkedAppt?: any) => {
    setPatientLoading(true);
    try {
      const res = await apiFetch(`/api/v1/doctor/patients/${patientId}`);
      if (res.status === 'success') {
        setSelectedPatient(res.patient);
        if (linkedAppt) {
          setActiveConsultAppointment(linkedAppt);
        }
      }
    } catch (err: any) {
      setError(err.message || 'Unauthorized or unable to load patient medical profile.');
    } finally {
      setPatientLoading(false);
    }
  };

  // Open Consultation Note Editor
  const handleStartConsultation = (appt: any) => {
    setActiveConsultAppointment(appt);
    setConsultSymptoms(appt.symptoms || '');
    setConsultDiagnosis('');
    setConsultClinicalNotes('');
    setConsultPrescriptions([{ medicine: '', dosage: '', frequency: 'Twice daily', duration: '5 days', instructions: 'After meals' }]);
    setConsultModalOpen(true);
    // If not checked in, update to IN_PROGRESS
    if (appt.status !== 'IN_PROGRESS' && appt.status !== 'COMPLETED') {
      handleUpdateApptStatus(appt.id, 'IN_PROGRESS');
    }
  };

  // Add prescription line
  const addPrescriptionRow = () => {
    setConsultPrescriptions([
      ...consultPrescriptions,
      { medicine: '', dosage: '', frequency: 'Twice daily', duration: '5 days', instructions: 'After meals' },
    ]);
  };

  const removePrescriptionRow = (index: number) => {
    if (consultPrescriptions.length > 1) {
      setConsultPrescriptions(consultPrescriptions.filter((_, i) => i !== index));
    }
  };

  const updatePrescriptionRow = (index: number, field: string, val: string) => {
    const updated = [...consultPrescriptions];
    (updated[index] as any)[field] = val;
    setConsultPrescriptions(updated);
  };

  // Submit Consultation & Digital Prescription
  const handleSubmitConsultation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consultDiagnosis.trim()) {
      setError('Please provide a clinical diagnosis.');
      return;
    }
    setSubmittingConsult(true);
    try {
      const validPrescriptions = consultPrescriptions.filter((p) => p.medicine.trim().length > 0);
      const payload = {
        appointmentId: activeConsultAppointment?.id,
        patientId: activeConsultAppointment?.patientId || selectedPatient?.id,
        diagnosis: consultDiagnosis.trim(),
        symptoms: consultSymptoms.trim() || undefined,
        clinicalNotes: consultClinicalNotes.trim() || undefined,
        vitals: consultVitals,
        prescriptions: validPrescriptions,
        followUpDate: consultFollowUpDate || undefined,
        followUpNotes: consultFollowUpNotes.trim() || undefined,
        isEmergency: false,
      };

      const res = await apiFetch('/api/v1/doctor/consultations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.status === 'success') {
        setSuccessMsg('Consultation completed and digital prescription issued successfully!');
        setConsultModalOpen(false);
        setActiveConsultAppointment(null);
        loadAppointments();
        loadDashboard();
      }
    } catch (err: any) {
      setError(err.message || 'Failed to submit consultation notes.');
    } finally {
      setSubmittingConsult(false);
    }
  };

  // Generate Consultation Slots
  const handleGenerateSlots = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingSlots(true);
    setError('');
    try {
      const res = await apiFetch('/api/v1/doctor/slots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: slotDate,
          startTime: slotStartTime,
          endTime: slotEndTime,
          slotDurationMinutes: parseInt(slotDuration, 10) || 20,
        }),
      });
      if (res.status === 'success') {
        setSuccessMsg(`Generated ${res.count || 1} consultation slot(s) for ${slotDate}.`);
        setCreatedSlotsList(res.slots || []);
        setTimeout(() => setSuccessMsg(''), 4000);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to create consultation slots.');
    } finally {
      setCreatingSlots(false);
    }
  };

  // Submit Hospital Affiliation Request
  const handleRequestAffiliation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingAffiliation(true);
    try {
      const res = await apiFetch('/api/v1/doctor/affiliations/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hospitalId: reqHospitalId,
          department: reqDepartment.trim() || undefined,
          notes: reqNotes.trim() || undefined,
        }),
      });
      if (res.status === 'success') {
        setSuccessMsg('Affiliation request submitted. Awaiting hospital administrator review.');
        setAffiliationModalOpen(false);
        setReqDepartment('');
        setReqNotes('');
        loadAffiliations();
      }
    } catch (err: any) {
      setError(err.message || 'Failed to submit affiliation request.');
    } finally {
      setSubmittingAffiliation(false);
    }
  };

  // Acknowledge Emergency Case Standby
  const handleAcknowledgeEmergency = async (emergencyId: string) => {
    try {
      const res = await apiFetch(`/api/v1/doctor/emergency-cases/${emergencyId}/acknowledge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ etaMinutes: 10, notes: 'Specialist standby acknowledged.' }),
      });
      if (res.status === 'success') {
        setSuccessMsg('Standby acknowledged! Hospital trauma ER has been notified.');
        setTimeout(() => setSuccessMsg(''), 4000);
        loadDashboard();
      }
    } catch (err: any) {
      setError(err.message || 'Failed to acknowledge emergency alert.');
    }
  };

  // Save Profile Updates
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await apiFetch('/api/v1/doctor/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bio: editBio.trim(),
          consultationFee: parseFloat(editFee) || 500,
          clinicAddress: editClinicAddress.trim() || undefined,
        }),
      });
      if (res.status === 'success') {
        setSuccessMsg('Professional profile successfully updated.');
        setTimeout(() => setSuccessMsg(''), 4000);
        loadDashboard();
      }
    } catch (err: any) {
      setError(err.message || 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-900">
        <div className="flex flex-col items-center gap-4">
          <HeartbeatLoader size="large" />
          <span className="text-sm font-semibold text-slate-500">Loading Doctor Workstation...</span>
        </div>
      </div>
    );
  }

  const isAvailable = Boolean(doctorProfile?.isActive && doctorProfile?.bookingEnabled);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Professional Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/80 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/80">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-teal-600 to-emerald-600 text-white shadow-md shadow-teal-500/20">
              <Stethoscope className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold sm:text-lg">{doctorProfile?.name || user?.name || 'Doctor'}</h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/10 px-2 py-0.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                  <Award className="h-3 w-3" />
                  {doctorProfile?.registrationNumber || 'MMC Verified'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {doctorProfile?.specialization || 'Consultant Specialist'} • {doctorProfile?.qualifications || 'MBBS'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Availability Toggle */}
            <button
              onClick={toggleAvailability}
              className={`flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                isAvailable
                  ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                  : 'border border-amber-500/30 bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300'
              }`}
            >
              <span className={`h-2.5 w-2.5 rounded-full ${isAvailable ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
              <span>{isAvailable ? 'Available for OPD' : 'Offline / Away'}</span>
            </button>

            {/* Refresh Button */}
            <button
              onClick={loadDashboard}
              disabled={refreshing}
              title="Refresh console"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>

            <ThemeToggle />

            {/* Logout */}
            <button
              onClick={logout}
              title="Sign Out"
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-rose-950/30 dark:hover:text-rose-400 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-7xl overflow-x-auto px-4 sm:px-6">
          <nav className="flex space-x-1 sm:space-x-2 py-2">
            {[
              { id: 'overview', label: 'Overview', icon: Activity },
              { id: 'appointments', label: 'OPD Appointments', icon: Calendar, badge: metrics.pendingRequests || 0 },
              { id: 'patients', label: 'Patient Charts', icon: Users },
              { id: 'schedule', label: 'Slots & Availability', icon: Clock },
              { id: 'affiliations', label: 'Hospital Affiliations', icon: Building2 },
              { id: 'emergencies', label: 'ER On-Call', icon: AlertTriangle, badge: emergencyAlerts.length, badgeColor: 'bg-rose-500' },
              { id: 'profile', label: 'Practice Profile', icon: Award },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-teal-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{tab.label}</span>
                  {tab.badge && tab.badge > 0 ? (
                    <span
                      className={`ml-1 rounded-full px-1.5 py-0.2 text-[10px] font-bold text-white ${
                        tab.badgeColor || 'bg-amber-500'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
        {/* Global Feedback Banners */}
        {error && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-rose-500/20 bg-rose-500/10 p-4 text-xs font-medium text-rose-800 dark:text-rose-300">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
            <button onClick={() => setError('')} className="p-1 hover:text-rose-900">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {successMsg && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-xs font-medium text-emerald-800 dark:text-emerald-300">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
            <button onClick={() => setSuccessMsg('')} className="p-1 hover:text-emerald-900">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* -------------------------------------------------------------
            TAB 1: OVERVIEW & CLINICAL METRICS
        ------------------------------------------------------------- */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* Active Emergency Alert Banner if present */}
            {emergencyAlerts.length > 0 && (
              <div className="rounded-2xl border border-rose-500/30 bg-gradient-to-r from-rose-500/10 via-amber-500/10 to-rose-500/10 p-4 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-md shadow-rose-500/30 animate-pulse">
                      <AlertTriangle className="h-5 w-5" />
                    </span>
                    <div>
                      <h4 className="text-sm font-bold text-rose-900 dark:text-rose-200">
                        Active Emergency Alert: Inbound {emergencyAlerts[0].category || 'Emergency Trauma'} Case
                      </h4>
                      <p className="text-xs text-rose-700 dark:text-rose-300">
                        Affiliated with {emergencyAlerts[0].hospital?.name || 'Hospital ER'}. En route from {emergencyAlerts[0].pickupAddress || 'Nagpur'}.
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleAcknowledgeEmergency(emergencyAlerts[0].id)}
                    className="flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-md hover:bg-rose-700 cursor-pointer"
                  >
                    <span>Acknowledge Standby (ETA 10m)</span>
                    <CheckCircle2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            {/* KPI Cards Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <button
                type="button"
                onClick={() => setActiveTab('appointments')}
                className="text-left rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 shadow-xs hover:border-teal-300 dark:hover:border-teal-800 hover:shadow-md transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span className="text-xs font-semibold">Today's Schedule</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-500/10 text-teal-600">
                    <Calendar className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-3 text-3xl font-black text-slate-900 dark:text-slate-100">
                  {metrics.todayTotal || 0}
                </div>
                <span className="mt-1 block text-[11px] text-slate-400">Booked patient consultations</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('appointments')}
                className="text-left rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 shadow-xs hover:border-amber-300 dark:hover:border-amber-800 hover:shadow-md transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span className="text-xs font-semibold">Pending Requests</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/10 text-amber-500">
                    <Clock className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-3 text-3xl font-black text-amber-600 dark:text-amber-400">
                  {metrics.pendingRequests || 0}
                </div>
                <span className="mt-1 block text-[11px] text-slate-400">Awaiting confirmation</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('appointments')}
                className="text-left rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 shadow-xs hover:border-emerald-300 dark:hover:border-emerald-800 hover:shadow-md transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span className="text-xs font-semibold">Completed Consults</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500">
                    <CheckCircle2 className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-3 text-3xl font-black text-emerald-600 dark:text-emerald-400">
                  {metrics.completedTotal || 0}
                </div>
                <span className="mt-1 block text-[11px] text-slate-400">With digital prescriptions</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('patients')}
                className="text-left rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 shadow-xs hover:border-indigo-300 dark:hover:border-indigo-800 hover:shadow-md transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span className="text-xs font-semibold">Total Patients</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-500">
                    <Users className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-3 text-3xl font-black text-indigo-600 dark:text-indigo-400">
                  {metrics.totalPatients || 0}
                </div>
                <span className="mt-1 block text-[11px] text-slate-400">Unique medical charts</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Today's Live OPD Queue */}
              <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 shadow-xs">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Today's Patient Queue</h3>
                    <p className="text-xs text-slate-500">Live consultation timeline for current OPD session</p>
                  </div>
                  <button
                    onClick={() => setActiveTab('appointments')}
                    className="text-xs font-semibold text-teal-600 hover:text-teal-700 dark:text-teal-400 cursor-pointer"
                  >
                    View All Appointments →
                  </button>
                </div>

                {todaySchedule.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 py-12 px-6 text-center">
                    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-500/10 text-teal-600 dark:text-teal-400">
                      <Calendar className="h-6 w-6" />
                    </div>
                    <p className="text-sm font-bold text-slate-800 dark:text-slate-100">No appointments scheduled for today</p>
                    <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                      Generate consultation slots in Slots &amp; Availability so patients can book OPD consultations with you.
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setActiveTab('schedule')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-700 transition-colors cursor-pointer"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        <span>Generate OPD Slots</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('appointments')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <span>Open OPD Queue</span>
                      </button>
                    </div>
                  </div>
                ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {todaySchedule.map((appt) => (
                    <div key={appt.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-500/10 font-mono text-xs font-bold text-teal-700 dark:text-teal-300">
                          #{appt.tokenNumber}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
                              {appt.patient?.name || 'Patient'}
                            </span>
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                              {appt.slot?.startTime || '09:00'} - {appt.slot?.endTime || '09:30'}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                appt.status === 'COMPLETED'
                                  ? 'bg-emerald-500/10 text-emerald-600'
                                  : appt.status === 'IN_PROGRESS'
                                  ? 'bg-indigo-500/10 text-indigo-600 animate-pulse'
                                  : appt.status === 'CONFIRMED'
                                  ? 'bg-teal-500/10 text-teal-600'
                                  : 'bg-amber-500/10 text-amber-600'
                              }`}
                            >
                              {appt.status}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400">
                            Reason: {appt.symptoms || appt.reason || 'General health consultation'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {appt.status === 'BOOKED' && (
                          <button
                            onClick={() => handleUpdateApptStatus(appt.id, 'CONFIRMED')}
                            className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 cursor-pointer"
                          >
                            Confirm
                          </button>
                        )}
                        {(appt.status === 'CONFIRMED' || appt.status === 'CHECKED_IN') && (
                          <button
                            onClick={() => handleStartConsultation(appt)}
                            className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-teal-600 to-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow hover:from-teal-700 hover:to-emerald-700 cursor-pointer"
                          >
                            <Stethoscope className="h-3.5 w-3.5" />
                            <span>Start Consultation</span>
                          </button>
                        )}
                        <button
                          onClick={() => handleViewPatient(appt.patientId, appt)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Medical Profile
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              </div>

              {/* Right Column: Clinical Workstation & Quick Actions */}
              <div className="lg:col-span-4 space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 shadow-xs space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Clinical Workstation</h3>
                      <p className="text-[11px] text-slate-500">Quick access to OPD &amp; ER tools</p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      <Stethoscope className="h-3 w-3" />
                      MMC Verified
                    </span>
                  </div>

                  <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 p-3.5 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Primary Facility</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[180px]">
                        {doctorProfile?.hospital?.name || 'Partner Hospital'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Hospital Affiliations</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{affiliations.length} linked</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">ER On-Call Alerts</span>
                      <span className={`font-bold ${emergencyAlerts.length > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {emergencyAlerts.length} active
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setActiveTab('schedule')}
                      className="flex flex-col items-start gap-1 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-left hover:border-teal-400 hover:bg-teal-50/40 dark:hover:bg-teal-950/30 transition-colors cursor-pointer"
                    >
                      <Clock className="h-4 w-4 text-teal-600" />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">OPD Slots</span>
                      <span className="text-[10px] text-slate-500">Schedule availability</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('patients')}
                      className="flex flex-col items-start gap-1 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-left hover:border-indigo-400 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 transition-colors cursor-pointer"
                    >
                      <Users className="h-4 w-4 text-indigo-600" />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">Patient Charts</span>
                      <span className="text-[10px] text-slate-500">Records &amp; Rx history</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('emergencies')}
                      className="flex flex-col items-start gap-1 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-left hover:border-rose-400 hover:bg-rose-50/40 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                    >
                      <AlertTriangle className="h-4 w-4 text-rose-500" />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">ER On-Call</span>
                      <span className="text-[10px] text-slate-500">Trauma standby</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('profile')}
                      className="flex flex-col items-start gap-1 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-left hover:border-emerald-400 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 transition-colors cursor-pointer"
                    >
                      <Stethoscope className="h-4 w-4 text-emerald-600" />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">Practice Profile</span>
                      <span className="text-[10px] text-slate-500">Fees &amp; credentials</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* -------------------------------------------------------------
            TAB 2: OPD APPOINTMENTS QUEUE
        ------------------------------------------------------------- */}
        {activeTab === 'appointments' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold">OPD Consultation Queue</h3>
                <p className="text-xs text-slate-500">Manage patient bookings, confirm arrivals, and record outcomes</p>
              </div>

              {/* Filters Strip */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={apptSearch}
                    onChange={(e) => setApptSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && loadAppointments()}
                    placeholder="Search patient, phone, token..."
                    className="rounded-xl border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  />
                </div>

                <select
                  value={apptStatusFilter}
                  onChange={(e) => setApptStatusFilter(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="BOOKED">Booked</option>
                  <option value="CONFIRMED">Confirmed</option>
                  <option value="CHECKED_IN">Checked In</option>
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>
              </div>
            </div>

            {appointments.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-slate-400 dark:border-slate-800 dark:bg-slate-900">
                <Calendar className="mx-auto h-12 w-12 text-slate-300 dark:text-slate-700 mb-2" />
                <p className="text-sm font-semibold">No appointments match your filter</p>
                <p className="text-xs">Adjust your search or status criteria.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {appointments.map((appt) => (
                  <div
                    key={appt.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 shadow-sm"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="rounded-md bg-teal-500/10 px-2 py-0.5 font-mono text-xs font-bold text-teal-700 dark:text-teal-300">
                              Token #{appt.tokenNumber}
                            </span>
                            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              {appt.patient?.name || 'Patient'}
                            </h4>
                          </div>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Phone: {appt.patient?.phone || 'Not listed'}
                          </p>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            appt.status === 'COMPLETED'
                              ? 'bg-emerald-500/10 text-emerald-600'
                              : appt.status === 'IN_PROGRESS'
                              ? 'bg-indigo-500/10 text-indigo-600'
                              : appt.status === 'CONFIRMED'
                              ? 'bg-teal-500/10 text-teal-600'
                              : 'bg-amber-500/10 text-amber-600'
                          }`}
                        >
                          {appt.status}
                        </span>
                      </div>

                      <div className="my-3 space-y-1 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Schedule:</span>
                          <span className="font-semibold">
                            {appt.slot?.date || 'Today'} ({appt.slot?.startTime || '09:00'} - {appt.slot?.endTime || '09:30'})
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Facility:</span>
                          <span className="font-semibold">{appt.hospital?.name || 'Affiliated OPD'}</span>
                        </div>
                        <div className="flex items-start justify-between pt-1">
                          <span className="text-slate-400">Symptoms:</span>
                          <span className="max-w-[200px] text-right font-medium">
                            {appt.symptoms || appt.notes || 'Routine checkup'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {appt.status === 'BOOKED' && (
                        <button
                          onClick={() => handleUpdateApptStatus(appt.id, 'CONFIRMED')}
                          className="flex-1 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 cursor-pointer"
                        >
                          Confirm
                        </button>
                      )}
                      {(appt.status === 'CONFIRMED' || appt.status === 'CHECKED_IN') && (
                        <button
                          onClick={() => handleStartConsultation(appt)}
                          className="flex-1 flex items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:from-teal-700 hover:to-emerald-700 cursor-pointer"
                        >
                          <Stethoscope className="h-3.5 w-3.5" />
                          <span>Consultation</span>
                        </button>
                      )}
                      <button
                        onClick={() => handleViewPatient(appt.patientId, appt)}
                        className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Chart
                      </button>
                      {appt.status !== 'COMPLETED' && appt.status !== 'CANCELLED' && (
                        <button
                          onClick={() => handleUpdateApptStatus(appt.id, 'CANCELLED')}
                          className="rounded-xl px-2 py-1.5 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20 cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* -------------------------------------------------------------
            TAB 3: PATIENT CHARTS & CLINICAL RECORDS
        ------------------------------------------------------------- */}
        {activeTab === 'patients' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">Authorized Patient Medical Charts</h3>
                <p className="text-xs text-slate-500">
                  Strict DPDP Act 2023 compliance: You can only inspect charts for patients with booked appointments.
                </p>
              </div>
            </div>

            {selectedPatient ? (
              <div className="rounded-2xl border border-teal-500/20 bg-white p-5 dark:border-teal-500/20 dark:bg-slate-900 shadow-sm">
                <div className="flex items-start justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-600 text-white font-bold text-lg">
                      {selectedPatient.name?.charAt(0) || 'P'}
                    </div>
                    <div>
                      <h4 className="text-lg font-bold">{selectedPatient.name}</h4>
                      <p className="text-xs text-slate-500">
                        Phone: {selectedPatient.phone} • Email: {selectedPatient.email}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {activeConsultAppointment && (
                      <button
                        onClick={() => handleStartConsultation(activeConsultAppointment)}
                        className="flex items-center gap-1.5 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-700 cursor-pointer"
                      >
                        <Stethoscope className="h-4 w-4" />
                        <span>Prescribe / Consult</span>
                      </button>
                    )}
                    <button
                      onClick={() => setSelectedPatient(null)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                </div>

                {/* Patient Health Info */}
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                    <span className="text-[11px] text-slate-400">Blood Group</span>
                    <p className="text-base font-bold text-rose-600">
                      {selectedPatient.medicalProfile?.bloodGroup || 'Not specified'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                    <span className="text-[11px] text-slate-400">Allergies</span>
                    <p className="text-xs font-semibold text-amber-600">
                      {selectedPatient.medicalProfile?.allergies || 'None documented'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                    <span className="text-[11px] text-slate-400">Chronic Conditions</span>
                    <p className="text-xs font-semibold">
                      {selectedPatient.medicalProfile?.medicalConditions || 'None documented'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                    <span className="text-[11px] text-slate-400">Current Medications</span>
                    <p className="text-xs font-semibold">
                      {selectedPatient.medicalProfile?.currentMedications || 'None documented'}
                    </p>
                  </div>
                </div>

                {/* Consultation History */}
                <div className="mt-5">
                  <h5 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                    Past Clinical Consultations
                  </h5>
                  {selectedPatient.consultationHistory && selectedPatient.consultationHistory.length > 0 ? (
                    <div className="space-y-3">
                      {selectedPatient.consultationHistory.map((rec: any) => (
                        <div key={rec.id} className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
                          <div className="flex items-center justify-between font-semibold">
                            <span className="text-teal-600 dark:text-teal-400">{rec.diagnosis}</span>
                            <span className="text-slate-400">{new Date(rec.createdAt).toLocaleDateString()}</span>
                          </div>
                          {rec.clinicalNotes && <p className="mt-1 text-slate-600 dark:text-slate-300">{rec.clinicalNotes}</p>}
                          {rec.prescriptions && rec.prescriptions.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {rec.prescriptions.map((p: any, idx: number) => (
                                <span key={idx} className="rounded bg-teal-50 px-2 py-0.5 text-[11px] font-mono text-teal-800 dark:bg-teal-950/40 dark:text-teal-300">
                                  {p.medicine} ({p.dosage})
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">No previous recorded consultations found for this doctor.</p>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-400 dark:border-slate-800 dark:bg-slate-900">
                <Users className="mx-auto h-12 w-12 text-slate-300 dark:text-slate-700 mb-2" />
                <p className="text-sm font-semibold">Select a patient from the OPD Queue or Today's Schedule</p>
                <p className="text-xs">Clicking "Chart" opens verified medical history, allergies, and vitals.</p>
              </div>
            )}
          </div>
        )}

        {/* -------------------------------------------------------------
            TAB 4: SCHEDULE & SLOT GENERATOR
        ------------------------------------------------------------- */}
        {activeTab === 'schedule' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="md:col-span-1 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 shadow-sm">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Slot Generator</h3>
              <p className="text-xs text-slate-500 mb-4">Open consultation slots for patient appointment bookings</p>

              <form onSubmit={handleGenerateSlots} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Date</label>
                  <input
                    type="date"
                    value={slotDate}
                    min={new Date().toISOString().split('T')[0]}
                    onChange={(e) => setSlotDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Start Time</label>
                    <input
                      type="time"
                      value={slotStartTime}
                      onChange={(e) => setSlotStartTime(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">End Time</label>
                    <input
                      type="time"
                      value={slotEndTime}
                      onChange={(e) => setSlotEndTime(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Slot Duration (Minutes)
                  </label>
                  <select
                    value={slotDuration}
                    onChange={(e) => setSlotDuration(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="15">15 Minutes (Express)</option>
                    <option value="20">20 Minutes (Standard)</option>
                    <option value="30">30 Minutes (Comprehensive)</option>
                    <option value="45">45 Minutes (Specialist/Procedure)</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={creatingSlots}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-60 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>{creatingSlots ? 'Generating...' : 'Generate Available Slots'}</span>
                </button>
              </form>
            </div>

            <div className="md:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 shadow-sm">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Consultation Slots</h3>
              <p className="text-xs text-slate-500 mb-4">Slots created for {slotDate}</p>

              {createdSlotsList.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center text-slate-400">
                  <Clock className="h-10 w-10 text-slate-300 dark:text-slate-700 mb-2" />
                  <p className="text-sm font-semibold">No slots generated in this session</p>
                  <p className="text-xs">Use the Slot Generator on the left to add consultation time windows.</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {createdSlotsList.map((slot: any) => (
                    <div
                      key={slot.id}
                      className="rounded-xl border border-teal-500/20 bg-teal-500/5 p-3 text-center dark:bg-teal-500/10"
                    >
                      <span className="font-mono text-sm font-bold text-teal-700 dark:text-teal-300">
                        {slot.startTime} - {slot.endTime}
                      </span>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Booked: {slot.bookedCount || 0} / {slot.maxPatients || 5}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* -------------------------------------------------------------
            TAB 5: HOSPITAL AFFILIATIONS
        ------------------------------------------------------------- */}
        {activeTab === 'affiliations' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">Hospital Affiliations</h3>
                <p className="text-xs text-slate-500">
                  Manage medical facilities where you hold OPD or visiting consultant privileges
                </p>
              </div>
              <button
                onClick={() => setAffiliationModalOpen(true)}
                className="flex items-center gap-1.5 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-700 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Request Affiliation</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {affiliations.map((aff) => (
                <div
                  key={aff.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 shadow-sm"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500/10 text-teal-600">
                      <Building2 className="h-5 w-5" />
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        aff.affiliationStatus === 'APPROVED' || aff.affiliationStatus === 'VERIFIED_PARTNER'
                          ? 'bg-emerald-500/10 text-emerald-600'
                          : aff.affiliationStatus === 'REJECTED'
                          ? 'bg-rose-500/10 text-rose-600'
                          : 'bg-amber-500/10 text-amber-600'
                      }`}
                    >
                      {aff.affiliationStatus}
                    </span>
                  </div>

                  <h4 className="mt-3 text-sm font-bold text-slate-900 dark:text-slate-100">
                    {aff.hospital?.name || aff.hospitalId}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Department: {aff.department || doctorProfile?.specialization || 'Clinical'}
                  </p>
                  <p className="mt-2 text-[11px] text-slate-400">
                    Source: {aff.affiliationSource} • Verified: {new Date(aff.lastVerifiedAt).toLocaleDateString()}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* -------------------------------------------------------------
            TAB 6: EMERGENCY ON-CALL (ER)
        ------------------------------------------------------------- */}
        {activeTab === 'emergencies' && (
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-bold text-rose-900 dark:text-rose-200 flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-rose-600" />
                <span>Emergency On-Call Standby</span>
              </h3>
              <p className="text-xs text-slate-500">
                Inbound active emergency cases matching your specialization ({doctorProfile?.specialization}) from affiliated Nagpur facilities.
              </p>
            </div>

            {emergencyAlerts.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-slate-400 dark:border-slate-800 dark:bg-slate-900">
                <ShieldCheck className="mx-auto h-12 w-12 text-emerald-500 mb-2" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                  No active emergency alerts requiring your specialty
                </p>
                <p className="text-xs">You will be alerted automatically when a matched trauma or cardiac case is dispatched.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {emergencyAlerts.map((em) => (
                  <div
                    key={em.id}
                    className="rounded-2xl border border-rose-500/30 bg-white p-5 dark:bg-slate-900 shadow-md"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-bold text-white animate-pulse">
                            {em.category || 'TRAUMA'} EMERGENCY
                          </span>
                          <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                            Status: {em.status}
                          </span>
                        </div>
                        <h4 className="mt-2 text-base font-bold">
                          Inbound to {em.hospital?.name || 'Affiliated Hospital'}
                        </h4>
                        <p className="text-xs text-slate-500">
                          Pickup Address: {em.pickupAddress || 'Nagpur Pilot Area'}
                        </p>
                      </div>

                      <button
                        onClick={() => handleAcknowledgeEmergency(em.id)}
                        className="flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white shadow hover:bg-rose-700 cursor-pointer"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Acknowledge Standby (ETA 10m)</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* -------------------------------------------------------------
            TAB 7: PRACTICE PROFILE
        ------------------------------------------------------------- */}
        {activeTab === 'profile' && (
          <div className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 shadow-sm">
            <h3 className="text-base font-bold">Practice & Consultation Profile</h3>
            <p className="text-xs text-slate-500 mb-5">Keep your consultation fee, clinic location, and summary up-to-date</p>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Consultation Fee (₹)
                </label>
                <input
                  type="number"
                  value={editFee}
                  onChange={(e) => setEditFee(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Clinic / OPD Address
                </label>
                <input
                  type="text"
                  value={editClinicAddress}
                  onChange={(e) => setEditClinicAddress(e.target.value)}
                  placeholder="e.g. OPD Bay 4, Medical Square, Nagpur"
                  className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Professional Bio & Clinical Focus
                </label>
                <textarea
                  rows={3}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="Share details regarding your clinical background, surgical expertise, or outpatient care philosophy..."
                  className="w-full rounded-xl border border-slate-300 bg-white p-3 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-60 cursor-pointer"
                >
                  <span>{savingProfile ? 'Saving...' : 'Save Profile Changes'}</span>
                  <CheckCircle2 className="h-4 w-4" />
                </button>
              </div>
            </form>
          </div>
        )}
      </main>

      {/* -------------------------------------------------------------
          MODAL: CLINICAL CONSULTATION & DIGITAL PRESCRIPTION
      ------------------------------------------------------------- */}
      {consultModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm overflow-y-auto">
          <div className="my-8 w-full max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <h3 className="text-lg font-bold flex items-center gap-2">
                  <Stethoscope className="h-5 w-5 text-teal-600" />
                  <span>Clinical Consultation & Digital Prescription</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Patient: {activeConsultAppointment?.patient?.name || 'Patient'} • Token #{activeConsultAppointment?.tokenNumber}
                </p>
              </div>
              <button onClick={() => setConsultModalOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitConsultation} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Clinical Diagnosis *
                  </label>
                  <input
                    type="text"
                    value={consultDiagnosis}
                    onChange={(e) => setConsultDiagnosis(e.target.value)}
                    placeholder="e.g. Acute Bronchitis, Right Knee Strain, Essential Hypertension"
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Symptoms Observed
                  </label>
                  <input
                    type="text"
                    value={consultSymptoms}
                    onChange={(e) => setConsultSymptoms(e.target.value)}
                    placeholder="e.g. Cough, joint stiffness, dyspnea"
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Vitals Grid */}
              <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Recorded Vitals</span>
                <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <span className="text-[10px] text-slate-500">BP (mmHg)</span>
                    <input
                      type="text"
                      value={consultVitals.bloodPressure}
                      onChange={(e) => setConsultVitals({ ...consultVitals, bloodPressure: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 bg-white p-1.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500">Heart Rate (bpm)</span>
                    <input
                      type="text"
                      value={consultVitals.heartRate}
                      onChange={(e) => setConsultVitals({ ...consultVitals, heartRate: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 bg-white p-1.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500">Temp (°F)</span>
                    <input
                      type="text"
                      value={consultVitals.temperature}
                      onChange={(e) => setConsultVitals({ ...consultVitals, temperature: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 bg-white p-1.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500">SpO2 (%)</span>
                    <input
                      type="text"
                      value={consultVitals.spO2}
                      onChange={(e) => setConsultVitals({ ...consultVitals, spO2: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 bg-white p-1.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Clinical Examination & Findings
                </label>
                <textarea
                  rows={2}
                  value={consultClinicalNotes}
                  onChange={(e) => setConsultClinicalNotes(e.target.value)}
                  placeholder="Observations, auscultation, palpation, or diagnostic test recommendations..."
                  className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              {/* Digital Prescriptions Builder */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold flex items-center gap-1.5">
                    <Pill className="h-4 w-4 text-teal-600" />
                    <span>Prescriptions & Medications</span>
                  </label>
                  <button
                    type="button"
                    onClick={addPrescriptionRow}
                    className="flex items-center gap-1 text-xs font-semibold text-teal-600 hover:text-teal-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Medicine</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {consultPrescriptions.map((rx, idx) => (
                    <div key={idx} className="flex flex-col sm:flex-row items-center gap-2 rounded-xl border border-slate-200 p-2 text-xs dark:border-slate-800">
                      <input
                        type="text"
                        value={rx.medicine}
                        onChange={(e) => updatePrescriptionRow(idx, 'medicine', e.target.value)}
                        placeholder="Medicine name (e.g. Paracetamol 650mg)"
                        className="flex-1 rounded-lg border border-slate-200 bg-white p-1.5 dark:border-slate-700 dark:bg-slate-800"
                      />
                      <input
                        type="text"
                        value={rx.dosage}
                        onChange={(e) => updatePrescriptionRow(idx, 'dosage', e.target.value)}
                        placeholder="Dosage (e.g. 1 tab)"
                        className="w-24 rounded-lg border border-slate-200 bg-white p-1.5 dark:border-slate-700 dark:bg-slate-800"
                      />
                      <input
                        type="text"
                        value={rx.frequency}
                        onChange={(e) => updatePrescriptionRow(idx, 'frequency', e.target.value)}
                        placeholder="Frequency (e.g. Twice daily)"
                        className="w-28 rounded-lg border border-slate-200 bg-white p-1.5 dark:border-slate-700 dark:bg-slate-800"
                      />
                      <input
                        type="text"
                        value={rx.duration}
                        onChange={(e) => updatePrescriptionRow(idx, 'duration', e.target.value)}
                        placeholder="Duration (5 days)"
                        className="w-24 rounded-lg border border-slate-200 bg-white p-1.5 dark:border-slate-700 dark:bg-slate-800"
                      />
                      {consultPrescriptions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removePrescriptionRow(idx)}
                          className="p-1 text-rose-500 hover:text-rose-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Follow-up */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Follow-Up Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={consultFollowUpDate}
                    onChange={(e) => setConsultFollowUpDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Follow-Up Instructions
                  </label>
                  <input
                    type="text"
                    value={consultFollowUpNotes}
                    onChange={(e) => setConsultFollowUpNotes(e.target.value)}
                    placeholder="e.g. Review with blood report in 7 days"
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setConsultModalOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingConsult}
                  className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 px-5 py-2 text-xs font-bold text-white shadow hover:from-teal-700 hover:to-emerald-700 disabled:opacity-60 cursor-pointer"
                >
                  <span>{submittingConsult ? 'Recording...' : 'Complete & Issue Prescription'}</span>
                  <CheckCircle2 className="h-4 w-4" />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* -------------------------------------------------------------
          MODAL: REQUEST HOSPITAL AFFILIATION
      ------------------------------------------------------------- */}
      {affiliationModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="text-base font-bold flex items-center gap-2">
                <Building2 className="h-5 w-5 text-teal-600" />
                <span>Request Facility Affiliation</span>
              </h3>
              <button onClick={() => setAffiliationModalOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleRequestAffiliation} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Target Hospital (Nagpur)
                </label>
                <select
                  value={reqHospitalId}
                  onChange={(e) => setReqHospitalId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="fac-gmch-nagpur">GMCH Trauma Care Center, Nagpur</option>
                  <option value="fac-iggmc-mayo-nagpur">Indira Gandhi Govt Medical College (Mayo Hospital)</option>
                  <option value="fac-aiims-nagpur">AIIMS Nagpur, MIHAN</option>
                  <option value="fac-max-super-nagpur">Max Super Speciality Hospital, Nagpur</option>
                  <option value="fac-alexis-nagpur">Alexis Multi-Speciality Hospital, Mankapur</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Department
                </label>
                <input
                  type="text"
                  value={reqDepartment}
                  onChange={(e) => setReqDepartment(e.target.value)}
                  placeholder={`e.g. Department of ${doctorProfile?.specialization || 'Medicine'}`}
                  className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Application Notes / Privileges Requested
                </label>
                <textarea
                  rows={2}
                  value={reqNotes}
                  onChange={(e) => setReqNotes(e.target.value)}
                  placeholder="Visiting consultant privileges, emergency trauma standby, or OPD sessions..."
                  className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAffiliationModalOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingAffiliation}
                  className="rounded-xl bg-teal-600 px-5 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-60 cursor-pointer"
                >
                  {submittingAffiliation ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default DoctorDashboard;
