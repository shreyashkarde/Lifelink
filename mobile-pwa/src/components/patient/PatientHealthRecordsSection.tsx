import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Building2,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Droplets,
  FileText,
  HeartPulse,
  Info,
  Phone,
  RefreshCw,
  Scale,
  ShieldAlert,
  Stethoscope,
  TrendingUp,
} from 'lucide-react';
import { HeartbeatLoader } from '../ui/HeartbeatLoader';
import { formatClockWithPreference, type TimeFormatPreference } from '../../utils/settingsI18n';

export interface HealthMetricRecord {
  id: string;
  patientId: string;
  metricType: 'pulse' | 'bp_systolic' | 'bp_diastolic' | 'blood_glucose' | 'weight' | string;
  value: number;
  unit?: string | null;
  recordedAt: string;
}

export interface HospitalQueueOption {
  id: string;
  name: string;
  address?: string | null;
  city?: string | null;
  contactNumber?: string | null;
  isDemo?: boolean;
}

export interface QueueEntryItem {
  id: string;
  hospitalId: string;
  patientId: string;
  specialty: string;
  queuePosition: number;
  status: string;
  priority: 'STANDARD' | 'HIGH' | 'EMERGENCY' | string;
  joinedAt: string;
  queueToken?: string;
  disclaimer?: string;
  hospital?: HospitalQueueOption | null;
}

export interface AppointmentSummaryItem {
  id: string;
  status: string;
  tokenString?: string | null;
  doctor?: { name: string; specialization?: string | null } | null;
  hospital?: { name: string } | null;
  slot?: { date?: string; startTime?: string } | null;
}

export interface ReportAnalysisResponse {
  summary: string;
  priority: string;
  keyFindings: Array<{
    name: string;
    value: string;
    unit: string;
    status: string;
  }>;
  recommendation: string;
  disclaimer?: string;
}

export interface PatientHealthRecordsSectionProps {
  user: any;
  activeTrip: any;
  apiFetch: (url: string, options?: any) => Promise<any>;
  timeFormat: TimeFormatPreference;
  preferredHospital?: string;
  onNavigateTab: (tab: any) => void;
}

type MetricViewKey = 'blood_pressure' | 'pulse' | 'blood_glucose' | 'weight';
type TimeframeKey = '7D' | '30D' | '90D' | 'ALL';

const METRIC_META: Record<
  MetricViewKey,
  { label: string; shortLabel: string; unit: string; normalRangeLabel: string }
> = {
  blood_pressure: {
    label: 'Blood Pressure',
    shortLabel: 'BP',
    unit: 'mmHg',
    normalRangeLabel: 'Reference: ~90–130 / 60–85 mmHg',
  },
  pulse: {
    label: 'Heart Rate',
    shortLabel: 'Pulse',
    unit: 'bpm',
    normalRangeLabel: 'Reference: 60–100 bpm resting',
  },
  blood_glucose: {
    label: 'Blood Glucose',
    shortLabel: 'Glucose',
    unit: 'mg/dL',
    normalRangeLabel: 'Reference: 70–140 mg/dL',
  },
  weight: {
    label: 'Body Weight',
    shortLabel: 'Weight',
    unit: 'kg',
    normalRangeLabel: 'Tracked in kilograms (kg)',
  },
};

function getMetricDisplayName(metricType: string): string {
  switch (metricType) {
    case 'bp_systolic':
      return 'Systolic BP';
    case 'bp_diastolic':
      return 'Diastolic BP';
    case 'pulse':
      return 'Heart Rate (Pulse)';
    case 'blood_glucose':
      return 'Blood Glucose';
    case 'weight':
      return 'Body Weight';
    default:
      return metricType;
  }
}

function getMetricUnit(metric: HealthMetricRecord): string {
  if (metric.unit) return metric.unit;
  switch (metric.metricType) {
    case 'bp_systolic':
    case 'bp_diastolic':
      return 'mmHg';
    case 'pulse':
      return 'bpm';
    case 'blood_glucose':
      return 'mg/dL';
    case 'weight':
      return 'kg';
    default:
      return '';
  }
}

function getMetricStatus(metricType: string, value: number): 'Normal' | 'Elevated' | 'Low' | null {
  switch (metricType) {
    case 'pulse':
      return value > 100 ? 'Elevated' : value < 60 ? 'Low' : 'Normal';
    case 'bp_systolic':
      return value > 130 ? 'Elevated' : value < 90 ? 'Low' : 'Normal';
    case 'bp_diastolic':
      return value > 85 ? 'Elevated' : value < 60 ? 'Low' : 'Normal';
    case 'blood_glucose':
      return value > 140 ? 'Elevated' : value < 70 ? 'Low' : 'Normal';
    default:
      return null;
  }
}

function formatShortDate(dateInput: string): string {
  try {
    return new Date(dateInput).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
    });
  } catch {
    return '';
  }
}

function formatFullTimestamp(dateInput: string, timeFormat: TimeFormatPreference): string {
  try {
    const d = new Date(dateInput);
    const datePart = d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    return `${datePart} · ${formatClockWithPreference(d, timeFormat)}`;
  } catch {
    return dateInput;
  }
}

const SPECIALTY_OPTIONS = [
  { value: 'Cardiology', label: 'Cardiology Department' },
  { value: 'Neurology', label: 'Neurology Department' },
  { value: 'Orthopedics', label: 'Orthopedics Department' },
  { value: 'General Medicine', label: 'General Medicine Clinic' },
];

const PRIORITY_OPTIONS = [
  { value: 'STANDARD', label: 'Standard Walk-in Assessment' },
  { value: 'HIGH', label: 'Urgent Clinical Priority' },
  { value: 'EMERGENCY', label: 'Emergency Critical Triage' },
];

export const PatientHealthRecordsSection: React.FC<PatientHealthRecordsSectionProps> = ({
  user,
  activeTrip,
  apiFetch,
  timeFormat,
  preferredHospital,
  onNavigateTab,
}) => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');

  // Database-backed state
  const [healthMetrics, setHealthMetrics] = useState<HealthMetricRecord[]>([]);
  const [hospitalsList, setHospitalsList] = useState<HospitalQueueOption[]>([]);
  const [queueEntriesList, setQueueEntriesList] = useState<QueueEntryItem[]>([]);
  const [appointmentsList, setAppointmentsList] = useState<AppointmentSummaryItem[]>([]);
  const [predictedWaitTime, setPredictedWaitTime] = useState<string | null>(null);
  const [sessionQueueTokens, setSessionQueueTokens] = useState<Record<string, string>>({});

  // Clinical Analytics view state
  const [metricView, setMetricView] = useState<MetricViewKey>('blood_pressure');
  const [timeframe, setTimeframe] = useState<TimeframeKey>('30D');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [showAllObservations, setShowAllObservations] = useState(false);

  // Report Analyzer state
  const reportTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [reportText, setReportText] = useState('');
  const [analyzingReport, setAnalyzingReport] = useState(false);
  const [analyzeError, setAnalyzeError] = useState('');
  const [analyzeSuccess, setAnalyzeSuccess] = useState('');
  const [analysisResult, setAnalysisResult] = useState<ReportAnalysisResponse | null>(null);

  // Specialist Queue form & feedback state
  const [selectedHospitalId, setSelectedHospitalId] = useState('');
  const [specialtySelection, setSpecialtySelection] = useState('Cardiology');
  const [prioritySelection, setPrioritySelection] = useState('STANDARD');
  const [joiningQueue, setJoiningQueue] = useState(false);
  const [queueError, setQueueError] = useState('');
  const [queueSuccess, setQueueSuccess] = useState<{
    token?: string;
    position: number;
    hospitalName: string;
    specialty: string;
    priority: string;
    disclaimer?: string;
  } | null>(null);

  const loadAllData = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setLoadError('');

      try {
        const [metricsRes, hospitalsRes, queuesRes, appointmentsRes] = await Promise.all([
          apiFetch('/health-metrics'),
          apiFetch('/hospitals'),
          apiFetch('/queue'),
          apiFetch('/appointments/my').catch(() => []),
        ]);

        const safeMetrics: HealthMetricRecord[] = Array.isArray(metricsRes) ? metricsRes : [];
        const safeHospitals: HospitalQueueOption[] = Array.isArray(hospitalsRes)
          ? hospitalsRes
          : Array.isArray(hospitalsRes?.data)
          ? hospitalsRes.data
          : [];
        const safeQueues: QueueEntryItem[] = Array.isArray(queuesRes) ? queuesRes : [];
        const safeAppointments: AppointmentSummaryItem[] = Array.isArray(appointmentsRes)
          ? appointmentsRes
          : [];

        setHealthMetrics(safeMetrics);
        setHospitalsList(safeHospitals);
        setQueueEntriesList(safeQueues);
        setAppointmentsList(safeAppointments);

        setSelectedHospitalId((prev) => {
          if (prev && safeHospitals.some((h) => h.id === prev)) return prev;
          if (preferredHospital) {
            const matched = safeHospitals.find(
              (h) => h.name.toLowerCase() === preferredHospital.toLowerCase()
            );
            if (matched) return matched.id;
          }
          return safeHospitals[0]?.id || '';
        });

        const activeQueue = safeQueues.find((q) => q.status === 'WAITING');
        if (activeQueue) {
          try {
            const waitPrediction = await apiFetch('/queue/predict-wait', {
              method: 'POST',
              body: JSON.stringify({
                queuePosition: activeQueue.queuePosition,
                emergencyCount: activeTrip ? 1 : 0,
              }),
            });
            setPredictedWaitTime(waitPrediction?.analysis || null);
          } catch {
            setPredictedWaitTime(null);
          }
        } else {
          setPredictedWaitTime(null);
        }
      } catch (err: any) {
        setLoadError(err?.message || 'Unable to load health records and specialist queue data.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiFetch, activeTrip, preferredHospital]
  );

  useEffect(() => {
    loadAllData(false);
  }, [loadAllData]);

  // Reset hover state cleanly when chart inputs change
  useEffect(() => {
    setHoveredIdx(null);
    setShowAllObservations(false);
  }, [metricView, timeframe]);

  // Group batch report submissions by 10-second timestamp proximity (purely derived from real DB rows)
  const reportSubmissionCount = useMemo(() => {
    if (healthMetrics.length === 0) return 0;
    const sorted = [...healthMetrics].sort(
      (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime()
    );
    let groups = 0;
    let lastTs = -Infinity;
    for (const item of sorted) {
      const ts = new Date(item.recordedAt).getTime();
      if (ts - lastTs > 10_000) {
        groups += 1;
        lastTs = ts;
      }
    }
    return groups;
  }, [healthMetrics]);

  const latestObservation = useMemo(() => {
    if (healthMetrics.length === 0) return null;
    const sortedDesc = [...healthMetrics].sort(
      (a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime()
    );
    return sortedDesc[0];
  }, [healthMetrics]);

  const upcomingAppointments = useMemo(() => {
    const activeStatuses = new Set([
      'BOOKED',
      'CONFIRMED',
      'CHECKED_IN',
      'IN_CONSULTATION',
      'RESCHEDULED',
    ]);
    return appointmentsList.filter((a) => activeStatuses.has(a.status));
  }, [appointmentsList]);

  // Count entries per metric view for clean tab badges
  const metricCounts = useMemo(() => {
    let bp = 0;
    let pulse = 0;
    let glucose = 0;
    let weight = 0;
    for (const m of healthMetrics) {
      if (m.metricType === 'bp_systolic') bp += 1;
      else if (m.metricType === 'pulse') pulse += 1;
      else if (m.metricType === 'blood_glucose') glucose += 1;
      else if (m.metricType === 'weight') weight += 1;
    }
    if (bp === 0) {
      bp = healthMetrics.filter((m) => m.metricType === 'bp_diastolic').length;
    }
    return {
      blood_pressure: bp,
      pulse,
      blood_glucose: glucose,
      weight,
    };
  }, [healthMetrics]);

  // Filter metrics by selected timeframe & active chart metric
  const cutoffMs = useMemo(() => {
    const now = Date.now();
    if (timeframe === '7D') return now - 7 * 24 * 60 * 60 * 1000;
    if (timeframe === '30D') return now - 30 * 24 * 60 * 60 * 1000;
    if (timeframe === '90D') return now - 90 * 24 * 60 * 60 * 1000;
    return 0;
  }, [timeframe]);

  const chartData = useMemo(() => {
    const inRange = healthMetrics
      .filter((m) => new Date(m.recordedAt).getTime() >= cutoffMs)
      .sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime());

    if (metricView === 'blood_pressure') {
      const sysList = inRange.filter((m) => m.metricType === 'bp_systolic');
      const diaList = inRange.filter((m) => m.metricType === 'bp_diastolic');

      // Pair each systolic reading with its matching diastolic reading (nearest within 10 seconds)
      const combined = sysList.map((sys) => {
        const sysTs = new Date(sys.recordedAt).getTime();
        const matchingDia = diaList.find(
          (d) => Math.abs(new Date(d.recordedAt).getTime() - sysTs) <= 10_000
        );
        return {
          id: sys.id,
          recordedAt: sys.recordedAt,
          primaryValue: sys.value,
          secondaryValue: matchingDia ? matchingDia.value : null,
          unit: 'mmHg',
        };
      });
      return {
        isDual: true,
        points: combined,
        rawRecords: inRange.filter(
          (m) => m.metricType === 'bp_systolic' || m.metricType === 'bp_diastolic'
        ),
      };
    }

    const filtered = inRange.filter((m) => m.metricType === metricView);
    return {
      isDual: false,
      points: filtered.map((m) => ({
        id: m.id,
        recordedAt: m.recordedAt,
        primaryValue: m.value,
        secondaryValue: null as number | null,
        unit: getMetricUnit(m),
      })),
      rawRecords: filtered,
    };
  }, [healthMetrics, metricView, cutoffMs]);

  const handleFocusReportInput = () => {
    reportTextareaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => reportTextareaRef.current?.focus(), 250);
  };

  const handleAnalyzeReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnalyzeError('');
    setAnalyzeSuccess('');

    const trimmed = reportText.trim();
    if (trimmed.length < 5) {
      setAnalyzeError('Please enter clinical report notes containing at least 5 characters.');
      return;
    }

    setAnalyzingReport(true);
    try {
      const result: ReportAnalysisResponse = await apiFetch('/health-metrics/analyze-report', {
        method: 'POST',
        body: JSON.stringify({ textContent: trimmed }),
      });

      setAnalysisResult(result);
      setReportText('');
      const updatedMetrics = await apiFetch('/health-metrics');
      if (Array.isArray(updatedMetrics)) {
        setHealthMetrics(updatedMetrics);
        // Auto-switch chart tab to a metric that was actually saved if the current tab had zero
        const findingNames = (result.keyFindings || []).map((f) => f.name.toLowerCase());
        if (metricView === 'blood_pressure' && !findingNames.some((n) => n.includes('pressure'))) {
          if (findingNames.some((n) => n.includes('pulse') || n.includes('heart'))) {
            setMetricView('pulse');
          } else if (findingNames.some((n) => n.includes('glucose'))) {
            setMetricView('blood_glucose');
          } else if (findingNames.some((n) => n.includes('weight'))) {
            setMetricView('weight');
          }
        }
      }
      setAnalyzeSuccess(
        `Extracted and saved ${result.keyFindings?.length || 0} measurement(s) to your health record.`
      );
    } catch (err: any) {
      setAnalyzeError(err?.message || 'Unable to analyze report text.');
    } finally {
      setAnalyzingReport(false);
    }
  };

  const handleJoinQueue = async (e: React.FormEvent) => {
    e.preventDefault();
    setQueueError('');
    setQueueSuccess(null);

    if (!selectedHospitalId) {
      setQueueError('Please select a destination hospital before registering.');
      return;
    }

    setJoiningQueue(true);
    try {
      const newEntry = await apiFetch('/queue/join', {
        method: 'POST',
        body: JSON.stringify({
          hospitalId: selectedHospitalId,
          specialty: specialtySelection,
          priority: prioritySelection,
        }),
      });

      if (newEntry?.id && newEntry?.queueToken) {
        setSessionQueueTokens((prev) => ({
          ...prev,
          [newEntry.id]: newEntry.queueToken,
        }));
      }

      const selectedHospitalObj = hospitalsList.find((h) => h.id === selectedHospitalId);
      setQueueSuccess({
        token: newEntry?.queueToken,
        position: newEntry?.queuePosition,
        hospitalName: newEntry?.hospital?.name || selectedHospitalObj?.name || 'Selected Hospital',
        specialty: specialtySelection,
        priority: prioritySelection,
        disclaimer: newEntry?.disclaimer,
      });

      await loadAllData(true);
    } catch (err: any) {
      setQueueError(err?.message || 'Failed to register in specialist queue.');
    } finally {
      setJoiningQueue(false);
    }
  };

  const selectedHospitalObj = hospitalsList.find((h) => h.id === selectedHospitalId);
  const distinctMetricTypesCount = new Set(healthMetrics.map((m) => m.metricType)).size;

  // Chart geometry helpers
  const renderChart = () => {
    const pts = chartData.points;
    const activeMeta = METRIC_META[metricView];

    if (pts.length === 0) {
      const hasAnyRecordsAtAll = healthMetrics.length > 0;
      const isFilteredOutByTime =
        hasAnyRecordsAtAll && metricCounts[metricView] > 0 && timeframe !== 'ALL';

      return (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F14]/60 px-6 py-12 text-center flex flex-col items-center justify-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-white dark:bg-[#18222E] border border-slate-200/80 dark:border-slate-800 flex items-center justify-center text-teal-600 dark:text-teal-400 shadow-2xs">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-sm">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isFilteredOutByTime
                ? `No ${activeMeta.label.toLowerCase()} readings in the last ${timeframe === '7D' ? '7 days' : timeframe === '30D' ? '30 days' : '90 days'}`
                : `No ${activeMeta.label.toLowerCase()} measurements recorded`}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {isFilteredOutByTime
                ? 'Older measurements exist in your record. Expand the timeframe to All Time or log a new report.'
                : 'Submit a clinical lab summary in the Report Analyzer below to chart verified physiological trends over time.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {isFilteredOutByTime && (
              <button
                type="button"
                onClick={() => setTimeframe('ALL')}
                className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#18222E] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Show All Time
              </button>
            )}
            <button
              type="button"
              onClick={handleFocusReportInput}
              className="h-9 px-4 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Analyze a Clinical Report</span>
            </button>
          </div>
        </div>
      );
    }

    const svgW = 640;
    const svgH = 220;
    const padLeft = 44;
    const padRight = 18;
    const padTop = 18;
    const padBottom = 30;
    const plotW = svgW - padLeft - padRight;
    const plotH = svgH - padTop - padBottom;

    const allNumericValues = pts.flatMap((p) =>
      p.secondaryValue !== null ? [p.primaryValue, p.secondaryValue] : [p.primaryValue]
    );
    const rawMin = Math.min(...allNumericValues);
    const rawMax = Math.max(...allNumericValues);
    const paddingSpan = Math.max((rawMax - rawMin) * 0.18, 6);
    const yMin = Math.max(0, Math.floor(rawMin - paddingSpan));
    const yMax = Math.ceil(rawMax + paddingSpan);
    const yRange = yMax - yMin || 1;
    const yMid = Math.round((yMin + yMax) / 2);

    const mapped = pts.map((p, idx) => {
      const x =
        pts.length === 1
          ? padLeft + plotW / 2
          : padLeft + (idx / (pts.length - 1)) * plotW;
      const y1 = padTop + plotH - ((p.primaryValue - yMin) / yRange) * plotH;
      const y2 =
        p.secondaryValue !== null
          ? padTop + plotH - ((p.secondaryValue - yMin) / yRange) * plotH
          : null;
      return { ...p, x, y1, y2, idx };
    });

    const primaryPath = mapped
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y1.toFixed(1)}`)
      .join(' ');
    const areaPath =
      mapped.length > 1
        ? `${primaryPath} L ${mapped[mapped.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${mapped[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
        : '';

    const secondaryPoints = mapped.filter((p) => p.y2 !== null);
    const secondaryPath =
      chartData.isDual && secondaryPoints.length > 0
        ? secondaryPoints
            .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${(p.y2 as number).toFixed(1)}`)
            .join(' ')
        : '';

    const activeIdx =
      hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < mapped.length
        ? hoveredIdx
        : mapped.length - 1;
    const activePoint = mapped[activeIdx];

    const primaryAvg =
      Math.round((pts.reduce((acc, p) => acc + p.primaryValue, 0) / pts.length) * 10) / 10;

    return (
      <div className="space-y-4">
        {/* Selected / Latest Reading Inspector + Legend */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50/90 dark:bg-[#18222E] border border-slate-200/70 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-medium text-slate-500 dark:text-slate-400">
              {hoveredIdx !== null ? 'Selected' : 'Latest'}:
            </span>
            <span className="font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {activePoint.secondaryValue !== null
                ? `${activePoint.primaryValue}/${activePoint.secondaryValue} ${activePoint.unit}`
                : `${activePoint.primaryValue} ${activePoint.unit}`}
            </span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {formatFullTimestamp(activePoint.recordedAt, timeFormat)}
            </span>
          </div>

          <div className="flex items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-teal-600 dark:bg-teal-400" />
              {chartData.isDual ? 'Systolic' : activeMeta.shortLabel}
            </span>
            {chartData.isDual && secondaryPoints.length > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 dark:bg-indigo-400" />
                Diastolic
              </span>
            )}
            <span className="hidden sm:inline font-mono">
              Avg: {primaryAvg} {activeMeta.unit}
            </span>
          </div>
        </div>

        {/* SVG Canvas */}
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            role="img"
            aria-label={`${activeMeta.label} clinical trend chart`}
            className="w-full min-w-[320px] h-auto select-none"
          >
            <defs>
              <linearGradient id="llTealArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0d9488" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#0d9488" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Y-Axis gridlines & unit labels */}
            {[
              { val: yMax, y: padTop },
              { val: yMid, y: padTop + plotH / 2 },
              { val: yMin, y: padTop + plotH },
            ].map((tick, idx) => (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={tick.y}
                  x2={svgW - padRight}
                  y2={tick.y}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 8}
                  y={tick.y + 3}
                  textAnchor="end"
                  fontSize="10"
                  className="fill-slate-400 dark:fill-slate-500 font-mono"
                >
                  {tick.val}
                </text>
              </g>
            ))}

            {/* Vertical focus guide */}
            <line
              x1={activePoint.x}
              y1={padTop}
              x2={activePoint.x}
              y2={padTop + plotH}
              className="stroke-teal-500/35"
              strokeWidth="1"
              strokeDasharray="2 2"
            />

            {/* Primary Series Area & Line */}
            {areaPath && <path d={areaPath} fill="url(#llTealArea)" />}
            {mapped.length > 1 && (
              <path
                d={primaryPath}
                fill="none"
                className="stroke-teal-600 dark:stroke-teal-400"
                strokeWidth="2.25"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Secondary Series Line (Diastolic BP) */}
            {secondaryPath && secondaryPoints.length > 1 && (
              <path
                d={secondaryPath}
                fill="none"
                className="stroke-indigo-500 dark:stroke-indigo-400"
                strokeWidth="2"
                strokeDasharray="5 3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Interactive Nodes */}
            {mapped.map((p) => {
              const isSelected = p.idx === activeIdx;
              return (
                <g
                  key={p.id}
                  tabIndex={0}
                  role="button"
                  aria-label={`${formatShortDate(p.recordedAt)}: ${p.primaryValue}${
                    p.secondaryValue !== null ? '/' + p.secondaryValue : ''
                  } ${p.unit}`}
                  onMouseEnter={() => setHoveredIdx(p.idx)}
                  onFocus={() => setHoveredIdx(p.idx)}
                  onClick={() => setHoveredIdx(p.idx)}
                  className="cursor-pointer outline-none"
                >
                  {/* Larger transparent hit target */}
                  <rect
                    x={p.x - 14}
                    y={padTop}
                    width={28}
                    height={plotH}
                    fill="transparent"
                  />
                  {p.y2 !== null && (
                    <circle
                      cx={p.x}
                      cy={p.y2}
                      r={isSelected ? 4.5 : 3.2}
                      className="fill-indigo-500 dark:fill-indigo-400 stroke-white dark:stroke-[#121922]"
                      strokeWidth="1.5"
                    />
                  )}
                  <circle
                    cx={p.x}
                    cy={p.y1}
                    r={isSelected ? 5.5 : 3.8}
                    className="fill-teal-600 dark:fill-teal-400 stroke-white dark:stroke-[#121922] transition-all"
                    strokeWidth="2"
                  />
                </g>
              );
            })}

            {/* X-Axis Dates */}
            {mapped.length > 0 && (
              <text
                x={mapped[0].x}
                y={svgH - 8}
                textAnchor={mapped.length === 1 ? 'middle' : 'start'}
                fontSize="10"
                className="fill-slate-400 dark:fill-slate-500 font-mono"
              >
                {formatShortDate(mapped[0].recordedAt)}
              </text>
            )}
            {mapped.length >= 3 && (
              <text
                x={mapped[Math.floor(mapped.length / 2)].x}
                y={svgH - 8}
                textAnchor="middle"
                fontSize="10"
                className="fill-slate-400 dark:fill-slate-500 font-mono"
              >
                {formatShortDate(mapped[Math.floor(mapped.length / 2)].recordedAt)}
              </text>
            )}
            {mapped.length > 1 && (
              <text
                x={mapped[mapped.length - 1].x}
                y={svgH - 8}
                textAnchor="end"
                fontSize="10"
                className="fill-slate-400 dark:fill-slate-500 font-mono"
              >
                {formatShortDate(mapped[mapped.length - 1].recordedAt)}
              </text>
            )}
          </svg>
        </div>

        <p className="text-[11px] text-slate-400 dark:text-slate-500">
          {activeMeta.normalRangeLabel} · {pts.length} measurement{pts.length === 1 ? '' : 's'} shown
        </p>
      </div>
    );
  };

  const recentFilteredRows = useMemo(() => {
    const desc = [...chartData.rawRecords].sort(
      (a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime()
    );
    return showAllObservations ? desc : desc.slice(0, 5);
  }, [chartData.rawRecords, showAllObservations]);

  return (
    <div className="max-w-[1280px] mx-auto w-full space-y-6 transition-colors duration-200">
      {/* A. Swiss Editorial Page Header */}
      <header className="pb-5 border-b border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200/70 dark:border-teal-800/60 flex items-center justify-center text-teal-600 dark:text-teal-400 shrink-0">
            <HeartPulse className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-tight">
              Health Records
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Your medical history, clinical insights and specialist access.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-center">
          {user?.name && (
            <span className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#121922] border border-slate-200/80 dark:border-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 shadow-2xs">
              Patient: <strong className="text-slate-900 dark:text-slate-100">{user.name}</strong>
              {user?.patientProfile?.bloodGroup && user.patientProfile.bloodGroup !== 'UNKNOWN'
                ? ` · ${user.patientProfile.bloodGroup}`
                : ''}
            </span>
          )}
          <button
            type="button"
            onClick={() => loadAllData(true)}
            disabled={refreshing || loading}
            className="h-9 px-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#121922] hover:bg-slate-50 dark:hover:bg-[#18222E] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shadow-2xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleFocusReportInput}
            className="h-9 px-3.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Add Report</span>
          </button>
        </div>
      </header>

      {loadError && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => loadAllData(true)}
            className="text-xs font-semibold underline cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* B. Real Database-Backed Health Overview */}
      <section aria-label="Health overview" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#121922] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total Health Records
            </span>
            <Activity className="w-4 h-4 text-teal-600 dark:text-teal-400" />
          </div>
          <p className="text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
            {healthMetrics.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {healthMetrics.length > 0
              ? `Across ${distinctMetricTypesCount} vital metric${distinctMetricTypesCount === 1 ? '' : 's'}`
              : 'No measurements recorded yet'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#121922] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Latest Observation
            </span>
            <HeartPulse className="w-4 h-4 text-teal-600 dark:text-teal-400" />
          </div>
          <p className="text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100 truncate">
            {latestObservation
              ? `${latestObservation.value} ${getMetricUnit(latestObservation)}`
              : '—'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {latestObservation
              ? `${getMetricDisplayName(latestObservation.metricType)} · ${formatShortDate(latestObservation.recordedAt)}`
              : 'Submit a clinical report to begin'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#121922] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Recent Reports
            </span>
            <FileText className="w-4 h-4 text-teal-600 dark:text-teal-400" />
          </div>
          <p className="text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
            {reportSubmissionCount}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {reportSubmissionCount > 0 && latestObservation
              ? `Last logged ${formatShortDate(latestObservation.recordedAt)}`
              : 'No report logs submitted'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#121922] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Upcoming Appointments
            </span>
            <CalendarCheck className="w-4 h-4 text-teal-600 dark:text-teal-400" />
          </div>
          <p className="text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
            {upcomingAppointments.length}
          </p>
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">
              {upcomingAppointments[0]?.doctor?.name
                ? `Next: ${upcomingAppointments[0].doctor.name}`
                : 'None scheduled'}
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('APPOINTMENTS')}
              className="font-semibold text-teal-600 dark:text-teal-400 hover:underline shrink-0 cursor-pointer"
            >
              Book OPD →
            </button>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="bg-white dark:bg-[#121922] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-12 flex flex-col items-center justify-center gap-3">
          <HeartbeatLoader size="medium" />
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Loading clinical records and specialist wait queues...
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT WORKSPACE (7/12): Clinical Analytics + Clinical Report Analyzer */}
          <div className="lg:col-span-7 space-y-6 min-w-0">
            {/* C. Clinical Analytics */}
            <section className="bg-white dark:bg-[#121922] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-2xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800/80">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Clinical Analytics
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Historical vital measurements recorded in your LifeLink profile.
                  </p>
                </div>

                {/* Timeframe Filter */}
                <div
                  role="tablist"
                  aria-label="Chart timeframe"
                  className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#0B0F14] border border-slate-200/70 dark:border-slate-800 self-start sm:self-center shrink-0"
                >
                  {(
                    [
                      { id: '7D' as TimeframeKey, label: '7D' },
                      { id: '30D' as TimeframeKey, label: '30D' },
                      { id: '90D' as TimeframeKey, label: '90D' },
                      { id: 'ALL' as TimeframeKey, label: 'All Time' },
                    ] as const
                  ).map((tf) => {
                    const active = timeframe === tf.id;
                    return (
                      <button
                        key={tf.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setTimeframe(tf.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-[#18222E] text-slate-900 dark:text-slate-100 shadow-2xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {tf.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Metric Selector Tabs */}
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="Select vital metric">
                {(
                  [
                    { key: 'blood_pressure' as MetricViewKey, Icon: Activity },
                    { key: 'pulse' as MetricViewKey, Icon: HeartPulse },
                    { key: 'blood_glucose' as MetricViewKey, Icon: Droplets },
                    { key: 'weight' as MetricViewKey, Icon: Scale },
                  ] as const
                ).map(({ key, Icon }) => {
                  const active = metricView === key;
                  const count = metricCounts[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setMetricView(key)}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-300 dark:border-teal-700 text-teal-700 dark:text-teal-300'
                          : 'bg-slate-50/70 dark:bg-[#18222E]/70 border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{METRIC_META[key].label}</span>
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          active ? 'text-teal-600 dark:text-teal-300' : 'text-slate-400'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* SVG Chart or Empty State */}
              {renderChart()}

              {/* Recorded Observations Log */}
              {chartData.rawRecords.length > 0 && (
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Recorded Observations
                    </h3>
                    {chartData.rawRecords.length > 5 && (
                      <button
                        type="button"
                        onClick={() => setShowAllObservations((prev) => !prev)}
                        className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                      >
                        {showAllObservations
                          ? 'Show fewer'
                          : `View all ${chartData.rawRecords.length}`}
                      </button>
                    )}
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B0F14]/50">
                    {recentFilteredRows.map((obs) => {
                      const status = getMetricStatus(obs.metricType, obs.value);
                      return (
                        <div
                          key={obs.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-800 dark:text-slate-200">
                              {getMetricDisplayName(obs.metricType)}
                            </p>
                            <p className="text-[11px] text-slate-400 font-mono">
                              {formatFullTimestamp(obs.recordedAt, timeFormat)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                              {obs.value} {getMetricUnit(obs)}
                            </span>
                            {status && (
                              <span
                                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                  status === 'Normal'
                                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                    : status === 'Elevated'
                                    ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                                    : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                                }`}
                              >
                                {status}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* D. Clinical Report Analyzer */}
            <section className="bg-white dark:bg-[#121922] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-2xs space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Clinical Report Analyzer
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Extracts Blood Pressure, Pulse, Glucose, and Weight from clinical notes into your record history.
                  </p>
                </div>
                <span className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#18222E] text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-800">
                  Rule-based vital parser
                </span>
              </div>

              <form onSubmit={handleAnalyzeReport} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="clinical-report-input"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Lab summary or vital signs text
                  </label>
                  <textarea
                    id="clinical-report-input"
                    ref={reportTextareaRef}
                    rows={4}
                    value={reportText}
                    onChange={(e) => {
                      setReportText(e.target.value);
                      if (analyzeError) setAnalyzeError('');
                    }}
                    placeholder="Example: Blood Pressure: 128/82, Pulse: 76 bpm, Glucose: 104 mg/dL, Weight: 68 kg"
                    className="w-full px-3.5 py-3 rounded-xl bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10 transition-all"
                  />
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    Supported keywords: <span className="font-mono">Blood Pressure / BP</span>,{' '}
                    <span className="font-mono">Pulse / Heart Rate</span>,{' '}
                    <span className="font-mono">Glucose / Sugar</span>,{' '}
                    <span className="font-mono">Weight</span>
                  </p>
                </div>

                {analyzeError && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{analyzeError}</span>
                  </div>
                )}

                {analyzeSuccess && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{analyzeSuccess}</span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Informational parsing only — not a substitute for professional medical advice.
                  </p>
                  <button
                    type="submit"
                    disabled={analyzingReport}
                    className="h-10 px-5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {analyzingReport ? (
                      <>
                        <HeartbeatLoader size="small" strokeColor="#ffffff" />
                        <span>Analyzing...</span>
                      </>
                    ) : (
                      <span>Analyze Report</span>
                    )}
                  </button>
                </div>
              </form>

              {/* Separated Extracted Measurements & Clinical Interpretation */}
              {analysisResult && (
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-4">
                  {/* 1. Extracted Measurements */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Extracted Measurements
                      </h3>
                      <span className="text-[11px] text-slate-400">
                        Saved to your health timeline
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {(analysisResult.keyFindings || []).map((finding, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-xl bg-slate-50 dark:bg-[#18222E] border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                              {finding.name}
                            </span>
                            <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                              {finding.value} {finding.unit}
                            </span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold shrink-0 ${
                              finding.status === 'Normal'
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {finding.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 2. Clinical Interpretation (Non-diagnostic) */}
                  <div className="p-4 rounded-xl bg-slate-50/90 dark:bg-[#18222E]/80 border border-slate-200/70 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Clinical Interpretation
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          analysisResult.priority === 'High'
                            ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                            : 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300'
                        }`}
                      >
                        {analysisResult.priority === 'High' ? 'Follow-up advised' : 'Routine range'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {analysisResult.summary}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      <strong className="text-slate-700 dark:text-slate-200">Guidance:</strong>{' '}
                      {analysisResult.recommendation}
                    </p>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 pt-1 border-t border-slate-200/60 dark:border-slate-800">
                      {analysisResult.disclaimer ||
                        'Clinical parsing tool. Always verify readings with a licensed healthcare practitioner.'}
                    </p>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* RIGHT WORKSPACE (5/12, Sticky on Desktop): E. Specialist Queue */}
          <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-6 min-w-0">
            {/* Specialist Queue Registration */}
            <section className="bg-white dark:bg-[#121922] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-2xs space-y-5">
              <div className="flex items-start gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
                <div className="p-2 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 shrink-0">
                  <Stethoscope className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Specialist Queue
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Request a triage waitlist token at a partner hospital. This does not confirm hospital admission or a booked consultation time.
                  </p>
                </div>
              </div>

              <form onSubmit={handleJoinQueue} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="queue-hospital-select"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Destination Hospital
                  </label>
                  <select
                    id="queue-hospital-select"
                    value={selectedHospitalId}
                    onChange={(e) => {
                      setSelectedHospitalId(e.target.value);
                      if (queueError) setQueueError('');
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
                  >
                    {hospitalsList.length === 0 ? (
                      <option value="">No registered hospitals available</option>
                    ) : (
                      hospitalsList.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name}
                        </option>
                      ))
                    )}
                  </select>
                  {selectedHospitalObj?.address && (
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 flex items-center gap-1.5 pt-0.5">
                      <Building2 className="w-3 h-3 shrink-0" />
                      <span className="truncate">{selectedHospitalObj.address}</span>
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="queue-specialty-select"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Specialist Department
                  </label>
                  <select
                    id="queue-specialty-select"
                    value={specialtySelection}
                    onChange={(e) => setSpecialtySelection(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
                  >
                    {SPECIALTY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="queue-priority-select"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Triage Priority
                  </label>
                  <select
                    id="queue-priority-select"
                    value={prioritySelection}
                    onChange={(e) => setPrioritySelection(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
                  >
                    {PRIORITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {prioritySelection === 'EMERGENCY' && (
                  <div className="p-3.5 rounded-xl bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 space-y-2.5">
                    <div className="flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <p className="leading-relaxed">
                        <strong className="font-semibold">Immediate medical emergency?</strong> A waitlist token is not emergency dispatch. Trigger SOS or call 112.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pl-6">
                      <button
                        type="button"
                        onClick={() => onNavigateTab('SOS')}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>Open Emergency SOS</span>
                      </button>
                      <a
                        href="tel:112"
                        className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-[#121922] text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>Call 112</span>
                      </a>
                    </div>
                  </div>
                )}

                {queueError && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{queueError}</span>
                  </div>
                )}

                {queueSuccess && (
                  <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 space-y-1.5 text-xs text-emerald-800 dark:text-emerald-200">
                    <div className="flex items-center gap-2 font-semibold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>
                        Added to {queueSuccess.specialty} queue (#{queueSuccess.position})
                      </span>
                    </div>
                    <p className="text-[11px] pl-6">
                      {queueSuccess.hospitalName}
                      {queueSuccess.token ? ` · Token: ${queueSuccess.token}` : ''}
                    </p>
                    {queueSuccess.disclaimer && (
                      <p className="text-[11px] pl-6 text-emerald-700/80 dark:text-emerald-300/80">
                        {queueSuccess.disclaimer}
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={joiningQueue || !selectedHospitalId}
                  className="w-full h-10 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {joiningQueue ? 'Registering token...' : 'Register in Specialist Queue'}
                </button>
              </form>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  Prefer a scheduled slot?
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('APPOINTMENTS')}
                  className="font-semibold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  Book Doctor Appointment →
                </button>
              </div>
            </section>

            {/* Active & Historical Specialist Queue Status */}
            <section className="bg-white dark:bg-[#121922] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-2xs space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800/80">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Queue Status
                </h2>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {queueEntriesList.length} record{queueEntriesList.length === 1 ? '' : 's'}
                </span>
              </div>

              {queueEntriesList.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-50/70 dark:bg-[#0B0F14]/60 border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-1">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    No active waitlist registrations
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Registered triage queue entries from this account will appear here with real-time position status.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {queueEntriesList.map((q) => {
                    const tokenLabel = q.queueToken || sessionQueueTokens[q.id];
                    return (
                      <div
                        key={q.id}
                        className="p-3.5 rounded-xl bg-slate-50/90 dark:bg-[#18222E] border border-slate-200/80 dark:border-slate-800 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 text-[11px] font-semibold">
                              {q.specialty}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                q.status === 'WAITING'
                                  ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                                  : 'bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {q.status}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {q.hospital?.name || 'Registered Hospital'}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                            Priority: {q.priority} · Joined {formatShortDate(q.joinedAt)}
                          </p>
                          {tokenLabel && (
                            <p className="text-[11px] font-mono font-semibold text-teal-700 dark:text-teal-300">
                              Token: {tokenLabel}
                            </p>
                          )}
                        </div>

                        <div className="text-right shrink-0">
                          <span className="text-[11px] text-slate-400 block">Position</span>
                          <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                            #{q.queuePosition}
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {predictedWaitTime && (
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0F14]/70 border border-slate-200/80 dark:border-slate-800 flex items-start gap-2.5 text-xs">
                      <Clock className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        <span className="font-semibold text-slate-800 dark:text-slate-200 block">
                          Estimated Wait Guidance
                        </span>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          {predictedWaitTime}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="flex items-start gap-2 text-[11px] text-slate-400 dark:text-slate-500">
                    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      On-site registration and clinical triage are required at the hospital desk before consultation.
                    </span>
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
};

