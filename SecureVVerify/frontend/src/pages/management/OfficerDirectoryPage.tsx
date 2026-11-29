import React, { useState, useEffect } from 'react';
import {
  Users,
  Search,
  Filter,
  ShieldCheck,
  RefreshCw,
  UserCheck,
  Building2,
  Lock
} from 'lucide-react';
import { ApiService } from '../../services/api';
import type { OfficerAccount } from '../../types';
import { EmptyState } from '../../components/common/EmptyState';

export const OfficerDirectoryPage: React.FC = () => {
  const [officers, setOfficers] = useState<OfficerAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [error, setError] = useState<string | null>(null);

  const fetchOfficers = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await ApiService.getOfficers();
      setOfficers(data);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load officer directory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOfficers();
  }, []);

  const filtered = officers.filter(o => {
    const term = search.toLowerCase();
    const matchesSearch = !search ||
      o.name.toLowerCase().includes(term) ||
      o.username.toLowerCase().includes(term) ||
      o.department.toLowerCase().includes(term);

    const matchesRole = roleFilter === 'ALL' || o.role === roleFilter;

    return matchesSearch && matchesRole;
  });

  return (
    <div className="space-y-6 text-left max-w-6xl mx-auto">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#243044] flex items-center gap-2">
            <Users className="w-6 h-6 text-emerald-400" />
            <span>Authorized Personnel Directory</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">
            Registered regional transport officers, multi-approval signatories, and field verifiers.
          </p>
        </div>

        <button
          onClick={fetchOfficers}
          disabled={loading}
          className="p-2 rounded-lg bg-[#FFF9E5] hover:bg-[#1A2434] text-[#526174] hover:text-[#243044] border border-[#E8DFC1] transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-950/40 border border-red-800/40 text-red-300 text-xs">
          {error}
        </div>
      )}

      {/* Search & Filter */}
      <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-4 flex flex-col md:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-[#718096] absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by officer name, username, or jurisdiction..."
            className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg pl-9 pr-3 py-2 text-xs text-[#243044] placeholder-gray-500 focus:outline-none focus:border-emerald-500 font-mono"
          />
        </div>

        <div className="w-full md:w-auto">
          <select
            value={roleFilter}
            onChange={e => setRoleFilter(e.target.value)}
            className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] font-mono focus:outline-none focus:border-emerald-500"
          >
            <option value="ALL">All Roles</option>
            <option value="SUPER_ADMIN">SUPER_ADMIN (System Super Admin)</option>
            <option value="RTO_ADMIN">RTO_ADMIN (Vehicle Administrator)</option>
            <option value="APPROVER">APPROVER (Multisig Signatory)</option>
            <option value="VERIFIER">VERIFIER (Traffic Verifier)</option>
          </select>
        </div>
      </div>

      {/* Directory Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No personnel found"
          description="No officer accounts match the selected search criteria."
        />
      ) : (
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E8DFC1] text-[10px] uppercase font-semibold text-[#526174] font-mono bg-[#101622]">
                  <th className="py-3 px-4">Officer Name</th>
                  <th className="py-3 px-4">Username</th>
                  <th className="py-3 px-4">Role Classification</th>
                  <th className="py-3 px-4">Jurisdiction / Department</th>
                  <th className="py-3 px-4">Account Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F293D]">
                {filtered.map(o => (
                  <tr key={o.username} className="hover:bg-[#FFF9E5] transition-colors">
                    <td className="py-3.5 px-4 font-semibold text-[#243044]">
                      {o.name}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-emerald-400">
                      {o.username}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded border ${
                        o.role === 'SUPER_ADMIN' ? 'bg-indigo-950/60 text-indigo-400 border-indigo-800/40' :
                        o.role === 'RTO_ADMIN' ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800/40' :
                        o.role === 'APPROVER' ? 'bg-blue-950/60 text-blue-400 border-blue-800/40' :
                        'bg-gray-800 text-[#243044] border-gray-700'
                      }`}>
                        {o.role}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-[#243044]">
                      {o.department}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-mono text-emerald-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        ACTIVE
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
