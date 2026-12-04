import React, { useState, useEffect } from 'react';
import {
  Building2,
  Ambulance,
  CheckCircle2,
  AlertTriangle,
  Link as LinkIcon,
  Search,
  Upload,
  RefreshCw,
  Phone,
  MapPin,
  ExternalLink,
  ShieldAlert,
  FileSpreadsheet,
  Database,
  Download,
  Stethoscope,
  Map as MapIcon,
  RotateCw,
} from 'lucide-react';

interface NagpurDirectoryManagementProps {
  apiFetch: (url: string, options?: RequestInit) => Promise<any>;
  partnerHospitals: any[];
}

export const NagpurDirectoryManagement: React.FC<NagpurDirectoryManagementProps> = ({
  apiFetch,
  partnerHospitals,
}) => {
  const [subTab, setSubTab] = useState<'FACILITIES' | 'AMBULANCES' | 'TALUKA_COVERAGE' | 'DATA_SOURCES' | 'IMPORT_REVIEW'>('FACILITIES');
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<any>(null);

  // Facilities list & search
  const [facilities, setFacilities] = useState<any[]>([]);
  const [facSearch, setFacSearch] = useState('');
  const [facTypeFilter, setFacTypeFilter] = useState('');
  const [facLinkFilter, setFacLinkFilter] = useState('');

  // Ambulances list & search
  const [ambulances, setAmbulances] = useState<any[]>([]);
  const [ambSearch, setAmbSearch] = useState('');
  const [ambTypeFilter, setAmbTypeFilter] = useState('');

  // Review issues, sources & logs
  const [reviewIssues, setReviewIssues] = useState<any[]>([]);
  const [dataSources, setDataSources] = useState<any[]>([]);
  const [importLogs, setImportLogs] = useState<any[]>([]);
  const [sourceSyncLoading, setSourceSyncLoading] = useState(false);
  const [sourceSyncReport, setSourceSyncReport] = useState<any | null>(null);
  const [retryingLogId, setRetryingLogId] = useState<string | null>(null);

  // Bulk CSV/JSON Upload Preview state
  const [uploadEntityType, setUploadEntityType] = useState<'FACILITY' | 'AMBULANCE' | 'DOCTOR'>('FACILITY');
  const [uploadPreview, setUploadPreview] = useState<any | null>(null);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadOutcome, setUploadOutcome] = useState<string | null>(null);
  const [issueTypeFilter, setIssueTypeFilter] = useState('ALL');

  // Linking modal state
  const [linkingFacility, setLinkingFacility] = useState<any | null>(null);
  const [selectedPartnerId, setSelectedPartnerId] = useState('');
  const [linkingLoading, setLinkingLoading] = useState(false);
  const [linkMessage, setLinkMessage] = useState<string | null>(null);

  // Import states
  const [importLoading, setImportLoading] = useState(false);
  const [importResult, setImportResult] = useState<any | null>(null);

  const loadDirectoryData = async () => {
    setLoading(true);
    try {
      const sumRes = await apiFetch('/directory/admin/summary');
      if (sumRes.success) setSummary(sumRes.summary);

      const facRes = await apiFetch(`/directory/hospitals?search=${encodeURIComponent(facSearch)}&facilityType=${facTypeFilter}&linkedOnly=${facLinkFilter === 'LINKED' ? 'true' : ''}&limit=100`);
      if (facRes.success) setFacilities(facRes.data || []);

      const ambRes = await apiFetch(`/directory/ambulances?search=${encodeURIComponent(ambSearch)}&operatorType=${ambTypeFilter}&limit=50`);
      if (ambRes.success) setAmbulances(ambRes.data || []);

      const issueRes = await apiFetch('/directory/admin/review-issues');
      if (issueRes.success) setReviewIssues(issueRes.data || []);

      const srcRes = await apiFetch('/directory/admin/sources');
      if (srcRes.success) setDataSources(srcRes.data || []);

      const logRes = await apiFetch('/directory/admin/import-logs');
      if (logRes.success) setImportLogs(logRes.data || []);
    } catch (err) {
      console.error('Failed to load directory data:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleTriggerMultiSourceSync = async () => {
    setSourceSyncLoading(true);
    setSourceSyncReport(null);
    try {
      const res = await apiFetch('/directory/admin/sources/sync', { method: 'POST' });
      if (res.success) {
        setSourceSyncReport(res.report);
        loadDirectoryData();
      } else {
        setSourceSyncReport({ error: res.error || 'Sync failed' });
      }
    } catch (err: any) {
      setSourceSyncReport({ error: err?.message || 'Sync request failed' });
    } finally {
      setSourceSyncLoading(false);
    }
  };

  const handleRetryImportLog = async (logId: string) => {
    setRetryingLogId(logId);
    try {
      await apiFetch(`/directory/admin/import-logs/${logId}/retry`, { method: 'POST' });
      loadDirectoryData();
    } catch (err) {
      console.error('Retry failed:', err);
    } finally {
      setRetryingLogId(null);
    }
  };

  const handleFileUploadPreview = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadLoading(true);
    setUploadOutcome(null);
    setUploadPreview(null);
    try {
      const text = await file.text();
      const format = file.name.toLowerCase().endsWith('.json') ? 'json' : 'csv';
      const res = await apiFetch('/directory/admin/import/parse-file', {
        method: 'POST',
        body: JSON.stringify({ format, content: text, entityType: uploadEntityType }),
      });
      if (res.success) {
        setUploadPreview(res.preview);
      } else {
        setUploadOutcome(`Parse error: ${res.error || 'Invalid file'}`);
      }
    } catch (err: any) {
      setUploadOutcome(`Upload error: ${err?.message || 'Could not parse file'}`);
    } finally {
      setUploadLoading(false);
      e.target.value = '';
    }
  };

  const handleExecuteParsedImport = async () => {
    if (!uploadPreview?.validRecords?.length) return;
    setUploadLoading(true);
    try {
      const res = await apiFetch('/directory/admin/import/execute', {
        method: 'POST',
        body: JSON.stringify({
          entityType: uploadEntityType,
          records: uploadPreview.validRecords,
        }),
      });
      if (res.success) {
        const ins = res.outcome?.inserted ?? res.inserted ?? 0;
        const upd = res.outcome?.updated ?? res.updated ?? 0;
        const iss = res.outcome?.issuesRecorded ?? res.issuesRecorded ?? 0;
        setUploadOutcome(`Imported cleanly — Inserted: ${ins}, Updated: ${upd}, Flagged: ${iss}`);
        setUploadPreview(null);
        loadDirectoryData();
      } else {
        setUploadOutcome(`Import failed: ${res.error || 'Unknown error'}`);
      }
    } catch (err: any) {
      setUploadOutcome(`Import failed: ${err?.message || 'Request failed'}`);
    } finally {
      setUploadLoading(false);
    }
  };

  const handleExportDownload = async (format: 'csv' | 'json') => {
    try {
      const data = await apiFetch(`/directory/admin/export?format=${format}`);
      const content = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
      const blob = new Blob([content], { type: format === 'csv' ? 'text/csv' : 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nagpur_district_directory.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Export failed:', err);
    }
  };

  useEffect(() => {
    loadDirectoryData();
  }, [facTypeFilter, facLinkFilter, ambTypeFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadDirectoryData();
  };

  const handleExecuteLink = async () => {
    if (!linkingFacility || !selectedPartnerId) return;
    setLinkingLoading(true);
    setLinkMessage(null);
    try {
      const res = await apiFetch(`/directory/admin/facilities/${linkingFacility.id}/link-hospital`, {
        method: 'POST',
        body: JSON.stringify({ hospitalId: selectedPartnerId }),
      });
      if (res.success) {
        setLinkMessage(`Successfully linked to ${res.data?.name || 'hospital'}`);
        setTimeout(() => {
          setLinkingFacility(null);
          setLinkMessage(null);
          loadDirectoryData();
        }, 1200);
      }
    } catch (err: any) {
      setLinkMessage(`Error: ${err?.message || 'Failed to link hospital'}`);
    } finally {
      setLinkingLoading(false);
    }
  };

  const handleResolveIssue = async (issueId: string) => {
    try {
      const res = await apiFetch(`/directory/admin/review-issues/${issueId}/resolve`, {
        method: 'PUT',
        body: JSON.stringify({ resolutionNotes: 'Audited and approved by Super-Admin' }),
      });
      if (res.success) {
        setReviewIssues((prev) => prev.filter((i) => i.id !== issueId));
      }
    } catch (err) {
      console.error('Failed to resolve issue:', err);
    }
  };

  const handleIgnoreIssue = async (issueId: string) => {
    try {
      const res = await apiFetch(`/directory/admin/review-issues/${issueId}/ignore`, {
        method: 'PUT',
        body: JSON.stringify({ ignoreReason: 'Dismissed by Super-Admin after review' }),
      });
      if (res.success) {
        setReviewIssues((prev) => prev.filter((i) => i.id !== issueId));
      }
    } catch (err) {
      console.error('Failed to ignore issue:', err);
    }
  };

  const handleSyncPreBundledData = async () => {
    setImportLoading(true);
    setImportResult(null);
    try {
      // Fetch pre-bundled Nagpur JSON datasets
      const hospReq = await fetch('/data/imports/nagpur/nagpur_hospitals_directory.json');
      const hospData = await hospReq.json();
      const res = await apiFetch('/directory/admin/import/execute', {
        method: 'POST',
        body: JSON.stringify({ entityType: 'FACILITY', records: hospData }),
      });
      setImportResult(res.outcome || res);
      loadDirectoryData();
    } catch (err: any) {
      setImportResult({ error: err?.message || 'Failed to sync pre-bundled dataset' });
    } finally {
      setImportLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xl">📍</span>
            <h2 className="text-lg font-bold text-slate-100">Nagpur Healthcare & Ambulance Directory</h2>
            <span className="bg-emerald-500/10 text-emerald-400 text-xs px-2.5 py-0.5 rounded-full font-semibold border border-emerald-500/20">
              Pilot Zone: Nagpur District
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1 max-w-2xl">
            Central repository of publicly listed hospitals, public health centres, and ambulance operators across Nagpur City & District.
            Public directory facilities are isolated from LifeLink dispatch until explicitly linked.
          </p>
        </div>

        <button
          onClick={loadDirectoryData}
          disabled={loading}
          className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-3 py-2 rounded-lg border border-slate-700 transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-emerald-400' : ''}`} />
          Refresh Directory
        </button>
      </div>

      {/* Critical Integrity & Separation Notice */}
      <div className="bg-slate-900/90 border border-teal-500/30 rounded-xl p-4 shadow-sm">
        <div className="flex items-center gap-2 mb-2">
          <ShieldAlert className="w-4 h-4 text-teal-400" />
          <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
            Operational Safety &amp; Conceptual Separation Protocols
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-2xs text-slate-400">
          <div className="bg-slate-800/60 p-2.5 rounded-lg border border-slate-700/50">
            <span className="font-bold text-blue-400 block mb-0.5">1. Hospital Directory ≠ Live ER Beds</span>
            Directory facilities are catalog listings. Real-time ICU/Oxygen bed capacity and emergency admissions are exposed ONLY when linked to an active, authenticated LifeLink Partner Hospital.
          </div>
          <div className="bg-slate-800/60 p-2.5 rounded-lg border border-slate-700/50">
            <span className="font-bold text-rose-400 block mb-0.5">2. Doctor Registry ≠ Live Appointment Slots</span>
            Doctor listings from Maharashtra Medical Council (MMC) provide verified credentials. Direct patient booking is disabled until the partner hospital publishes official live OPD schedules.
          </div>
          <div className="bg-slate-800/60 p-2.5 rounded-lg border border-slate-700/50">
            <span className="font-bold text-indigo-400 block mb-0.5">3. Ambulance Listing ≠ Live GPS Telemetry</span>
            Registered ambulance operators represent dispatch contacts. Live real-time GPS tracking and emergency SOS dispatch are offered exclusively to GPS-connected, verified drivers on duty.
          </div>
        </div>
      </div>

      {/* Metrics Row — Nagpur District Data Coverage Control Centre */}
      {summary && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
              <div className="text-slate-400 text-xs font-medium flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-blue-400" /> Total Facilities
              </div>
              <div className="text-xl font-black text-slate-100 mt-1">{summary.totalFacilities ?? 0}</div>
              <div className="text-3xs text-slate-500 mt-0.5">
                Govt: {summary.governmentHospitalsCount ?? 0} • Pvt: {summary.privateHospitalsCount ?? 0}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
              <div className="text-slate-400 text-xs font-medium flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-teal-400" /> Rural PHCs &amp; CHCs
              </div>
              <div className="text-xl font-black text-teal-400 mt-1">
                {(summary.phcCount ?? 0) + (summary.chcCount ?? 0)}
              </div>
              <div className="text-3xs text-slate-500 mt-0.5">
                PHCs: {summary.phcCount ?? 0} • CHCs: {summary.chcCount ?? 0}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
              <div className="text-slate-400 text-xs font-medium flex items-center gap-1.5">
                <Stethoscope className="w-3.5 h-3.5 text-rose-400" /> Doctors &amp; MOs
              </div>
              <div className="text-xl font-black text-rose-400 mt-1">{summary.totalDoctors ?? 0}</div>
              <div className="text-3xs text-slate-500 mt-0.5">
                Clinics/NH: {(summary.clinicsCount ?? 0) + (summary.nursingHomesCount ?? 0)} • Labs: {summary.diagnosticCentresCount ?? 0}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
              <div className="text-slate-400 text-xs font-medium flex items-center gap-1.5">
                <Ambulance className="w-3.5 h-3.5 text-indigo-400" /> Ambulances
              </div>
              <div className="text-xl font-black text-indigo-400 mt-1">{summary.totalAmbulanceProviders ?? summary.totalAmbulanceServices ?? 0}</div>
              <div className="text-3xs text-slate-500 mt-0.5">
                Registered Vehicles: {summary.registeredAmbulanceVehicles ?? 0}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
              <div className="text-slate-400 text-xs font-medium flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Verified vs Pending
              </div>
              <div className="text-xl font-black text-emerald-400 mt-1">
                {summary.verifiedRecords ?? summary.verifiedFacilities ?? 0} / {summary.pendingVerificationRecords ?? 0}
              </div>
              <div className="text-3xs text-slate-500 mt-0.5">
                Linked Partners: {summary.linkedFacilities ?? 0}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
              <div className="text-slate-400 text-xs font-medium flex items-center gap-1.5">
                <MapIcon className="w-3.5 h-3.5 text-amber-400" /> 14-Taluka Coverage
              </div>
              <div className="text-xl font-black text-amber-400 mt-1">
                {summary.talukasCoveredCount ?? 0} / {summary.totalTalukasCount ?? 14}
              </div>
              <div className="text-3xs text-slate-500 mt-0.5">
                No GPS: {summary.missingCoordinates ?? 0} • No Phone: {summary.missingContactInfo ?? 0} • Dup: {summary.duplicateCandidates ?? 0}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sub Navigation Tabs */}
      <div className="flex flex-wrap border-b border-slate-800 gap-2">
        <button
          onClick={() => setSubTab('FACILITIES')}
          className={`px-4 py-2 text-xs font-semibold rounded-t-lg transition flex items-center gap-2 ${subTab === 'FACILITIES'
              ? 'bg-slate-800 text-emerald-400 border-t-2 border-emerald-400'
              : 'text-slate-400 hover:text-slate-200'
            }`}
        >
          <Building2 className="w-4 h-4" />
          Hospitals &amp; Health Facilities ({facilities.length})
        </button>

        <button
          onClick={() => setSubTab('AMBULANCES')}
          className={`px-4 py-2 text-xs font-semibold rounded-t-lg transition flex items-center gap-2 ${subTab === 'AMBULANCES'
              ? 'bg-slate-800 text-indigo-400 border-t-2 border-indigo-400'
              : 'text-slate-400 hover:text-slate-200'
            }`}
        >
          <Ambulance className="w-4 h-4" />
          Ambulance Services ({ambulances.length})
        </button>

        <button
          onClick={() => setSubTab('TALUKA_COVERAGE')}
          className={`px-4 py-2 text-xs font-semibold rounded-t-lg transition flex items-center gap-2 ${subTab === 'TALUKA_COVERAGE'
              ? 'bg-slate-800 text-teal-400 border-t-2 border-teal-400'
              : 'text-slate-400 hover:text-slate-200'
            }`}
        >
          <MapIcon className="w-4 h-4" />
          14-Taluka Matrix ({summary?.talukasCoveredCount ?? 0}/14)
        </button>

        <button
          onClick={() => setSubTab('DATA_SOURCES')}
          className={`px-4 py-2 text-xs font-semibold rounded-t-lg transition flex items-center gap-2 ${subTab === 'DATA_SOURCES'
              ? 'bg-slate-800 text-sky-400 border-t-2 border-sky-400'
              : 'text-slate-400 hover:text-slate-200'
            }`}
        >
          <Database className="w-4 h-4" />
          Sources &amp; Import Logs ({dataSources.length})
        </button>

        <button
          onClick={() => setSubTab('IMPORT_REVIEW')}
          className={`px-4 py-2 text-xs font-semibold rounded-t-lg transition flex items-center gap-2 ${subTab === 'IMPORT_REVIEW'
              ? 'bg-slate-800 text-amber-400 border-t-2 border-amber-400'
              : 'text-slate-400 hover:text-slate-200'
            }`}
        >
          <Upload className="w-4 h-4" />
          Import, Export &amp; Review ({reviewIssues.length})
        </button>
      </div>

      {/* SUB-TAB 1: FACILITIES DIRECTORY */}
      {subTab === 'FACILITIES' && (
        <div className="space-y-4">
          <form onSubmit={handleSearchSubmit} className="flex flex-wrap gap-3 bg-slate-900/60 p-3 rounded-xl border border-slate-800">
            <div className="flex-1 min-w-[220px] relative">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-500" />
              <input
                type="text"
                placeholder="Search facility by name, locality, address..."
                value={facSearch}
                onChange={(e) => setFacSearch(e.target.value)}
                className="w-full bg-slate-800/80 border border-slate-700/80 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <select
              value={facTypeFilter}
              onChange={(e) => setFacTypeFilter(e.target.value)}
              className="bg-slate-800/80 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
            >
              <option value="">All Categories</option>
              <option value="MEDICAL_COLLEGE">Medical Colleges</option>
              <option value="GOVERNMENT_HOSPITAL">Government Hospitals</option>
              <option value="MUNICIPAL_HOSPITAL">Municipal Hospitals</option>
              <option value="SUB_DISTRICT_HOSPITAL">Sub-District Hospitals</option>
              <option value="RURAL_HOSPITAL">Rural Hospitals</option>
              <option value="PRIVATE_MULTISPECIALTY">Private Multispecialty</option>
              <option value="PRIVATE_SPECIALTY">Private Specialty</option>
            </select>

            <select
              value={facLinkFilter}
              onChange={(e) => setFacLinkFilter(e.target.value)}
              className="bg-slate-800/80 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
            >
              <option value="">All Link Statuses</option>
              <option value="LINKED">LifeLink Partners Only</option>
              <option value="UNLINKED">Unlinked Public Only</option>
            </select>

            <button
              type="submit"
              className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-4 py-2 rounded-lg transition"
            >
              Filter
            </button>
          </form>

          {/* Facilities Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-800/60 text-slate-400 font-semibold uppercase text-3xs border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4">Facility Name & Type</th>
                    <th className="py-3 px-4">Public Contact</th>
                    <th className="py-3 px-4">Address & Locality</th>
                    <th className="py-3 px-4">Coordinates</th>
                    <th className="py-3 px-4">Verification</th>
                    <th className="py-3 px-4">LifeLink Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-slate-300">
                  {facilities.map((fac) => {
                    const isPartner = fac.linkStatus === 'LINKED_PARTNER';
                    return (
                      <tr key={fac.id} className="hover:bg-slate-800/30 transition">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-100">{fac.name}</div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-3xs bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded font-medium">
                              {fac.facilityType?.replace(/_/g, ' ')}
                            </span>
                            <span className="text-3xs text-slate-500">• {fac.ownership?.replace(/_/g, ' ')}</span>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1 text-slate-200 font-mono">
                            <Phone className="w-3 h-3 text-emerald-400" />
                            {fac.contactNumber}
                          </div>
                          {fac.alternateNumber && (
                            <div className="text-3xs text-slate-500 font-mono mt-0.5">{fac.alternateNumber}</div>
                          )}
                        </td>

                        <td className="py-3 px-4 max-w-xs">
                          <div className="flex items-start gap-1">
                            <MapPin className="w-3 h-3 text-slate-500 mt-0.5 shrink-0" />
                            <span className="truncate">{fac.address}</span>
                          </div>
                          <div className="text-3xs text-slate-400 mt-0.5 ml-4">
                            {fac.locality ? `${fac.locality}, ` : ''}{fac.city} ({fac.district} Dist)
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          {fac.lat && fac.lng ? (
                            <span className="text-3xs font-mono bg-slate-800/80 px-2 py-0.5 rounded text-slate-300">
                              {fac.lat.toFixed(4)}, {fac.lng.toFixed(4)}
                            </span>
                          ) : (
                            <span className="text-3xs text-amber-400 font-semibold">Ungeocoded</span>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          <span
                            className={`inline-block text-3xs font-bold px-2 py-0.5 rounded ${fac.verificationStatus === 'VERIFIED'
                                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                              }`}
                          >
                            {fac.verificationStatus}
                          </span>
                        </td>

                        <td className="py-3 px-4">
                          {isPartner ? (
                            <span className="inline-flex items-center gap-1 text-3xs font-bold bg-teal-500/10 text-teal-400 border border-teal-500/20 px-2 py-0.5 rounded">
                              <CheckCircle2 className="w-3 h-3" /> LifeLink Partner
                            </span>
                          ) : (
                            <span className="inline-block text-3xs text-slate-400 bg-slate-800 px-2 py-0.5 rounded">
                              Public Directory Only
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right">
                          {!isPartner && (
                            <button
                              onClick={() => {
                                setLinkingFacility(fac);
                                setSelectedPartnerId(partnerHospitals[0]?.id || '');
                              }}
                              className="inline-flex items-center gap-1 bg-slate-800 hover:bg-slate-700 text-teal-400 hover:text-teal-300 text-3xs font-semibold px-2 py-1 rounded border border-slate-700 transition"
                            >
                              <LinkIcon className="w-3 h-3" /> Link Partner
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: AMBULANCE SERVICES DIRECTORY */}
      {subTab === 'AMBULANCES' && (
        <div className="space-y-4">
          <form onSubmit={handleSearchSubmit} className="flex flex-wrap gap-3 bg-slate-900/60 p-3 rounded-xl border border-slate-800">
            <div className="flex-1 min-w-[220px] relative">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-500" />
              <input
                type="text"
                placeholder="Search ambulance service by name, operating area..."
                value={ambSearch}
                onChange={(e) => setAmbSearch(e.target.value)}
                className="w-full bg-slate-800/80 border border-slate-700/80 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <select
              value={ambTypeFilter}
              onChange={(e) => setAmbTypeFilter(e.target.value)}
              className="bg-slate-800/80 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
            >
              <option value="">All Operator Types</option>
              <option value="PUBLIC_EMERGENCY_SERVICE">Public Emergency Service (108/102/112)</option>
              <option value="HOSPITAL_OPERATED">Hospital-Operated Fleet</option>
              <option value="PRIVATE_OPERATOR">Private Operator</option>
              <option value="CHARITABLE_TRUST">Charitable Trust</option>
            </select>

            <button
              type="submit"
              className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold px-4 py-2 rounded-lg transition"
            >
              Filter
            </button>
          </form>

          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-800/60 text-slate-400 font-semibold uppercase text-3xs border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4">Service Name</th>
                    <th className="py-3 px-4">Operator Type</th>
                    <th className="py-3 px-4">Public Business Contact</th>
                    <th className="py-3 px-4">Operating Area</th>
                    <th className="py-3 px-4">Fleet Description</th>
                    <th className="py-3 px-4">Verification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-slate-300">
                  {ambulances.map((amb) => (
                    <tr key={amb.id} className="hover:bg-slate-800/30 transition">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                          <Ambulance className="w-3.5 h-3.5 text-indigo-400" />
                          {amb.serviceName}
                        </div>
                        {amb.address && <div className="text-3xs text-slate-500 mt-0.5">{amb.address}</div>}
                      </td>

                      <td className="py-3 px-4">
                        <span className="text-3xs bg-slate-800 px-2 py-0.5 rounded text-slate-300 font-medium">
                          {amb.operatorType?.replace(/_/g, ' ')}
                        </span>
                      </td>

                      <td className="py-3 px-4 font-mono">
                        <div className="flex items-center gap-1 text-emerald-400 font-bold">
                          <Phone className="w-3 h-3" />
                          {amb.contactNumber}
                        </div>
                        {amb.alternateContact && (
                          <div className="text-3xs text-slate-500 mt-0.5">{amb.alternateContact}</div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-slate-300">
                        {amb.operatingArea || 'Nagpur District Wide'}
                      </td>

                      <td className="py-3 px-4 text-3xs text-slate-400 max-w-xs truncate">
                        {amb.fleetDescription || 'Emergency transport'}
                      </td>

                      <td className="py-3 px-4">
                        <span className="text-3xs font-bold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          {amb.verificationStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: 14-TALUKA DISTRICT COVERAGE MATRIX */}
      {subTab === 'TALUKA_COVERAGE' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 p-5 rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <MapIcon className="w-4 h-4 text-teal-400" /> Nagpur District 14-Taluka Data Coverage Matrix
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Formula: {summary?.completenessFormula || 'Average % across present record fields: geocoded coordinates (35%), verified contact phone (35%), verified status (30%).'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleTriggerMultiSourceSync}
                disabled={sourceSyncLoading}
                className="bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold px-4 py-2 rounded-lg flex items-center gap-2 transition disabled:opacity-50"
              >
                <RotateCw className={`w-3.5 h-3.5 ${sourceSyncLoading ? 'animate-spin' : ''}`} />
                {sourceSyncLoading ? 'Running Ingestion...' : 'Run Multi-Source District Sync'}
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                  <tr>
                    <th className="py-2 pr-3">Taluka</th>
                    <th className="py-2 px-2">Scope</th>
                    <th className="py-2 px-2">Total</th>
                    <th className="py-2 px-2">Hospitals</th>
                    <th className="py-2 px-2">PHC / CHC</th>
                    <th className="py-2 px-2">Clinics / Other</th>
                    <th className="py-2 px-2">Ambulances</th>
                    <th className="py-2 px-2">Verified / Pending</th>
                    <th className="py-2 px-2">Missing GPS</th>
                    <th className="py-2 px-2">Missing Phone</th>
                    <th className="py-2 px-2">Duplicates</th>
                    <th className="py-2 pl-2">Completeness</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {(summary?.talukaCoverage || []).map((row: any) => (
                    <tr key={row.taluka} className="hover:bg-slate-800/40">
                      <td className="py-2.5 pr-3 font-semibold text-slate-100">{row.taluka}</td>
                      <td className="py-2.5 px-2">
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-mono">
                          {row.scope}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 font-bold text-slate-100">{row.totalFacilities}</td>
                      <td className="py-2.5 px-2">{row.hospitals}</td>
                      <td className="py-2.5 px-2 text-teal-400 font-semibold">{row.phcsAndChcs}</td>
                      <td className="py-2.5 px-2">{row.clinicsLabsAndOther}</td>
                      <td className="py-2.5 px-2 text-indigo-400 font-semibold">{row.ambulanceProviders}</td>
                      <td className="py-2.5 px-2 font-mono text-[11px]">
                        <span className="text-emerald-400 font-semibold">{row.verifiedCount}</span>
                        <span className="text-slate-500"> / </span>
                        <span className="text-amber-400 font-semibold">{row.unverifiedCount ?? Math.max(0, row.totalFacilities - row.verifiedCount)}</span>
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px]">
                        {(row.missingCoordinatesCount ?? Math.max(0, row.totalFacilities - row.geocodedCount)) > 0 ? (
                          <span className="text-amber-400 font-semibold">{row.missingCoordinatesCount ?? Math.max(0, row.totalFacilities - row.geocodedCount)}</span>
                        ) : (
                          <span className="text-emerald-500 font-semibold">0</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px]">
                        {(row.missingPhoneCount ?? Math.max(0, row.totalFacilities - row.withPhoneCount)) > 0 ? (
                          <span className="text-rose-400 font-semibold">{row.missingPhoneCount ?? Math.max(0, row.totalFacilities - row.withPhoneCount)}</span>
                        ) : (
                          <span className="text-emerald-500 font-semibold">0</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px]">
                        {(row.duplicateCount || 0) > 0 ? (
                          <span className="text-amber-400 font-semibold">{row.duplicateCount}</span>
                        ) : (
                          <span className="text-slate-500">0</span>
                        )}
                      </td>
                      <td className="py-2.5 pl-2">
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] ${row.completenessPct >= 75
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : row.completenessPct >= 40
                                ? 'bg-amber-500/15 text-amber-400'
                                : 'bg-rose-500/15 text-rose-400'
                            }`}
                        >
                          {row.completenessPct}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: SOURCES & IMPORT LOGS */}
      {subTab === 'DATA_SOURCES' && (
        <div className="space-y-5">
          <div className="bg-slate-900 border border-slate-800 p-5 rounded-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <Database className="w-4 h-4 text-sky-400" /> Registered Authoritative Sources ({dataSources.length})
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Tracked provenance, license metadata, last retrieval timestamps, and automated sync controls.
                </p>
              </div>
              <button
                type="button"
                onClick={handleTriggerMultiSourceSync}
                disabled={sourceSyncLoading}
                className="bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold px-4 py-2 rounded-lg flex items-center gap-2 transition disabled:opacity-50"
              >
                <RotateCw className={`w-3.5 h-3.5 ${sourceSyncLoading ? 'animate-spin' : ''}`} />
                {sourceSyncLoading ? 'Syncing Sources...' : 'Sync All District Sources'}
              </button>
            </div>

            {sourceSyncReport && (
              <div className="bg-slate-800/80 border border-slate-700 p-3 rounded-lg text-xs text-slate-200">
                {sourceSyncReport.error
                  ? `Sync Error: ${sourceSyncReport.error}`
                  : `Sync complete — Talukas covered: ${sourceSyncReport.analytics?.talukasCoveredCount ?? '?'} / 14, Facilities: ${sourceSyncReport.analytics?.totalFacilities ?? '?'}, Doctors: ${sourceSyncReport.analytics?.totalDoctors ?? '?'}`}
              </div>
            )}

            <div className="space-y-2">
              {dataSources.map((src: any) => (
                <div
                  key={src.id}
                  className="bg-slate-800/50 border border-slate-700/60 p-3.5 rounded-lg flex flex-col md:flex-row justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-100">{src.sourceName}</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-700 text-[10px] font-mono text-slate-300">
                        {src.sourceType}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${src.ingestionStatus === 'COMPLETED'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : src.ingestionStatus === 'PARTIAL'
                              ? 'bg-amber-500/20 text-amber-400'
                              : 'bg-rose-500/20 text-rose-400'
                          }`}
                      >
                        {src.ingestionStatus}
                      </span>
                    </div>
                    <div className="text-3xs text-slate-400 mt-1">
                      URL: {src.sourceUrl} • License: {src.license} • Retrieved: {src.retrievalDate ? new Date(src.retrievalDate).toLocaleString('en-IN') : 'Never'}
                    </div>
                    {src.lastError && <div className="text-3xs text-amber-400 mt-0.5">Note: {src.lastError}</div>}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 p-5 rounded-xl space-y-3">
            <h3 className="text-sm font-bold text-slate-100">Import Run History ({importLogs.length})</h3>
            <div className="space-y-2">
              {importLogs.map((log: any) => (
                <div
                  key={log.id}
                  className="bg-slate-800/50 border border-slate-700/60 p-3 rounded-lg flex flex-col md:flex-row justify-between items-start md:items-center gap-2"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-200">{log.sourceName || log.sourceId}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-700 text-slate-300">
                        {log.entityType}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${log.status === 'COMPLETED'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : log.status === 'PARTIAL'
                              ? 'bg-amber-500/20 text-amber-400'
                              : 'bg-rose-500/20 text-rose-400'
                          }`}
                      >
                        {log.status}
                      </span>
                    </div>
                    <div className="text-3xs text-slate-400 mt-1">
                      Inserted: {log.importedCount} • Updated: {log.updatedCount} • Duplicates Flagged: {log.duplicateCount} • Rejected: {log.rejectedCount}
                      {log.errorDetails ? ` • ${log.errorDetails}` : ''}
                    </div>
                  </div>
                  {(log.status === 'FAILED' || log.status === 'PARTIAL') && (
                    <button
                      type="button"
                      disabled={retryingLogId === log.id}
                      onClick={() => handleRetryImportLog(log.id)}
                      className="bg-sky-600 hover:bg-sky-500 text-white text-3xs font-semibold px-3 py-1.5 rounded transition shrink-0 disabled:opacity-50"
                    >
                      {retryingLogId === log.id ? 'Retrying...' : 'Retry Failed Source'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 5: IMPORT & REVIEW QUEUE */}
      {subTab === 'IMPORT_REVIEW' && (
        <div className="space-y-6">
          {/* Bulk CSV / JSON Upload & Verified Export */}
          <div className="bg-slate-900 border border-slate-800 p-5 rounded-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <Upload className="w-4 h-4 text-teal-400" /> Bulk CSV / JSON Dataset Upload &amp; Verified Export
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Upload CSV or JSON facility/ambulance rows for deduplication &amp; Nagpur bounding-box validation preview before commit, or export current catalog records.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExportDownload('csv')}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => handleExportDownload('json')}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> Export JSON
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={uploadEntityType}
                onChange={(e) => setUploadEntityType(e.target.value as 'FACILITY' | 'AMBULANCE' | 'DOCTOR')}
                className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200"
              >
                <option value="FACILITY">Healthcare Facilities</option>
                <option value="AMBULANCE">Ambulance Providers</option>
                <option value="DOCTOR">Doctors &amp; Specialists</option>
              </select>
              <label className="bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer transition">
                {uploadLoading ? 'Parsing...' : 'Select .csv or .json File'}
                <input
                  type="file"
                  accept=".csv,.json,text/csv,application/json"
                  onChange={handleFileUploadPreview}
                  className="hidden"
                />
              </label>
            </div>

            {uploadPreview && (
              <div className="bg-slate-800/80 border border-slate-700 p-4 rounded-lg space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-slate-100">
                    Validation Preview — Total: {uploadPreview.total} • Valid: {uploadPreview.validCount} • Duplicates: {uploadPreview.duplicateCount} • Errors: {uploadPreview.errorCount}
                  </div>
                  {uploadPreview.detectedSchema && (
                    <span className="px-2 py-0.5 rounded bg-teal-500/20 text-teal-300 font-mono text-[10px]">
                      Detected Schema: {uploadPreview.detectedSchema}
                    </span>
                  )}
                </div>
                {uploadPreview.validRecords?.length > 0 && (
                  <button
                    type="button"
                    disabled={uploadLoading}
                    onClick={handleExecuteParsedImport}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-4 py-2 rounded-lg transition disabled:opacity-50"
                  >
                    Commit {uploadPreview.validRecords.length} Validated Record(s)
                  </button>
                )}
              </div>
            )}

            {uploadOutcome && (
              <div className="bg-slate-800/80 border border-slate-700 p-3 rounded-lg text-xs text-emerald-300">
                {uploadOutcome}
              </div>
            )}
          </div>

          {/* Pre-Bundled Dataset Ingestion */}
          <div className="bg-slate-900 border border-slate-800 p-5 rounded-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-400" /> Pre-Bundled Nagpur Datasets Sync
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Sync authoritative public listings from <code>data/imports/nagpur/nagpur_hospitals_directory.json</code>.
                  Applies Indian phone normalization, coordinate boundary checking, and anti-duplicate prevention.
                </p>
              </div>

              <button
                onClick={handleSyncPreBundledData}
                disabled={importLoading}
                className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-4 py-2 rounded-lg flex items-center gap-2 transition disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                {importLoading ? 'Syncing...' : 'Sync Nagpur Facilities'}
              </button>
            </div>

            {importResult && (
              <div className="bg-slate-800/80 p-3 rounded-lg border border-slate-700 text-xs">
                <span className="font-bold text-emerald-400">Sync Outcome: </span>
                <span className="text-slate-200">
                  {importResult.error
                    ? `Error: ${importResult.error}`
                    : `Inserted: ${importResult.inserted || 0}, Updated: ${importResult.updated || 0}, Issues Generated: ${importResult.issuesRecorded || 0}`}
                </span>
              </div>
            )}
          </div>

          {/* Open Review Issues List */}
          <div className="bg-slate-900 border border-slate-800 p-5 rounded-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-400" /> Flagged Records &amp; Quality Review Queue ({reviewIssues.length})
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  The following facilities, ambulance providers, or doctors were flagged by boundary validation, phone syntax check, or duplicate collision detection.
                </p>
              </div>

              {/* Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5 text-3xs">
                {['ALL', 'MISSING_COORDINATES', 'POTENTIAL_DUPLICATE', 'INVALID_PHONE'].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setIssueTypeFilter(f)}
                    className={`px-2.5 py-1 rounded-full font-medium transition ${issueTypeFilter === f
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        : 'bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-700/60'
                      }`}
                  >
                    {f.replace(/_/g, ' ')}
                  </button>
                ))}
              </div>
            </div>

            {(() => {
              const filteredIssues = reviewIssues.filter(
                (i) => issueTypeFilter === 'ALL' || i.issueType === issueTypeFilter
              );

              if (filteredIssues.length === 0) {
                return (
                  <div className="text-center py-6 text-xs text-slate-500">
                    ✓ No review issues matching this filter. Directory records conform to quality benchmarks.
                  </div>
                );
              }

              return (
                <div className="space-y-2">
                  {filteredIssues.map((issue) => (
                    <div
                      key={issue.id}
                      className="bg-slate-800/50 border border-slate-700/60 p-3.5 rounded-lg flex flex-col md:flex-row justify-between items-start md:items-center gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`text-3xs font-bold px-1.5 py-0.5 rounded ${issue.severity === 'HIGH'
                                ? 'bg-rose-500/20 text-rose-400'
                                : 'bg-amber-500/20 text-amber-400'
                              }`}
                          >
                            {issue.issueType}
                          </span>
                          <span className="text-3xs font-mono text-slate-400">[{issue.entityType || 'FACILITY'}]</span>
                          <span className="text-xs font-semibold text-slate-200">{issue.description}</span>
                        </div>
                        <div className="text-3xs text-slate-500 mt-1">
                          Reported by: {issue.reportedBy || 'System Validator'} • Created: {new Date(issue.createdAt).toLocaleString('en-IN')}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleIgnoreIssue(issue.id)}
                          className="bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-300 text-3xs font-semibold px-2.5 py-1.5 rounded transition border border-slate-700"
                        >
                          Dismiss / Ignore
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResolveIssue(issue.id)}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white text-3xs font-semibold px-3 py-1.5 rounded transition"
                        >
                          Resolve &amp; Approve
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Modal: Link Directory Facility to LifeLink Partner Hospital */}
      {linkingFacility && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
              <LinkIcon className="w-4 h-4 text-teal-400" /> Link Public Facility to LifeLink Partner
            </h3>

            <p className="text-xs text-slate-400">
              Linking <b>{linkingFacility.name}</b> attaches real-time bed capacity and live ambulance telemetry to this public directory record.
            </p>

            <div className="space-y-1.5">
              <label className="text-xs text-slate-300 font-medium">Select Approved LifeLink Hospital:</label>
              <select
                value={selectedPartnerId}
                onChange={(e) => setSelectedPartnerId(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2 text-xs text-slate-200 focus:outline-none focus:border-teal-500"
              >
                {partnerHospitals.map((h: any) => (
                  <option key={h.id} value={h.id}>
                    {h.name} (Beds: {h.availableBeds}/{h.totalBeds})
                  </option>
                ))}
              </select>
            </div>

            {linkMessage && (
              <div
                className={`p-2.5 rounded-lg text-xs font-medium ${linkMessage.startsWith('Error') ? 'bg-rose-500/10 text-rose-400' : 'bg-emerald-500/10 text-emerald-400'
                  }`}
              >
                {linkMessage}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLinkingFacility(null)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs px-3 py-1.5 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteLink}
                disabled={linkingLoading || !selectedPartnerId}
                className="bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold px-4 py-1.5 rounded-lg transition disabled:opacity-50"
              >
                {linkingLoading ? 'Linking...' : 'Confirm Link'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
