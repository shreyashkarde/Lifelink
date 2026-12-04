import React, { useState, useEffect } from 'react';
import {
  Users,
  Search,
  Filter,
  Shield,
  Ban,
  CheckCircle,
  Trash2,
  UserCheck,
  RefreshCw,
  Phone,
  Lock,
  AlertTriangle,
  KeyRound,
  ShieldAlert
} from 'lucide-react';

interface UserManagementSectionProps {
  token?: string;
  users?: any[];
  loading?: boolean;
  onRefresh?: () => void;
  onToggleSuspend?: (user: any) => void;
  onChangeRole?: (user: any, newRole: string) => void;
  onEditUser?: (user: any) => void;
  onDeleteUser?: (user: any) => void;
}

export const UserManagementSection: React.FC<UserManagementSectionProps> = ({
  token,
  users: parentUsers,
  loading: parentLoading = false,
  onRefresh: parentOnRefresh,
  onToggleSuspend: parentOnToggleSuspend,
  onChangeRole: parentOnChangeRole,
  onEditUser,
  onDeleteUser: parentOnDeleteUser,
}) => {
  const [internalUsers, setInternalUsers] = useState<any[]>([]);
  const [internalLoading, setInternalLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Role modification modal state
  const [selectedUserForRole, setSelectedUserForRole] = useState<any>(null);
  const [targetRole, setTargetRole] = useState('PATIENT');
  const [roleReason, setRoleReason] = useState('');

  // Suspension confirmation modal state
  const [suspendTargetUser, setSuspendTargetUser] = useState<any | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [actionInProgress, setActionInProgress] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchInternalUsers = async () => {
    if (!token) return;
    try {
      setInternalLoading(true);
      setErrorMessage(null);
      const res = await fetch('/api/v1/admin/users', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to fetch user accounts');
      setInternalUsers(Array.isArray(data) ? data : data.users || []);
    } catch (err: any) {
      setErrorMessage(err.message || 'Network error fetching users');
    } finally {
      setInternalLoading(false);
    }
  };

  useEffect(() => {
    if (!parentUsers && token) {
      fetchInternalUsers();
    }
  }, [token, parentUsers]);

  const users = parentUsers || internalUsers;
  const loading = parentLoading || internalLoading;
  const onRefresh = parentOnRefresh || fetchInternalUsers;

  const handleToggleSuspendClick = (u: any) => {
    if (parentOnToggleSuspend) {
      parentOnToggleSuspend(u);
      return;
    }
    setSuspendTargetUser(u);
    setSuspendReason(
      u.isSuspended
        ? 'Account identity verified; reactivating access.'
        : 'Administrative temporary suspension pending credential audit.'
    );
  };

  const confirmSuspendAction = async () => {
    if (!suspendTargetUser || !token) return;
    if (!suspendReason.trim()) {
      alert('A non-empty authorization rationale is required to change user status.');
      return;
    }

    try {
      setActionInProgress(true);
      const willSuspend = !suspendTargetUser.isSuspended;
      const res = await fetch(`/api/v1/admin/users/${suspendTargetUser.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          isSuspended: willSuspend,
          reason: suspendReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to update user account status');

      setSuspendTargetUser(null);
      setSuspendReason('');
      onRefresh();
    } catch (err: any) {
      alert(err.message || 'Error updating status');
    } finally {
      setActionInProgress(false);
    }
  };

  const handleChangeRoleClick = (u: any) => {
    setSelectedUserForRole(u);
    setTargetRole(u.role);
    setRoleReason('Administrative role elevation / reassignment');
  };

  const confirmRoleChange = async () => {
    if (!selectedUserForRole) return;
    if (parentOnChangeRole) {
      parentOnChangeRole(selectedUserForRole, targetRole);
      setSelectedUserForRole(null);
      return;
    }

    if (!token) return;
    if (!roleReason.trim()) {
      alert('A valid operational rationale is required for role modification.');
      return;
    }

    try {
      setActionInProgress(true);
      const res = await fetch(`/api/v1/admin/users/${selectedUserForRole.id}/role`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          role: targetRole,
          reason: roleReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to change user role');

      setSelectedUserForRole(null);
      setRoleReason('');
      onRefresh();
    } catch (err: any) {
      alert(err.message || 'Error updating role');
    } finally {
      setActionInProgress(false);
    }
  };

  const handleDeleteClick = async (u: any) => {
    if (parentOnDeleteUser) {
      parentOnDeleteUser(u);
      return;
    }

    if (!window.confirm(`Are you sure you want to delete user ${u.name || u.email}? This action is irreversible.`)) {
      return;
    }

    if (!token) return;
    try {
      const res = await fetch(`/api/v1/admin/users/${u.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to delete user');
      onRefresh();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = search.toLowerCase().trim();
    const matchesSearch =
      !q ||
      (u.name && u.name.toLowerCase().includes(q)) ||
      (u.email && u.email.toLowerCase().includes(q)) ||
      (u.phone && u.phone.toLowerCase().includes(q));

    const matchesRole = roleFilter === 'ALL' || u.role === roleFilter;

    let matchesStatus = true;
    if (statusFilter === 'SUSPENDED') {
      matchesStatus = Boolean(u.isSuspended);
    } else if (statusFilter === 'ACTIVE') {
      matchesStatus = !u.isSuspended && (u.isActive !== false);
    }

    return matchesSearch && matchesRole && matchesStatus;
  });

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-600" />
            User Account Governance
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Manage user accounts across all roles, inspect authentication status, update authorization, and enforce security suspensions.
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

      {/* Filter and Search Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by name, email, or phone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 text-xs pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1.5 rounded-xl">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="bg-transparent text-xs font-semibold text-slate-700 dark:text-slate-300 focus:outline-none cursor-pointer"
              >
                <option value="ALL">All Roles</option>
                <option value="PATIENT">PATIENT</option>
                <option value="DRIVER">DRIVER</option>
                <option value="ADMIN_HOSPITAL">ADMIN_HOSPITAL</option>
                <option value="OPERATOR_ADMIN">OPERATOR_ADMIN</option>
                <option value="SUPER_ADMIN">SUPER_ADMIN</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1.5 rounded-xl">
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-transparent text-xs font-semibold text-slate-700 dark:text-slate-300 focus:outline-none cursor-pointer"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active Accounts</option>
                <option value="SUSPENDED">Suspended Accounts</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Users Table */}
      {loading && users.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 space-y-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
          <RefreshCw className="w-8 h-8 text-blue-500 animate-spin" />
          <p className="text-xs text-slate-400 font-medium">Loading registered system users...</p>
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="text-center py-16 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
          <Users className="w-10 h-10 text-slate-400 mx-auto mb-2 opacity-50" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">No matching user accounts</p>
          <p className="text-xs text-slate-400 mt-0.5">Try refining your search keyword or role filter</p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">User Details</th>
                  <th className="py-3 px-4">System Role</th>
                  <th className="py-3 px-4">Account Status</th>
                  <th className="py-3 px-4">Contact & Auth</th>
                  <th className="py-3 px-4 text-right">Administrative Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredUsers.map((u) => {
                  const isSuspended = Boolean(u.isSuspended);

                  return (
                    <tr
                      key={u.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      {/* Name & ID */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          {u.name || 'Anonymous User'}
                          {u.role === 'SUPER_ADMIN' && (
                            <Shield className="w-3.5 h-3.5 text-purple-500 inline" />
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                          ID: {u.id.slice(0, 12)}...
                        </div>
                      </td>

                      {/* Role Badge */}
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase ${
                            u.role === 'SUPER_ADMIN'
                              ? 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 border border-purple-300 dark:border-purple-800'
                              : u.role === 'ADMIN_HOSPITAL'
                              ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 border border-blue-300 dark:border-blue-800'
                              : u.role === 'DRIVER'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-300 dark:border-amber-800'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4">
                        {isSuspended ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">
                            <Ban className="w-3 h-3" />
                            SUSPENDED
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                            <CheckCircle className="w-3 h-3" />
                            ACTIVE
                          </span>
                        )}
                      </td>

                      {/* Contact & Auth Info */}
                      <td className="py-3 px-4">
                        <div className="text-slate-700 dark:text-slate-300">{u.email}</div>
                        {u.phone && (
                          <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1 mt-0.5">
                            <Phone className="w-3 h-3" />
                            {u.phone}
                          </div>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Role Elevate/Demote */}
                          <button
                            onClick={() => handleChangeRoleClick(u)}
                            className="p-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg transition-colors cursor-pointer"
                            title="Modify System Role"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                          </button>

                          {/* Suspend / Reactivate */}
                          <button
                            onClick={() => handleToggleSuspendClick(u)}
                            className={`p-1.5 rounded-lg border transition-all cursor-pointer inline-flex items-center gap-1 text-[11px] font-bold ${
                              isSuspended
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                            }`}
                            title={isSuspended ? 'Reactivate Account' : 'Suspend Account'}
                          >
                            {isSuspended ? (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Reactivate</span>
                              </>
                            ) : (
                              <>
                                <Ban className="w-3.5 h-3.5" />
                                <span>Suspend</span>
                              </>
                            )}
                          </button>

                          {/* Delete Account */}
                          <button
                            onClick={() => handleDeleteClick(u)}
                            className="p-1.5 bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-950/30 text-slate-500 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                            title="Delete user account"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Role Management Dialog */}
      {selectedUserForRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-purple-600" />
                Update Role: {selectedUserForRole.name || selectedUserForRole.email}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Elevating or changing a role modifies cryptographic authorization and revokes existing sessions.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Target Role
                </label>
                <select
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 text-xs px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                >
                  <option value="PATIENT">PATIENT (Citizen Emergency User)</option>
                  <option value="DRIVER">DRIVER (Ambulance Operator)</option>
                  <option value="ADMIN_HOSPITAL">ADMIN_HOSPITAL (Hospital Facility Staff)</option>
                  <option value="OPERATOR_ADMIN">OPERATOR_ADMIN (Fleet Operator)</option>
                  <option value="SUPER_ADMIN">SUPER_ADMIN (Central System Owner)</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Mandatory Operational Rationale *
                </label>
                <textarea
                  rows={2}
                  value={roleReason}
                  onChange={(e) => setRoleReason(e.target.value)}
                  placeholder="Reason for role change (logged to immutable audit log)..."
                  className="w-full bg-slate-50 dark:bg-slate-950 text-xs p-3 rounded-xl border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                disabled={actionInProgress}
                onClick={() => setSelectedUserForRole(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-xs font-semibold rounded-xl text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                disabled={actionInProgress || !roleReason.trim()}
                onClick={confirmRoleChange}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer shadow-md disabled:opacity-50"
              >
                {actionInProgress ? 'Updating...' : 'Authorize Role Change'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Suspend / Reactivate Confirmation Modal */}
      {suspendTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                {suspendTargetUser.isSuspended ? (
                  <UserCheck className="w-5 h-5 text-emerald-600" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-rose-600" />
                )}
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {suspendTargetUser.isSuspended ? 'Reactivate Account' : 'Enforce Account Suspension'}
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                User: <span className="font-semibold text-slate-800 dark:text-slate-200">{suspendTargetUser.name || suspendTargetUser.email}</span>
                {suspendTargetUser.isSuspended
                  ? ' will regain system authentication and platform access.'
                  : ' will immediately be locked out, and all active bearer JWT tokens revoked.'}
              </p>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Authorization Rationale *
              </label>
              <textarea
                rows={3}
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder="Operational justification for this security status change..."
                className="w-full bg-slate-50 dark:bg-slate-950 text-xs p-3 rounded-xl border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                disabled={actionInProgress}
                onClick={() => setSuspendTargetUser(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-xs font-semibold rounded-xl text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                disabled={actionInProgress || !suspendReason.trim()}
                onClick={confirmSuspendAction}
                className={`px-4 py-2 text-xs font-semibold rounded-xl text-white transition-colors disabled:opacity-50 ${
                  suspendTargetUser.isSuspended
                    ? 'bg-emerald-600 hover:bg-emerald-500 shadow-md shadow-emerald-600/20'
                    : 'bg-rose-600 hover:bg-rose-500 shadow-md shadow-rose-600/20'
                }`}
              >
                {actionInProgress
                  ? 'Processing...'
                  : suspendTargetUser.isSuspended
                  ? 'Confirm Reactivation'
                  : 'Enforce Suspension'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
