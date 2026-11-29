import React, { useCallback, useEffect, useState } from 'react';
import {
  Blocks,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  Users,
  FileSearch,
  Lock,
} from 'lucide-react';
import { ApiService } from '../../services/api';
import type {
  GatewayGovernanceAuditItem,
  GatewayGovernanceReadiness,
  GatewayUserProfile,
  GatewayVerificationLog,
} from '../../types';
import { StatusBadge } from '../../components/common/StatusBadge';
import { GovernanceProposalList } from '../../components/governance/GovernanceProposalList';
import { GovernanceProposalDetailPanel } from '../../components/governance/GovernanceProposalDetailPanel';
import {
  categorizeProposalStatus,
  formatGovernanceApiError,
  ProposalBucket,
  shortHex,
} from '../../components/governance/governanceUtils';
import { useApp } from '../../context/AppContext';

export const AdminGovernancePage: React.FC = () => {
  const { refreshTrigger } = useApp();
  const [readiness, setReadiness] = useState<GatewayGovernanceReadiness | null>(null);
  const [bridgeUpstreamStatus, setBridgeUpstreamStatus] = useState<string>('unknown');
  const [proposals, setProposals] = useState<GatewayVerificationLog[]>([]);
  const [totalProposals, setTotalProposals] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [bucketFilter, setBucketFilter] = useState<ProposalBucket>('ALL');
  const [selectedProposalId, setSelectedProposalId] = useState<string | null>(null);
  const [approverUsers, setApproverUsers] = useState<GatewayUserProfile[]>([]);
  const [auditItems, setAuditItems] = useState<GatewayGovernanceAuditItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadGovernance = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [readyRes, gwReadyRes, propRes, usersRes, auditRes] = await Promise.all([
        ApiService.getGovernanceReadiness(),
        ApiService.checkGatewayReady().catch(() => null),
        ApiService.getGovernanceProposals({ page, page_size: pageSize }),
        ApiService.adminListUsers({ role: 'RTO_APPROVER' }).catch(() => []),
        ApiService.getGovernanceAudit({ page: 1, page_size: 15 }),
      ]);
      setReadiness(readyRes);
      setBridgeUpstreamStatus(gwReadyRes?.upstreams?.person4_blockchain || 'unknown');
      setProposals(propRes.items);
      setTotalProposals(propRes.total);
      setApproverUsers(usersRes);
      setAuditItems(auditRes.items);
      if (propRes.items.length > 0 && !selectedProposalId) {
        const firstPid = propRes.items.find((i) => i.proposal_id)?.proposal_id || null;
        if (firstPid) setSelectedProposalId(firstPid);
      }
    } catch (err: unknown) {
      setError(formatGovernanceApiError(err, 'Failed to load blockchain governance status.'));
    } finally {
      setLoading(false);
    }
  }, [page, selectedProposalId]);

  useEffect(() => {
    loadGovernance();
  }, [loadGovernance, refreshTrigger]);

  const bucketCounts = proposals.reduce(
    (acc, row) => {
      acc[categorizeProposalStatus(row)] += 1;
      return acc;
    },
    { PENDING: 0, APPROVED: 0, EXECUTED: 0, FAILED_EXPIRED: 0 }
  );

  const person4Enabled = Boolean(readiness?.person4_enabled);
  const walletAligned = Boolean(readiness?.ready);

  return (
    <div className="space-y-6 text-[#243044] pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#243044] flex items-center gap-2">
            <Blocks className="w-6 h-6 text-blue-400" />
            <span>Blockchain Governance</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">
            2-of-3 multisignature oversight for VerificationProofRegistry &amp; MultisigGovernance. RTO Admin inspects alignment and executes ready proposals; approvals require independent RTO_APPROVER accounts.
          </p>
        </div>

        <button
          type="button"
          onClick={loadGovernance}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-white border border-[#E8DFC1] text-xs font-semibold text-[#243044] flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-blue-400 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Governance</span>
        </button>
      </div>

      {/* Automatic Submission Safety Banner */}
      {!loading && readiness && !readiness.person4_enabled && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Automatic Blockchain Submission Disabled (PERSON4_ENABLED=false)</p>
            <p className="mt-0.5 text-amber-800">
              Ordinary vehicle verifications (OCR and manual) continue to use ANPR, Registry, and Privacy services without creating automatic blockchain proposals.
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

      {/* Top Governance Readiness & Contract Metadata */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#526174] uppercase tracking-wider">Governance Readiness</span>
            <ShieldCheck className="w-4 h-4 text-blue-600" />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <StatusBadge
              status={!readiness ? 'UNKNOWN' : readiness.ready ? 'ACTIVE' : readiness.person4_enabled ? 'FAILED' : 'DISABLED'}
              size="sm"
            />
            <span className="text-xs font-mono text-[#526174]">
              Bridge /ready: {bridgeUpstreamStatus}
            </span>
          </div>
          <p className="text-[11px] text-[#526174]">
            {loading && !readiness
              ? 'Loading governance readiness...'
              : readiness?.ready
              ? 'All 3 approver slots align with deployed MultisigGovernance contract.'
              : readiness?.reason || 'Governance is not ready.'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-5 space-y-2 text-xs">
          <div className="text-xs font-bold text-[#526174] uppercase tracking-wider">Contract Configuration</div>
          <div className="space-y-1">
            <div>
              <span className="text-[#526174]">Approval Threshold: </span>
              <span className="font-mono font-bold text-[#243044]">
                {readiness?.required_approvals ?? 2} of 3
              </span>
            </div>
            <div>
              <span className="text-[#526174]">Chain ID / Network: </span>
              <span className="font-mono text-[#243044]">
                Not exposed on Gateway /governance/readiness
              </span>
            </div>
            <div>
              <span className="text-[#526174]">Registry: </span>
              <span
                className={`font-mono text-[11px] text-[#243044] ${
                  readiness?.registry_address ? 'break-all' : 'break-normal'
                }`}
              >
                {readiness?.registry_address || 'Unavailable (PERSON4_ENABLED=false)'}
              </span>
            </div>
            <div>
              <span className="text-[#526174]">Governance: </span>
              <span
                className={`font-mono text-[11px] text-[#243044] ${
                  readiness?.governance_address ? 'break-all' : 'break-normal'
                }`}
              >
                {readiness?.governance_address || 'Unavailable (PERSON4_ENABLED=false)'}
              </span>
            </div>
          </div>
        </div>

        {/* Proposal Summary Buckets */}
        <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-5 space-y-2.5">
          <div className="text-xs font-bold text-[#526174] uppercase tracking-wider">Proposal Pipeline Summary</div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-[#FFF9E5] border border-[#E8DFC1]">
              <div className="text-[10px] text-[#526174] font-semibold">Pending</div>
              <div className="text-lg font-bold text-[#243044] font-mono">{bucketCounts.PENDING}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-blue-500/10 border border-blue-500/30">
              <div className="text-[10px] text-blue-300 font-semibold">Approved / Ready</div>
              <div className="text-lg font-bold text-blue-400 font-mono">{bucketCounts.APPROVED}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
              <div className="text-[10px] text-emerald-400 font-semibold">Executed</div>
              <div className="text-lg font-bold text-emerald-400 font-mono">{bucketCounts.EXECUTED}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30">
              <div className="text-[10px] text-rose-400 font-semibold">Failed / Expired</div>
              <div className="text-lg font-bold text-rose-400 font-mono">{bucketCounts.FAILED_EXPIRED}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Three Approver Slots & Alignment */}
      <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-5 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-sm font-bold text-[#243044] flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-400" />
            <span>Multisig Approver Slots (3 Fixed Slots)</span>
          </h2>
          <span className="text-[11px] font-mono text-[#526174]">
            Active RTO_APPROVER accounts in Gateway: {approverUsers.filter((u) => u.status === 'ACTIVE').length} / 3
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {([1, 2, 3] as const).map((slotNum) => {
            const slotMeta = readiness?.provisioned_slots?.[String(slotNum)];
            const chainWallet = readiness?.chain_approvers?.[slotNum - 1];
            const matchedUser =
              (slotMeta && approverUsers.find((u) => u.email.toLowerCase() === slotMeta.email.toLowerCase())) ||
              approverUsers.find((u) => u.email.toLowerCase() === `approver${slotNum}@rto.gov.in`);

            const walletAlignedForSlot =
              Boolean(slotMeta?.wallet_address && chainWallet && slotMeta.wallet_address.toLowerCase() === chainWallet.toLowerCase());

            return (
              <div key={slotNum} className="p-3.5 rounded-xl border border-[#E8DFC1] bg-[#FFF9E5]/70 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#243044]">Approver Slot {slotNum}</span>
                  <StatusBadge status={matchedUser?.status || (slotMeta ? 'ACTIVE' : 'NOT_SUBMITTED')} size="sm" />
                </div>
                <div className="font-mono text-[11px] text-[#243044] truncate">
                  Email: {slotMeta?.email || matchedUser?.email || 'Not configured'}
                </div>
                <div className="font-mono text-[11px] text-[#526174] break-all">
                  Bound Wallet: {slotMeta?.wallet_address || (person4Enabled ? 'Missing' : 'Visible when PERSON4_ENABLED=true')}
                </div>
                {chainWallet && (
                  <div className="text-[10px] font-mono text-[#526174] break-all">
                    On-Chain Slot {slotNum}: {shortHex(chainWallet, 10, 8)} •{' '}
                    <span className={walletAlignedForSlot ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                      {walletAlignedForSlot ? 'ALIGNED' : 'MISMATCH'}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Proposal List + Detailed Inspection */}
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
            viewerRole="RTO_ADMIN"
            person4Enabled={person4Enabled}
            walletAligned={walletAligned}
            onActionCompleted={loadGovernance}
          />
        </div>
      </div>

      {/* Recent Governance Audit Log */}
      <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-5 space-y-3">
        <h2 className="text-sm font-bold text-[#243044] flex items-center gap-2">
          <FileSearch className="w-4 h-4 text-blue-600" />
          <span>Recent Governance Audit Log</span>
        </h2>
        {auditItems.length === 0 ? (
          <p className="text-xs text-[#526174]">No governance audit events recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FFF9E5] border-b border-[#E8DFC1] text-[10px] uppercase text-[#526174]">
                <tr>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Actor</th>
                  <th className="py-2.5 px-3">Slot / Wallet</th>
                  <th className="py-2.5 px-3">Proposal</th>
                  <th className="py-2.5 px-3">Details</th>
                  <th className="py-2.5 px-3">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8DFC1]">
                {auditItems.map((ev) => (
                  <tr key={ev.id} className="hover:bg-[#FFF9E5]/70">
                    <td className="py-2.5 px-3 font-mono font-semibold text-[#243044]">{ev.action}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-[#243044]">
                      {ev.actor_email || 'SYSTEM'} ({ev.actor_role})
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-[#526174]">
                      {ev.approver_slot ? `Slot ${ev.approver_slot}` : '—'}
                      {ev.wallet_address ? ` (${shortHex(ev.wallet_address, 8, 6)})` : ''}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-[#526174]">
                      {shortHex(ev.proposal_id, 10, 6)}
                    </td>
                    <td className="py-2.5 px-3 text-[#243044]">{ev.details}</td>
                    <td className="py-2.5 px-3 text-[11px] text-[#526174] whitespace-nowrap">
                      {ev.created_at ? new Date(ev.created_at).toLocaleString() : '—'}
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
