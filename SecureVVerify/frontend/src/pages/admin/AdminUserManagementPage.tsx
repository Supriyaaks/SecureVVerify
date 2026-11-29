import React, { useEffect, useState, useCallback } from 'react';
import { Users, Search, RefreshCw, ShieldCheck, UserX, UserCheck } from 'lucide-react';
import { ApiService } from '../../services/api';
import type { GatewayUserProfile } from '../../types';
import { useApp } from '../../context/AppContext';

export const AdminUserManagementPage: React.FC = () => {
  const { showToast } = useApp();
  const [users, setUsers] = useState<GatewayUserProfile[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await ApiService.adminListUsers({ search, status: statusFilter });
      setUsers(list);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load registered accounts.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const toggleStatus = async (u: GatewayUserProfile) => {
    const nextStatus = u.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    try {
      await ApiService.adminUpdateUserStatus(u.id, nextStatus);
      showToast({
        type: 'success',
        title: 'Account Updated',
        message: `${u.email} is now ${nextStatus}.`,
      });
      loadUsers();
    } catch (err: unknown) {
      showToast({ type: 'error', title: 'Action Failed', message: (err as Error).message });
    }
  };

  return (
    <div className="space-y-6 text-[#243044] pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#243044] flex items-center gap-2">
            <Users className="w-6 h-6 text-blue-600" />
            <span>User Management</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">
            Registered Verifier accounts and the provisioned RTO Administrator account. Passwords and secrets are never exposed.
          </p>
        </div>

        <button
          type="button"
          onClick={loadUsers}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-white border border-[#E8DFC1] text-xs font-semibold text-[#243044] flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#526174] absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or email..."
            className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl pl-9 pr-3 py-2 text-xs text-[#243044]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl px-3 py-2 text-xs text-[#243044]"
        >
          <option value="ALL">All Account Statuses</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="DISABLED">DISABLED</option>
        </select>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>
      )}

      <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm overflow-hidden">
        {users.length === 0 && !loading ? (
          <div className="p-10 text-center text-xs text-[#526174]">No user accounts found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FFF9E5] border-b border-[#E8DFC1] text-[10px] uppercase font-semibold text-[#526174]">
                <tr>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Account Status</th>
                  <th className="py-3 px-4">Registration Date</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8DFC1]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#FFF9E5]/80">
                    <td className="py-3 px-4 font-semibold text-[#243044]">{u.full_name}</td>
                    <td className="py-3 px-4 font-mono text-[#243044]">{u.email}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold ${
                          u.role === 'RTO_ADMIN'
                            ? 'bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 border border-indigo-500/30'
                            : 'bg-blue-500/10 text-blue-300 border border-blue-500/30'
                        }`}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          u.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[#526174]">
                      {u.created_at ? new Date(u.created_at).toLocaleDateString() : '—'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {u.role === 'RTO_ADMIN' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#526174]">
                          <ShieldCheck className="w-3.5 h-3.5" /> Protected Admin
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleStatus(u)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                            u.status === 'ACTIVE'
                              ? 'bg-rose-50 hover:bg-rose-100 text-rose-700'
                              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {u.status === 'ACTIVE' ? (
                            <>
                              <UserX className="w-3.5 h-3.5" />
                              <span>Disable</span>
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Enable</span>
                            </>
                          )}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
