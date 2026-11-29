import React, { useState, useEffect } from 'react';
import {
  CheckSquare,
  Search,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  Blocks,
  UserCheck
} from 'lucide-react';
import { ApiService } from '../../services/api';
import type { PendingApproval } from '../../types';
import { StatusBadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/common/EmptyState';
import { useApp } from '../../context/AppContext';

export const MultisigApprovalsPage: React.FC = () => {
  const { user, showToast } = useApp();
  const [approvals, setApprovals] = useState<PendingApproval[]>([]);
  const [loading, setLoading] = useState(true);
  const [votingId, setVotingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [error, setError] = useState<string | null>(null);

  const fetchApprovals = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await ApiService.getApprovals();
      setApprovals(data);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load governance proposals.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchApprovals();
  }, []);

  const handleVote = async (proposalId: string, decision: 'APPROVE' | 'REJECT') => {
    setVotingId(proposalId);
    try {
      const res = await ApiService.castApprovalVote(proposalId, decision);
      showToast({
        type: res.status === 'EXECUTED' ? 'success' : 'info',
        title: res.status === 'EXECUTED' ? 'Proposal Executed On-Chain' : 'Vote Cast Successfully',
        message: res.status === 'EXECUTED'
          ? `2-of-3 threshold consensus achieved! Vehicle status updated to ${res.proposedStatus}.`
          : `Your vote (${decision}) on proposal ${proposalId} has been registered.`
      });
      fetchApprovals();
    } catch (err: unknown) {
      showToast({
        type: 'error',
        title: 'Voting Failed',
        message: (err as Error).message || 'Failed to cast approval vote.'
      });
    } finally {
      setVotingId(null);
    }
  };

  const filtered = approvals.filter(a => statusFilter === 'ALL' || a.status === statusFilter);

  return (
    <div className="space-y-6 text-left max-w-6xl mx-auto">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#243044] flex items-center gap-2">
            <CheckSquare className="w-6 h-6 text-emerald-400" />
            <span>2-of-3 Multisig Threshold Governance</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">
            Decentralized multi-signature consensus workflow required for sensitive vehicle status changes.
          </p>
        </div>

        <button
          onClick={fetchApprovals}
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

      {/* Consensus Policy Header Card */}
      <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[#101622] border-emerald-900/30">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#243044]">
              Threshold Consensus Rule: 2 of 3 Approvals Required
            </h3>
          </div>
          <p className="text-xs text-[#526174] leading-relaxed">
            Status changes (e.g. Revocation, Suspension) cannot execute until at least 2 distinct authorized approvers sign the proposal with replay-protected nonces.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-1.5 text-xs text-[#243044] font-mono focus:outline-none focus:border-emerald-500"
          >
            <option value="ALL">All Proposals</option>
            <option value="PENDING">PENDING</option>
            <option value="EXECUTED">EXECUTED</option>
            <option value="REJECTED">REJECTED</option>
          </select>
        </div>
      </div>

      {/* Proposals List */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="No governance proposals found"
          description={
            approvals.length === 0
              ? 'No multi-signature proposals have been initiated yet. Revoking a vehicle will create a proposal here.'
              : 'No proposals match the current filter.'
          }
        />
      ) : (
        <div className="space-y-4">
          {filtered.map(p => {
            const approvalsCount = p.currentApprovals?.length || 0;
            const rejectionsCount = p.rejections?.length || 0;
            const hasVoted = user && (p.currentApprovals?.includes(user.username) || p.rejections?.includes(user.username));
            const isPending = p.status === 'PENDING';
            const progressPercent = Math.min(100, Math.round((approvalsCount / p.requiredApprovals) * 100));

            return (
              <div key={p.id} className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6 transition-all">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 mb-4">
                  <div>
                    <div className="flex items-center gap-2.5 mb-1.5">
                      <span className="font-mono font-bold text-sm text-[#243044]">{p.id}</span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-950/60 text-blue-400 border border-blue-800/50">
                        {p.actionType}
                      </span>
                      <StatusBadge status={p.status} size="sm" />
                    </div>

                    <p className="text-sm font-semibold text-[#243044]">
                      Vehicle Target:{' '}
                      <span className="font-mono text-emerald-400 font-bold">{p.registrationNumber}</span>
                    </p>

                    <p className="text-xs text-[#526174] mt-1">
                      Status Transition:{' '}
                      <span className="font-mono text-[#243044]">{p.currentStatus}</span> →{' '}
                      <span className="font-mono text-red-400 font-bold">{p.proposedStatus}</span>
                    </p>
                  </div>

                  {/* Consensus Meter */}
                  <div className="bg-[#FFF9E5] p-3 rounded-lg border border-[#E8DFC1] min-w-[200px] text-right">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-[#526174] text-[10px] uppercase font-mono">Consensus:</span>
                      <span className="font-mono font-bold text-emerald-400">
                        {approvalsCount} / {p.requiredApprovals} Approvals
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-gray-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                    <p className="text-[10px] text-[#718096] mt-1 font-mono">
                      {p.totalApprovers} Total Authorized Signatories
                    </p>
                  </div>
                </div>

                {/* Justification Box */}
                <div className="bg-[#FFF9E5] p-3.5 rounded-lg border border-[#E8DFC1] text-xs text-[#243044] mb-4">
                  <span className="text-[10px] uppercase font-semibold text-[#718096] block mb-1 font-mono">
                    Statutory Justification:
                  </span>
                  <p className="italic">"{p.justification}"</p>
                </div>

                {/* Signatory Audit trail */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] font-mono text-[#526174] mb-4">
                  <div>
                    <span className="text-[#718096]">Proposed By:</span>{' '}
                    <span className="text-[#243044]">{p.proposedBy} ({p.proposerRole})</span>
                  </div>
                  <div>
                    <span className="text-[#718096]">Initiated At:</span>{' '}
                    <span className="text-[#243044]">{p.proposedAt ? new Date(p.proposedAt).toLocaleString() : '—'}</span>
                  </div>
                  <div className="col-span-1 sm:col-span-2">
                    <span className="text-[#718096]">Confirmed Approvers:</span>{' '}
                    <span className="text-emerald-400 font-semibold">
                      {approvalsCount > 0 ? p.currentApprovals.join(', ') : 'None yet'}
                    </span>
                    {rejectionsCount > 0 && (
                      <span className="text-red-400 ml-3">
                        (Rejections: {p.rejections.join(', ')})
                      </span>
                    )}
                  </div>
                  {p.txHash && (
                    <div className="col-span-1 sm:col-span-2">
                      <span className="text-[#718096]">Execution Transaction:</span>{' '}
                      <span className="text-blue-400 truncate block mt-0.5" title={p.txHash}>
                        {p.txHash}
                      </span>
                    </div>
                  )}
                </div>

                {/* Voting Actions */}
                {isPending && (
                  <div className="pt-3 border-t border-[#E8DFC1] flex items-center justify-between">
                    <span className="text-xs text-[#526174]">
                      {hasVoted ? (
                        <span className="text-emerald-400 font-semibold flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>You have already cast your vote on this proposal.</span>
                        </span>
                      ) : (
                        <span>Cast your officer vote on this pending status change:</span>
                      )}
                    </span>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleVote(p.id, 'REJECT')}
                        disabled={votingId === p.id || Boolean(hasVoted)}
                        className="px-3.5 py-1.5 rounded-lg bg-red-950/60 hover:bg-red-900/80 text-red-400 border border-red-800/60 text-xs font-semibold disabled:opacity-40 transition-colors flex items-center gap-1.5"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                      <button
                        onClick={() => handleVote(p.id, 'APPROVE')}
                        disabled={votingId === p.id || Boolean(hasVoted)}
                        className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold uppercase tracking-wider disabled:opacity-40 transition-colors flex items-center gap-1.5 shadow-xs"
                      >
                        {votingId === p.id ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            <span>Signing...</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Approve & Sign</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
