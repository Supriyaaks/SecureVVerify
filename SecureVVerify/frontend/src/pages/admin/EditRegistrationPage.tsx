import React, { useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { StorageService } from '../../services/storage';
import { RegistrationStatus } from '../../types';
import { Button } from '../../components/common/Button';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Modal } from '../../components/common/Modal';
import { EmptyState } from '../../components/common/EmptyState';
import { useApp } from '../../context/AppContext';
import { prettyFormatPlate, formatDate } from '../../utils/formatters';
import { ArrowLeft, Save, ShieldAlert } from 'lucide-react';

export const EditRegistrationPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast, triggerRefresh, activeOfficer } = useApp();

  const record = useMemo(() => {
    if (!id) return null;
    const records = StorageService.getRegistrations();
    return records.find(r => r.id === id) || null;
  }, [id]);

  const [newStatus, setNewStatus] = useState<RegistrationStatus>(() => record?.status || 'ACTIVE');
  const [changeReason, setChangeReason] = useState('');
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!record) {
    return (
      <div className="max-w-2xl mx-auto py-12">
        <EmptyState
          title="Vehicle Record Not Found"
          description={`Unable to locate registration record with ID "${id}".`}
          icon="question"
          actionLabel="Back to Registrations"
          onAction={() => navigate('/admin/registrations')}
        />
      </div>
    );
  }

  const isSensitiveChange = newStatus === 'REVOKED' || newStatus === 'SUSPENDED';

  const handlePreSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!changeReason.trim()) {
      setErrorMsg('Please specify an administrative justification for this status update.');
      return;
    }
    setErrorMsg(null);
    setIsConfirmOpen(true);
  };

  const handleConfirmSave = async () => {
    setIsSubmitting(true);
    await new Promise(r => setTimeout(r, 500));

    const res = StorageService.updateRegistrationStatus(
      record.id,
      newStatus,
      changeReason
    );

    setIsSubmitting(false);
    setIsConfirmOpen(false);
    triggerRefresh();

    if (res.requiresApproval) {
      showToast({
        type: 'warning',
        title: 'Multi-Approval Request Created',
        message: `Status change to ${newStatus} requires 2-of-3 inspector consensus. Created ${res.approvalId}.`
      });
      navigate('/admin/approvals');
    } else {
      showToast({
        type: 'success',
        title: 'Status Updated',
        message: `Registration ${record.registrationNumber} status updated to ${newStatus}.`
      });
      navigate('/admin/registrations');
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6 py-2">
      <div className="flex items-center justify-between">
        <Button
          variant="outline"
          size="sm"
          leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}
          onClick={() => navigate('/admin/registrations')}
        >
          Cancel & Return
        </Button>

        <span className="text-xs text-[#526174]">
          Record ID: <strong className="font-mono text-[#243044]">{record.id}</strong>
        </span>
      </div>

      <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-6 sm:p-8 shadow-xs space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#243044]">
            Update Vehicle Status
          </h1>
          <p className="text-xs sm:text-sm text-[#526174] mt-1">
            Propose or execute regulatory status modifications for authorized vehicles.
          </p>
        </div>

        {/* Existing Record Summary */}
        <div className="bg-[#FFF9E5]/50 p-5 rounded-2xl border border-[#E8DFC1] space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] text-[#526174] uppercase block">
                Target Vehicle
              </span>
              <span className="font-mono text-xl font-bold text-[#243044]">
                {prettyFormatPlate(record.registrationNumber)}
              </span>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-[#526174] uppercase block mb-1">
                Current Status
              </span>
              <StatusBadge type="registration" status={record.status} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs text-[#526174] pt-2 border-t border-[#E8DFC1]">
            <div>Class: <strong className="text-[#243044]">{record.vehicleClass}</strong></div>
            <div>Fuel: <strong className="text-[#243044]">{record.fuelType}</strong></div>
            <div>RTO: <strong className="text-[#243044]">{record.issuingRto.split(',')[0]}</strong></div>
            <div>Registered: <strong className="text-[#243044]">{formatDate(record.registrationDate)}</strong></div>
          </div>
        </div>

        {/* Status Form */}
        <form onSubmit={handlePreSave} className="space-y-5">
          <div>
            <label className="text-xs font-semibold text-[#243044] block mb-1.5">
              Select New Target Status *
            </label>
            <select
              value={newStatus}
              onChange={e => setNewStatus(e.target.value as RegistrationStatus)}
              className="w-full text-xs p-3.5 rounded-2xl border border-[#E8DFC1] bg-[#FFF9E5]/50 text-[#243044] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FFE58A]"
            >
              <option value="ACTIVE">ACTIVE (Authorized for road operation)</option>
              <option value="SUSPENDED">SUSPENDED (Temporary hold - Requires 2-of-3 Multisig)</option>
              <option value="REVOKED">REVOKED (Permanent cancellation - Requires 2-of-3 Multisig)</option>
              <option value="NEEDS_REVIEW">NEEDS_REVIEW (Under administrative discrepancy audit)</option>
            </select>
          </div>

          {/* Warning banner if sensitive multisig required */}
          {isSensitiveChange && (
            <div className="p-4 rounded-2xl bg-[#FFF9E5] border border-[#F8E7A1] text-xs text-[#243044] flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-[#E68A2E] shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <strong>Multi-Approval Policy Enforced:</strong> Marking a vehicle as <strong>{newStatus}</strong> cannot be applied unilaterally. Your submission will register Vote 1 of 2. A second authorized inspector must confirm before the ledger state transitions.
              </div>
            </div>
          )}

          <div>
            <label className="text-xs font-semibold text-[#243044] block mb-1.5">
              Regulatory Justification / Reason *
            </label>
            <textarea
              value={changeReason}
              onChange={e => {
                setChangeReason(e.target.value);
                setErrorMsg(null);
              }}
              rows={4}
              placeholder="State the audit finding, court order, or inspection failure details..."
              required
              className="w-full text-xs p-3.5 rounded-2xl border border-[#E8DFC1] bg-[#FFF9E5]/50 text-[#243044] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FFE58A]"
            />
          </div>

          {errorMsg && (
            <div className="p-3 bg-[#FBF0EC] border border-[#F4C6AD] text-xs text-[#C05638] rounded-2xl">
              {errorMsg}
            </div>
          )}

          <div className="pt-4 border-t border-[#E8DFC1] flex items-center justify-end gap-3">
            <Button
              variant="outline"
              type="button"
              onClick={() => navigate('/admin/registrations')}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
              leftIcon={<Save className="w-4 h-4" />}
            >
              {isSensitiveChange ? 'Propose Multi-Approval Change' : 'Save Status Update'}
            </Button>
          </div>
        </form>
      </div>

      {/* Confirmation Modal */}
      <Modal
        isOpen={isConfirmOpen}
        onClose={() => setIsConfirmOpen(false)}
        title="Confirm Status Transition"
        description={`Target Vehicle: ${prettyFormatPlate(record.registrationNumber)}`}
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsConfirmOpen(false)}
              disabled={isSubmitting}
            >
              Back
            </Button>
            <Button
              variant={isSensitiveChange ? 'danger' : 'primary'}
              size="sm"
              isLoading={isSubmitting}
              onClick={handleConfirmSave}
            >
              Confirm & Submit
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="p-3 rounded-2xl bg-[#FFF9E5]/50 border border-[#E8DFC1] flex items-center justify-between">
            <span className="text-[#526174]">Status Transition:</span>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[#526174]">{record.status}</span>
              <span>→</span>
              <span className="font-bold text-[#243044]">{newStatus}</span>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-[#FFFFFF] border border-[#E8DFC1]">
            <span className="text-[11px] text-[#526174] block mb-1">Reason:</span>
            <p className="text-[#243044] italic leading-relaxed">"{changeReason}"</p>
          </div>

          <p className="text-xs text-[#526174]">
            Action will be recorded under officer badge {activeOfficer.badgeNumber}.
          </p>
        </div>
      </Modal>
    </div>
  );
};
