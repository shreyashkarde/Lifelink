import React, { useState, useEffect } from 'react';
import {
  Building,
  CheckCircle,
  XCircle,
  Clock,
  FileText,
  MapPin,
  ExternalLink,
  Edit2,
  RefreshCw,
  Search,
  ShieldCheck,
  AlertCircle,
  Save,
  X,
  AlertTriangle,
} from 'lucide-react';

interface HospitalManagementSectionProps {
  token?: string;
  pendingHospitals?: any[];
  verifiedHospitals?: any[];
  loading?: boolean;
  onRefresh?: () => void;
  onReviewAction?: (hospital: any, action: 'APPROVE' | 'REJECT') => void;
  onSaveFacilityCorrection?: (facilityId: string, payload: any) => Promise<void>;
}

export const HospitalManagementSection: React.FC<HospitalManagementSectionProps> = ({
  token,
  pendingHospitals: parentPending,
  verifiedHospitals: parentVerified,
  loading: parentLoading = false,
  onRefresh: parentOnRefresh,
  onReviewAction: parentOnReviewAction,
  onSaveFacilityCorrection: parentOnSaveFacilityCorrection,
}) => {
  const [internalPending, setInternalPending] = useState<any[]>([]);
  const [internalVerified, setInternalVerified] = useState<any[]>([]);
  const [internalLoading, setInternalLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [viewTab, setViewTab] = useState<'PENDING' | 'VERIFIED'>('PENDING');
  const [search, setSearch] = useState('');
  const [editingFacility, setEditingFacility] = useState<any>(null);
  const [editForm, setEditForm] = useState<any>({
    name: '',
    address: '',
    contactNumber: '',
    lat: '',
    lng: '',
    pincode: '',
    reviewNotes: '',
  });
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');

  // Review modal state
  const [reviewModalTarget, setReviewModalTarget] = useState<any | null>(null);
  const [reviewActionType, setReviewActionType] = useState<'APPROVE' | 'REJECT'>('APPROVE');
  const [reviewReason, setReviewReason] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  const fetchInternalData = async () => {
    if (!token) return;
    try {
      setInternalLoading(true);
      setErrorMessage(null);
      const [resPending, resFacilities] = await Promise.all([
        fetch('/api/v1/admin/hospitals/pending', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('/api/v1/admin/database/overview', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (resPending.ok) {
        const dataPending = await resPending.json();
        setInternalPending(dataPending.pendingApplications || dataPending.pendingHospitals || []);
      }

      if (resFacilities.ok) {
        const dataFacilities = await resFacilities.json();
        setInternalVerified(dataFacilities.verifiedFacilities || dataFacilities.facilities || []);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error fetching hospital applications');
    } finally {
      setInternalLoading(false);
    }
  };

  useEffect(() => {
    if ((!parentPending || !parentVerified) && token) {
      fetchInternalData();
    }
  }, [token, parentPending, parentVerified]);

  const pendingHospitals = parentPending || internalPending;
  const verifiedHospitals = parentVerified || internalVerified;
  const loading = parentLoading || internalLoading;
  const onRefresh = parentOnRefresh || fetchInternalData;

  const displayedList = (viewTab === 'PENDING' ? pendingHospitals : verifiedHospitals).filter((h) => {
    const q = search.toLowerCase().trim();
    if (!q) return true;
    return (
      (h.name && h.name.toLowerCase().includes(q)) ||
      (h.hospitalName && h.hospitalName.toLowerCase().includes(q)) ||
      (h.city && h.city.toLowerCase().includes(q)) ||
      (h.address && h.address.toLowerCase().includes(q)) ||
      (h.registrationNumber && h.registrationNumber.toLowerCase().includes(q))
    );
  });

  const handleOpenEdit = (h: any) => {
    setEditingFacility(h);
    setEditForm({
      name: h.name || h.hospitalName || '',
      address: h.address || '',
      contactNumber: h.contactNumber || '',
      lat: String(h.lat || ''),
      lng: String(h.lng || ''),
      pincode: h.pincode || '',
      reviewNotes: h.reviewNotes || '',
    });
    setEditError('');
  };

  const handleSaveEdit = async () => {
    if (!editForm.name.trim() || !editForm.address.trim()) {
      setEditError('Hospital name and address are required.');
      return;
    }
    setEditSaving(true);
    try {
      if (parentOnSaveFacilityCorrection) {
        await parentOnSaveFacilityCorrection(editingFacility.id, editForm);
      } else if (token) {
        const res = await fetch(`/api/v1/admin/directory/facilities/${editingFacility.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(editForm),
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.message || 'Failed to update facility details');
        }
      }
      setEditingFacility(null);
      onRefresh();
    } catch (err: any) {
      setEditError(err.message || 'Failed to update facility details.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleOpenReview = (h: any, action: 'APPROVE' | 'REJECT') => {
    if (parentOnReviewAction) {
      parentOnReviewAction(h, action);
      return;
    }
    setReviewModalTarget(h);
    setReviewActionType(action);
    setReviewReason(
      action === 'APPROVE'
        ? 'Clinical establishment license and fire safety NOC verified against state registry.'
        : 'License documentation incomplete or unverified.'
    );
  };

  const handleConfirmReview = async () => {
    if (!reviewModalTarget || !token) return;
    if (!reviewReason.trim()) {
      alert('A valid operational review reason is mandatory.');
      return;
    }

    try {
      setReviewSubmitting(true);
      const res = await fetch('/api/v1/admin/hospitals/review', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          applicationId: reviewModalTarget.id,
          status: reviewActionType === 'APPROVE' ? 'APPROVED' : 'REJECTED',
          reason: reviewReason.trim(),
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || 'Failed to complete review');
      }

      setReviewModalTarget(null);
      setReviewReason('');
      onRefresh();
    } catch (err: any) {
      alert(err.message || 'Failed to submit review');
    } finally {
      setReviewSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Sub-nav */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Building className="w-5 h-5 text-emerald-500" />
            Hospital Partner & Registry Management
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Audit hospital onboarding compliance, verify statutory clinical establishment licences, and manage physical infrastructure records.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 dark:bg-rose-950/30 dark:border-rose-900/50 flex items-center gap-3 text-sm text-rose-700 dark:text-rose-300">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Tabs & Search */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              onClick={() => setViewTab('PENDING')}
              className={`px-4 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-2 ${
                viewTab === 'PENDING'
                  ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/20'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Pending Applications</span>
              {pendingHospitals.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-white text-rose-600 font-extrabold">
                  {pendingHospitals.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setViewTab('VERIFIED')}
              className={`px-4 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-2 ${
                viewTab === 'VERIFIED'
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/20'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Verified Directory Network</span>
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Filter by facility name, reg # or city..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 text-xs pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {loading && displayedList.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 space-y-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
          <RefreshCw className="w-8 h-8 text-blue-500 animate-spin" />
          <p className="text-xs text-slate-400 font-medium">Fetching hospital records...</p>
        </div>
      ) : displayedList.length === 0 ? (
        <div className="text-center py-16 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
          <Building className="w-10 h-10 text-slate-400 mx-auto mb-2 opacity-50" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            {viewTab === 'PENDING' ? 'No pending hospital applications' : 'No facilities match the search filter'}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">
            {viewTab === 'PENDING'
              ? 'All incoming healthcare provider registrations have been reviewed.'
              : 'Try clearing your search query.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {displayedList.map((h) => {
            const isPending = viewTab === 'PENDING';
            const docs = h.documents || {};
            const clinicalLicense = docs.clinicalEstablishmentLicense || docs.licenseNumber || h.licenseNumber;
            const fireNoc = docs.fireSafetyNoc || docs.fireNoc;

            return (
              <div
                key={h.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-4 hover:border-slate-300 dark:hover:border-slate-700 transition-all flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-base text-slate-900 dark:text-white leading-tight">
                        {h.name || h.hospitalName}
                      </h3>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                        <span className="truncate">{h.address || 'Address unlisted'}</span>
                      </div>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                        isPending
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-300 dark:border-amber-800'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                      }`}
                    >
                      {h.verificationState || h.status || (isPending ? 'PENDING_AUDIT' : 'VERIFIED')}
                    </span>
                  </div>

                  {/* Metadata Chips */}
                  <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                    <div className="p-2 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
                      <div className="text-[10px] text-slate-400 font-semibold uppercase">Registration / Gazette #</div>
                      <div className="font-mono font-bold text-slate-800 dark:text-slate-200 text-xs truncate mt-0.5">
                        {h.registrationNumber || 'Pending Gazettal'}
                      </div>
                    </div>

                    <div className="p-2 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
                      <div className="text-[10px] text-slate-400 font-semibold uppercase">Contact / Helplines</div>
                      <div className="font-mono font-bold text-slate-800 dark:text-slate-200 text-xs truncate mt-0.5">
                        {h.contactNumber || h.phone || 'N/A'}
                      </div>
                    </div>
                  </div>

                  {/* Statutory Documents Check */}
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800 space-y-1.5 text-xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                      Statutory Compliance Review
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-600 dark:text-slate-400">Clinical Est. Licence:</span>
                      {clinicalLicense ? (
                        <span className="text-emerald-600 font-semibold flex items-center gap-1 font-mono">
                          <CheckCircle className="w-3 h-3" />
                          {typeof clinicalLicense === 'string' && clinicalLicense.startsWith('http') ? (
                            <a href={clinicalLicense} target="_blank" rel="noreferrer" className="underline inline-flex items-center gap-0.5">
                              Doc Link <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          ) : (
                            clinicalLicense
                          )}
                        </span>
                      ) : (
                        <span className="text-amber-500 font-medium">Pending Upload</span>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-600 dark:text-slate-400">Fire Safety NOC:</span>
                      {fireNoc ? (
                        <span className="text-emerald-600 font-semibold flex items-center gap-1 font-mono">
                          <CheckCircle className="w-3 h-3" />
                          {typeof fireNoc === 'string' && fireNoc.startsWith('http') ? (
                            <a href={fireNoc} target="_blank" rel="noreferrer" className="underline inline-flex items-center gap-0.5">
                              Doc Link <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          ) : (
                            'Verified'
                          )}
                        </span>
                      ) : (
                        <span className="text-amber-500 font-medium">Pending Review</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Actions Bar */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <button
                    onClick={() => handleOpenEdit(h)}
                    className="p-2 text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Edit Registry Entry</span>
                  </button>

                  {isPending && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleOpenReview(h, 'APPROVE')}
                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-colors shadow-sm inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>

                      <button
                        onClick={() => handleOpenReview(h, 'REJECT')}
                        className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 dark:bg-rose-950/40 dark:border-rose-900 text-xs font-bold rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Facility Correction Modal */}
      {editingFacility && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Edit2 className="w-4 h-4 text-blue-600" />
                  Correct Registry Facility Record
                </h3>
                <p className="text-xs text-slate-400 font-mono mt-0.5">Facility ID: {editingFacility.id}</p>
              </div>
              <button
                onClick={() => setEditingFacility(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className="p-3 rounded-xl bg-rose-50 text-rose-600 text-xs font-medium border border-rose-200">
                {editError}
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">Facility Name *</label>
                <input
                  type="text"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">Physical Address *</label>
                <input
                  type="text"
                  value={editForm.address}
                  onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">Contact Number</label>
                  <input
                    type="text"
                    value={editForm.contactNumber}
                    onChange={(e) => setEditForm({ ...editForm, contactNumber: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">Pincode</label>
                  <input
                    type="text"
                    value={editForm.pincode}
                    onChange={(e) => setEditForm({ ...editForm, pincode: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">Latitude</label>
                  <input
                    type="text"
                    value={editForm.lat}
                    onChange={(e) => setEditForm({ ...editForm, lat: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">Longitude</label>
                  <input
                    type="text"
                    value={editForm.lng}
                    onChange={(e) => setEditForm({ ...editForm, lng: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                  Correction Rationale / Notes (Audit Logged)
                </label>
                <textarea
                  rows={2}
                  value={editForm.reviewNotes}
                  onChange={(e) => setEditForm({ ...editForm, reviewNotes: e.target.value })}
                  placeholder="Justification for manual coordinate or contact correction..."
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                disabled={editSaving}
                onClick={() => setEditingFacility(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-xs font-semibold rounded-xl text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                disabled={editSaving}
                onClick={handleSaveEdit}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer shadow-md inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{editSaving ? 'Saving...' : 'Save Correction'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Review Confirmation Modal */}
      {reviewModalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                {reviewActionType === 'APPROVE' ? (
                  <CheckCircle className="w-5 h-5 text-emerald-600" />
                ) : (
                  <XCircle className="w-5 h-5 text-rose-600" />
                )}
                <span>
                  {reviewActionType === 'APPROVE' ? 'Approve Hospital Onboarding' : 'Reject Application'}
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Facility: <span className="font-semibold text-slate-800 dark:text-slate-200">{reviewModalTarget.hospitalName || reviewModalTarget.name}</span>
              </p>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Mandatory Operational Audit Reason *
              </label>
              <textarea
                rows={3}
                value={reviewReason}
                onChange={(e) => setReviewReason(e.target.value)}
                placeholder="Document check details and reason for decision..."
                className="w-full bg-slate-50 dark:bg-slate-950 text-xs p-3 rounded-xl border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                disabled={reviewSubmitting}
                onClick={() => setReviewModalTarget(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-xs font-semibold rounded-xl text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                disabled={reviewSubmitting || !reviewReason.trim()}
                onClick={handleConfirmReview}
                className={`px-4 py-2 text-xs font-semibold rounded-xl text-white transition-colors cursor-pointer shadow-md disabled:opacity-50 ${
                  reviewActionType === 'APPROVE'
                    ? 'bg-emerald-600 hover:bg-emerald-500'
                    : 'bg-rose-600 hover:bg-rose-500'
                }`}
              >
                {reviewSubmitting ? 'Submitting...' : `Confirm ${reviewActionType}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
