import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { HeartbeatLoader } from '../components/ui/HeartbeatLoader';
import { LeafletMap } from '../components/LeafletMap';
import {
  Truck,
  Users,
  ShieldCheck,
  AlertTriangle,
  Clock,
  MapPin,
  Phone,
  CheckCircle2,
  RefreshCw,
  LogOut,
  Building2,
  Activity,
  FileText,
  BadgeAlert,
  Plus,
  Navigation,
  UserPlus,
  X,
  Check,
  Filter,
  History,
  ShieldAlert,
} from 'lucide-react';
import { ConfirmationModal } from '../components/ui/ConfirmationModal';
import { formatIndianPhone, formatIndianDateTime } from '../utils/localization';

export const OperatorDashboard: React.FC = () => {
  const { user, logout, apiFetch } = useAuth();
  const { socket } = useSocket();

  const [activeTab, setActiveTab] = useState<'FLEET' | 'MAP' | 'DRIVERS' | 'HISTORY'>('FLEET');
  const [loading, setLoading] = useState(true);
  const [operatorData, setOperatorData] = useState<any>(null);
  const [ambulances, setAmbulances] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [activeRequests, setActiveRequests] = useState<any[]>([]);
  const [pastRequests, setPastRequests] = useState<any[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Availability Toggle State
  const [vehicleToOffline, setVehicleToOffline] = useState<{ id: string; vehicleNumber: string } | null>(null);
  const [isTogglingAvailability, setIsTogglingAvailability] = useState(false);

  // Add Ambulance Modal State
  const [showAddVehicleModal, setShowAddVehicleModal] = useState(false);
  const [newVehicleNumber, setNewVehicleNumber] = useState('');
  const [newAmbulanceType, setNewAmbulanceType] = useState('BASIC_LIFE_SUPPORT');
  const [savingVehicle, setSavingVehicle] = useState(false);

  // Assign Driver Modal State
  const [vehicleForDriverAssign, setVehicleForDriverAssign] = useState<any | null>(null);
  const [selectedDriverId, setSelectedDriverId] = useState<string>('');
  const [assigningDriver, setAssigningDriver] = useState(false);

  const fetchFleetData = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await apiFetch('/sos/fleet/operator');
      setOperatorData(data.operator);
      setAmbulances(data.ambulances || []);
      setDrivers(data.drivers || []);
      setActiveRequests(data.activeRequests || []);
      setPastRequests(data.pastRequests || []);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load operator fleet');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFleetData();
  }, []);

  // Real-time socket listeners
  useEffect(() => {
    if (!socket || !operatorData?.id) return;

    const handleUpdate = () => {
      fetchFleetData();
    };

    socket.on('dispatch:accepted', handleUpdate);
    socket.on('trip:status_changed', handleUpdate);
    socket.on('emergency:cancelled', handleUpdate);

    return () => {
      socket.off('dispatch:accepted', handleUpdate);
      socket.off('trip:status_changed', handleUpdate);
      socket.off('emergency:cancelled', handleUpdate);
    };
  }, [socket, operatorData?.id]);

  const handleToggleClick = (amb: any) => {
    if (amb.isAvailable) {
      setVehicleToOffline({ id: amb.id, vehicleNumber: amb.vehicleNumber });
    } else {
      executeToggleAvailability(amb.id, false);
    }
  };

  const executeToggleAvailability = async (ambulanceId: string, currentStatus: boolean) => {
    setIsTogglingAvailability(true);
    setErrorMsg('');
    try {
      await apiFetch(`/ambulances/${ambulanceId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isAvailable: !currentStatus }),
      });
      setSuccessMsg(`Vehicle ${!currentStatus ? 'marked Available' : 'taken Offline'}`);
      await fetchFleetData();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to update vehicle availability');
    } finally {
      setIsTogglingAvailability(false);
      setVehicleToOffline(null);
    }
  };

  const handleCreateAmbulance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVehicleNumber.trim()) {
      setErrorMsg('Vehicle registration number is required (e.g. MH-31-AP-1001)');
      return;
    }

    setSavingVehicle(true);
    setErrorMsg('');
    try {
      await apiFetch('/sos/fleet/operator/ambulances', {
        method: 'POST',
        body: JSON.stringify({
          vehicleNumber: newVehicleNumber.trim().toUpperCase(),
          ambulanceType: newAmbulanceType,
          lat: 21.1458,
          lng: 79.0882,
        }),
      });
      setSuccessMsg(`Ambulance ${newVehicleNumber.trim().toUpperCase()} registered successfully!`);
      setShowAddVehicleModal(false);
      setNewVehicleNumber('');
      await fetchFleetData();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to register ambulance');
    } finally {
      setSavingVehicle(false);
    }
  };

  const handleAssignDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicleForDriverAssign) return;

    setAssigningDriver(true);
    setErrorMsg('');
    try {
      await apiFetch(`/sos/fleet/operator/ambulances/${vehicleForDriverAssign.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          driverId: selectedDriverId ? selectedDriverId : null,
        }),
      });
      setSuccessMsg(
        selectedDriverId
          ? `Driver assigned to ${vehicleForDriverAssign.vehicleNumber} successfully!`
          : `Driver unassigned from ${vehicleForDriverAssign.vehicleNumber}.`
      );
      setVehicleForDriverAssign(null);
      setSelectedDriverId('');
      await fetchFleetData();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to assign driver');
    } finally {
      setAssigningDriver(false);
    }
  };

  if (loading && !operatorData) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-900 flex items-center justify-center">
        <HeartbeatLoader size="large" />
      </div>
    );
  }

  const isVerified = operatorData?.verificationState === 'VERIFIED';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 transition-colors">
      {/* Header */}
      <header className="bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 sticky top-0 z-30 px-6 py-4 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-emerald-600 rounded-lg text-white">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight">{operatorData?.name || 'Private Ambulance Fleet'}</h1>
              <span className="px-2 py-0.5 text-xs font-semibold rounded bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                PRIVATE OPERATOR
              </span>
              {operatorData?.isDemo && (
                <span className="px-2 py-0.5 text-xs font-bold rounded bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300 border border-amber-300">
                  DEMO SIMULATION
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {operatorData?.city || 'Nagpur'}, {operatorData?.state || 'Maharashtra'} • License: {operatorData?.tradeLicense || 'Pending'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowAddVehicleModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Vehicle</span>
          </button>
          <button
            onClick={fetchFleetData}
            className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            title="Refresh Fleet Data"
          >
            <RefreshCw className="w-5 h-5" />
          </button>
          <ThemeToggle />
          <button
            onClick={logout}
            className="flex items-center gap-2 px-3 py-2 text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors border border-rose-200 dark:border-rose-900/60 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8 space-y-6">
        {errorMsg && (
          <div role="alert" className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 flex items-center justify-between text-rose-800 dark:text-rose-200 text-sm">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button onClick={() => setErrorMsg('')} className="text-xs font-bold underline hover:no-underline cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {successMsg && (
          <div role="status" className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 flex items-center justify-between text-emerald-800 dark:text-emerald-200 text-sm">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>{successMsg}</span>
            </div>
            <button onClick={() => setSuccessMsg('')} className="text-xs font-bold underline hover:no-underline cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {/* Verification Status Banner */}
        {!isVerified ? (
          <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex items-start gap-4">
            <AlertTriangle className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-bold text-amber-900 dark:text-amber-200">
                Organization Verification Status: {operatorData?.verificationState || 'PENDING_REVIEW'}
              </h2>
              <p className="text-sm text-amber-800 dark:text-amber-300 mt-1">
                Your private ambulance operator profile has not yet been verified by LifeLink compliance administrators. Under Nagpur Pilot operating rules, ambulances belonging to unverified operators are strictly excluded from receiving live emergency dispatch offers.
              </p>
              <div className="mt-3 text-xs font-semibold text-amber-900 dark:text-amber-200">
                Required action: Submit trade license and GST documents to compliance verification staff for review.
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
              <div>
                <h2 className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                  Verified Private Operator Fleet (Nagpur Pilot)
                </h2>
                <p className="text-xs text-emerald-800 dark:text-emerald-300">
                  Eligible for emergency dispatch in Nagpur metropolitan zone. Available units participate in candidate ranking.
                </p>
              </div>
            </div>
            <span className="px-3 py-1 text-xs font-bold rounded-full bg-emerald-600 text-white">
              ACTIVE PROVIDER
            </span>
          </div>
        )}

        {/* Fleet KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="p-5 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">Total Fleet</span>
              <Truck className="w-5 h-5 text-indigo-500" />
            </div>
            <div className="text-2xl font-black">{ambulances.length}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Registered vehicles</div>
          </div>

          <div className="p-5 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">Available Online</span>
              <Activity className="w-5 h-5 text-emerald-500" />
            </div>
            <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
              {ambulances.filter((a) => a.isAvailable).length}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Ready for dispatch</div>
          </div>

          <div className="p-5 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">Assigned Drivers</span>
              <Users className="w-5 h-5 text-sky-500" />
            </div>
            <div className="text-2xl font-black">
              {ambulances.filter((a) => a.driverId).length}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Drivers on duty</div>
          </div>

          <div className="p-5 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">Active Dispatches</span>
              <Clock className="w-5 h-5 text-amber-500" />
            </div>
            <div className="text-2xl font-black text-amber-600 dark:text-amber-400">
              {activeRequests.length}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Trips in progress</div>
          </div>
        </div>

        {/* View Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-700 pb-2">
          <button
            onClick={() => setActiveTab('FLEET')}
            className={`px-4 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
              activeTab === 'FLEET'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Vehicle Inventory ({ambulances.length})
          </button>
          <button
            onClick={() => setActiveTab('MAP')}
            className={`px-4 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
              activeTab === 'MAP'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Live Fleet Map
          </button>
          <button
            onClick={() => setActiveTab('DRIVERS')}
            className={`px-4 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
              activeTab === 'DRIVERS'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Driver Roster ({drivers.length})
          </button>
          <button
            onClick={() => setActiveTab('HISTORY')}
            className={`px-4 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
              activeTab === 'HISTORY'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Dispatch History ({pastRequests.length})
          </button>
        </div>

        {/* Tab 1: Vehicle Inventory */}
        {activeTab === 'FLEET' && (
          <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">Ambulance Fleet Inventory</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Manage operational status, vehicle assignments, and driver availability
                </p>
              </div>
              <button
                onClick={() => setShowAddVehicleModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Register Vehicle</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 text-xs uppercase font-bold tracking-wider">
                  <tr>
                    <th className="px-6 py-3">Vehicle</th>
                    <th className="px-6 py-3">Service Tier</th>
                    <th className="px-6 py-3">Assigned Driver</th>
                    <th className="px-6 py-3">Verification</th>
                    <th className="px-6 py-3">Location Freshness</th>
                    <th className="px-6 py-3">Operational Status</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                  {ambulances.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-8 text-center text-slate-500 dark:text-slate-400">
                        No ambulance vehicles registered in your fleet yet. Click "Register Vehicle" to add one.
                      </td>
                    </tr>
                  ) : (
                    ambulances.map((amb) => {
                      const driver = amb.driver;
                      const driverProfile = driver?.driverProfile;
                      const isDriverVerified = driverProfile?.verificationState === 'VERIFIED';

                      return (
                        <tr key={amb.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/40 transition-colors">
                          <td className="px-6 py-4 font-bold">
                            <div className="flex items-center gap-2">
                              <span>{amb.vehicleNumber}</span>
                              {amb.isDemo && (
                                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 rounded">
                                  DEMO
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <span className="px-2 py-0.5 text-xs font-semibold rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                              {amb.ambulanceType || amb.type}
                            </span>
                          </td>
                          <td className="px-6 py-4">
                            {driver ? (
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <div className="font-semibold">{driver.name}</div>
                                  <div className="text-xs text-slate-500 flex items-center gap-1">
                                    <Phone className="w-3 h-3 text-slate-400" />
                                    <span>{driver.phone ? formatIndianPhone(driver.phone) : 'No phone registered'}</span>
                                  </div>
                                </div>
                                <button
                                  onClick={() => {
                                    setVehicleForDriverAssign(amb);
                                    setSelectedDriverId('');
                                  }}
                                  className="text-xs text-sky-600 hover:underline cursor-pointer"
                                  title="Change or unassign driver"
                                >
                                  Change
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => {
                                  setVehicleForDriverAssign(amb);
                                  setSelectedDriverId('');
                                }}
                                className="text-xs text-sky-600 hover:text-sky-700 font-semibold flex items-center gap-1 cursor-pointer bg-sky-50 dark:bg-sky-950/40 px-2.5 py-1 rounded-md border border-sky-200 dark:border-sky-800"
                              >
                                <UserPlus className="w-3.5 h-3.5" /> Assign Driver
                              </button>
                            )}
                          </td>
                          <td className="px-6 py-4">
                            <span
                              className={`px-2 py-0.5 text-xs font-semibold rounded ${
                                amb.verificationState === 'VERIFIED'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              }`}
                            >
                              {amb.verificationState}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-xs text-slate-500 dark:text-slate-400">
                            {amb.lastUpdated ? formatIndianDateTime(amb.lastUpdated) : 'Never'}
                          </td>
                          <td className="px-6 py-4">
                            <span
                              className={`px-2.5 py-1 text-xs font-bold rounded-full ${
                                amb.isAvailable
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300'
                                  : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {amb.isAvailable ? 'AVAILABLE' : 'OFFLINE / ON TRIP'}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-right">
                            <button
                              onClick={() => handleToggleClick(amb)}
                              disabled={!isVerified || !isDriverVerified || isTogglingAvailability}
                              className={`min-h-[38px] px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                                amb.isAvailable
                                  ? 'bg-rose-50 text-rose-600 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-400'
                                  : 'bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed'
                              }`}
                              title={
                                !isVerified || !isDriverVerified
                                  ? 'Cannot toggle available: operator and driver must be VERIFIED first'
                                  : 'Toggle vehicle operational availability'
                              }
                            >
                              {amb.isAvailable ? 'Go Offline' : 'Mark Available'}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 2: Live Fleet Map */}
        {activeTab === 'MAP' && (
          <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">Nagpur Fleet Telemetry Map</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Live spatial distribution of your operator ambulance fleet across Nagpur District
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Available ({ambulances.filter((a) => a.isAvailable).length})
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Dispatched / On Trip ({activeRequests.length})
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-400" /> Offline ({ambulances.filter((a) => !a.isAvailable).length})
                </span>
              </div>
            </div>

            <div className="h-[480px] w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
              <LeafletMap
                center={[21.1458, 79.0882]}
                zoom={12}
                ambulances={ambulances.map((a) => ({
                  id: a.id,
                  vehicleNumber: a.vehicleNumber,
                  ambulanceType: a.ambulanceType || a.type,
                  lat: a.currentLat || 21.1458,
                  lng: a.currentLng || 79.0882,
                  currentLat: a.currentLat || 21.1458,
                  currentLng: a.currentLng || 79.0882,
                  operationalStatus: a.isAvailable ? 'AVAILABLE' : 'OFFLINE',
                  movementStatus: a.isAvailable ? 'STANDBY' : 'IN_TRANSIT',
                  isGpsConnected: Boolean(a.currentLat && a.currentLng),
                  ownership: 'PRIVATE_OPERATOR',
                  ownerName: operatorData?.name || 'Private Operator',
                }))}
              />
            </div>
          </div>
        )}

        {/* Tab 3: Driver Roster */}
        {activeTab === 'DRIVERS' && (
          <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">Operator Driver Personnel</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Drivers registered under your private ambulance organization
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 text-xs uppercase font-bold tracking-wider">
                  <tr>
                    <th className="px-6 py-3">Driver Name</th>
                    <th className="px-6 py-3">Phone</th>
                    <th className="px-6 py-3">License Number</th>
                    <th className="px-6 py-3">Verification State</th>
                    <th className="px-6 py-3">Assigned Vehicle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                  {drivers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-8 text-center text-slate-500 dark:text-slate-400">
                        No drivers associated with this operator yet. When drivers register and select your organization, they will appear here.
                      </td>
                    </tr>
                  ) : (
                    drivers.map((drv) => (
                      <tr key={drv.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/40 transition-colors">
                        <td className="px-6 py-4 font-bold">{drv.name}</td>
                        <td className="px-6 py-4 text-xs">{drv.phone ? formatIndianPhone(drv.phone) : 'N/A'}</td>
                        <td className="px-6 py-4 text-xs font-mono">{drv.driverProfile?.licenseNumber || 'Pending'}</td>
                        <td className="px-6 py-4">
                          <span
                            className={`px-2 py-0.5 text-xs font-semibold rounded ${
                              drv.driverProfile?.verificationState === 'VERIFIED'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            {drv.driverProfile?.verificationState || 'PENDING_REVIEW'}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-xs font-bold text-slate-700 dark:text-slate-300">
                          {drv.ambulance?.vehicleNumber || (
                            <span className="text-slate-400 font-normal">Unassigned</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 4: Dispatch History */}
        {activeTab === 'HISTORY' && (
          <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-5 space-y-4">
            <h3 className="text-base font-bold">Past Emergency Dispatches</h3>
            {pastRequests.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No past emergency trips recorded for your fleet yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-700">
                {pastRequests.map((req) => (
                  <div key={req.id} className="py-3 flex items-center justify-between text-sm">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold">Dispatch #{req.id.slice(-6).toUpperCase()}</span>
                        <span
                          className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                            req.status === 'COMPLETED'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-800 dark:bg-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {req.status}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        Patient: {req.patient?.name || 'Emergency Patient'} • Destination: {req.hospital?.name || 'Hospital ER'} • Driver: {req.driver?.name || 'Assigned Driver'}
                      </div>
                    </div>
                    <div className="text-right text-xs text-slate-400">
                      {formatIndianDateTime(req.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Active Emergency Requests Banner */}
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-5">
          <h3 className="text-base font-bold mb-3 flex items-center gap-2">
            <Activity className="w-5 h-5 text-amber-500" />
            <span>Active Dispatch Trips ({activeRequests.length})</span>
          </h3>
          {activeRequests.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No active emergency trips currently dispatched to your operator fleet.
            </p>
          ) : (
            <div className="space-y-3">
              {activeRequests.map((req) => (
                <div
                  key={req.id}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-between bg-amber-50/50 dark:bg-amber-950/20"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">Request #{req.id.slice(-6).toUpperCase()}</span>
                      <span className="px-2 py-0.5 text-xs font-bold rounded bg-amber-500 text-white">
                        {req.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                      Patient: {req.patient?.name || 'Emergency Patient'} • Driver: {req.driver?.name || 'Assigned Driver'}
                    </div>
                  </div>
                  <div className="text-right text-xs text-slate-400">
                    {formatIndianDateTime(req.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Modal: Add Vehicle */}
        {showAddVehicleModal && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-700">
                <h3 className="text-lg font-bold flex items-center gap-2">
                  <Truck className="w-5 h-5 text-emerald-600" />
                  <span>Register Ambulance Vehicle</span>
                </h3>
                <button
                  onClick={() => setShowAddVehicleModal(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreateAmbulance} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                    Vehicle Registration Number (MH-31 Format)
                  </label>
                  <input
                    type="text"
                    required
                    value={newVehicleNumber}
                    onChange={(e) => setNewVehicleNumber(e.target.value)}
                    placeholder="e.g. MH-31-AP-1001"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm font-semibold uppercase tracking-wider focus:outline-none focus:border-emerald-500"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Enter valid RTO registration number matching vehicle fitness documents.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                    Ambulance Service Tier
                  </label>
                  <select
                    value={newAmbulanceType}
                    onChange={(e) => setNewAmbulanceType(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm font-semibold focus:outline-none focus:border-emerald-500"
                  >
                    <option value="BASIC_LIFE_SUPPORT">Basic Life Support (BLS)</option>
                    <option value="ADVANCED_LIFE_SUPPORT">Advanced Life Support (ALS / ICU)</option>
                    <option value="PATIENT_TRANSPORT">Patient Transport Vehicle (PTV)</option>
                    <option value="NEONATAL">Neonatal Intensive Care (NICU)</option>
                  </select>
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setShowAddVehicleModal(false)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingVehicle}
                    className="px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow-sm disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
                  >
                    {savingVehicle ? <HeartbeatLoader size="small" /> : <Plus className="w-4 h-4" />}
                    <span>{savingVehicle ? 'Registering...' : 'Register Vehicle'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal: Assign Driver */}
        {vehicleForDriverAssign && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-700">
                <h3 className="text-lg font-bold flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-sky-600" />
                  <span>Assign Driver: {vehicleForDriverAssign.vehicleNumber}</span>
                </h3>
                <button
                  onClick={() => setVehicleForDriverAssign(null)}
                  className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleAssignDriver} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                    Select Driver from Roster
                  </label>
                  <select
                    value={selectedDriverId}
                    onChange={(e) => setSelectedDriverId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm font-semibold focus:outline-none focus:border-sky-500"
                  >
                    <option value="">-- No Driver (Leave Unassigned) --</option>
                    {drivers.map((drv) => (
                      <option key={drv.id} value={drv.id}>
                        {drv.name} ({drv.phone ? formatIndianPhone(drv.phone) : 'No phone'}) - {drv.driverProfile?.verificationState || 'PENDING'}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Only verified drivers with active licenses will be eligible for automatic emergency dispatch.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setVehicleForDriverAssign(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={assigningDriver}
                    className="px-4 py-2 text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white rounded-lg shadow-sm disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
                  >
                    {assigningDriver ? <HeartbeatLoader size="small" /> : <Check className="w-4 h-4" />}
                    <span>{assigningDriver ? 'Saving...' : 'Confirm Assignment'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal: Take Offline Confirmation */}
        <ConfirmationModal
          isOpen={!!vehicleToOffline}
          title="Take Ambulance Unit Offline?"
          description={`Taking ambulance vehicle "${vehicleToOffline?.vehicleNumber}" offline will immediately withdraw it from the active emergency dispatch candidate pool in the Nagpur pilot region.`}
          confirmLabel="Yes, Go Offline"
          cancelLabel="Keep Online"
          isDestructive={true}
          loading={isTogglingAvailability}
          onConfirm={() => {
            if (vehicleToOffline) {
              executeToggleAvailability(vehicleToOffline.id, true);
            }
          }}
          onCancel={() => setVehicleToOffline(null)}
        />
      </main>
    </div>
  );
};

export default OperatorDashboard;
