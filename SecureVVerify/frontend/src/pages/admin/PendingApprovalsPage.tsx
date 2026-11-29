import React, { useState, useEffect } from 'react';
import { StorageService } from '../../services/storage';
import { ApiService } from '../../services/api';
import { PendingApproval } from '../../types';
import { ApprovalItem } from '../../components/admin/ApprovalItem';
import { EmptyState } from '../../components/common/EmptyState';
import { Modal } from '../../components/common/Modal';
import { Button } from '../../components/common/Button';
import { useApp } from '../../context/AppContext';
import { prettyFormatPlate } from '../../utils/formatters';
import { Users, Check, X } from 'lucide-react';

export const PendingApprovalsPage: React.FC = () => {
  const { refreshTrigger, triggerRefresh, showToast, activeOfficer } = useApp();
  const [approvals, setApprovals] = useState<PendingApproval[]>(() =>
    StorageService.getApprovals()
  );

  const [activeVoteModal, setActiveVoteModal] = useState<{
    approval: PendingApproval;
    decision: 'APPROVE' | 'REJECT';
  } | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let isMounted = true;
    ApiService.getApprovals()
      .then(list => {
        if (isMounted) setApprovals(list);
      })
      .catch(() => {
        if (isMounted) setApprovals(StorageService.getApprovals());
      });
    return () => {
      isMounted = false;
    };
  }, [refreshTrigger]);

  const pendingList = approvals.filter(a => a.status === 'PENDING');
  const completedList = approvals.filter(a => a.status !== 'PENDING');

  const handleOpenVote = (approval: PendingApproval, decision: 'APPROVE' | 'REJECT') => {
    setActiveVoteModal({ approval, decision });
  };

  const handleConfirmVote = async () => {
    if (!activeVoteModal) return;
    setIsSubmitting(true);

    const { approval, decision } = activeVoteModal;
    const currentOfficerId = activeOfficer.id;

    try {
      const res = await ApiService.castApprovalVote(
        approval.id,
        currentOfficerId,
        decision
      );

      setIsSubmitting(false);
      setActiveVoteModal(null);
      triggerRefresh();

      if (decision === 'REJECT') {
        showToast({
          type: 'warning',
          title: 'Approval Rejected',
          message: `Proposal for ${approval.registrationNumber} has been rejected.`
        });
      } else if (res.executed) {
        showToast({
          type: 'success',
          title: 'Threshold Consensus Met',
          message: `Successfully executed status update on ledger for ${approval.registrationNumber}!`
        });
      } else {
        showToast({
          type: 'info',
          title: 'Vote Registered',
          message: `You voted YES on ${approval.registrationNumber}. Waiting for threshold consensus.`
        });
      }
    } catch (err: unknown) {
      setIsSubmitting(false);
      showToast({
        type: 'error',
        title: 'Vote Failed',
        message: (err as Error).message || 'Failed to submit vote.'
      });
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto py-2">
      {/* Title */}
      <div>
        <h1 className="text-3xl font-serif font-bold text-[#243044]">
          Pending Multi-Approvals
        </h1>
        <p className="text-xs sm:text-sm text-[#526174] mt-0.5">
          2-of-3 threshold consensus engine governing high-impact registration revocations and suspensions.
        </p>
      </div>

      {/* Threshold Explanation Banner */}
      <div className="bg-[#FFF9E5]/70 border border-[#E8DFC1] rounded-3xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#FFF1A8] text-[#243044] border border-[#E8DFC1] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5 text-[#243044]" />
          </div>
          <div>
            <h3 className="font-serif font-bold text-sm text-[#243044]">
              Active Policy: 2-of-3 Multisig Authorization
            </h3>
            <p className="text-xs text-[#526174] mt-0.5 leading-relaxed">
              No single regional inspector can unilaterally cancel a vehicle registration. A proposed revocation remains pending until 2 independent transport officers confirm the cryptographic vote.
            </p>
          </div>
        </div>

        <span className="text-xs font-semibold px-3 py-1 rounded-full bg-[#FFFFFF] text-[#243044] border border-[#E8DFC1] shrink-0">
          Threshold: 2 / 3
        </span>
      </div>

      {/* Pending Items List */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-serif font-semibold text-base text-[#243044]">
            Awaiting Officer Votes ({pendingList.length})
          </h2>
          <span className="text-xs text-[#526174]">
            Signed in as: <strong className="text-[#243044]">{activeOfficer.name}</strong> ({activeOfficer.badgeNumber})
          </span>
        </div>

        {pendingList.length === 0 ? (
          <EmptyState
            title="All Approvals Resolved"
            description="There are currently no pending multi-approval requests requiring your vote. You can propose status updates from the Registrations page."
            icon="empty"
          />
        ) : (
          pendingList.map(item => (
            <ApprovalItem
              key={item.id}
              approval={item}
              onVote={handleOpenVote}
            />
          ))
        )}
      </div>

      {/* Completed / Past Approvals */}
      {completedList.length > 0 && (
        <div className="space-y-4 pt-6 border-t border-[#E8DFC1]">
          <h2 className="font-serif font-semibold text-base text-[#243044]">
            Recently Resolved Approvals ({completedList.length})
          </h2>

          <div className="space-y-3">
            {completedList.map(item => (
              <ApprovalItem
                key={item.id}
                approval={item}
                onVote={() => {}}
                disabled
              />
            ))}
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {activeVoteModal && (
        <Modal
          isOpen={true}
          onClose={() => setActiveVoteModal(null)}
          title={activeVoteModal.decision === 'APPROVE' ? 'Confirm Approval Vote' : 'Confirm Rejection'}
          description={`Target Vehicle: ${prettyFormatPlate(activeVoteModal.approval.registrationNumber)}`}
          footer={
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setActiveVoteModal(null)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button
                variant={activeVoteModal.decision === 'APPROVE' ? 'primary' : 'danger'}
                size="sm"
                isLoading={isSubmitting}
                leftIcon={activeVoteModal.decision === 'APPROVE' ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />}
                onClick={handleConfirmVote}
              >
                Confirm {activeVoteModal.decision}
              </Button>
            </>
          }
        >
          <div className="space-y-3 text-xs">
            <div className="p-3.5 rounded-2xl bg-[#FFF9E5]/50 border border-[#E8DFC1]">
              <span className="text-xs text-[#526174] block mb-1">Proposed Change:</span>
              <span className="font-semibold text-[#243044]">
                Transition status to {activeVoteModal.approval.proposedStatus}
              </span>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#FFFFFF] border border-[#E8DFC1]">
              <span className="text-xs text-[#526174] block mb-1">Inspector Justification:</span>
              <p className="italic text-[#526174]">
                "{activeVoteModal.approval.justification}"
              </p>
            </div>

            <p className="text-xs text-[#526174]">
              {activeVoteModal.decision === 'APPROVE'
                ? activeVoteModal.approval.currentApprovals.length === 1
                  ? 'Your vote will meet the 2-of-2 consensus threshold, instantly committing the state change to the ledger!'
                  : 'Your vote will be logged as Vote 1 of 2.'
                : 'Rejecting this proposal will terminate the pending request.'}
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
};
