import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  PlusCircle,
  Ban
} from 'lucide-react';
import { StorageService } from '../../services/storage';
import { ApiService } from '../../services/api';
import { RegistrationRecord } from '../../types';
import { RegistrationTable } from '../../components/admin/RegistrationTable';
import { Button } from '../../components/common/Button';
import { Modal } from '../../components/common/Modal';
import { StatusBadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/common/EmptyState';
import { useApp } from '../../context/AppContext';
import { prettyFormatPlate, formatDate } from '../../utils/formatters';

export const RegistrationListPage: React.FC = () => {
  const navigate = useNavigate();
  const { refreshTrigger, triggerRefresh, showToast } = useApp();

  const [registrations, setRegistrations] = useState<RegistrationRecord[]>(() =>
    StorageService.getRegistrations()
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');

  // Modal states
  const [selectedRecord, setSelectedRecord] = useState<RegistrationRecord | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [isRevokeModalOpen, setIsRevokeModalOpen] = useState(false);
  const [revokeReason, setRevokeReason] = useState('');

  // Re-sync with API/storage when refreshed
  React.useEffect(() => {
    let isMounted = true;
    ApiService.getRegistrations()
      .then(records => {
        if (isMounted) setRegistrations(records);
      })
      .catch(() => {
        if (isMounted) setRegistrations(StorageService.getRegistrations());
      });
    return () => {
      isMounted = false;
    };
  }, [refreshTrigger]);

  const statuses = [
    { key: 'ALL', label: 'All Statuses' },
    { key: 'ACTIVE', label: 'Active' },
    { key: 'PENDING', label: 'Pending' },
    { key: 'SUSPENDED', label: 'Suspended' },
    { key: 'REVOKED', label: 'Revoked' },
    { key: 'NEEDS_REVIEW', label: 'Under Audit' }
  ];

  const filteredRecords = useMemo(() => {
    return registrations.filter(r => {
      const matchesSearch =
        r.registrationNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.issuingRto.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesStatus = selectedStatus === 'ALL' || r.status === selectedStatus;

      return matchesSearch && matchesStatus;
    });
  }, [registrations, searchQuery, selectedStatus]);

  const handleOpenDetails = (record: RegistrationRecord) => {
    setSelectedRecord(record);
    setIsDetailsOpen(true);
  };

  const handleOpenRevoke = (record: RegistrationRecord) => {
    setSelectedRecord(record);
    setRevokeReason('Violated vehicular fitness regulations and failed mandatory inspection.');
    setIsRevokeModalOpen(true);
  };

  const handleConfirmRevoke = () => {
    if (!selectedRecord) return;

    const res = StorageService.updateRegistrationStatus(
      selectedRecord.id,
      'REVOKED',
      revokeReason
    );

    setIsRevokeModalOpen(false);
    triggerRefresh();

    if (res.requiresApproval) {
      showToast({
        type: 'warning',
        title: 'Multi-Approval Initiated',
        message: `Revoking ${selectedRecord.registrationNumber} requires 2-of-3 inspector consensus. Created request ${res.approvalId}.`
      });
      navigate('/admin/approvals');
    } else {
      showToast({
        type: 'success',
        title: 'Status Updated',
        message: `Registration ${selectedRecord.registrationNumber} marked as REVOKED.`
      });
    }
  };

  return (
    <div className="space-y-6 py-2">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-serif font-bold text-[#243044]">
            Registration Management
          </h1>
          <p className="text-xs sm:text-sm text-[#526174] mt-0.5">
            Authorized regional transport vehicle ledger with cryptographic commitments.
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          leftIcon={<PlusCircle className="w-3.5 h-3.5" />}
          onClick={() => navigate('/admin/registrations/new')}
        >
          Add Registration
        </Button>
      </div>

      {/* Search and Filters */}
      <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-5 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-[#526174] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search by registration number, ID, or RTO..."
              className="w-full text-xs pl-9 pr-4 py-2.5 rounded-2xl border border-[#E8DFC1] bg-[#FFF9E5]/50 text-[#243044] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FFE58A] transition-all"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
            {statuses.map(st => (
              <button
                key={st.key}
                onClick={() => setSelectedStatus(st.key)}
                className={`text-xs px-3.5 py-1.5 rounded-xl font-medium whitespace-nowrap transition-all ${
                  selectedStatus === st.key
                    ? 'bg-[#FFE58A] text-[#243044] border border-[#E8D450] shadow-xs'
                    : 'bg-[#FFF9E5] text-[#526174] hover:bg-[#F8E7A1] border border-[#E8DFC1]'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Table / Cards */}
      {filteredRecords.length === 0 ? (
        <EmptyState
          title="No Registration Records Found"
          description="No records match your active query. You can add a new registration or clear filters."
          icon="search"
          actionLabel="Clear Filters"
          onAction={() => {
            setSearchQuery('');
            setSelectedStatus('ALL');
          }}
        />
      ) : (
        <RegistrationTable
          records={filteredRecords}
          onViewDetails={handleOpenDetails}
          onEditStatus={r => navigate(`/admin/registrations/edit/${r.id}`)}
          onRevokeClick={handleOpenRevoke}
        />
      )}

      {/* Details Modal */}
      {selectedRecord && (
        <Modal
          isOpen={isDetailsOpen}
          onClose={() => setIsDetailsOpen(false)}
          title={`Vehicle Record: ${prettyFormatPlate(selectedRecord.registrationNumber)}`}
          description={`Ledger Identifier: ${selectedRecord.id}`}
        >
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-[#E8DFC1]">
              <span className="text-[#526174]">Ledger Status:</span>
              <StatusBadge type="registration" status={selectedRecord.status} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 bg-[#FFF9E5]/50 rounded-2xl border border-[#E8DFC1]">
                <span className="text-xs text-[#526174] block">Vehicle Class:</span>
                <span className="font-semibold text-[#243044]">{selectedRecord.vehicleClass}</span>
              </div>
              <div className="p-3.5 bg-[#FFF9E5]/50 rounded-2xl border border-[#E8DFC1]">
                <span className="text-xs text-[#526174] block">Fuel Type:</span>
                <span className="font-semibold text-[#243044]">{selectedRecord.fuelType}</span>
              </div>
              <div className="p-3.5 bg-[#FFF9E5]/50 rounded-2xl border border-[#E8DFC1]">
                <span className="text-xs text-[#526174] block">Registration Date:</span>
                <span className="font-semibold text-[#243044]">{formatDate(selectedRecord.registrationDate)}</span>
              </div>
              <div className="p-3.5 bg-[#FFF9E5]/50 rounded-2xl border border-[#E8DFC1]">
                <span className="text-xs text-[#526174] block">Fitness Expiry:</span>
                <span className="font-semibold text-[#243044]">{formatDate(selectedRecord.fitnessExpiry)}</span>
              </div>
            </div>

            <div className="p-3.5 bg-[#FFF9E5]/50 rounded-2xl border border-[#E8DFC1]">
              <span className="text-xs text-[#526174] block">Issuing Authority:</span>
              <span className="font-medium text-[#243044]">{selectedRecord.issuingRto}</span>
            </div>

            {selectedRecord.isFlaggedForReview && (
              <div className="p-3.5 bg-[#FBF0EC] border border-[#F4C6AD] rounded-2xl text-[#C05638]">
                <span className="font-semibold block mb-0.5">Active Audit Flag:</span>
                <span>{selectedRecord.flagReason}</span>
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* Revocation Confirmation Modal */}
      {selectedRecord && (
        <Modal
          isOpen={isRevokeModalOpen}
          onClose={() => setIsRevokeModalOpen(false)}
          title="Propose Status Revocation"
          description="Revocation cancels legal road authorization for this vehicle"
          footer={
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsRevokeModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                leftIcon={<Ban className="w-4 h-4" />}
                onClick={handleConfirmRevoke}
              >
                Submit Revocation Proposal
              </Button>
            </>
          }
        >
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-2xl bg-[#FFF9E5] border border-[#F8E7A1] text-[#243044] leading-relaxed">
              <strong>Multi-Approval Notice:</strong> In accordance with the 2-of-3 threshold multisig policy, revoking <strong>{selectedRecord.registrationNumber}</strong> will create a pending approval request. Another inspector must co-sign before it is committed to the blockchain.
            </div>

            <div>
              <label className="font-semibold text-[#243044] block mb-1">
                Reason for Revocation (Required for Audit Trail)
              </label>
              <textarea
                value={revokeReason}
                onChange={e => setRevokeReason(e.target.value)}
                rows={3}
                className="w-full text-xs p-3 rounded-2xl border border-[#E8DFC1] bg-[#FFF9E5]/50 text-[#243044] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#E07A5F]"
                placeholder="State the regulatory grounds for revocation..."
              />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
