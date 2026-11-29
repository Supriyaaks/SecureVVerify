import React from 'react';
import { PendingApproval } from '../../types';
import { prettyFormatPlate, formatDateTime } from '../../utils/formatters';
import { Check, X, ShieldAlert, Users, Clock } from 'lucide-react';
import { Button } from '../common/Button';
import { useApp } from '../../context/AppContext';

interface ApprovalItemProps {
  approval: PendingApproval;
  onVote: (approval: PendingApproval, decision: 'APPROVE' | 'REJECT') => void;
  disabled?: boolean;
}

export const ApprovalItem: React.FC<ApprovalItemProps> = ({
  approval,
  onVote,
  disabled = false
}) => {
  const { user } = useApp();
  const currentOfficerId = user?.username || 'admin';
  const hasAlreadyVoted = approval.currentApprovals.includes(currentOfficerId);
  const approvalCount = approval.currentApprovals.length;
  const percentage = Math.min(100, Math.round((approvalCount / approval.requiredApprovals) * 100));

  const isApproved = approval.status === 'APPROVED';
  const isRejected = approval.status === 'REJECTED';
  const isPending = approval.status === 'PENDING';

  return (
    <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-5 shadow-xs space-y-4">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1] text-[#243044] flex items-center justify-center">
            <ShieldAlert className="w-4 h-4 text-[#4A8EB8]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm text-[#243044]">
                {approval.actionType.replace('_', ' ')}
              </span>
              <code className="text-[10px] font-mono text-[#526174] bg-[#FFF9E5] px-2 py-0.5 rounded-full border border-[#E8DFC1]">
                {approval.id}
              </code>
            </div>
            <p className="text-xs text-[#526174] flex items-center gap-1 mt-0.5">
              <Clock className="w-3 h-3" />
              Proposed on {formatDateTime(approval.proposedAt)} by {approval.proposedBy}
            </p>
          </div>
        </div>

        <div>
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full border ${
              isApproved
                ? 'bg-[#E3F2E6] text-[#25603A] border-[#A3D3AD]'
                : isRejected
                ? 'bg-[#F4D5DE]/70 text-[#C05638] border-[#F4D5DE]'
                : 'bg-[#FFF9E5] text-[#243044] border-[#E8DFC1]'
            }`}
          >
            {isApproved ? 'Approved & Executed' : isRejected ? 'Rejected' : 'Pending Approvals'}
          </span>
        </div>
      </div>

      {/* Plate and Transition Details */}
      <div className="bg-[#FFF9E5]/50 p-4 rounded-2xl border border-[#E8DFC1] flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-[11px] uppercase tracking-wider font-semibold text-[#526174] block">
            Target Vehicle
          </span>
          <span className="font-mono text-base font-bold text-[#243044]">
            {prettyFormatPlate(approval.registrationNumber)}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-center">
            <span className="text-[10px] text-[#526174] uppercase block">Current</span>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#FFFFFF] border border-[#E8DFC1] text-[#243044]">
              {approval.currentStatus}
            </span>
          </div>
          <span className="text-[#526174]">→</span>
          <div className="text-center">
            <span className="text-[10px] text-[#526174] uppercase block">Proposed</span>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#FBF0EC] border border-[#F4C6AD] text-[#C05638]">
              {approval.proposedStatus}
            </span>
          </div>
        </div>
      </div>

      {/* Justification */}
      <div className="text-xs text-[#526174]">
        <strong className="text-[#243044]">Justification:</strong> {approval.justification}
      </div>

      {/* Multi-Approval Threshold Progress */}
      <div className="space-y-1.5 pt-2 border-t border-[#E8DFC1]/60">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#526174] flex items-center gap-1.5 font-medium">
            <Users className="w-3.5 h-3.5 text-[#4A8EB8]" />
            Multisig Consensus: {approvalCount} of {approval.requiredApprovals} Required Approvals (Threshold: 2-of-3)
          </span>
          <span className="font-semibold text-[#243044]">{percentage}%</span>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-2.5 bg-[#FFF9E5] rounded-full overflow-hidden border border-[#E8DFC1]">
          <div
            className={`h-full transition-all duration-300 ${
              isApproved
                ? 'bg-[#25603A]'
                : isRejected
                ? 'bg-[#E07A5F]'
                : approvalCount >= 1
                ? 'bg-[#FFF1A8]'
                : 'bg-[#FFE58A]'
            }`}
            style={{ width: `${percentage}%` }}
          />
        </div>

        <p className="text-xs text-[#526174]">
          {isApproved
            ? 'Required 2-of-3 threshold reached. Ledger contract has transitioned state.'
            : isRejected
            ? 'Action rejected by inspectors. No changes made to ledger.'
            : `${approval.requiredApprovals - approvalCount} more inspector approval(s) required to commit to ledger.`}
        </p>
      </div>

      {/* Action Buttons */}
      {isPending && (
        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E8DFC1]/60">
          {hasAlreadyVoted ? (
            <span className="text-xs text-[#243044] bg-[#DCEEFF] px-3.5 py-1.5 rounded-xl border border-[#FFF1A8] font-medium flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-emerald-600" />
              You have already voted YES (Awaiting 2nd Officer)
            </span>
          ) : (
            <>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<X className="w-3.5 h-3.5" />}
                onClick={() => onVote(approval, 'REJECT')}
                disabled={disabled}
              >
                Reject Request
              </Button>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Check className="w-3.5 h-3.5" />}
                onClick={() => onVote(approval, 'APPROVE')}
                disabled={disabled}
              >
                Approve (Cast Multisig Vote)
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
