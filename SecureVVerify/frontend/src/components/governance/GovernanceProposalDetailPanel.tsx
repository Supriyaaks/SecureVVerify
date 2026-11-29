import React, { useEffect, useState, useCallback } from 'react';
import {
  CheckCircle2,
  Clock,
  ShieldAlert,
  Lock,
  Blocks,
  RefreshCw,
  AlertTriangle,
  FileSearch,
  CheckCheck,
} from 'lucide-react';
import { ApiService } from '../../services/api';
import type {
  GatewayGovernanceProposalDetailResponse,
  GatewayGovernanceProofResponse,
} from '../../types';
import { StatusBadge } from '../common/StatusBadge';
import { formatEpochSeconds, formatGovernanceApiError, shortHex } from './governanceUtils';

interface GovernanceProposalDetailPanelProps {
  proposalId: string | null;
  viewerRole: 'RTO_ADMIN' | 'RTO_APPROVER';
  approverSlot?: number | null;
  approverWallet?: string | null;
  person4Enabled: boolean;
  walletAligned: boolean;
  onActionCompleted: () => void;
}

export const GovernanceProposalDetailPanel: React.FC<GovernanceProposalDetailPanelProps> = ({
  proposalId,
  viewerRole,
  approverSlot,
  approverWallet,
  person4Enabled,
  walletAligned,
  onActionCompleted,
}) => {
  const [detail, setDetail] = useState<GatewayGovernanceProposalDetailResponse | null>(null);
  const [proof, setProof] = useState<GatewayGovernanceProofResponse | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [confirmApproveOpen, setConfirmApproveOpen] = useState(false);
  const [actionNote, setActionNote] = useState('');
  const [submittingAction, setSubmittingAction] = useState<'APPROVE' | 'EXECUTE' | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (!proposalId) {
      setDetail(null);
      setProof(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    setProofError(null);
    try {
      const res = await ApiService.getGovernanceProposalDetail(proposalId);
      setDetail(res);

      const vid = res.record?.verification_id || res.on_chain?.verification_id;
      const rawCommitment = res.record?.sha256_commitment || res.on_chain?.commitment_hash;
      const commitment =
        rawCommitment && !rawCommitment.startsWith('0x') ? `0x${rawCommitment}` : rawCommitment;
      if (person4Enabled && vid) {
        try {
          const proofRes = await ApiService.getGovernanceProof(vid, commitment || undefined);
          setProof(proofRes);
        } catch (proofErr: unknown) {
          setProof(null);
          setProofError(formatGovernanceApiError(proofErr, 'Unable to read on-chain proof state.'));
        }
      } else {
        setProof(null);
      }
    } catch (err: unknown) {
      setError(formatGovernanceApiError(err, 'Failed to load proposal details.'));
    } finally {
      setLoading(false);
    }
  }, [proposalId, person4Enabled]);

  useEffect(() => {
    setConfirmApproveOpen(false);
    setActionNote('');
    setActionSuccess(null);
    setActionError(null);
    loadDetail();
  }, [loadDetail]);

  if (!proposalId) {
    return (
      <div className="admin-surface-card p-6 text-center text-xs text-slate-500">
        Select a governance proposal from the list to inspect details, cryptographic references, 2-of-3 slot progress, and on-chain status.
      </div>
    );
  }

  if (loading && !detail) {
    return (
      <div className="admin-surface-card p-6 space-y-3">
        <div className="h-5 w-48 rounded bg-slate-200 animate-pulse" />
        <div className="h-20 w-full rounded bg-slate-200/80 animate-pulse" />
        <div className="h-16 w-full rounded bg-slate-200/80 animate-pulse" />
      </div>
    );
  }

  if (error && !detail) {
    return (
      <div className="admin-surface-card p-5 border-rose-200 bg-rose-50/70 text-xs text-rose-800 space-y-2">
        <div className="font-bold flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-rose-600" />
          <span>Unable to Load Proposal</span>
        </div>
        <p>{error}</p>
      </div>
    );
  }

  const rec = detail?.record || null;
  const onChain = detail?.on_chain || null;
  const approvalCount = onChain?.approval_count ?? rec?.approval_count ?? 0;
  const requiredApprovals = onChain?.required_approvals ?? rec?.required_approvals ?? 2;
  const currentStatus =
    detail?.on_chain_error
      ? (rec?.blockchain_status === 'CONFIRMED' ? 'CONFIRMED' : 'FAILED')
      : rec?.blockchain_status || (onChain?.executed ? 'CONFIRMED' : onChain?.state || 'UNKNOWN');
  const isConfirmed = Boolean(rec?.blockchain_confirmed || onChain?.executed || currentStatus === 'CONFIRMED');
  const isExpired = Boolean(onChain?.expired || currentStatus === 'EXPIRED');
  const isCancelled = Boolean(onChain?.cancelled || currentStatus === 'CANCELLED');
  const isTxPending = currentStatus === 'TRANSACTION_SUBMITTED' && !isConfirmed;
  const isReadyToExecute = approvalCount >= requiredApprovals && !isConfirmed && !isExpired && !isCancelled;

  const ownSlotApprovedOnChain = Boolean(
    approverSlot && onChain?.approvers_by_slot?.[String(approverSlot)]?.approved
  );
  const ownSlotApprovedInAudit = Boolean(
    approverSlot &&
      detail?.audit_events?.some(
        (ev) => ev.action === 'PROPOSAL_APPROVED' && ev.approver_slot === approverSlot
      )
  );
  const alreadyApprovedByOwnSlot = ownSlotApprovedOnChain || ownSlotApprovedInAudit;

  const canCurrentApproverApprove =
    viewerRole === 'RTO_APPROVER' &&
    Boolean(approverSlot && [1, 2, 3].includes(approverSlot)) &&
    person4Enabled &&
    walletAligned &&
    Boolean(onChain) &&
    !detail?.on_chain_error &&
    !alreadyApprovedByOwnSlot &&
    !isConfirmed &&
    !isExpired &&
    !isCancelled &&
    !isReadyToExecute;

  const canExecute =
    person4Enabled &&
    walletAligned &&
    Boolean(onChain) &&
    !detail?.on_chain_error &&
    isReadyToExecute &&
    !isTxPending &&
    viewerRole === 'RTO_ADMIN';

  const handleConfirmApprove = async () => {
    if (!proposalId || submittingAction !== null || !canCurrentApproverApprove) return;
    setSubmittingAction('APPROVE');
    setActionSuccess(null);
    setActionError(null);
    try {
      const res = await ApiService.approveGovernanceProposal(proposalId, actionNote);
      setConfirmApproveOpen(false);
      setActionNote('');
      setActionSuccess(
        `Slot #${res.approver_slot} approval recorded (${res.approval_count}/${res.required_approvals}). Status: ${res.blockchain_status}.`
      );
      await loadDetail();
      onActionCompleted();
    } catch (err: unknown) {
      setActionError(formatGovernanceApiError(err, 'Failed to submit approval.'));
      await loadDetail();
    } finally {
      setSubmittingAction(null);
    }
  };

  const handleExecute = async () => {
    if (!proposalId || submittingAction !== null || !canExecute) return;
    setSubmittingAction('EXECUTE');
    setActionSuccess(null);
    setActionError(null);
    try {
      const res = await ApiService.executeGovernanceProposal(proposalId, actionNote);
      setActionNote('');
      setActionSuccess(
        res.transaction_confirmed
          ? `Executed and confirmed on-chain in block ${res.block_number ?? 'N/A'} (${res.transaction_hash ? shortHex(res.transaction_hash) : 'hash recorded'}).`
          : res.message || `Execution submitted with status ${res.blockchain_status}.`
      );
      await loadDetail();
      onActionCompleted();
    } catch (err: unknown) {
      setActionError(formatGovernanceApiError(err, 'Failed to execute approved proposal.'));
      await loadDetail();
    } finally {
      setSubmittingAction(null);
    }
  };

  const progressPct = Math.min(100, Math.round((approvalCount / Math.max(1, requiredApprovals)) * 100));

  return (
    <div className="rounded-2xl border border-[#E8DFC1] bg-[#FFFFFF] p-5 space-y-5 text-[#243044] shadow-md shadow-[#243044]/5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#E8DFC1] pb-4">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#1E40AF] bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 rounded-md">
              {onChain?.operation_type || 'REGISTER_PROOF'}
            </span>
            <StatusBadge status={currentStatus} size="sm" />
            {isTxPending && (
              <span className="text-[10px] font-mono text-[#92400E] bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded">
                Pending Confirmation
              </span>
            )}
          </div>
          <h3 className="text-sm font-bold text-[#243044] break-all font-mono">
            Proposal: {detail?.proposal_id}
          </h3>
          {rec?.masked_plate && (
            <p className="text-xs text-[#718096]">
              Masked Plate: <span className="font-mono font-semibold text-[#243044]">{rec.masked_plate}</span>
              {' • '}
              Classification: <span className="font-mono text-[#526174]">{rec.classification}</span>
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={loadDetail}
          disabled={loading}
          className="px-3 py-1.5 rounded-lg border border-[#E8DFC1] bg-[#FFF9E5]/80 hover:bg-slate-800 text-xs font-semibold text-[#243044] flex items-center gap-1.5 cursor-pointer self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#B18A24] ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Progress & 2-of-3 Status */}
      <div className="p-4 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1] space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#526174]">2-of-3 Multisignature Approval Progress</span>
          <span className="font-mono font-bold text-[#243044]">
            {approvalCount} / {requiredApprovals} approvals
          </span>
        </div>
        <div className="w-full h-2.5 bg-[#E8DFC1] rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${
              isConfirmed
                ? 'bg-emerald-500'
                : approvalCount >= requiredApprovals
                ? 'bg-blue-600'
                : 'bg-amber-500'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <p className="text-[11px] text-[#718096]">
          {isConfirmed
            ? 'Proposal has been executed and confirmed on-chain with registry commitment verification.'
            : isExpired
            ? 'Proposal has expired and can no longer be approved or executed.'
            : isCancelled
            ? 'Proposal has been cancelled.'
            : approvalCount >= requiredApprovals
            ? 'Two distinct approvals collected — ready for on-chain execution.'
            : approvalCount === 1
            ? '1 of 2 required approvals recorded — awaiting a second distinct approver slot.'
            : '0 approvals recorded — awaiting two distinct approver signatures.'}
        </p>

        {/* Per-Slot Signer State (when bridge returns on_chain details) */}
        {onChain?.approvers_by_slot && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
            {(['1', '2', '3'] as const).map((slotKey) => {
              const slotInfo = onChain.approvers_by_slot[slotKey];
              if (!slotInfo) return null;
              return (
                <div
                  key={slotKey}
                  className={`p-2.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                    slotInfo.approved
                      ? 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
                      : 'bg-[#FFFFFF] border-[#E8DFC1] text-[#718096]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[#243044]">Slot {slotKey}</div>
                    <div className="font-mono text-[10px] truncate text-[#718096]" title={slotInfo.address}>
                      {shortHex(slotInfo.address, 8, 6)}
                    </div>
                  </div>
                  {slotInfo.approved ? (
                    <CheckCircle2 className="w-4 h-4 text-[#166534] shrink-0" />
                  ) : (
                    <Clock className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Privacy-Safe Identifiers & Blockchain Telemetry */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="p-3 rounded-xl border border-[#E8DFC1] bg-[#FFF9E5] space-y-1">
          <div className="text-[10px] uppercase font-bold text-[#718096]">Verification Reference (Privacy-Safe)</div>
          <div className="font-mono text-[11px] text-[#243044] break-all">
            {rec?.verification_id || onChain?.verification_id || '—'}
          </div>
        </div>
        <div className="p-3 rounded-xl border border-[#E8DFC1] bg-[#FFF9E5] space-y-1">
          <div className="text-[10px] uppercase font-bold text-[#718096]">Proposal Expiry</div>
          <div className="font-mono text-[11px] text-[#243044]">
            {onChain?.expires_at
              ? formatEpochSeconds(onChain.expires_at)
              : detail?.on_chain_error
              ? `Unavailable (${detail.on_chain_error})`
              : 'Unavailable while Blockchain Governance bridge is disabled or offline'}
          </div>
        </div>
        <div className="p-3 rounded-xl border border-[#E8DFC1] bg-[#FFF9E5] space-y-1 md:col-span-2">
          <div className="text-[10px] uppercase font-bold text-[#718096] flex items-center gap-1">
            <Lock className="w-3 h-3 text-[#B18A24]" />
            <span>SHA-256 Commitment Reference (Integrity Hash — Not a Zero-Knowledge Proof)</span>
          </div>
          <div className="font-mono text-[11px] text-[#243044] break-all">
            {rec?.sha256_commitment || onChain?.commitment_hash || '—'}
          </div>
        </div>
        <div className="p-3 rounded-xl border border-[#E8DFC1] bg-[#FFF9E5] space-y-1">
          <div className="text-[10px] uppercase font-bold text-[#718096]">Transaction Hash</div>
          <div className="font-mono text-[11px] text-[#243044] break-all">
            {rec?.blockchain_tx_hash || 'Pending execution'}
          </div>
        </div>
        <div className="p-3 rounded-xl border border-[#E8DFC1] bg-[#FFF9E5] space-y-1">
          <div className="text-[10px] uppercase font-bold text-[#718096]">Block Number & Confirmation</div>
          <div className="font-mono text-[11px] text-[#243044]">
            {rec?.blockchain_block_number !== null && rec?.blockchain_block_number !== undefined
              ? `Block #${rec.blockchain_block_number}`
              : 'No block recorded yet'}
            {' • '}
            <span className={isConfirmed ? 'text-[#166534] font-bold' : 'text-[#718096]'}>
              {isConfirmed ? 'CONFIRMED' : 'NOT_CONFIRMED'}
            </span>
          </div>
        </div>
      </div>

      {/* On-chain Registry Proof Read-Back */}
      {(proof || proofError) && (
        <div className="p-3.5 rounded-xl border border-[#E8DFC1] bg-[#FFF9E5] text-xs space-y-1.5">
          <div className="font-bold text-[#243044] flex items-center gap-1.5">
            <Blocks className="w-4 h-4 text-[#B18A24]" />
            <span>On-Chain Registry Proof Read-Back</span>
          </div>
          {proofError ? (
            <p className="text-[#92400E] text-[11px]">{proofError}</p>
          ) : proof && (
            <div className="text-[11px] text-[#526174] space-y-1 font-mono">
              <div>Anchored in Registry: {proof.exists ? 'YES' : 'NO (Not yet executed)'}</div>
              {proof.exists && (
                <>
                  <div>Revoked: {proof.revoked ? 'YES' : 'NO'}</div>
                  {proof.commitment_check && (
                    <div>
                      Commitment Match: {proof.commitment_check.matches ? 'MATCHES' : 'MISMATCH'} (isValid:{' '}
                      {String(proof.commitment_check.isValid)})
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Action Feedback */}
      {actionSuccess && (
        <div className="p-3 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] text-emerald-300 text-xs flex items-start gap-2">
          <CheckCheck className="w-4 h-4 text-[#166534] shrink-0 mt-0.5" />
          <span>{actionSuccess}</span>
        </div>
      )}
      {actionError && (
        <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-rose-300 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-[#991B1B] shrink-0 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Governance Action Controls */}
      <div className="border-t border-[#E8DFC1] pt-4 space-y-3">
        {!person4Enabled && (
          <div className="p-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] text-amber-300 text-xs">
            Blockchain governance integration is currently disabled (<code>PERSON4_ENABLED=false</code>). Approval signing and on-chain execution remain paused.
          </div>
        )}

        {person4Enabled && !walletAligned && (
          <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-rose-300 text-xs">
            Governance wallet-to-contract alignment failed or bridge is offline. Signing and execution are disabled until alignment recovers.
          </div>
        )}

        {person4Enabled && walletAligned && Boolean(detail?.on_chain_error) && (
          <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Blockchain Proposal Unavailable</p>
              <p className="mt-0.5 text-rose-700">
                {detail?.on_chain_error} This proposal does not exist on the connected blockchain network and cannot be approved or executed.
              </p>
            </div>
          </div>
        )}

        {viewerRole === 'RTO_APPROVER' && alreadyApprovedByOwnSlot && !isConfirmed && (
          <div className="p-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] text-[#1E40AF] text-xs">
            Your bound approver slot (Slot #{approverSlot}) has already approved this proposal. Duplicate approvals from the same slot are blocked; awaiting a distinct approver or execution.
          </div>
        )}

        {(canCurrentApproverApprove || canExecute) && (
          <div className="space-y-3">
            <div>
              <label htmlFor="governance-action-note" className="block text-[11px] font-semibold text-[#526174] mb-1">
                Optional Governance Audit Note
              </label>
              <input
                id="governance-action-note"
                type="text"
                maxLength={256}
                value={actionNote}
                onChange={(e) => setActionNote(e.target.value)}
                disabled={submittingAction !== null}
                placeholder="Optional audit note (no raw registration numbers)"
                className="w-full bg-[#FFF9E5] border border-[#E8DFC1]/80 rounded-lg px-3 py-2 text-xs text-[#243044] placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            {canCurrentApproverApprove && !confirmApproveOpen && (
              <button
                type="button"
                disabled={submittingAction !== null}
                onClick={() => setConfirmApproveOpen(true)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-[#243044] text-xs font-semibold cursor-pointer disabled:opacity-50 shadow-sm shadow-blue-900/30"
              >
                Review &amp; Approve Proposal (Slot #{approverSlot})
              </button>
            )}

            {canCurrentApproverApprove && confirmApproveOpen && (
              <div className="p-3.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] space-y-2.5 text-xs text-[#243044]">
                <p className="font-semibold text-[#1E40AF]">
                  Confirm On-Chain Approval for Slot #{approverSlot}
                </p>
                <p className="text-[11px] text-[#526174] font-mono break-all">
                  Signer Wallet: {approverWallet}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={submittingAction !== null}
                    onClick={handleConfirmApprove}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[#243044] text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {submittingAction === 'APPROVE'
                      ? 'Submitting Approval...'
                      : `Confirm Approval (Slot #${approverSlot})`}
                  </button>
                  <button
                    type="button"
                    disabled={submittingAction !== null}
                    onClick={() => setConfirmApproveOpen(false)}
                    className="px-3 py-2 rounded-lg border border-[#E8DFC1] bg-[#FFF9E5] text-xs font-semibold text-[#526174] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {canExecute && (
              <button
                type="button"
                disabled={submittingAction !== null}
                onClick={handleExecute}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-[#243044] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {submittingAction === 'EXECUTE'
                  ? 'Executing On-Chain...'
                  : 'Execute Approved Proposal (2-of-3 Ready)'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Governance Audit Timeline */}
      <div className="border-t border-[#E8DFC1] pt-4 space-y-2">
        <div className="text-xs font-bold text-[#243044] flex items-center gap-1.5">
          <FileSearch className="w-4 h-4 text-[#B18A24]" />
          <span>Governance Audit Events ({detail?.audit_events?.length ?? 0})</span>
        </div>
        {!detail?.audit_events || detail.audit_events.length === 0 ? (
          <p className="text-[11px] text-slate-500">No audit events recorded for this proposal.</p>
        ) : (
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {detail.audit_events.map((ev) => (
              <div key={ev.id} className="p-2.5 rounded-lg bg-[#FFF9E5] border border-[#E8DFC1] text-[11px]">
                <div className="flex items-center justify-between gap-2 font-semibold text-[#243044]">
                  <span className="font-mono">{ev.action}</span>
                  <span className="text-[10px] text-[#718096]">
                    {ev.created_at ? new Date(ev.created_at).toLocaleString() : '—'}
                  </span>
                </div>
                <p className="text-slate-600 mt-0.5">{ev.details}</p>
                <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                  Actor: {ev.actor_email || 'SYSTEM'} ({ev.actor_role})
                  {ev.approver_slot ? ` • Slot #${ev.approver_slot}` : ''}
                  {ev.transaction_hash ? ` • Tx ${shortHex(ev.transaction_hash, 8, 6)}` : ''}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
