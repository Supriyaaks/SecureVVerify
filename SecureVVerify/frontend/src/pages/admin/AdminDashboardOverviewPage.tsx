import React, { useEffect, useState, useCallback } from 'react';
import { NavLink } from 'react-router-dom';
import {
  Database,
  CheckCircle2,
  XCircle,
  AlertOctagon,
  HelpCircle,
  Clock,
  Activity,
  RefreshCw,
  AlertTriangle,
  ArrowRight,
  ShieldAlert,
  Camera,
  Keyboard,
  Blocks
} from 'lucide-react';
import { ApiService } from '../../services/api';
import type { GatewayAdminOverview, GatewayGovernanceReadiness, GatewayVerificationLog } from '../../types';
import { useApp } from '../../context/AppContext';

export const AdminDashboardOverviewPage: React.FC = () => {
  const { refreshTrigger } = useApp();
  const [overview, setOverview] = useState<GatewayAdminOverview | null>(null);
  const [registryStats, setRegistryStats] = useState<GatewayAdminOverview['registry_stats'] | null>(null);
  const [recentLogs, setRecentLogs] = useState<GatewayVerificationLog[]>([]);
  const [governanceReady, setGovernanceReady] = useState<GatewayGovernanceReadiness | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, logs, govReady] = await Promise.all([
        ApiService.getAdminOverview(),
        ApiService.getAdminVerifications({ page: 1, page_size: 8 }),
        ApiService.getGovernanceReadiness().catch(() => null),
      ]);
      // Reuse overview.registry_stats directly to avoid duplicate Supabase count queries; fallback only if absent
      const stats = ov?.registry_stats
        ? ov.registry_stats
        : await ApiService.getAdminRegistryStats().catch(() => null);
      setOverview(ov);
      setRegistryStats(stats);
      setRecentLogs(logs.items);
      setGovernanceReady(govReady);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load RTO Admin overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTrigger]);

  const reg = registryStats ?? overview?.registry_stats;
  const ver = overview?.verification_stats;
  const isInitialLoading = loading && !overview;
  const hasRegistryUnavailable = !isInitialLoading && Boolean(reg && !reg.available);
  const hasOverviewError = !isInitialLoading && Boolean(error && !overview);

  const formatRegistryCount = (
    stat: { count: number; is_capped_at_50: boolean; is_partial: boolean } | null | undefined
  ) => {
    if (!reg?.available || !stat) return 'Unavailable';
    return stat.is_capped_at_50 ? `${stat.count}+ (Partial)` : stat.count.toLocaleString();
  };

  const renderSkeletonMetric = (widthClass = 'w-20', heightClass = 'h-7') => (
    <div
      className={`${heightClass} ${widthClass} rounded-md bg-slate-200/80 animate-pulse mt-2`}
      aria-label="Loading metric"
    />
  );

  const classificationCards = [
    {
      key: 'total',
      shortLabel: 'Total Attempts',
      code: 'TOTAL_ATTEMPTS',
      tooltip: 'Total verification attempts recorded by Gateway',
      value: ver?.total_attempts,
      labelClass: 'text-[#526174]',
      valueClass: 'text-[#243044]',
      to: '/admin/verifications',
    },
    {
      key: 'valid',
      shortLabel: 'Valid Vehicle',
      code: 'VALID_VEHICLE',
      tooltip: 'VALID_VEHICLE — Registered active vehicle',
      value: ver?.valid_vehicles,
      labelClass: 'text-emerald-700',
      valueClass: 'text-emerald-700',
    },
    {
      key: 'invalid_expired',
      shortLabel: 'Invalid / Expired',
      code: 'INVALID_REGISTRATION',
      tooltip: 'INVALID_REGISTRATION — Expired vehicle registration',
      value: ver?.invalid_expired_vehicles,
      labelClass: 'text-rose-700',
      valueClass: 'text-rose-700',
    },
    {
      key: 'revoked',
      shortLabel: 'Revoked Reg.',
      code: 'REVOKED_REGISTRATION',
      tooltip: 'REVOKED_REGISTRATION — Formally revoked registration',
      value: ver?.revoked_vehicles,
      labelClass: 'text-amber-700',
      valueClass: 'text-amber-700',
    },
    {
      key: 'unregistered',
      shortLabel: 'Unregistered',
      code: 'UNREGISTERED_VEHICLE',
      tooltip: 'UNREGISTERED_VEHICLE — Not present in state registry',
      value: ver?.unregistered_vehicles,
      labelClass: 'text-[#243044]',
      valueClass: 'text-[#243044]',
      to: '/admin/vehicles/unregistered',
      icon: HelpCircle,
    },
    {
      key: 'invalid_structure',
      shortLabel: 'Invalid Structure',
      code: 'INVALID_STRUCTURE',
      tooltip: 'INVALID_STRUCTURE — Malformed registration plate format',
      value: ver?.invalid_structure,
      labelClass: 'text-indigo-700',
      valueClass: 'text-indigo-700',
    },
    {
      key: 'ocr_failed',
      shortLabel: 'OCR Extraction Failed',
      code: 'OCR_EXTRACTION_FAILED',
      tooltip: 'OCR_EXTRACTION_FAILED — ANPR could not extract a valid plate (not counted as an invalid vehicle)',
      value: ver?.ocr_extraction_failed,
      labelClass: 'text-indigo-400',
      valueClass: 'text-indigo-400',
    },
    {
      key: 'system_error',
      shortLabel: 'System Error',
      code: 'SYSTEM_ERROR',
      tooltip: 'SYSTEM_ERROR — Internal or upstream processing failure',
      value: ver?.system_errors,
      labelClass: 'text-[#243044]',
      valueClass: 'text-[#243044]',
      icon: ShieldAlert,
    },
    {
      key: 'database_unavailable',
      shortLabel: 'DB Unavailable',
      code: 'DATABASE_UNAVAILABLE',
      tooltip: 'DATABASE_UNAVAILABLE — Upstream database unreachable during check',
      value: ver?.database_unavailable,
      labelClass: 'text-rose-700',
      valueClass: 'text-rose-700',
      icon: ShieldAlert,
    },
  ];

  return (
    <div className="space-y-6 text-[#243044] pb-10">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FFF9E5] border border-[#E8DFC1] text-[#B18A24] text-[11px] font-semibold mb-1.5">
            RTO Administration Console
          </span>
          <h1 className="text-2xl font-bold text-[#243044] tracking-tight">Dashboard Overview</h1>
          <p className="text-xs text-[#526174] mt-0.5">
            Live separation of authoritative vehicle registry records and real-time verification attempts.
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-white border border-[#E8DFC1] hover:border-[#B18A24] text-[#243044] text-xs font-semibold flex items-center gap-2 shadow-xs self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Live Data</span>
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Registry Unavailable or Partial Notice */}
      {hasRegistryUnavailable && reg && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          <div>
            <span className="font-semibold">Supabase Registry Unavailable: </span>
            <span>{reg.reason || 'Unable to connect to the authoritative vehicle database. Counts are not fabricated.'}</span>
          </div>
        </div>
      )}

      {!isInitialLoading && reg && reg.available && reg.is_partial && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <div>
            <span className="font-semibold">Registry Count Notice: </span>
            <span>{reg.note || 'Complete registry totals are unavailable from Vehicle Registry API.'}</span>
          </div>
        </div>
      )}

      {/* Section 1: Authoritative Vehicle Registry Statistics */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#243044] uppercase tracking-wider flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-600 shrink-0" />
            <span>Authoritative Vehicle Registry (Supabase Vehicle Database)</span>
          </h2>
          <NavLink to="/admin/registry" className="text-xs font-semibold text-blue-600 hover:text-blue-300 flex items-center gap-1">
            <span>Open Registry</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </NavLink>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-5">
            <div className="flex items-center justify-between text-xs text-[#526174] font-medium">
              <span>Total Registered Vehicles</span>
              <Database className="w-4 h-4 text-blue-600 shrink-0" />
            </div>
            {isInitialLoading ? (
              <>
                {renderSkeletonMetric('w-24')}
                <div className="h-3 w-28 rounded bg-slate-800/80 animate-pulse mt-2" />
              </>
            ) : (
              <>
                <p className="text-2xl font-bold text-[#243044] mt-2">
                  {hasOverviewError || !reg?.available
                    ? 'Unavailable'
                    : reg.total_registered !== null
                    ? reg.total_registered.toLocaleString()
                    : `${reg.minimum_observed ?? 0}+ (Partial)`}
                </p>
                <p className="text-[11px] text-[#526174] mt-1">
                  {hasOverviewError || !reg?.available
                    ? 'Database connection error'
                    : reg.is_partial
                    ? 'API capped at 50/status'
                    : 'Exact Supabase count'}
                </p>
              </>
            )}
          </div>

          <NavLink to="/admin/vehicles/valid" className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-5 block">
            <div className="flex items-center justify-between text-xs text-[#526174] font-medium">
              <span>Valid Vehicles (ACTIVE)</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            </div>
            {isInitialLoading ? (
              <>
                {renderSkeletonMetric('w-20')}
                <div className="h-3 w-24 rounded bg-slate-800/80 animate-pulse mt-2" />
              </>
            ) : (
              <>
                <p className="text-2xl font-bold text-emerald-700 mt-2">
                  {hasOverviewError ? 'Unavailable' : formatRegistryCount(reg?.valid_vehicles)}
                </p>
                <p className="text-[11px] text-[#526174] mt-1">Active registrations</p>
              </>
            )}
          </NavLink>

          <NavLink to="/admin/vehicles/invalid" className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-5 block">
            <div className="flex items-center justify-between text-xs text-[#526174] font-medium">
              <span>Invalid / Expired</span>
              <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
            </div>
            {isInitialLoading ? (
              <>
                {renderSkeletonMetric('w-16')}
                <div className="h-3 w-28 rounded bg-slate-800/80 animate-pulse mt-2" />
              </>
            ) : (
              <>
                <p className="text-2xl font-bold text-rose-700 mt-2">
                  {hasOverviewError ? 'Unavailable' : formatRegistryCount(reg?.invalid_expired_vehicles)}
                </p>
                <p className="text-[11px] text-[#526174] mt-1">EXPIRED status records</p>
              </>
            )}
          </NavLink>

          <NavLink to="/admin/vehicles/revoked" className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-5 block">
            <div className="flex items-center justify-between text-xs text-[#526174] font-medium">
              <span>Revoked Vehicles</span>
              <AlertOctagon className="w-4 h-4 text-amber-600 shrink-0" />
            </div>
            {isInitialLoading ? (
              <>
                {renderSkeletonMetric('w-16')}
                <div className="h-3 w-28 rounded bg-slate-800/80 animate-pulse mt-2" />
              </>
            ) : (
              <>
                <p className="text-2xl font-bold text-amber-700 mt-2">
                  {hasOverviewError ? 'Unavailable' : formatRegistryCount(reg?.revoked_vehicles)}
                </p>
                <p className="text-[11px] text-[#526174] mt-1">REVOKED status records</p>
              </>
            )}
          </NavLink>

          <NavLink to="/admin/pending" className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-5 block">
            <div className="flex items-center justify-between text-xs text-[#526174] font-medium">
              <span>Pending Verifications</span>
              <Clock className="w-4 h-4 text-blue-400 shrink-0" />
            </div>
            {isInitialLoading ? (
              <>
                {renderSkeletonMetric('w-24')}
                <div className="h-3 w-32 rounded bg-slate-800/80 animate-pulse mt-2" />
              </>
            ) : (
              <>
                <p className="text-2xl font-bold text-[#243044] mt-2">
                  {reg?.pending_verifications?.count !== null && reg?.pending_verifications?.count !== undefined
                    ? reg.pending_verifications.count.toLocaleString()
                    : 'Unavailable'}
                </p>
                <p className="text-[11px] text-[#526174] mt-1">No pending queue in registry</p>
              </>
            )}
          </NavLink>
        </div>
      </div>

      {/* Section 2: Verification Attempt Statistics (Strictly Separate from Registry) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#243044] uppercase tracking-wider flex items-center gap-2">
            <Activity className="w-4 h-4 text-blue-400 shrink-0" />
            <span>Verification Attempts & Classification Breakdown</span>
          </h2>
          <NavLink to="/admin/verifications" className="text-xs font-semibold text-blue-400 hover:text-indigo-400 flex items-center gap-1">
            <span>All Verifications</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </NavLink>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {classificationCards.map((card) => {
            const CardIcon = card.icon;
            const inner = (
              <>
                <div className="flex items-start justify-between gap-1.5 min-w-0">
                  <span className={`text-xs font-semibold leading-snug ${card.labelClass} flex items-center gap-1 min-w-0`}>
                    {CardIcon && <CardIcon className="w-3.5 h-3.5 shrink-0" />}
                    <span className="truncate">{card.shortLabel}</span>
                  </span>
                </div>
                <span
                  title={card.tooltip}
                  className="text-[10px] font-mono text-[#526174] block mt-0.5 truncate"
                >
                  {card.code}
                </span>
                {isInitialLoading ? (
                  <div className="h-7 w-14 rounded bg-slate-200/80 animate-pulse mt-1.5" />
                ) : hasOverviewError ? (
                  <span className="text-xl font-bold text-[#526174] mt-1 block">—</span>
                ) : (
                  <span className={`text-xl font-bold mt-1 block ${card.valueClass}`}>
                    {card.value ?? 0}
                  </span>
                )}
              </>
            );

            return card.to ? (
              <NavLink
                key={card.key}
                to={card.to}
                title={card.tooltip}
                aria-label={`${card.shortLabel} (${card.code})`}
                className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-4 block min-w-0 overflow-hidden"
              >
                {inner}
              </NavLink>
            ) : (
              <div
                key={card.key}
                title={card.tooltip}
                aria-label={`${card.shortLabel} (${card.code})`}
                className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-4 min-w-0 overflow-hidden"
              >
                {inner}
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0">
                <Camera className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[#243044]">OCR Verifications</p>
                <p className="text-[11px] text-[#526174]">ANPR → Privacy → Verification</p>
              </div>
            </div>
            {isInitialLoading ? (
              <div className="h-7 w-12 rounded bg-slate-200/80 animate-pulse" />
            ) : hasOverviewError ? (
              <span className="text-xl font-bold text-[#526174]">—</span>
            ) : (
              <span className="text-xl font-bold text-blue-300">{ver?.ocr_attempts ?? 0}</span>
            )}
          </div>

          <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-blue-400 flex items-center justify-center shrink-0">
                <Keyboard className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[#243044]">Manual Verifications</p>
                <p className="text-[11px] text-[#526174]">Privacy → Verification</p>
              </div>
            </div>
            {isInitialLoading ? (
              <div className="h-7 w-12 rounded bg-slate-200/80 animate-pulse" />
            ) : hasOverviewError ? (
              <span className="text-xl font-bold text-[#526174]">—</span>
            ) : (
              <span className="text-xl font-bold text-indigo-400">{ver?.manual_attempts ?? 0}</span>
            )}
          </div>
        </div>
      </div>

      {/* Section 2.5: Blockchain Governance Status Summary */}
      <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Blocks className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-[#243044]">Blockchain Governance (2-of-3 Multisig)</h3>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                  !governanceReady
                    ? 'bg-slate-800/80 text-[#526174] border-[#E8DFC1]'
                    : governanceReady.ready
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : governanceReady.person4_enabled
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {!governanceReady
                  ? 'UNAVAILABLE'
                  : governanceReady.ready
                  ? 'READY'
                  : governanceReady.person4_enabled
                  ? 'NOT_READY'
                  : 'DISABLED'}
              </span>
            </div>
            <p className="text-xs text-[#526174] mt-1">
              {!governanceReady
                ? 'Governance status not loaded.'
                : !governanceReady.person4_enabled
                ? 'Automatic blockchain proposal submission is disabled (PERSON4_ENABLED=false); normal verification continues unaffected.'
                : governanceReady.ready
                ? 'Blockchain Governance bridge aligned with 3 approver slots (2-of-3 threshold active).'
                : governanceReady.reason || 'Governance alignment check requires attention.'}
            </p>
          </div>
        </div>
        <NavLink
          to="/admin/governance"
          className="px-3.5 py-2 rounded-xl bg-[#FFE58A] hover:bg-[#FFF1A8] text-[#101D2B] font-bold border border-[#B18A24]/30 text-xs font-semibold flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
        >
          <span>Open Governance Console</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </NavLink>
      </div>

      {/* Section 3: Recent Verification Activity Preview */}
      <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E8DFC1] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#243044]">Recent Verification Activity</h3>
            <p className="text-[11px] text-[#526174]">Latest genuine verification attempts (masked plates only)</p>
          </div>
          <NavLink to="/admin/verifications" className="text-xs font-semibold text-blue-600 hover:underline">
            View All
          </NavLink>
        </div>

        {isInitialLoading ? (
          <div className="p-5 space-y-3" aria-label="Loading recent verification activity">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="h-9 rounded-lg bg-slate-800/80 animate-pulse" />
            ))}
          </div>
        ) : hasOverviewError ? (
          <div className="p-8 text-center text-xs text-rose-600">
            Unable to load recent verification activity from the Gateway.
          </div>
        ) : recentLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#526174]">
            No verification attempts have been logged yet. Execute an OCR or manual verification to populate genuine activity.
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="bg-[#FFF9E5] border-b border-[#E8DFC1] text-[10px] uppercase font-semibold text-[#526174]">
                <tr>
                  <th className="py-3 px-4 whitespace-nowrap">Reference</th>
                  <th className="py-3 px-4 whitespace-nowrap">Masked Plate</th>
                  <th className="py-3 px-4 whitespace-nowrap">Type</th>
                  <th className="py-3 px-4 whitespace-nowrap">Classification</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 whitespace-nowrap">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8DFC1]">
                {recentLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#FFF9E5]/80">
                    <td className="py-3 px-4 font-mono text-[11px] text-[#243044]">{log.correlation_id.slice(0, 14)}...</td>
                    <td className="py-3 px-4 font-mono font-semibold text-[#243044]">{log.masked_plate}</td>
                    <td className="py-3 px-4 font-mono">{log.verification_type}</td>
                    <td className="py-3 px-4 font-mono text-[11px]">{log.classification}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          log.processing_status === 'COMPLETED'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {log.processing_status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#526174] font-mono text-[11px]">
                      {new Date(log.verified_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
