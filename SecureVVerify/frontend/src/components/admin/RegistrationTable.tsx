import React from 'react';
import { RegistrationRecord } from '../../types';
import { StatusBadge } from '../common/StatusBadge';
import { prettyFormatPlate, formatDate } from '../../utils/formatters';
import { Edit3, Ban, Eye, AlertTriangle } from 'lucide-react';
import { Button } from '../common/Button';

interface RegistrationTableProps {
  records: RegistrationRecord[];
  onViewDetails: (record: RegistrationRecord) => void;
  onEditStatus: (record: RegistrationRecord) => void;
  onRevokeClick: (record: RegistrationRecord) => void;
}

export const RegistrationTable: React.FC<RegistrationTableProps> = ({
  records,
  onViewDetails,
  onEditStatus,
  onRevokeClick
}) => {
  return (
    <div>
      {/* Desktop Table View */}
      <div className="hidden md:block overflow-x-auto rounded-3xl border border-[#E8DFC1] bg-[#FFFFFF] shadow-xs">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#FFF9E5] border-b border-[#E8DFC1] text-[#526174] uppercase tracking-wider font-semibold">
              <th className="py-3.5 px-4">Registration No.</th>
              <th className="py-3.5 px-4">Status</th>
              <th className="py-3.5 px-4">Classification</th>
              <th className="py-3.5 px-4">Issuing RTO</th>
              <th className="py-3.5 px-4">Registered Date</th>
              <th className="py-3.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8DFC1]">
            {records.map(record => (
              <tr
                key={record.id}
                className="hover:bg-[#FFF9E5]/40 transition-colors group"
              >
                <td className="py-3.5 px-4">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-sm text-[#243044] bg-[#FFF9E5] px-2.5 py-1 rounded-full border border-[#E8DFC1]">
                      {prettyFormatPlate(record.registrationNumber)}
                    </span>
                    {record.isFlaggedForReview && (
                      <span title={record.flagReason} className="text-[#E68A2E]">
                        <AlertTriangle className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-[#526174] block mt-0.5 font-mono">
                    ID: {record.id}
                  </span>
                </td>

                <td className="py-3.5 px-4">
                  <StatusBadge status={record.status} size="sm" />
                </td>

                <td className="py-3.5 px-4 text-[#243044]">
                  <span className="font-medium">{record.vehicleClass}</span>
                  <span className="text-[#526174] block text-[11px]">{record.fuelType}</span>
                </td>

                <td className="py-3.5 px-4 text-[#526174] max-w-xs truncate" title={record.issuingRto}>
                  {record.issuingRto}
                </td>

                <td className="py-3.5 px-4 text-[#526174]">
                  {formatDate(record.registrationDate || '')}
                </td>

                <td className="py-3.5 px-4 text-right">
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      onClick={() => onViewDetails(record)}
                      className="p-1.5 rounded-xl text-[#526174] hover:text-[#243044] hover:bg-[#FFF9E5] transition-colors"
                      title="View details"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onEditStatus(record)}
                      className="p-1.5 rounded-xl text-[#526174] hover:text-[#243044] hover:bg-[#FFF1A8] transition-colors"
                      title="Update status"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    {record.status !== 'REVOKED' && (
                      <button
                        onClick={() => onRevokeClick(record)}
                        className="p-1.5 rounded-xl text-[#526174] hover:text-[#C05638] hover:bg-[#FBF0EC] transition-colors"
                        title="Propose Revocation"
                      >
                        <Ban className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Responsive Cards */}
      <div className="md:hidden space-y-3">
        {records.map(record => (
          <div
            key={record.id}
            className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-4 shadow-xs space-y-3"
          >
            <div className="flex items-start justify-between">
              <div>
                <span className="font-mono font-bold text-sm text-[#243044] bg-[#FFF9E5] px-2.5 py-1 rounded-full border border-[#E8DFC1]">
                  {prettyFormatPlate(record.registrationNumber)}
                </span>
                <span className="text-[10px] text-[#526174] block mt-1 font-mono">
                  {record.id}
                </span>
              </div>
              <StatusBadge status={record.status} size="sm" />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-[#E8DFC1]/60">
              <div>
                <span className="text-xs text-[#526174] block">Class / Fuel:</span>
                <span className="font-medium text-[#243044]">{record.vehicleClass} • {record.fuelType}</span>
              </div>
              <div>
                <span className="text-xs text-[#526174] block">Registration Date:</span>
                <span className="text-[#243044]">{formatDate(record.registrationDate || '')}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E8DFC1]/60">
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Eye className="w-3.5 h-3.5" />}
                onClick={() => onViewDetails(record)}
              >
                Details
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Edit3 className="w-3.5 h-3.5" />}
                onClick={() => onEditStatus(record)}
              >
                Update
              </Button>
              {record.status !== 'REVOKED' && (
                <Button
                  variant="danger"
                  size="sm"
                  leftIcon={<Ban className="w-3.5 h-3.5" />}
                  onClick={() => onRevokeClick(record)}
                >
                  Revoke
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
