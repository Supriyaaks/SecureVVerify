import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  KeyRound,
  RefreshCw,
  AlertTriangle,
  Lock,
  History,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ApiService } from '../../services/api';
import type {
  GatewayGovernanceAuditItem,
  GatewayGovernanceReadiness,
  GatewayVerificationLog,
} from '../../types';
import { StatusBadge } from '../../components/common/StatusBadge';
import { GovernanceProposalList } from '../../components/governance/GovernanceProposalList';
import { GovernanceProposalDetailPanel } from '../../components/governance/GovernanceProposalDetailPanel';
import {
  formatGovernanceApiError,
  ProposalBucket,
  shortHex,
} from '../../components/governance/governanceUtils';

interface ApproverDashboardPageProps {
  defaultTab?: 'PROPOSALS' | 'HISTORY';
}

export const ApproverDashboardPage: React.FC<ApproverDashboardPageProps> = ({
  defaultTab = 'PROPOSALS',
}) => {
  const { user, refreshTrigger } = useApp();
  const [readiness, setReadiness] = useState<GatewayGovernanceReadiness | null>(null);
  const [proposals, setProposals] = useState<GatewayVerificationLog[]>([]);
  const [totalProposals, setTotalProposals] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [bucketFilter, setBucketFilter] = useState<ProposalBucket>('ALL');
  const [selectedProposalId, setSelectedProposalId] = useState<string | null>(null);
  const [auditItems, setAuditItems] = useState<GatewayGovernanceAuditItem[]>([]);
  const [activeTab, setActiveTab] = useState<'PROPOSALS' | 'HISTORY'>(defaultTab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(defaultTab);
  }, [defaultTab]);

  const loadApproverData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [readyRes, propRes, auditRes] = await Promise.all([
        ApiService.getGovernanceReadiness(),
        ApiService.getGovernanceProposals({ page, page_size: pageSize }),
        ApiService.getGovernanceAudit({ page: 1, page_size: 25 }),
      ]);
      setReadiness(readyRes);
      setProposals(propRes.items);
      setTotalProposals(propRes.total);
      setAuditItems(auditRes.items);
      if (propRes.items.length > 0 && !selectedProposalId) {
        const firstPid = propRes.items.find((i) => i.proposal_id)?.proposal_id || null;
        if (firstPid) setSelectedProposalId(firstPid);
      }
    } catch (err: unknown) {
      setError(formatGovernanceApiError(err, 'Failed to load RTO Approver workspace.'));
    } finally {
      setLoading(false);
    }
  }, [page, selectedProposalId]);

  useEffect(() => {
    loadApproverData();
  }, [loadApproverData, refreshTrigger]);

  const assignedSlot = user?.approverSlot ?? null;
  const boundWallet = user?.walletAddress ?? null;
  const person4Enabled = Boolean(readiness?.person4_enabled);
  const walletAligned = Boolean(readiness?.ready);

  const slotAlignmentDetail = (() => {
    if (!readiness) return 'Checking...';
    if (!readiness.person4_enabled) return 'Paused (PERSON4_ENABLED=false)';
    if (!assignedSlot || !boundWallet) return 'Missing Slot/Wallet Binding';
    const chainWallet = readiness.chain_approvers?.[assignedSlot - 1];
    if (chainWallet && chainWallet.toLowerCase() === boundWallet.toLowerCase() && readiness.ready) {
      return `Aligned with On-Chain Slot ${assignedSlot}`;
    }
    return readiness.reason || 'Alignment Mismatch';
  })();

  const myHistory = auditItems.filter(
    (ev) =>
      (assignedSlot && ev.approver_slot === assignedSlot) ||
      (user?.email && ev.actor_email?.toLowerCase() === user.email.toLowerCase())
  );

  return (
    <div className="space-y-6 text-[#243044] pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#243044] flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-blue-600" />
            <span>RTO Multisig Approver Console</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">
            Review eligible blockchain registration proposals and submit cryptographic approvals strictly using your authenticated server-bound approver slot.
          </p>
        </div>

        <button
          type="button"
          onClick={loadApproverData}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-white border border-[#E8DFC1] hover:border-[#B18A24] text-xs font-semibold text-[#243044] flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Authenticated Approver Identity Card (Fixed Slot — Never Editable) */}
      <div className="rounded-2xl border border-[#E8DFC1] bg-white p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-center shadow-sm">
        <div className="space-y-1">
          <div className="text-[10px] uppercase font-bold text-[#526174]">Assigned Approver Identity</div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-1 rounded-lg bg-[#FFE58A] hover:bg-[#FFF1A8] text-[#101D2B] font-bold border border-[#B18A24]/30 text-xs font-bold font-mono">
              {assignedSlot ? `Slot #${assignedSlot}` : 'Unassigned Slot'}
            </span>
            <span className="text-xs font-semibold text-white">{user?.name || user?.email}</span>
          </div>
          <div className="text-[11px] font-mono text-[#526174]">{user?.email}</div>
        </div>

        <div className="space-y-1">
          <div className="text-[10px] uppercase font-bold text-[#526174] flex items-center gap-1">
            <KeyRound className="w-3 h-3 text-blue-400" />
            <span>Bound On-Chain Wallet (Server-Enforced)</span>
          </div>
          <div className="text-xs font-mono text-[#243044] break-all">
            {boundWallet || 'Not bound'}
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-[10px] uppercase font-bold text-[#526174]">Wallet Alignment &amp; Threshold</div>
          <div className="flex items-center gap-2 flex-wrap">
            <StatusBadge
              status={!readiness ? 'UNKNOWN' : readiness.ready ? 'ACTIVE' : readiness.person4_enabled ? 'FAILED' : 'DISABLED'}
              size="sm"
            />
            <span className="text-xs font-mono font-bold text-[#243044]">
              {readiness?.required_approvals ?? 2}-of-3 Required
            </span>
          </div>
          <div className="text-[11px] text-[#526174]">{slotAlignmentDetail}</div>
        </div>
      </div>

      {/* Disabled Notice */}
      {!loading && readiness && !readiness.person4_enabled && (
        <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-800/60 text-amber-300 text-xs flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Blockchain Integration Currently Disabled (PERSON4_ENABLED=false)</p>
            <p className="mt-0.5 text-amber-300">
              Automatic blockchain proposal submission during normal vehicle verification is disabled. No new proposals are being created until an administrator enables blockchain governance integration.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Workspace Tabs */}
      <div className="flex items-center gap-2 border-b border-[#E8DFC1] pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('PROPOSALS')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
            activeTab === 'PROPOSALS'
              ? 'bg-[#FFE58A] hover:bg-[#FFF1A8] text-[#101D2B] font-bold border border-[#B18A24]/30'
              : 'bg-white border border-[#E8DFC1] text-[#243044] hover:bg-[#FFF9E5]/60 hover:text-white'
          }`}
        >
          Proposals &amp; Signing ({totalProposals})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('HISTORY')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'HISTORY'
              ? 'bg-[#FFE58A] hover:bg-[#FFF1A8] text-[#101D2B] font-bold border border-[#B18A24]/30'
              : 'bg-white border border-[#E8DFC1] text-[#243044] hover:bg-[#FFF9E5]/60 hover:text-white'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Approval History ({myHistory.length})</span>
        </button>
      </div>

      {activeTab === 'PROPOSALS' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-5">
            <GovernanceProposalList
              proposals={proposals}
              selectedProposalId={selectedProposalId}
              onSelectProposal={setSelectedProposalId}
              bucketFilter={bucketFilter}
              onBucketChange={setBucketFilter}
              page={page}
              total={totalProposals}
              pageSize={pageSize}
              onPageChange={setPage}
              loading={loading}
            />
          </div>
          <div className="xl:col-span-7">
            <GovernanceProposalDetailPanel
              proposalId={selectedProposalId}
              viewerRole="RTO_APPROVER"
              approverSlot={assignedSlot}
              approverWallet={boundWallet}
              person4Enabled={person4Enabled}
              walletAligned={walletAligned}
              onActionCompleted={loadApproverData}
            />
          </div>
        </div>
      ) : (
        <div className="admin-surface-card rounded-2xl border border-[#E8DFC1] bg-white min-w-0 w-full overflow-hidden p-4 sm:p-5 space-y-3 shadow-sm">
          <h2 className="text-sm font-bold text-white">Your Slot Approval &amp; Execution History</h2>
          {myHistory.length === 0 ? (
            <p className="text-xs text-[#718096] py-6 text-center">
              No approval or governance actions recorded for Slot #{assignedSlot ?? '—'} yet.
            </p>
          ) : (
            <>
              <div className="md:hidden space-y-3">
                {myHistory.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-[#E8DFC1] bg-[#FFF9E5] p-3.5 space-y-2.5 text-xs min-w-0"
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#718096]">
                          Action
                        </span>
                        <span className="font-mono font-semibold text-white break-words">
                          {ev.action}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#718096]">
                          Block
                        </span>
                        <span className="font-mono text-[11px] text-[#243044]">
                          {ev.block_number ?? '—'}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 min-w-0 pt-2 border-t border-slate-200/80">
                      <div className="min-w-0">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#718096]">
                          Proposal
                        </span>
                        <span className="font-mono text-[11px] text-[#243044] break-all">
                          {shortHex(ev.proposal_id, 10, 6)}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#718096]">
                          Transaction Hash
                        </span>
                        <span className="font-mono text-[11px] text-[#526174] break-all">
                          {shortHex(ev.transaction_hash, 10, 6)}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#718096]">
                          Details
                        </span>
                        <p className="text-[#243044] break-words leading-relaxed">{ev.details}</p>
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#718096]">
                          Timestamp
                        </span>
                        <span className="text-[11px] text-[#718096] break-words">
                          {ev.created_at ? new Date(ev.created_at).toLocaleString() : '—'}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FFF9E5] border-b border-[#E8DFC1] text-[10px] uppercase text-[#526174] font-mono">
                    <tr>
                      <th className="py-2.5 px-3">Action</th>
                      <th className="py-2.5 px-3">Proposal</th>
                      <th className="py-2.5 px-3">Transaction Hash</th>
                      <th className="py-2.5 px-3">Block</th>
                      <th className="py-2.5 px-3">Details</th>
                      <th className="py-2.5 px-3">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8DFC1]">
                    {myHistory.map((ev) => (
                      <tr key={ev.id} className="hover:bg-[#FFF9E5]/60 text-[#243044]">
                        <td className="py-2.5 px-3 font-mono font-semibold text-white">{ev.action}</td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-[#243044]">
                          {shortHex(ev.proposal_id, 10, 6)}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-[#526174]">
                          {shortHex(ev.transaction_hash, 10, 6)}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-[#526174]">
                          {ev.block_number ?? '—'}
                        </td>
                        <td className="py-2.5 px-3 text-[#243044]">{ev.details}</td>
                        <td className="py-2.5 px-3 text-[11px] text-[#718096] whitespace-nowrap">
                          {ev.created_at ? new Date(ev.created_at).toLocaleString() : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
