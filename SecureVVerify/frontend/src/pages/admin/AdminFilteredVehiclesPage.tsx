import React, { useEffect, useState, useCallback } from 'react';
import { CheckCircle2, XCircle, AlertOctagon, HelpCircle, RefreshCw, AlertTriangle } from 'lucide-react';
import { ApiService } from '../../services/api';
import type { Person2VehicleDetail, GatewayVerificationLog } from '../../types';

interface AdminFilteredVehiclesPageProps {
  mode: 'VALID' | 'INVALID' | 'REVOKED' | 'UNREGISTERED';
}

export const AdminFilteredVehiclesPage: React.FC<AdminFilteredVehiclesPageProps> = ({ mode }) => {
  const [vehicles, setVehicles] = useState<Person2VehicleDetail[]>([]);
  const [unregisteredLogs, setUnregisteredLogs] = useState<GatewayVerificationLog[]>([]);
  const [isCapped, setIsCapped] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const meta = {
    VALID: {
      title: 'Valid Vehicles',
      subtitle: 'Authoritative registry vehicles currently in ACTIVE status.',
      statusParam: 'ACTIVE',
      icon: CheckCircle2,
      color: 'text-emerald-600',
    },
    INVALID: {
      title: 'Invalid / Expired Vehicles',
      subtitle: 'Authoritative registry vehicles in EXPIRED status (excludes system/database errors).',
      statusParam: 'EXPIRED',
      icon: XCircle,
      color: 'text-rose-600',
    },
    REVOKED: {
      title: 'Revoked Vehicles',
      subtitle: 'Authoritative registry vehicles formally marked REVOKED.',
      statusParam: 'REVOKED',
      icon: AlertOctagon,
      color: 'text-amber-600',
    },
    UNREGISTERED: {
      title: 'Unregistered Vehicles',
      subtitle: 'Verification attempts classified as UNREGISTERED_VEHICLE (not present in state registry).',
      statusParam: 'UNREGISTERED',
      icon: HelpCircle,
      color: 'text-[#526174]',
    },
  }[mode];

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (mode === 'UNREGISTERED') {
        const res = await ApiService.getAdminVerifications({
          classification: 'UNREGISTERED_VEHICLE',
          page,
          page_size: pageSize,
        });
        setUnregisteredLogs(res.items);
        setVehicles([]);
        setIsCapped(false);
        setTotal(res.total);
        const calcPages = Math.max(1, Math.ceil(res.total / pageSize));
        setTotalPages(calcPages);
        setHasPrev(page > 1);
        setHasNext(page < calcPages);
      } else {
        const res = await ApiService.gatewayListVehicles('', meta.statusParam, page, pageSize);
        setVehicles(res.items);
        setIsCapped(res.is_capped_at_50);
        setTotal(res.total ?? res.items.length);
        setTotalPages(res.total_pages ?? 1);
        setHasPrev(Boolean(res.has_prev));
        setHasNext(Boolean(res.has_next));
        setUnregisteredLogs([]);
      }
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load filtered records.');
    } finally {
      setLoading(false);
    }
  }, [mode, meta.statusParam, page, pageSize]);

  useEffect(() => {
    setPage(1);
    setVehicles([]);
    setUnregisteredLogs([]);
    setTotal(0);
    setTotalPages(1);
    setHasNext(false);
    setHasPrev(false);
    setLoading(true);
    setError(null);
  }, [mode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const Icon = meta.icon;
  const activeCount = mode === 'UNREGISTERED' ? unregisteredLogs.length : vehicles.length;
  const isInitialLoading = loading && activeCount === 0;

  return (
    <div className="space-y-6 text-[#243044] pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#243044] flex items-center gap-2">
            <Icon className={`w-6 h-6 ${meta.color}`} />
            <span>{meta.title}</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">{meta.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-white border border-[#E8DFC1] text-xs font-semibold text-[#243044] flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {isCapped && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
          <span>
            Vehicle registry endpoint returned 50 records (maximum page limit). Additional records may exist in Supabase.
          </span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>
      )}

      <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm overflow-hidden">
        {isInitialLoading ? (
          <div className="p-5 space-y-3" aria-label="Loading records">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div key={idx} className="h-10 rounded-lg bg-slate-800/80 animate-pulse" />
            ))}
          </div>
        ) : mode === 'UNREGISTERED' ? (
          unregisteredLogs.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#526174]">
              {error ? 'Unable to load unregistered verification records.' : 'No unregistered vehicle verification attempts recorded yet.'}
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="bg-[#FFF9E5] border-b border-[#E8DFC1] text-[10px] uppercase font-semibold text-[#526174]">
                  <tr>
                    <th className="py-3 px-4 whitespace-nowrap">Reference</th>
                    <th className="py-3 px-4 whitespace-nowrap">Masked Plate</th>
                    <th className="py-3 px-4 whitespace-nowrap">Type</th>
                    <th className="py-3 px-4 whitespace-nowrap">Classification</th>
                    <th className="py-3 px-4 whitespace-nowrap">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8DFC1]">
                  {unregisteredLogs.map((row) => (
                    <tr key={row.id} className="hover:bg-[#FFF9E5]/80">
                      <td className="py-3 px-4 font-mono text-[11px] whitespace-nowrap">{row.correlation_id.slice(0, 14)}...</td>
                      <td className="py-3 px-4 font-mono font-bold text-[#243044] whitespace-nowrap">{row.masked_plate}</td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">{row.verification_type}</td>
                      <td className="py-3 px-4 font-mono text-[11px] whitespace-nowrap">{row.classification}</td>
                      <td className="py-3 px-4 font-mono text-[11px] text-[#526174] whitespace-nowrap">
                        {new Date(row.verified_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : vehicles.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#526174]">
            {error ? `Unable to load ${meta.statusParam} vehicles from the registry.` : `No ${meta.statusParam} vehicles returned by the registry.`}
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="bg-[#FFF9E5] border-b border-[#E8DFC1] text-[10px] uppercase font-semibold text-[#526174]">
                <tr>
                  <th className="py-3 px-4 whitespace-nowrap">Registration Number</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 whitespace-nowrap">Brand</th>
                  <th className="py-3 px-4 whitespace-nowrap">Fuel Type</th>
                  <th className="py-3 px-4 whitespace-nowrap">State / RTO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8DFC1]">
                {vehicles.map((v) => (
                  <tr key={v.id} className="hover:bg-[#FFF9E5]/80">
                    <td className="py-3 px-4 font-mono font-bold text-[#243044] whitespace-nowrap">{v.registration_number}</td>
                    <td className="py-3 px-4 font-mono text-[11px] whitespace-nowrap">{v.status}</td>
                    <td className="py-3 px-4 whitespace-nowrap">{v.brand || '—'}</td>
                    <td className="py-3 px-4 whitespace-nowrap">{v.fuel_type || '—'}</td>
                    <td className="py-3 px-4 text-[#526174]">{[v.state, v.rto_office].filter(Boolean).join(' — ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="px-4 py-3 border-t border-[#E8DFC1] bg-[#FFF9E5]/70 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#526174]">
          <span>
            {isInitialLoading
              ? 'Loading records...'
              : error && total === 0
              ? 'Records unavailable due to API error'
              : total > 0
              ? `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total.toLocaleString()} records`
              : 'Showing 0 records'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={!hasPrev || loading}
              className="px-3 py-1.5 rounded-lg border border-[#E8DFC1] bg-white text-[#243044] font-semibold disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <span className="font-mono text-[11px] px-2">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => p + 1)}
              disabled={!hasNext || loading}
              className="px-3 py-1.5 rounded-lg border border-[#E8DFC1] bg-white text-[#243044] font-semibold disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
