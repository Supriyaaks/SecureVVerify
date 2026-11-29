import React, { useEffect, useState, useCallback } from 'react';
import {
  Search,
  RefreshCw,
  Eye,
  X,
  ChevronLeft,
  ChevronRight,
  ListChecks
} from 'lucide-react';
import { ApiService } from '../../services/api';
import type { GatewayVerificationLog } from '../../types';

export const AdminAllVerificationsPage: React.FC = () => {
  const [items, setItems] = useState<GatewayVerificationLog[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [search, setSearch] = useState('');
  const [classification, setClassification] = useState('ALL');
  const [verificationType, setVerificationType] = useState('ALL');
  const [processingStatus, setProcessingStatus] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<GatewayVerificationLog | null>(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await ApiService.getAdminVerifications({
        search,
        classification,
        verification_type: verificationType,
        processing_status: processingStatus,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
        page,
        page_size: pageSize,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load verification activity.');
    } finally {
      setLoading(false);
    }
  }, [search, classification, verificationType, processingStatus, startDate, endDate, page]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6 text-[#243044] pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#243044] flex items-center gap-2">
            <ListChecks className="w-6 h-6 text-blue-600" />
            <span>All Verifications & Recent Activity</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">
            Genuine verification logs recorded from ANPR → Privacy → Verification executions. Full plate numbers are masked.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchLogs}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-white border border-[#E8DFC1] text-xs font-semibold text-[#243044] flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-4 grid grid-cols-1 md:grid-cols-6 gap-3">
        <div className="md:col-span-2 relative">
          <Search className="w-4 h-4 text-[#526174] absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search reference, masked plate, hash..."
            className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl pl-9 pr-3 py-2 text-xs text-[#243044] focus:outline-none focus:border-blue-500"
          />
        </div>

        <select
          value={classification}
          onChange={(e) => { setClassification(e.target.value); setPage(1); }}
          className="bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl px-3 py-2 text-xs text-[#243044]"
          aria-label="Filter by classification"
        >
          <option value="ALL">All Classifications</option>
          <option value="VALID_VEHICLE">VALID_VEHICLE</option>
          <option value="INVALID_REGISTRATION">INVALID_REGISTRATION</option>
          <option value="REVOKED_REGISTRATION">REVOKED_REGISTRATION</option>
          <option value="UNREGISTERED_VEHICLE">UNREGISTERED_VEHICLE</option>
          <option value="INVALID_STRUCTURE">INVALID_STRUCTURE</option>
          <option value="OCR_EXTRACTION_FAILED">OCR_EXTRACTION_FAILED</option>
          <option value="SYSTEM_ERROR">SYSTEM_ERROR</option>
          <option value="DATABASE_UNAVAILABLE">DATABASE_UNAVAILABLE</option>
        </select>

        <select
          value={processingStatus}
          onChange={(e) => { setProcessingStatus(e.target.value); setPage(1); }}
          className="bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl px-3 py-2 text-xs text-[#243044]"
          aria-label="Filter by processing status"
        >
          <option value="ALL">All Statuses</option>
          <option value="COMPLETED">COMPLETED</option>
          <option value="FAILED">FAILED</option>
        </select>

        <input
          type="date"
          value={startDate}
          onChange={(e) => { setStartDate(e.target.value); setPage(1); }}
          className="bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl px-3 py-2 text-xs text-[#243044]"
          aria-label="Start date"
        />

        <input
          type="date"
          value={endDate}
          onChange={(e) => { setEndDate(e.target.value); setPage(1); }}
          className="bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl px-3 py-2 text-xs text-[#243044]"
          aria-label="End date"
        />
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>
      )}

      {/* Table */}
      <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm overflow-hidden">
        {items.length === 0 && !loading ? (
          <div className="p-10 text-center text-xs text-[#526174]">
            No matching verification records found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FFF9E5] border-b border-[#E8DFC1] text-[10px] uppercase font-semibold text-[#526174]">
                <tr>
                  <th className="py-3 px-4">Verification Reference</th>
                  <th className="py-3 px-4">Masked Registration Number</th>
                  <th className="py-3 px-4">Verification Type</th>
                  <th className="py-3 px-4">Result</th>
                  <th className="py-3 px-4">Date and Time</th>
                  <th className="py-3 px-4">Processing Status</th>
                  <th className="py-3 px-4 text-right">View Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8DFC1]">
                {items.map((row) => (
                  <tr key={row.id} className="hover:bg-[#FFF9E5]/80">
                    <td className="py-3 px-4 font-mono text-[11px] text-[#243044]">{row.correlation_id.slice(0, 16)}...</td>
                    <td className="py-3 px-4 font-mono font-semibold text-[#243044]">{row.masked_plate}</td>
                    <td className="py-3 px-4 font-mono">{row.verification_type}</td>
                    <td className="py-3 px-4 font-mono text-[11px]">{row.classification}</td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[#526174]">
                      {new Date(row.verified_at).toLocaleString()}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          row.processing_status === 'COMPLETED'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {row.processing_status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelected(row)}
                        className="px-2.5 py-1 rounded-lg bg-blue-500/10 hover:bg-blue-100 text-blue-300 font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Details</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-[#E8DFC1] flex items-center justify-between text-xs text-[#526174]">
          <span>
            Showing {items.length} of {total} records (Page {page} of {totalPages})
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-[#E8DFC1] disabled:opacity-40 cursor-pointer"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-[#E8DFC1] disabled:opacity-40 cursor-pointer"
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-white/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8DFC1] max-w-xl w-full p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E8DFC1] pb-3">
              <h3 className="text-base font-bold text-[#243044]">Verification Record Details</h3>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-1 rounded-lg text-[#526174] hover:bg-[#FFF9E5]/60/80 cursor-pointer"
                aria-label="Close details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-[#526174] block">Reference ID</span>
                <span className="font-mono text-[#243044] break-all">{selected.correlation_id}</span>
              </div>
              <div>
                <span className="text-[#526174] block">Masked Vehicle Plate</span>
                <span className="font-mono font-bold text-[#243044]">{selected.masked_plate}</span>
              </div>
              <div>
                <span className="text-[#526174] block">Classification</span>
                <span className="font-mono text-blue-300 font-semibold">{selected.classification}</span>
              </div>
              <div>
                <span className="text-[#526174] block">Verification Type</span>
                <span className="font-mono text-[#243044]">{selected.verification_type}</span>
              </div>
              <div>
                <span className="text-[#526174] block">HMAC Protected Identifier</span>
                <span className="font-mono text-[11px] text-[#243044] break-all">
                  {selected.hmac_protected_id || 'Unavailable (Ineligible / Failed)'}
                </span>
              </div>
              <div>
                <span className="text-[#526174] block">SHA-256 Commitment</span>
                <span className="font-mono text-[11px] text-[#243044] break-all">
                  {selected.sha256_commitment || 'Unavailable (Ineligible / Failed)'}
                </span>
              </div>
              <div>
                <span className="text-[#526174] block">Session Nonce</span>
                <span className="font-mono text-[11px] text-[#243044] break-all">
                  {selected.session_nonce || 'Unavailable'}
                </span>
              </div>
              <div>
                <span className="text-[#526174] block">Blockchain Status</span>
                <span className="font-mono font-semibold text-amber-700">{selected.blockchain_status}</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1] text-xs text-[#243044]">
              <span className="font-semibold block mb-1">Sanitized Message</span>
              <span>{selected.message}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
