import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  RotateCcw,
  Lock,
  Download
} from 'lucide-react';
import { StorageService } from '../../services/storage';
import { ApiService } from '../../services/api';
import { AuditEvent } from '../../types';
import { AuditRow } from '../../components/admin/AuditRow';
import { EmptyState } from '../../components/common/EmptyState';
import { Button } from '../../components/common/Button';
import { useApp } from '../../context/AppContext';

export const AuditTrailPage: React.FC = () => {
  const { refreshTrigger } = useApp();
  const [logs, setLogs] = useState<AuditEvent[]>(() =>
    StorageService.getAuditLogs()
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEventType, setSelectedEventType] = useState<string>('ALL');

  useEffect(() => {
    let isMounted = true;
    ApiService.getAuditLogs()
      .then(fetchedLogs => {
        if (isMounted) setLogs(fetchedLogs);
      })
      .catch(() => {
        if (isMounted) setLogs(StorageService.getAuditLogs());
      });
    return () => {
      isMounted = false;
    };
  }, [refreshTrigger]);

  const eventTypes: { key: string; label: string }[] = [
    { key: 'ALL', label: 'All Events' },
    { key: 'VERIFICATION_REQUESTED', label: 'Verifications' },
    { key: 'REGISTRATION_CREATED', label: 'Registrations' },
    { key: 'REGISTRATION_STATUS_CHANGED', label: 'Status Updates' },
    { key: 'REVOCATION_REQUESTED', label: 'Revocations' },
    { key: 'APPROVAL_SUBMITTED', label: 'Approvals' },
    { key: 'ADMIN_ACTION_COMPLETED', label: 'Executions' }
  ];

  const filteredLogs = useMemo(() => {
    return logs.filter(item => {
      const matchesSearch =
        item.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.summary.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.actorId.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.referenceId.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesType =
        selectedEventType === 'ALL' || item.eventType === selectedEventType;

      return matchesSearch && matchesType;
    });
  }, [logs, searchQuery, selectedEventType]);

  const handleExportJson = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(logs, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `veraplate_audit_trail_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto py-2">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-serif font-bold text-[#243044]">
            Cryptographic Audit Trail
          </h1>
          <p className="text-xs sm:text-sm text-[#526174] mt-0.5">
            Immutable chronicle of all verification queries, multisig votes, and ledger state changes.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          leftIcon={<Download className="w-3.5 h-3.5" />}
          onClick={handleExportJson}
        >
          Export Ledger Log (JSON)
        </Button>
      </div>

      {/* Filters and Search */}
      <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-5 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-[#526174] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search by event ID, actor ID, reference, or summary..."
              className="w-full text-xs pl-9 pr-4 py-2.5 rounded-2xl border border-[#E8DFC1] bg-[#FFF9E5]/50 text-[#243044] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FFE58A] transition-all"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
            {eventTypes.map(et => (
              <button
                key={et.key}
                onClick={() => setSelectedEventType(et.key)}
                className={`text-xs px-3.5 py-1.5 rounded-xl font-medium whitespace-nowrap transition-all ${
                  selectedEventType === et.key
                    ? 'bg-[#FFE58A] text-[#243044] border border-[#E8D450] shadow-xs'
                    : 'bg-[#FFF9E5] text-[#526174] hover:bg-[#F8E7A1] border border-[#E8DFC1]'
                }`}
              >
                {et.label}
              </button>
            ))}
          </div>
        </div>

        {(searchQuery || selectedEventType !== 'ALL') && (
          <div className="flex items-center justify-between pt-2 border-t border-[#E8DFC1] text-xs text-[#526174]">
            <span>Showing {filteredLogs.length} matching audit logs</span>
            <button
              onClick={() => {
                setSearchQuery('');
                setSelectedEventType('ALL');
              }}
              className="text-[#243044] hover:underline flex items-center gap-1 font-medium"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Audit Log Rows */}
      {filteredLogs.length === 0 ? (
        <EmptyState
          title="No Audit Events Found"
          description="No ledger audit events match your active filters or search terms."
          icon="search"
          actionLabel="Clear Filters"
          onAction={() => {
            setSearchQuery('');
            setSelectedEventType('ALL');
          }}
        />
      ) : (
        <div className="space-y-3">
          {filteredLogs.map(event => (
            <AuditRow key={event.id} event={event} />
          ))}
        </div>
      )}

      {/* Security callout */}
      <div className="p-4 rounded-3xl bg-[#FFF9E5]/80 border border-[#E8DFC1] text-xs text-[#526174] flex items-start gap-2.5">
        <Lock className="w-4 h-4 text-[#4A8EB8] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-[#243044]">Integrity notice:</strong> In production deployment, audit logs are secured via distributed consensus on a permissioned Hyperledger Fabric channel. Records are cryptographically hashed and cannot be altered or removed after commitment.
        </p>
      </div>
    </div>
  );
};
