import React, { useState, useEffect } from 'react';
import {
  Database,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Search,
  Filter,
  Layers,
  MapPin,
  Building,
  ShieldCheck,
  Copy,
  ExternalLink,
  ChevronRight,
  ShieldAlert
} from 'lucide-react';

interface DatabaseManagementSectionProps {
  token: string;
}

export const DatabaseManagementSection: React.FC<DatabaseManagementSectionProps> = ({ token }) => {
  const [activeTab, setActiveTab] = useState<'OVERVIEW' | 'DUPLICATES' | 'UNVERIFIED'>('OVERVIEW');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Overview data
  const [dbOverview, setDbOverview] = useState<any | null>(null);

  // Duplicates list
  const [duplicates, setDuplicates] = useState<any[]>([]);

  // Unverified list
  const [unverified, setUnverified] = useState<any[]>([]);

  // Export status
  const [exporting, setExporting] = useState<string | null>(null);

  const fetchDbOverview = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch('/api/v1/admin/database/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to fetch database overview');
      setDbOverview(data);
    } catch (err: any) {
      setError(err.message || 'Network error fetching registry overview');
    } finally {
      setLoading(false);
    }
  };

  const fetchDuplicates = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch('/api/v1/admin/database/duplicates', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to fetch duplicate records');
      setDuplicates(data.duplicates || []);
    } catch (err: any) {
      setError(err.message || 'Network error fetching duplicates');
    } finally {
      setLoading(false);
    }
  };

  const fetchUnverified = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch('/api/v1/admin/database/unverified', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to fetch unverified records');
      setUnverified(data.unverified || []);
    } catch (err: any) {
      setError(err.message || 'Network error fetching unverified list');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'OVERVIEW') fetchDbOverview();
    else if (activeTab === 'DUPLICATES') fetchDuplicates();
    else if (activeTab === 'UNVERIFIED') fetchUnverified();
  }, [activeTab]);

  const handleExportCsv = async (dataset: 'directory' | 'hospitals' | 'audit-logs') => {
    try {
      setExporting(dataset);
      const res = await fetch(`/api/v1/admin/export/${dataset}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.message || 'Failed to export CSV');
      }

      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition');
      let filename = `lifelink-${dataset}-${new Date().toISOString().slice(0, 10)}.csv`;
      if (disposition && disposition.includes('filename=')) {
        const match = disposition.match(/filename="?([^"]+)"?/);
        if (match && match[1]) filename = match[1];
      }

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: any) {
      alert(`Export Error: ${err.message}`);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 text-xs font-bold tracking-wider uppercase rounded-md bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                Data Sovereignty & Governance
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Nagpur District Comprehensive Health Registry
              </span>
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-1">
              Database Management & Integrity Console
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Monitor ingestion pipelines, identify redundant records, track unverified facilities, and export sanitized datasets.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                if (activeTab === 'OVERVIEW') fetchDbOverview();
                else if (activeTab === 'DUPLICATES') fetchDuplicates();
                else fetchUnverified();
              }}
              disabled={loading}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 mt-6 pt-2">
          <button
            onClick={() => setActiveTab('OVERVIEW')}
            className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 transition-all ${
              activeTab === 'OVERVIEW'
                ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Database className="w-4 h-4" />
            Pipelines & Tehsil Breakdown
          </button>

          <button
            onClick={() => setActiveTab('DUPLICATES')}
            className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 transition-all ${
              activeTab === 'DUPLICATES'
                ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Copy className="w-4 h-4 text-amber-500" />
            Duplicate Detection
            {dbOverview?.metrics?.duplicates > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 font-bold">
                {dbOverview.metrics.duplicates}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('UNVERIFIED')}
            className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 transition-all ${
              activeTab === 'UNVERIFIED'
                ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <ShieldAlert className="w-4 h-4 text-rose-500" />
            Unverified Facilities Queue
            {dbOverview?.metrics?.unverified > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300 font-bold">
                {dbOverview.metrics.unverified}
              </span>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 dark:bg-rose-950/30 dark:border-rose-900/50 flex items-center gap-3 text-sm text-rose-700 dark:text-rose-300">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Dataset Export Section */}
      <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-2xl p-6 shadow-md border border-slate-700">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-blue-400 text-xs font-bold uppercase tracking-wider">
              <FileSpreadsheet className="w-4 h-4" />
              Permitted Dataset Exports
            </div>
            <h3 className="text-lg font-bold mt-1">Export Sanitized CSV Datasets</h3>
            <p className="text-xs text-slate-300 mt-0.5 max-w-xl">
              Export verified directory facilities, operational hospital infrastructure, or immutable audit records.
              All cells are sanitized against CWE-1236 Spreadsheet Formula Injection.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => handleExportCsv('directory')}
              disabled={exporting !== null}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white text-slate-900 hover:bg-slate-100 shadow transition-colors disabled:opacity-50"
            >
              <Download className={`w-3.5 h-3.5 ${exporting === 'directory' ? 'animate-bounce' : ''}`} />
              Directory Facilities CSV
            </button>

            <button
              onClick={() => handleExportCsv('hospitals')}
              disabled={exporting !== null}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-700 hover:bg-slate-600 text-white shadow transition-colors disabled:opacity-50"
            >
              <Download className={`w-3.5 h-3.5 ${exporting === 'hospitals' ? 'animate-bounce' : ''}`} />
              Hospitals & Beds CSV
            </button>

            <button
              onClick={() => handleExportCsv('audit-logs')}
              disabled={exporting !== null}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-700 hover:bg-slate-600 text-white shadow transition-colors disabled:opacity-50"
            >
              <Download className={`w-3.5 h-3.5 ${exporting === 'audit-logs' ? 'animate-bounce' : ''}`} />
              Audit Trail CSV
            </button>
          </div>
        </div>
      </div>

      {/* TAB 1: OVERVIEW & TEHSIL BREAKDOWN */}
      {activeTab === 'OVERVIEW' && (
        <div className="space-y-6">
          {/* Data Sources Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {dbOverview?.dataSources ? (
              dbOverview.dataSources.map((ds: any, idx: number) => (
                <div
                  key={idx}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                      {ds.status}
                    </span>
                  </div>
                  <h4 className="font-bold text-sm text-slate-900 dark:text-white line-clamp-1">{ds.name}</h4>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="text-2xl font-black text-slate-900 dark:text-white">
                      {ds.recordCount.toLocaleString()}
                    </span>
                    <span className="text-xs text-slate-500">records linked</span>
                  </div>
                  <div className="text-[10px] text-slate-400 mt-2">
                    Pipeline verified: {new Date(ds.lastSync).toLocaleTimeString()}
                  </div>
                </div>
              ))
            ) : (
              <div className="col-span-3 text-center py-8 text-sm text-slate-400">Loading data pipelines...</div>
            )}
          </div>

          {/* Breakdown by Tehsil & Facility Type */}
          {dbOverview?.metrics && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* By Tehsil */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-blue-600" />
                    <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                      Coverage by Nagpur Tehsil / Block
                    </h4>
                  </div>
                  <span className="text-xs text-slate-400">
                    {Object.keys(dbOverview.metrics.byTehsil || {}).length} Administrative Divisions
                  </span>
                </div>

                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {Object.entries(dbOverview.metrics.byTehsil || {}).map(([tehsil, count]: [string, any]) => {
                    const total = dbOverview.metrics.totalFacilities || 1;
                    const pct = Math.round((count / total) * 100);
                    return (
                      <div key={tehsil} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700 dark:text-slate-300">{tehsil}</span>
                          <span className="font-bold text-slate-900 dark:text-white">
                            {count} <span className="font-normal text-slate-400">({pct}%)</span>
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
                          <div className="bg-blue-600 h-1.5 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* By Facility Type */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <Building className="w-4 h-4 text-emerald-600" />
                    <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                      Breakdown by Facility Classification
                    </h4>
                  </div>
                  <span className="text-xs text-slate-400">
                    {Object.keys(dbOverview.metrics.byType || {}).length} Categories
                  </span>
                </div>

                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {Object.entries(dbOverview.metrics.byType || {}).map(([type, count]: [string, any]) => {
                    const total = dbOverview.metrics.totalFacilities || 1;
                    const pct = Math.round((count / total) * 100);
                    return (
                      <div key={type} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {type.replace(/_/g, ' ')}
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white">
                            {count} <span className="font-normal text-slate-400">({pct}%)</span>
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
                          <div className="bg-emerald-600 h-1.5 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DUPLICATES */}
      {activeTab === 'DUPLICATES' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Identified Duplicate Records</h3>
              <p className="text-xs text-slate-500">
                Facilities flagged by geospatial proximity (≤ 60m) or normalized title deduplication.
              </p>
            </div>
            <span className="text-xs px-2.5 py-1 rounded-full font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
              {duplicates.length} Flagged
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 text-xs font-semibold uppercase tracking-wider border-y border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4">Facility Name</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Tehsil & Address</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Resolution State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-sans">
                {duplicates.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No redundant duplicate facilities pending deduplication.
                    </td>
                  </tr>
                ) : (
                  duplicates.map((f) => (
                    <tr key={f.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 dark:text-white">{f.name}</div>
                        <div className="text-[10px] text-slate-400 font-mono">ID: {f.id}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                          {f.facilityType}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">{f.tehsil || 'Nagpur'}</div>
                        <div className="text-slate-500 truncate max-w-xs">{f.address}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                        {f.contactNumber || 'N/A'}
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                          <Copy className="w-3 h-3" />
                          DUPLICATE EXCLUDED
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: UNVERIFIED FACILITIES */}
      {activeTab === 'UNVERIFIED' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Unverified Facilities Queue</h3>
              <p className="text-xs text-slate-500">
                Facilities requiring field check, government gazette confirmation, or geocode validation.
              </p>
            </div>
            <span className="text-xs px-2.5 py-1 rounded-full font-bold bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">
              {unverified.length} Pending
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 text-xs font-semibold uppercase tracking-wider border-y border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4">Facility Name</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Tehsil</th>
                  <th className="py-3 px-4">Geocoded</th>
                  <th className="py-3 px-4">Status Flag</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-sans">
                {unverified.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      All facilities verified and confirmed against government gazette.
                    </td>
                  </tr>
                ) : (
                  unverified.map((f) => (
                    <tr key={f.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 dark:text-white">{f.name}</div>
                        <div className="text-[10px] text-slate-400">{f.address}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {f.facilityType}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-800 dark:text-slate-200">
                        {f.tehsil || 'Nagpur'}
                      </td>
                      <td className="py-3 px-4">
                        {f.isGeocoded ? (
                          <span className="text-emerald-600 font-semibold flex items-center gap-1 text-[11px]">
                            <CheckCircle2 className="w-3 h-3" /> Lat/Lng Valid
                          </span>
                        ) : (
                          <span className="text-amber-600 font-semibold text-[11px]">No GPS fix</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">
                          NEEDS VERIFICATION
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

