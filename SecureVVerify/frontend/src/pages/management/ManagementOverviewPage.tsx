import React, { useState, useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  Users,
  CheckSquare,
  ShieldCheck,
  AlertTriangle,
  Clock,
  ArrowRight,
  RefreshCw,
  Lock,
  UserCheck
} from 'lucide-react';
import { StatCard } from '../../components/common/StatCard';
import { StatusBadge } from '../../components/common/StatusBadge';
import { ApiService } from '../../services/api';
import type { OfficerAccount, PendingApproval } from '../../types';
import { useApp } from '../../context/AppContext';

export const ManagementOverviewPage: React.FC = () => {
  const { refreshTrigger } = useApp();
  const [officers, setOfficers] = useState<OfficerAccount[]>([]);
  const [approvals, setApprovals] = useState<PendingApproval[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [officersData, approvalsData] = await Promise.all([
        ApiService.getOfficers().catch(() => []),
        ApiService.getApprovals().catch(() => [])
      ]);
      setOfficers(officersData);
      setApprovals(approvalsData);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to fetch management telemetry.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [refreshTrigger]);

  const totalOfficers = officers.length;
  const adminCount = officers.filter(o => ['RTO_ADMIN', 'SUPER_ADMIN'].includes(o.role)).length;
  const verifierCount = officers.filter(o => o.role === 'VERIFIER').length;
  const pendingApprovalsCount = approvals.filter(a => a.status === 'PENDING').length;

  return (
    <div className="space-y-6 text-left max-w-6xl mx-auto">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#243044] flex items-center gap-2">
            <Users className="w-6 h-6 text-emerald-400" />
            <span>Administrator & Verifier Management Dashboard</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">
            Personnel Directory, Role-Based Access Control, and 2-of-3 Multisig Threshold Governance
          </p>
        </div>

        <button
          onClick={fetchData}
          disabled={loading}
          className="p-2 rounded-lg bg-[#FFF9E5] hover:bg-[#1A2434] text-[#526174] hover:text-[#243044] border border-[#E8DFC1] transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-950/40 border border-red-800/40 text-red-300 text-xs flex items-center justify-between">
          <span>{error}</span>
          <button onClick={fetchData} className="px-3 py-1 bg-red-900 text-white rounded text-xs font-semibold">
            Retry
          </button>
        </div>
      )}

      {/* Dynamic Statistics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Accounts"
          value={totalOfficers}
          icon={Users}
          sublabel="Active authorized directory"
          color="blue"
          loading={loading}
        />
        <StatCard
          label="Administrators"
          value={adminCount}
          icon={ShieldCheck}
          sublabel="RTO & Super Admins"
          color="emerald"
          loading={loading}
        />
        <StatCard
          label="Field Verifiers"
          value={verifierCount}
          icon={UserCheck}
          sublabel="Traffic enforcement officers"
          color="indigo"
          loading={loading}
        />
        <StatCard
          label="Pending 2-of-3 Approvals"
          value={pendingApprovalsCount}
          icon={CheckSquare}
          sublabel="Awaiting multisig threshold"
          color={pendingApprovalsCount > 0 ? 'amber' : 'emerald'}
          loading={loading}
        />
      </div>

      {/* Active Multisig Approvals Queue */}
      <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-semibold text-[#243044] flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-emerald-400" />
              <span>Pending Multi-Approval Governance Proposals</span>
            </h3>
            <p className="text-xs text-[#526174] mt-0.5">
              Requires 2-of-3 approver consensus before smart contract execution
            </p>
          </div>
          <NavLink
            to="/management/approvals"
            className="text-xs text-emerald-400 hover:text-emerald-300 font-medium flex items-center gap-1"
          >
            <span>Multisig Portal</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </NavLink>
        </div>

        {approvals.length === 0 ? (
          <div className="p-8 text-center text-[#718096] text-xs bg-[#FFF9E5] rounded-lg border border-[#E8DFC1]">
            No governance proposals recorded. Status changes for active vehicles will appear here.
          </div>
        ) : (
          <div className="space-y-3">
            {approvals.slice(0, 3).map(app => (
              <div
                key={app.id}
                className="p-4 rounded-lg bg-[#FFF9E5] border border-[#E8DFC1] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-mono font-bold text-[#243044]">{app.id}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-950/60 text-amber-400 border border-amber-800/50">
                      {app.actionType}
                    </span>
                    <StatusBadge status={app.status} size="sm" />
                  </div>
                  <p className="text-[#243044]">
                    Vehicle: <span className="font-mono font-bold text-emerald-400">{app.registrationNumber}</span>{' '}
                    — Target Status: <span className="font-mono text-red-400 font-semibold">{app.proposedStatus}</span>
                  </p>
                  <p className="text-[#718096] text-[11px] mt-1">
                    Proposed by: {app.proposedBy} ({app.proposerRole})
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <span className="text-[10px] text-[#526174] block font-mono">Consensus Progress:</span>
                    <span className="text-xs font-mono font-bold text-emerald-400">
                      {app.currentApprovals?.length || 0} / {app.requiredApprovals} Approvals
                    </span>
                  </div>
                  <NavLink
                    to="/management/approvals"
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors shadow-xs"
                  >
                    Vote
                  </NavLink>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Officer Directory Quick Preview */}
      <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-semibold text-[#243044]">Registered Personnel Directory</h3>
            <p className="text-xs text-[#526174] mt-0.5">Authorized system administrators, RTO inspectors, and traffic officers</p>
          </div>
          <NavLink
            to="/management/officers"
            className="text-xs text-emerald-400 hover:text-emerald-300 font-medium flex items-center gap-1"
          >
            <span>Full Directory</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </NavLink>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {officers.slice(0, 6).map(o => (
            <div key={o.username} className="p-3.5 rounded-lg bg-[#FFF9E5] border border-[#E8DFC1] text-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="font-semibold text-[#243044] truncate">{o.name}</span>
                <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                  o.role === 'SUPER_ADMIN' ? 'bg-indigo-950/60 text-indigo-400 border-indigo-800/40' :
                  o.role === 'RTO_ADMIN' ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800/40' :
                  o.role === 'APPROVER' ? 'bg-blue-950/60 text-blue-400 border-blue-800/40' :
                  'bg-gray-800 text-[#526174] border-gray-700'
                }`}>
                  {o.role}
                </span>
              </div>
              <p className="text-[11px] font-mono text-[#526174]">{o.username}</p>
              <p className="text-[10px] text-[#718096] mt-1 truncate">{o.department}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
