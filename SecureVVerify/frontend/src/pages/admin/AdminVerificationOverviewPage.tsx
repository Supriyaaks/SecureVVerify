import React, { useEffect, useState, useCallback } from 'react';
import { NavLink } from 'react-router-dom';
import { Activity, RefreshCw, CheckCircle2, XCircle, AlertOctagon, HelpCircle, ShieldAlert, ArrowRight } from 'lucide-react';
import { ApiService } from '../../services/api';
import type { GatewayAdminOverview } from '../../types';

export const AdminVerificationOverviewPage: React.FC = () => {
  const [overview, setOverview] = useState<GatewayAdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await ApiService.getAdminOverview();
      setOverview(data);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load verification overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const v = overview?.verification_stats;
  const isInitialLoading = loading && !overview;
  const hasLoadError = !isInitialLoading && Boolean(error && !overview);
  const total = v?.total_attempts ?? 0;

  const classifications = [
    { code: 'VALID_VEHICLE', label: 'Valid Registered Vehicles', count: v?.valid_vehicles ?? 0, color: 'bg-emerald-600', icon: CheckCircle2 },
    { code: 'INVALID_REGISTRATION', label: 'Invalid / Expired Registrations', count: v?.invalid_expired_vehicles ?? 0, color: 'bg-rose-600', icon: XCircle },
    { code: 'REVOKED_REGISTRATION', label: 'Revoked Registrations', count: v?.revoked_vehicles ?? 0, color: 'bg-amber-600', icon: AlertOctagon },
    { code: 'UNREGISTERED_VEHICLE', label: 'Unregistered Vehicles', count: v?.unregistered_vehicles ?? 0, color: 'bg-slate-600', icon: HelpCircle },
    { code: 'INVALID_STRUCTURE', label: 'Invalid Plate Structure', count: v?.invalid_structure ?? 0, color: 'bg-indigo-600', icon: ShieldAlert },
    { code: 'OCR_EXTRACTION_FAILED', label: 'OCR Extraction Failed', count: v?.ocr_extraction_failed ?? 0, color: 'bg-indigo-600', icon: ShieldAlert },
    { code: 'SYSTEM_ERROR', label: 'System / Upstream Errors (Not Invalid Vehicles)', count: v?.system_errors ?? 0, color: 'bg-[#FFF9E5]0', icon: ShieldAlert },
    { code: 'DATABASE_UNAVAILABLE', label: 'Database Unavailable Events', count: v?.database_unavailable ?? 0, color: 'bg-rose-400', icon: ShieldAlert },
  ];

  return (
    <div className="space-y-6 text-[#243044] pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#243044] flex items-center gap-2">
            <Activity className="w-6 h-6 text-blue-600" />
            <span>Verification Overview</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">
            Breakdown of genuine verification attempts by exact classification code.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-white border border-[#E8DFC1] text-xs font-semibold text-[#243044] flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <NavLink
            to="/admin/verifications"
            className="px-3.5 py-2 rounded-xl bg-[#FFE58A] hover:bg-[#FFF1A8] text-[#101D2B] font-bold border border-[#B18A24]/30 text-xs font-semibold flex items-center gap-1.5"
          >
            <span>All Verifications</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </NavLink>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {classifications.map((item) => {
          const Icon = item.icon;
          const pct = !isInitialLoading && !hasLoadError && total > 0
            ? Math.round((item.count / total) * 1000) / 10
            : 0;
          return (
            <div key={item.code} className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-5 space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span
                  title={item.code}
                  className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-800/80 text-[#243044] truncate"
                >
                  {item.code}
                </span>
                <Icon className="w-4 h-4 text-[#526174] shrink-0" />
              </div>
              <div>
                {isInitialLoading ? (
                  <div className="h-8 w-16 rounded-md bg-slate-200/80 animate-pulse" aria-label="Loading count" />
                ) : hasLoadError ? (
                  <p className="text-2xl font-bold text-[#526174]">Unavailable</p>
                ) : (
                  <p className="text-2xl font-bold text-[#243044]">{item.count}</p>
                )}
                <p className="text-xs text-[#526174] mt-0.5">{item.label}</p>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-800/80 overflow-hidden">
                {isInitialLoading ? (
                  <div className="h-full w-1/3 bg-slate-200 animate-pulse" />
                ) : (
                  <div className={`h-full ${item.color}`} style={{ width: `${pct}%` }} />
                )}
              </div>
              {isInitialLoading ? (
                <div className="h-3.5 w-28 rounded bg-slate-800/80 animate-pulse" />
              ) : hasLoadError ? (
                <p className="text-[11px] font-mono text-rose-600">Unable to load metrics</p>
              ) : (
                <p className="text-[11px] font-mono text-[#526174]">{pct}% of {total} attempts</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
