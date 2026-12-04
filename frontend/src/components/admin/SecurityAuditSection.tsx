import React, { useState, useEffect } from 'react';
import {
  Shield,
  Lock,
  KeyRound,
  FileText,
  Search,
  Filter,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  UserCheck,
  UserX,
  History,
  Terminal,
  Clock,
  Eye,
  Stethoscope,
  Building,
  User,
  Database,
} from 'lucide-react';

interface SecurityAuditSectionProps {
  token: string;
}

export const SecurityAuditSection: React.FC<SecurityAuditSectionProps> = ({ token }) => {
  // Audit stream sub-tab
  const [stream, setStream] = useState<'ADMIN_ACTIVITY' | 'VERIFICATION_AUDIT' | 'DPDP_MEDICAL_ACCESS'>('ADMIN_ACTIVITY');

  const [logs, setLogs] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');

  // Selected Log for detail modal
  const [selectedLog, setSelectedLog] = useState<any | null>(null);

  const fetchLogs = async (pageNum = 1) => {
    try {
      setLoading(true);
      setError(null);

      let url = '';
      if (stream === 'ADMIN_ACTIVITY') {
        url = `/api/v1/admin/audit-logs?page=${pageNum}&limit=15`;
        if (search.trim()) url += `&search=${encodeURIComponent(search.trim())}`;
        if (actionFilter !== 'ALL') url += `&action=${encodeURIComponent(actionFilter)}`;
      } else if (stream === 'VERIFICATION_AUDIT') {
        url = `/api/v1/admin/verification-audit-logs?page=${pageNum}&limit=15`;
        if (search.trim()) url += `&search=${encodeURIComponent(search.trim())}`;
      } else if (stream === 'DPDP_MEDICAL_ACCESS') {
        url = `/api/v1/admin/medical-access-audit-logs?limit=50`;
      }

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to fetch audit trail');

      if (stream === 'DPDP_MEDICAL_ACCESS') {
        const list = data.logs || [];
        setLogs(list);
        setTotal(data.count || list.length);
        setPage(1);
        setTotalPages(1);
      } else {
        setLogs(data.logs || []);
        setTotal(data.total || 0);
        setPage(data.page || pageNum);
        setTotalPages(data.totalPages || 1);
      }
    } catch (err: any) {
      setError(err.message || 'Network error fetching security audit logs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setPage(1);
    fetchLogs(1);
  }, [stream, actionFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchLogs(1);
  };

  const getActionBadge = (action: string) => {
    if (!action) return <span className="text-slate-400">N/A</span>;
    if (action.includes('SUSPEND') || action.includes('REVOKE') || action.includes('REJECT')) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">
          <UserX className="w-3 h-3" />
          {action}
        </span>
      );
    }
    if (action.includes('APPROVE') || action.includes('REACTIVATE') || action.includes('VERIFIED') || action.includes('RESOLVED')) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
          <CheckCircle2 className="w-3 h-3" />
          {action}
        </span>
      );
    }
    if (action.includes('ROLE_UPDATED') || action.includes('ELEVATED')) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300">
          <KeyRound className="w-3 h-3" />
          {action}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200">
        <Terminal className="w-3 h-3" />
        {action}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Stream Tabs & Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-purple-600 dark:text-purple-400 font-bold text-xs uppercase tracking-wider mb-1">
              <ShieldCheck className="w-4 h-4" />
              <span>Immutable Governance & DPDP Act 2023 Compliance</span>
            </div>
            <h2 className="text-xl font-black text-slate-900 dark:text-white">
              Platform Security Audit Trails
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
              Cryptographically timestamped, append-only security logs for administrative operations, credential verification decisions, and patient chart accesses under the Indian Digital Personal Data Protection Act.
            </p>
          </div>

          <button
            onClick={() => fetchLogs(page)}
            disabled={loading}
            className="flex items-center gap-2 px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Stream</span>
          </button>
        </div>

        {/* Sub-tab Selection */}
        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            onClick={() => setStream('ADMIN_ACTIVITY')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
              stream === 'ADMIN_ACTIVITY'
                ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/20'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Platform Admin Activities</span>
          </button>

          <button
            onClick={() => setStream('VERIFICATION_AUDIT')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
              stream === 'VERIFICATION_AUDIT'
                ? 'bg-purple-600 text-white shadow-sm shadow-purple-600/20'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Credential Verification Audit Trail</span>
          </button>

          <button
            onClick={() => setStream('DPDP_MEDICAL_ACCESS')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
              stream === 'DPDP_MEDICAL_ACCESS'
                ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/20'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>DPDP Act 2023 Medical Chart Access Logs</span>
          </button>
        </div>

        {/* Search bar for Admin Activity and Verification Audit */}
        {stream !== 'DPDP_MEDICAL_ACCESS' && (
          <form onSubmit={handleSearchSubmit} className="pt-2 flex flex-col sm:flex-row gap-3">
            <div className="flex-1 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search audit trail by actor ID, target entity, or keywords..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {stream === 'ADMIN_ACTIVITY' && (
              <select
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="ALL">All Administrative Actions</option>
                <option value="USER_SUSPENDED">USER_SUSPENDED</option>
                <option value="USER_REACTIVATED">USER_REACTIVATED</option>
                <option value="USER_ROLE_UPDATED">USER_ROLE_UPDATED</option>
                <option value="HOSPITAL_ONBOARDING_APPROVED">HOSPITAL_APPROVED</option>
                <option value="HOSPITAL_ONBOARDING_REJECTED">HOSPITAL_REJECTED</option>
                <option value="DOCTOR_VERIFICATION_REVIEW">DOCTOR_VERIFICATION_REVIEW</option>
                <option value="DRIVER_VERIFIED">DRIVER_VERIFIED</option>
                <option value="AMBULANCE_APPROVED">AMBULANCE_APPROVED</option>
                <option value="AMBULANCE_SUSPENDED">AMBULANCE_SUSPENDED</option>
                <option value="DATASET_EXPORTED">DATASET_EXPORTED</option>
              </select>
            )}

            <button
              type="submit"
              className="px-4 py-2 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer"
            >
              Search
            </button>
          </form>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 dark:bg-rose-950/30 dark:border-rose-900/50 flex items-center gap-3 text-sm text-rose-700 dark:text-rose-300">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Stream 1: Platform Admin Activities Table */}
      {stream === 'ADMIN_ACTIVITY' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 text-xs font-semibold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3.5 px-4">Timestamp</th>
                  <th className="py-3.5 px-4">Action</th>
                  <th className="py-3.5 px-4">Admin Actor ID</th>
                  <th className="py-3.5 px-4">Metadata Summary</th>
                  <th className="py-3.5 px-4 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-sans">
                {loading && logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-500">
                      <RefreshCw className="w-6 h-6 text-blue-500 animate-spin mx-auto mb-2" />
                      Fetching audit trail...
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-500">
                      No activity logs matching criteria.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => {
                    const meta = log.metadata || {};
                    const reason = meta.reason || meta.status || meta.dataset || meta.newRole || '';
                    return (
                      <tr key={log.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="font-mono text-slate-800 dark:text-slate-200 font-semibold">
                            {new Date(log.timestamp).toLocaleTimeString()}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {new Date(log.timestamp).toLocaleDateString()}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">{getActionBadge(log.action)}</td>
                        <td className="py-3.5 px-4 font-mono text-slate-600 dark:text-slate-300">
                          {log.adminId ? `${log.adminId.slice(0, 12)}...` : 'SYSTEM_AUTOMATION'}
                        </td>
                        <td className="py-3.5 px-4 max-w-xs truncate text-slate-700 dark:text-slate-300">
                          {reason ? (
                            <span className="font-medium">
                              {typeof reason === 'string' ? reason : JSON.stringify(reason)}
                            </span>
                          ) : (
                            <span className="text-slate-400 font-mono text-[11px]">
                              {JSON.stringify(meta).slice(0, 50)}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            onClick={() => setSelectedLog(log)}
                            className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between p-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
              <div>
                Showing page {page} of {totalPages} ({total} logged events)
              </div>
              <div className="flex items-center gap-2">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-50 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Previous
                </button>
                <button
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-50 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Stream 2: Credential Verification Audit Trail Table */}
      {stream === 'VERIFICATION_AUDIT' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 text-xs font-semibold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3.5 px-4">Timestamp</th>
                  <th className="py-3.5 px-4">Entity Type</th>
                  <th className="py-3.5 px-4">Action</th>
                  <th className="py-3.5 px-4">State Transition</th>
                  <th className="py-3.5 px-4">Review Notes / Method</th>
                  <th className="py-3.5 px-4 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-sans">
                {loading && logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-500">
                      <RefreshCw className="w-6 h-6 text-purple-500 animate-spin mx-auto mb-2" />
                      Fetching credential verification audit trail...
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-500">
                      No credential verification audit records.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-mono text-slate-800 dark:text-slate-200 font-semibold">
                          {new Date(log.timestamp || log.createdAt).toLocaleTimeString()}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {new Date(log.timestamp || log.createdAt).toLocaleDateString()}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-bold text-slate-700 dark:text-slate-300">
                        {log.targetEntityType || 'PROVIDER'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">{getActionBadge(log.action)}</td>
                      <td className="py-3.5 px-4 font-mono text-slate-600 dark:text-slate-400">
                        <span className="text-slate-400">{log.previousState || 'NONE'}</span>
                        <span className="mx-1 text-slate-400">→</span>
                        <span className="font-bold text-slate-800 dark:text-slate-200">{log.newState}</span>
                      </td>
                      <td className="py-3.5 px-4 max-w-xs truncate text-slate-700 dark:text-slate-300">
                        {log.notes || log.reviewMethod || 'Credential review completed'}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => setSelectedLog(log)}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition cursor-pointer"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between p-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
              <div>
                Showing page {page} of {totalPages} ({total} logged verification audits)
              </div>
              <div className="flex items-center gap-2">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-50 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Previous
                </button>
                <button
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-50 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Stream 3: DPDP Act 2023 Medical Chart Access Logs Table */}
      {stream === 'DPDP_MEDICAL_ACCESS' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          <div className="p-4 bg-emerald-50/50 dark:bg-emerald-950/20 border-b border-slate-200 dark:border-slate-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              <strong>Digital Personal Data Protection Act 2023 (Section 6 & 7):</strong> All patient emergency medical chart lookups require verified clinician appointment assignment and an explicit purpose for processing.
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 text-xs font-semibold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3.5 px-4">Access Timestamp</th>
                  <th className="py-3.5 px-4">Attending Doctor</th>
                  <th className="py-3.5 px-4">Patient Subject ID</th>
                  <th className="py-3.5 px-4">Appointment Reference</th>
                  <th className="py-3.5 px-4">Processing Purpose / Medical Necessity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-sans">
                {loading && logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-500">
                      <RefreshCw className="w-6 h-6 text-emerald-500 animate-spin mx-auto mb-2" />
                      Loading DPDP chart access audit trail...
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-500">
                      No patient medical records accessed yet.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-mono text-slate-800 dark:text-slate-200 font-semibold">
                          {new Date(log.accessedAt || log.createdAt).toLocaleTimeString()}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {new Date(log.accessedAt || log.createdAt).toLocaleDateString()}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">
                        <div className="flex items-center gap-1.5">
                          <Stethoscope className="w-3.5 h-3.5 text-blue-500" />
                          <span>{log.doctor?.name || log.doctorId}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-600 dark:text-slate-300">
                        {log.patient?.user?.name || log.patientId}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-500">
                        {log.appointmentId ? `${log.appointmentId.slice(0, 14)}...` : 'N/A'}
                      </td>
                      <td className="py-3.5 px-4 text-emerald-700 dark:text-emerald-400 font-medium">
                        {log.accessReason || 'Consultation & Emergency Triage Evaluation'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Inspect Log Payload */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-600" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Audit Log Event Payload</h3>
              </div>
              <button
                onClick={() => setSelectedLog(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 space-y-1">
                <div className="text-slate-400">Event ID:</div>
                <div className="font-mono font-bold text-slate-800 dark:text-slate-200">{selectedLog.id}</div>
                <div className="text-slate-400 pt-1">Action:</div>
                <div>{getActionBadge(selectedLog.action)}</div>
                <div className="text-slate-400 pt-1">Timestamp:</div>
                <div className="font-mono text-slate-700 dark:text-slate-300">
                  {new Date(selectedLog.timestamp || selectedLog.createdAt).toISOString()}
                </div>
              </div>

              <div>
                <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Immutable Event Data:
                </div>
                <pre className="p-3 rounded-xl bg-slate-950 text-emerald-400 font-mono text-[11px] overflow-x-auto max-h-60 border border-slate-800">
                  {JSON.stringify(selectedLog, null, 2)}
                </pre>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setSelectedLog(null)}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
