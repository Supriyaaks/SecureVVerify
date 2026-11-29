import React, { useState, useEffect } from 'react';
import {
  History,
  Search,
  Trash2,
  Car,
  Sparkles
} from 'lucide-react';
import { ApiService } from '../../services/api';
import type { VerificationResult } from '../../types';
import { sanitizeHistoryVerificationResult } from '../../utils/formatters';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Modal } from '../../components/common/Modal';
import { VerificationResultCard } from '../../components/verification/VerificationResultCard';
import { EmptyState } from '../../components/common/EmptyState';

export const VerificationHistoryPage: React.FC = () => {
  const [history, setHistory] = useState<VerificationResult[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [selectedResult, setSelectedResult] = useState<VerificationResult | null>(null);

  useEffect(() => {
    const localItems = ApiService.getVerificationHistory().map(sanitizeHistoryVerificationResult);
    setHistory(localItems);

    if (ApiService.hasGatewaySession()) {
      ApiService.getMyVerificationHistory(0, 50)
        .then((res) => {
          const seen = new Set(localItems.map((i) => i.correlation_id || i.id).filter(Boolean));
          const serverItems: VerificationResult[] = res.items
            .filter((row) => !seen.has(row.correlation_id))
            .map((row) => sanitizeHistoryVerificationResult({
              id: row.correlation_id,
              timestamp: row.verified_at,
              status: row.verification_status,
              statusCode: row.http_status,
              protectedId: row.hmac_protected_id ? `0x${row.hmac_protected_id}` : '',
              maskedPlate: row.masked_plate,
              txReference: row.blockchain_tx_hash || 'N/A (Pending Settlement)',
              outcome: row.classification,
              authoritativeSource: 'State Transport Authority (Vehicle Registry Database)',
              isOfficialGovernmentSource: true,
              verificationMessage: row.message,
              traceableReference: row.correlation_id,
              inputMode: row.verification_type === 'OCR' ? 'ocr' : 'manual',
              databaseStatus: row.verification_status,
              blockchainStatus: row.blockchain_status,
              commitmentHash: row.sha256_commitment ? `0x${row.sha256_commitment}` : undefined,
              sessionNonce: row.session_nonce || undefined,
              classification: row.classification,
              verification_status: row.verification_status,
              message: row.message,
              correlation_id: row.correlation_id,
              inputNumberMasked: row.masked_plate,
            }));
          if (serverItems.length > 0) {
            setHistory([...localItems, ...serverItems]);
          }
        })
        .catch(() => {
          // Keep local session items gracefully if gateway history fetch fails
        });
    }
  }, []);

  const clearHistory = () => {
    if (window.confirm('Clear all session verification records?')) {
      ApiService.clearVerificationHistory();
      setHistory([]);
    }
  };

  const filteredHistory = history.filter(item => {
    const maskedIdentifier = item.maskedPlate || '';
    const matchesSearch = !search ||
      maskedIdentifier.toLowerCase().includes(search.toLowerCase()) ||
      (item.protectedId && item.protectedId.toLowerCase().includes(search.toLowerCase()));

    const matchesStatus = statusFilter === 'ALL' || (item.status && item.status.toUpperCase() === statusFilter);
    const matchesMethod = methodFilter === 'ALL' || item.inputMode === methodFilter;

    return matchesSearch && matchesStatus && matchesMethod;
  });

  return (
    <div className="space-y-6 text-left max-w-6xl mx-auto pb-10">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FFF9E5] border border-[#E8DFC1] text-[#B18A24] text-[11px] font-semibold mb-2">
            <Sparkles className="w-3 h-3" />
            <span>Audit Trail</span>
          </div>
          <h1 className="text-2xl font-bold text-[var(--text-main)] flex items-center gap-2.5">
            <History className="w-7 h-7 text-[#B18A24]" />
            <span>Verification Audit History</span>
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Dynamic records of vehicle verification queries executed in this browser session.
          </p>
        </div>

        {history.length > 0 && (
          <button
            onClick={clearHistory}
            className="px-3.5 py-2 rounded-xl bg-[var(--bg-card)] hover:bg-rose-500/10 hover:text-rose-500 border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-muted)] flex items-center gap-1.5 transition-colors self-start sm:self-auto cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear History</span>
          </button>
        )}
      </div>

      {/* Filters Bar */}
      <div className="card-elegant p-4 flex flex-col md:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-[#B18A24] absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by vehicle plate or commitment hash..."
            className="w-full bg-[var(--bg-app)] border border-[var(--border-subtle)] rounded-xl pl-10 pr-3.5 py-2 text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-blue-500 font-mono transition-colors"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="bg-[var(--bg-app)] border border-[var(--border-subtle)] rounded-xl px-3 py-2 text-xs text-[var(--text-main)] font-mono focus:outline-none focus:border-blue-500 transition-colors"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">ACTIVE / VALID</option>
            <option value="REVOKED">REVOKED</option>
            <option value="SUSPENDED">SUSPENDED</option>
            <option value="UNREGISTERED">UNREGISTERED</option>
          </select>

          <select
            value={methodFilter}
            onChange={e => setMethodFilter(e.target.value)}
            className="bg-[var(--bg-app)] border border-[var(--border-subtle)] rounded-xl px-3 py-2 text-xs text-[var(--text-main)] font-mono focus:outline-none focus:border-blue-500 transition-colors"
          >
            <option value="ALL">All Methods</option>
            <option value="ocr">ANPR / OCR</option>
            <option value="manual">Manual Input</option>
          </select>
        </div>
      </div>

      {/* Table / Empty State */}
      {filteredHistory.length === 0 ? (
        <EmptyState
          icon={Car}
          title="No verification records found"
          description={
            history.length === 0
              ? 'No verification queries have been performed in this session yet.'
              : 'No verification queries match the current search filters.'
          }
        />
      ) : (
        <div className="card-elegant overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[10px] uppercase font-semibold text-[var(--text-muted)] font-mono bg-[var(--bg-app)]">
                  <th className="py-3.5 px-4">Identifier</th>
                  <th className="py-3.5 px-4">Result Status</th>
                  <th className="py-3.5 px-4">Method</th>
                  <th className="py-3.5 px-4">Blockchain State</th>
                  <th className="py-3.5 px-4">Protected Commitment Hash</th>
                  <th className="py-3.5 px-4">Timestamp</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredHistory.map((item, idx) => (
                  <tr key={idx} className="hover:bg-[var(--bg-app)] transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-[var(--text-main)]">
                      {item.maskedPlate || '••••••••'}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge status={item.status} size="sm" />
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[var(--bg-card)] text-[var(--text-muted)] border border-[var(--border-subtle)] uppercase">
                        {item.inputMode === 'ocr' ? 'ANPR SCAN' : 'MANUAL'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[10px] text-[var(--text-muted)]">
                      {item.blockchainStatus || 'OFF_CHAIN'}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[10px] text-[var(--text-muted)] max-w-[140px] truncate" title={item.protectedId}>
                      {item.protectedId}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[10px] text-[var(--text-muted)]">
                      {new Date(item.timestamp).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() => setSelectedResult(item)}
                        className="px-3 py-1 rounded-lg bg-[var(--bg-app)] hover:bg-blue-500/10 text-[#B18A24] font-semibold text-xs border border-[var(--border-subtle)] transition-colors cursor-pointer"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Details Modal */}
      {selectedResult && (
        <Modal
          isOpen={Boolean(selectedResult)}
          onClose={() => setSelectedResult(null)}
          title="Verification Record Details"
          subtitle={`Session Reference: ${selectedResult.id || 'N/A'}`}
          maxWidth="2xl"
        >
          <VerificationResultCard
            result={selectedResult}
            onVerifyAnother={() => setSelectedResult(null)}
          />
        </Modal>
      )}
    </div>
  );
};
