import React, { useState, useEffect } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Filter,
  RefreshCw,
  AlertTriangle,
  FileText,
  ExternalLink,
  ShieldCheck,
  ShieldAlert,
  User,
  Building,
  Truck,
  Stethoscope,
  X,
  Check,
  Send,
  MessageSquare,
} from 'lucide-react';

interface VerificationDisputesSectionProps {
  token: string;
}

export const VerificationDisputesSection: React.FC<VerificationDisputesSectionProps> = ({ token }) => {
  const [disputes, setDisputes] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [entityTypeFilter, setEntityTypeFilter] = useState('ALL');

  // Resolve Modal
  const [resolvingDispute, setResolvingDispute] = useState<any | null>(null);
  const [resolveStatus, setResolveStatus] = useState<'RESOLVED' | 'REJECTED' | 'UNDER_REVIEW'>('RESOLVED');
  const [resolveNotes, setResolveNotes] = useState('');
  const [autoRestoreEntity, setAutoRestoreEntity] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  const fetchDisputes = async () => {
    try {
      setLoading(true);
      setError(null);
      let url = '/api/v1/admin/disputes?limit=50';
      if (statusFilter !== 'ALL') url += `&status=${encodeURIComponent(statusFilter)}`;
      if (entityTypeFilter !== 'ALL') url += `&entityType=${encodeURIComponent(entityTypeFilter)}`;

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to fetch verification disputes');

      setDisputes(data.disputes || []);
    } catch (err: any) {
      setError(err.message || 'Network error fetching disputes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDisputes();
  }, [statusFilter, entityTypeFilter]);

  const openResolveModal = (dispute: any) => {
    setResolvingDispute(dispute);
    setResolveStatus('RESOLVED');
    setAutoRestoreEntity(true);
    setResolveNotes('');
    setSubmitError(null);
    setSubmitSuccess(null);
  };

  const handleResolveSubmit = async () => {
    if (!resolvingDispute) return;
    try {
      setSubmitting(true);
      setSubmitError(null);

      const res = await fetch(`/api/v1/admin/disputes/${resolvingDispute.id}/resolve`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          status: resolveStatus,
          resolutionNotes: resolveNotes.trim() || undefined,
          updateVerificationState: autoRestoreEntity,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to resolve dispute');

      setSubmitSuccess(`Dispute marked as ${resolveStatus}${autoRestoreEntity && resolveStatus === 'RESOLVED' ? ' & target entity verification restored.' : '.'}`);
      setTimeout(() => {
        setResolvingDispute(null);
        setSubmitSuccess(null);
        fetchDisputes();
      }, 1200);
    } catch (err: any) {
      setSubmitError(err.message || 'Error submitting dispute determination');
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'RESOLVED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Resolved
          </span>
        );
      case 'REJECTED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-300 dark:border-rose-800">
            <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            Appeal Rejected
          </span>
        );
      case 'UNDER_REVIEW':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-300 dark:border-blue-800">
            <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            Under Super Admin Review
          </span>
        );
      case 'OPEN':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
            <AlertOctagon className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            Open Dispute
          </span>
        );
    }
  };

  const getEntityIcon = (type: string) => {
    switch (type) {
      case 'DOCTOR':
        return <Stethoscope className="w-4 h-4 text-blue-500" />;
      case 'HOSPITAL':
        return <Building className="w-4 h-4 text-emerald-500" />;
      case 'AMBULANCE_OPERATOR':
        return <Truck className="w-4 h-4 text-amber-500" />;
      default:
        return <User className="w-4 h-4 text-slate-500" />;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-bold text-xs uppercase tracking-wider mb-1">
              <AlertOctagon className="w-4 h-4" />
              <span>Provider Appeals & Due Process</span>
            </div>
            <h2 className="text-xl font-black text-slate-900 dark:text-white">
              Verification Dispute Resolution Tribunal
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
              Super Admin appellate arbitration for doctors, hospitals, and ambulance operators appealing credential rejection or suspension. Resolving disputes can automatically restore provider verification.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={fetchDisputes}
              disabled={loading}
              className="flex items-center gap-2 px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh Queue</span>
            </button>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="mt-6 pt-6 border-t border-slate-100 dark:border-slate-850 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
            <Filter className="w-4 h-4" />
            <span>Filter By:</span>
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none"
          >
            <option value="ALL">All Dispute Statuses</option>
            <option value="OPEN">Open Disputes</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="RESOLVED">Resolved</option>
            <option value="REJECTED">Rejected</option>
          </select>

          <select
            value={entityTypeFilter}
            onChange={(e) => setEntityTypeFilter(e.target.value)}
            className="px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none"
          >
            <option value="ALL">All Entity Types</option>
            <option value="DOCTOR">Doctors</option>
            <option value="HOSPITAL">Hospitals</option>
            <option value="AMBULANCE_OPERATOR">Ambulance Operators</option>
          </select>
        </div>
      </div>

      {/* Error state */}
      {error && (
        <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-2xl flex items-center gap-3 text-rose-700 dark:text-rose-300 text-xs">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Disputes List */}
      {loading && disputes.length === 0 ? (
        <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-16 text-center">
          <RefreshCw className="w-8 h-8 text-blue-500 animate-spin mx-auto mb-3" />
          <p className="text-xs font-bold text-slate-500">Querying dispute claims...</p>
        </div>
      ) : disputes.length === 0 ? (
        <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-16 text-center">
          <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-3 opacity-90" />
          <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200">No Pending Disputes</h4>
          <p className="text-xs text-slate-400 mt-1">All provider verification appeals have been processed.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {disputes.map((dispute) => (
            <div
              key={dispute.id}
              className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-2xl p-5 space-y-4 shadow-sm transition"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-900 flex items-center justify-center">
                    {getEntityIcon(dispute.entityType)}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black uppercase text-slate-900 dark:text-white">
                        {dispute.entityType} Dispute
                      </span>
                      {getStatusBadge(dispute.status)}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Applicant: {dispute.applicant?.name || dispute.applicant?.email || 'Registered User'} ({dispute.applicant?.email || 'N/A'})
                    </p>
                  </div>
                </div>

                <div className="text-2xs text-slate-400">
                  Filed: {dispute.createdAt ? new Date(dispute.createdAt).toLocaleString('en-IN') : 'Recently'}
                </div>
              </div>

              {/* Dispute Body */}
              <div className="bg-slate-50 dark:bg-slate-900/60 p-4 rounded-xl space-y-2 text-xs">
                <div>
                  <span className="text-2xs font-bold uppercase text-slate-400 block mb-1">Appeal Reason & Ground</span>
                  <p className="text-slate-800 dark:text-slate-200 font-medium leading-relaxed">
                    {dispute.disputeReason}
                  </p>
                </div>

                {dispute.evidenceUrl && (
                  <div className="pt-2 flex items-center gap-2">
                    <span className="text-2xs font-bold uppercase text-slate-400">Supporting Evidence:</span>
                    <a
                      href={dispute.evidenceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                    >
                      <span>View Credential Document</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}

                {dispute.resolutionNotes && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                    <span className="text-2xs font-bold uppercase text-emerald-600 dark:text-emerald-400 block mb-0.5">
                      Tribunal Determination Notes
                    </span>
                    <p className="text-slate-700 dark:text-slate-300 italic">
                      "{dispute.resolutionNotes}"
                    </p>
                    {dispute.resolvedAt && (
                      <span className="text-2xs text-slate-400 block mt-1">
                        Resolved on {new Date(dispute.resolvedAt).toLocaleString('en-IN')}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Action */}
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  onClick={() => openResolveModal(dispute)}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl transition shadow-sm shadow-blue-600/20 cursor-pointer flex items-center gap-1.5"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{dispute.status === 'OPEN' ? 'Review & Adjudicate' : 'Update Determination'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Resolve Dispute Modal */}
      {resolvingDispute && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-lg w-full p-6 space-y-5 shadow-2xl relative">
            <button
              onClick={() => setResolvingDispute(null)}
              className="absolute top-5 right-5 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 text-xs font-bold uppercase tracking-wider">
                <AlertOctagon className="w-4 h-4" />
                <span>Super Admin Arbitration</span>
              </div>
              <h3 className="text-lg font-black text-slate-900 dark:text-white mt-1">
                Adjudicate {resolvingDispute.entityType} Dispute
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Dispute ID: {resolvingDispute.id}
              </p>
            </div>

            {submitSuccess && (
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 rounded-xl text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
                <Check className="w-4 h-4" />
                <span>{submitSuccess}</span>
              </div>
            )}

            {submitError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 rounded-xl text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Tribunal Adjudication Determination
                </label>
                <select
                  value={resolveStatus}
                  onChange={(e: any) => setResolveStatus(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="RESOLVED">RESOLVED — In favor of provider (Restores verified status)</option>
                  <option value="REJECTED">REJECTED — Denied appeal (Upholds rejection/suspension)</option>
                  <option value="UNDER_REVIEW">UNDER_REVIEW — Further verification documentation requested</option>
                </select>
              </div>

              {resolveStatus === 'RESOLVED' && (
                <div className="flex items-center gap-3 p-3 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl border border-emerald-200 dark:border-emerald-800/60">
                  <input
                    type="checkbox"
                    id="autoRestore"
                    checked={autoRestoreEntity}
                    onChange={(e) => setAutoRestoreEntity(e.target.checked)}
                    className="w-4 h-4 text-emerald-600 rounded cursor-pointer"
                  />
                  <label htmlFor="autoRestore" className="text-xs font-bold text-emerald-800 dark:text-emerald-300 cursor-pointer">
                    Automatically restore verified status & public booking for this provider
                  </label>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Determination Notes & Ruling (Will be logged and communicated to applicant)
                </label>
                <textarea
                  rows={4}
                  placeholder="Explain the adjudication findings, reviewed council certificates, or reason for denial..."
                  value={resolveNotes}
                  onChange={(e) => setResolveNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResolvingDispute(null)}
                className="flex-1 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleResolveSubmit}
                disabled={submitting}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold rounded-xl transition shadow-md shadow-blue-600/20 cursor-pointer flex items-center justify-center gap-2"
              >
                {submitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                <span>Confirm Determination</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
