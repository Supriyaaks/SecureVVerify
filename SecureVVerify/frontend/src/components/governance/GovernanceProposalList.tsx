import React from 'react';
import { ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react';
import type { GatewayVerificationLog } from '../../types';
import { StatusBadge } from '../common/StatusBadge';
import { categorizeProposalStatus, ProposalBucket, shortHex } from './governanceUtils';

interface GovernanceProposalListProps {
  proposals: GatewayVerificationLog[];
  selectedProposalId: string | null;
  onSelectProposal: (proposalId: string) => void;
  bucketFilter: ProposalBucket;
  onBucketChange: (bucket: ProposalBucket) => void;
  page: number;
  total: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  loading: boolean;
}

const BUCKETS: Array<{ id: ProposalBucket; label: string }> = [
  { id: 'ALL', label: 'All Proposals' },
  { id: 'PENDING', label: 'Pending' },
  { id: 'APPROVED', label: 'Approved / Ready' },
  { id: 'EXECUTED', label: 'Executed' },
  { id: 'FAILED_EXPIRED', label: 'Failed / Expired' },
];

export const GovernanceProposalList: React.FC<GovernanceProposalListProps> = ({
  proposals,
  selectedProposalId,
  onSelectProposal,
  bucketFilter,
  onBucketChange,
  page,
  total,
  pageSize,
  onPageChange,
  loading,
}) => {
  const counts = proposals.reduce(
    (acc, p) => {
      acc[categorizeProposalStatus(p)] += 1;
      return acc;
    },
    { PENDING: 0, APPROVED: 0, EXECUTED: 0, FAILED_EXPIRED: 0 }
  );

  const visible =
    bucketFilter === 'ALL'
      ? proposals
      : proposals.filter((p) => categorizeProposalStatus(p) === bucketFilter);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="rounded-2xl border border-[#E8DFC1] bg-[#FFFFFF] p-5 space-y-4 text-[#243044] shadow-md shadow-[#243044]/5">
      <div className="flex flex-wrap gap-2">
        {BUCKETS.map((b) => {
          const count = b.id === 'ALL' ? proposals.length : counts[b.id];
          const active = bucketFilter === b.id;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => onBucketChange(b.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#FFE58A] text-[#243044] border-[#E8DFC1] shadow-xs font-bold'
                  : 'bg-[#FFF9E5] text-[#526174] border-[#E8DFC1] hover:bg-[#FFF1A8] hover:text-[#243044] font-medium'
              }`}
            >
              {b.label} ({count})
            </button>
          );
        })}
      </div>

      {loading && proposals.length === 0 ? (
        <div className="space-y-2.5">
          {[1, 2, 3].map((k) => (
            <div key={k} className="h-16 rounded-xl bg-slate-800/70 animate-pulse" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="py-10 text-center text-xs text-[#718096]">
          No governance proposals match the current filter.
        </div>
      ) : (
        <div className="space-y-2.5">
          {visible.map((row) => {
            const pid = row.proposal_id || row.id;
            const isSelected = selectedProposalId === pid;
            const approvals = row.approval_count ?? 0;
            const required = row.required_approvals ?? 2;
            return (
              <button
                key={row.id}
                type="button"
                onClick={() => row.proposal_id && onSelectProposal(row.proposal_id)}
                className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isSelected
                    ? 'border-[#B18A24] bg-[#FFF1A8] shadow-sm text-[#243044] font-semibold'
                    : 'border-[#E8DFC1] bg-[#FFFFFF] hover:border-[#B18A24] hover:bg-[#FFF9E5] text-[#243044]'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <StatusBadge status={row.blockchain_status} size="sm" />
                    <span className="text-[11px] font-mono font-bold text-[#243044]">
                      {shortHex(row.proposal_id, 12, 8)}
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#FFF9E5] border border-[#E8DFC1] text-[#526174]">
                      {approvals}/{required} approvals
                    </span>
                  </div>
                  <div className="text-xs text-[#718096] flex items-center gap-2 flex-wrap">
                    <span>Plate: <strong className="font-mono text-[#243044]">{row.masked_plate}</strong></span>
                    <span>•</span>
                    <span>Ref: <span className="font-mono text-[11px] text-[#526174]">{shortHex(row.verification_id, 10, 6)}</span></span>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-[11px] font-semibold text-[#B18A24] shrink-0">
                  <span>Inspect</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {total > pageSize && (
        <div className="flex items-center justify-between pt-2 border-t border-[#E8DFC1] text-xs text-[#718096]">
          <span>Page {page} of {totalPages} ({total} total)</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="p-1.5 rounded-lg border border-[#E8DFC1] bg-[#FFF9E5] text-[#243044] disabled:opacity-40 cursor-pointer"
              aria-label="Previous proposals page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="p-1.5 rounded-lg border border-[#E8DFC1] bg-[#FFF9E5] text-[#243044] disabled:opacity-40 cursor-pointer"
              aria-label="Next proposals page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
