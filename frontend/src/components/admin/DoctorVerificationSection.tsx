import React, { useState, useEffect } from 'react';
import {
  Stethoscope,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Filter,
  RefreshCw,
  AlertTriangle,
  Building,
  Award,
  FileBadge,
  ShieldCheck,
  ShieldAlert,
  ChevronRight,
  ExternalLink,
  Lock,
  Unlock,
  UserCheck,
  UserX,
  X,
  Check,
  Calendar,
  Phone,
  MapPin,
} from 'lucide-react';
import { MEDICAL_SPECIALIZATIONS } from '../../constants/specializations';

interface DoctorVerificationSectionProps {
  token: string;
}

export const DoctorVerificationSection: React.FC<DoctorVerificationSectionProps> = ({ token }) => {
  const [doctors, setDoctors] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [specializationFilter, setSpecializationFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  // Doctor Details Modal
  const [inspectingDoctor, setInspectingDoctor] = useState<any | null>(null);

  // Review Modal
  const [reviewDoctor, setReviewDoctor] = useState<any | null>(null);
  const [reviewStatus, setReviewStatus] = useState<'VERIFIED_PARTNER' | 'APPROVED' | 'PENDING_REVIEW' | 'SUSPENDED' | 'REJECTED'>('VERIFIED_PARTNER');
  const [reviewBookingEnabled, setReviewBookingEnabled] = useState(true);
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);

  const fetchDoctors = async (pageNum = 1) => {
    try {
      setLoading(true);
      setError(null);
      let url = `/api/v1/admin/doctors?page=${pageNum}&limit=20`;
      if (search.trim()) url += `&search=${encodeURIComponent(search.trim())}`;
      if (statusFilter !== 'ALL') url += `&verificationStatus=${encodeURIComponent(statusFilter)}`;
      if (specializationFilter !== 'ALL') url += `&specialization=${encodeURIComponent(specializationFilter)}`;

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to fetch doctors');

      setDoctors(data.doctors || []);
      setTotal(data.total || 0);
      setPage(data.page || pageNum);
      setTotalPages(data.totalPages || 1);
    } catch (err: any) {
      setError(err.message || 'Network error fetching doctor directory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDoctors(page);
  }, [page, statusFilter, specializationFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchDoctors(1);
  };

  const openReviewModal = (doctor: any, preselectStatus?: 'VERIFIED_PARTNER' | 'SUSPENDED' | 'REJECTED') => {
    setReviewDoctor(doctor);
    setReviewStatus(preselectStatus || (doctor.verificationStatus === 'VERIFIED_PARTNER' ? 'VERIFIED_PARTNER' : 'VERIFIED_PARTNER'));
    setReviewBookingEnabled(doctor.bookingEnabled !== false);
    setReviewNotes('');
    setReviewError(null);
    setReviewSuccess(null);
  };

  const handleSubmitReview = async () => {
    if (!reviewDoctor) return;
    try {
      setReviewSubmitting(true);
      setReviewError(null);

      const res = await fetch(`/api/v1/admin/doctors/${reviewDoctor.id}/review`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          verificationStatus: reviewStatus,
          bookingEnabled: reviewBookingEnabled,
          reviewNotes: reviewNotes.trim() || undefined,
          reviewMethod: 'SUPER_ADMIN_CONSOLE_REVIEW',
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to update doctor verification');

      setReviewSuccess(`Dr. ${reviewDoctor.name} verification updated to ${reviewStatus}`);
      setTimeout(() => {
        setReviewDoctor(null);
        setReviewSuccess(null);
        fetchDoctors(page);
      }, 1200);
    } catch (err: any) {
      setReviewError(err.message || 'Error updating doctor verification');
    } finally {
      setReviewSubmitting(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'VERIFIED_PARTNER':
      case 'APPROVED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Verified Practitioner
          </span>
        );
      case 'SUSPENDED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-300 dark:border-rose-800">
            <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            Suspended
          </span>
        );
      case 'REJECTED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300 border border-red-300 dark:border-red-800">
            <ShieldAlert className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
            Rejected Credentials
          </span>
        );
      case 'NEEDS_CORRECTION':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            Needs Correction
          </span>
        );
      case 'PENDING_REVIEW':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
            <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            Pending MMC Audit
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-bold text-xs uppercase tracking-wider mb-1">
              <Stethoscope className="w-4 h-4" />
              <span>Medical Practitioner Governance</span>
            </div>
            <h2 className="text-xl font-black text-slate-900 dark:text-white">
              Doctor Credential Verification & Council Auditing
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
              Super Admin authority to verify State Medical Council (MMC/NMC) registration numbers, medical qualifications, hospital practice privileges, and manage appointment booking eligibility across India.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => fetchDoctors(page)}
              disabled={loading}
              className="flex items-center gap-2 px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-6 pt-6 border-t border-slate-100 dark:border-slate-850 flex flex-col md:flex-row gap-3">
          <form onSubmit={handleSearchSubmit} className="flex-1 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by doctor name, MMC registration number, or specialty..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none"
            >
              <option value="ALL">All Verification States</option>
              <option value="PENDING_REVIEW">Pending Review</option>
              <option value="VERIFIED_PARTNER">Verified Partner</option>
              <option value="APPROVED">Approved</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="REJECTED">Rejected</option>
            </select>

            <select
              value={specializationFilter}
              onChange={(e) => {
                setSpecializationFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none max-w-[180px]"
            >
              <option value="ALL">All Specializations</option>
              {MEDICAL_SPECIALIZATIONS.map((spec) => (
                <option key={spec} value={spec}>
                  {spec}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Error state */}
      {error && (
        <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-2xl flex items-center gap-3 text-rose-700 dark:text-rose-300 text-xs">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Doctors Grid / List */}
      {loading && doctors.length === 0 ? (
        <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-16 text-center">
          <RefreshCw className="w-8 h-8 text-blue-500 animate-spin mx-auto mb-3" />
          <p className="text-xs font-bold text-slate-500">Querying practitioner database...</p>
        </div>
      ) : doctors.length === 0 ? (
        <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-16 text-center">
          <Stethoscope className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
          <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200">No medical doctors match criteria</h4>
          <p className="text-xs text-slate-400 mt-1">Try broadening search keywords or clearing status filters.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {doctors.map((doc) => {
            const isVerified = doc.verificationStatus === 'VERIFIED_PARTNER' || doc.verificationStatus === 'APPROVED';
            return (
              <div
                key={doc.id}
                className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-500/40 rounded-2xl p-5 space-y-4 shadow-sm hover:shadow-md transition flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center font-black text-sm">
                        {doc.name ? doc.name.replace(/^Dr\.\s*/i, '').charAt(0) : 'D'}
                      </div>
                      <div>
                        <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span>{doc.name}</span>
                          {isVerified && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                        </h4>
                        <p className="text-xs font-bold text-blue-600 dark:text-blue-400">{doc.specialization}</p>
                      </div>
                    </div>
                  </div>

                  {/* Verification Badge */}
                  <div>{getStatusBadge(doc.verificationStatus)}</div>

                  {/* Council Credentials */}
                  <div className="space-y-1.5 bg-slate-50 dark:bg-slate-900/60 p-3 rounded-xl text-2xs text-slate-600 dark:text-slate-300">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-400">Reg. Council:</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200 font-mono">
                        {doc.registrationAuthority || 'MMC'} #{doc.registrationNumber || 'Pending'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-400">Qualifications:</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">
                        {doc.qualifications || 'MBBS'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-400">Experience:</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">
                        {doc.experienceYears ? `${doc.experienceYears} Years` : '5+ Years'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-400">Primary Hospital:</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200 truncate max-w-[150px]">
                        {doc.hospital?.name || 'Independent Clinic'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-400">Public Booking:</span>
                      <span className={`font-bold ${doc.bookingEnabled !== false ? 'text-emerald-500' : 'text-rose-500'}`}>
                        {doc.bookingEnabled !== false ? 'Enabled' : 'Disabled'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card Actions */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-850 flex items-center gap-2">
                  <button
                    onClick={() => setInspectingDoctor(doc)}
                    className="flex-1 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl transition cursor-pointer"
                  >
                    View Details
                  </button>

                  <button
                    onClick={() => openReviewModal(doc)}
                    className="flex-1 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl transition shadow-sm shadow-blue-600/20 cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Review State</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
            Showing Page {page} of {totalPages} ({total} Total Doctors)
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 text-xs font-bold rounded-lg transition"
            >
              Previous
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 text-xs font-bold rounded-lg transition"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Modal 1: Doctor Credential Review Modal */}
      {reviewDoctor && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-lg w-full p-6 space-y-5 shadow-2xl relative">
            <button
              onClick={() => setReviewDoctor(null)}
              className="absolute top-5 right-5 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 text-xs font-bold uppercase tracking-wider">
                <ShieldCheck className="w-4 h-4" />
                <span>Super Admin Audit Action</span>
              </div>
              <h3 className="text-lg font-black text-slate-900 dark:text-white mt-1">
                Audit Doctor: Dr. {reviewDoctor.name}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Council Reg: #{reviewDoctor.registrationNumber || 'N/A'} ({reviewDoctor.registrationAuthority || 'MMC'})
              </p>
            </div>

            {reviewSuccess && (
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 rounded-xl text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
                <Check className="w-4 h-4" />
                <span>{reviewSuccess}</span>
              </div>
            )}

            {reviewError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 rounded-xl text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                <span>{reviewError}</span>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Verification Determination
                </label>
                <select
                  value={reviewStatus}
                  onChange={(e: any) => setReviewStatus(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="VERIFIED_PARTNER">VERIFIED_PARTNER — Fully verified credentials (MMC/NMC)</option>
                  <option value="APPROVED">APPROVED — Approved institutional practitioner</option>
                  <option value="PENDING_REVIEW">PENDING_REVIEW — Awaiting documents</option>
                  <option value="SUSPENDED">SUSPENDED — Temporary disciplinary or audit hold</option>
                  <option value="REJECTED">REJECTED — Invalid council credentials</option>
                </select>
              </div>

              <div className="flex items-center gap-3 p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <input
                  type="checkbox"
                  id="bookingToggle"
                  checked={reviewBookingEnabled}
                  onChange={(e) => setReviewBookingEnabled(e.target.checked)}
                  className="w-4 h-4 text-blue-600 rounded cursor-pointer"
                />
                <label htmlFor="bookingToggle" className="text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                  Enable patient appointment booking in directory
                </label>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Audit Notes / Reason for Determination (Recorded in Immutable Audit Log)
                </label>
                <textarea
                  rows={3}
                  placeholder="Enter verification notes, verified registration details, or reason for suspension..."
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReviewDoctor(null)}
                className="flex-1 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubmitReview}
                disabled={reviewSubmitting}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold rounded-xl transition shadow-md shadow-blue-600/20 cursor-pointer flex items-center justify-center gap-2"
              >
                {reviewSubmitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                <span>Save Audit Determination</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Doctor Complete Details Inspection */}
      {inspectingDoctor && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-xl w-full p-6 space-y-5 shadow-2xl relative">
            <button
              onClick={() => setInspectingDoctor(null)}
              className="absolute top-5 right-5 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-14 h-14 rounded-2xl bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center font-black text-xl">
                {inspectingDoctor.name ? inspectingDoctor.name.charAt(0) : 'D'}
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <span>{inspectingDoctor.name}</span>
                  {getStatusBadge(inspectingDoctor.verificationStatus)}
                </h3>
                <p className="text-xs font-bold text-blue-600 dark:text-blue-400">{inspectingDoctor.specialization}</p>
                <p className="text-2xs text-slate-400 mt-0.5">ID: {inspectingDoctor.id}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 dark:bg-slate-900/50 p-4 rounded-2xl">
              <div>
                <span className="text-slate-400 block text-2xs uppercase font-bold">Medical Council Reg.</span>
                <span className="font-bold text-slate-800 dark:text-slate-200 font-mono">
                  {inspectingDoctor.registrationNumber || 'Not Provided'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-2xs uppercase font-bold">Council Authority</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {inspectingDoctor.registrationAuthority || 'Maharashtra Medical Council'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-2xs uppercase font-bold">Qualifications</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {inspectingDoctor.qualifications || 'MBBS'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-2xs uppercase font-bold">Clinical Experience</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {inspectingDoctor.experienceYears || '5'} Years
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-2xs uppercase font-bold">Consultation Fee</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  {inspectingDoctor.consultationFee ? `₹${inspectingDoctor.consultationFee}` : 'Free'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-2xs uppercase font-bold">Languages Spoken</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {inspectingDoctor.languagesSpoken || 'Hindi, English, Marathi'}
                </span>
              </div>
            </div>

            {inspectingDoctor.bio && (
              <div className="text-xs space-y-1">
                <span className="text-2xs font-bold uppercase text-slate-400">Professional Bio</span>
                <p className="text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 p-3 rounded-xl leading-relaxed">
                  {inspectingDoctor.bio}
                </p>
              </div>
            )}

            {inspectingDoctor.clinicAddress && (
              <div className="text-xs space-y-1">
                <span className="text-2xs font-bold uppercase text-slate-400">Clinic / Hospital Address</span>
                <p className="text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 p-3 rounded-xl">
                  {inspectingDoctor.clinicAddress}
                </p>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setInspectingDoctor(null)}
                className="flex-1 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-xl transition cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const doc = inspectingDoctor;
                  setInspectingDoctor(null);
                  openReviewModal(doc);
                }}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl transition shadow-md shadow-blue-600/20 cursor-pointer flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Review / Modify Status</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
