import React, { useEffect, useState, useCallback } from 'react';
import { BarChart3, Download, Printer, RefreshCw, Search } from 'lucide-react';
import { ApiService } from '../../services/api';
import type { GatewayAnalyticsResponse } from '../../types';
import { useApp } from '../../context/AppContext';

export const AdminAnalyticsReportsPage: React.FC = () => {
  const { showToast } = useApp();
  const [granularity, setGranularity] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [periodSearch, setPeriodSearch] = useState('');
  const [sortAsc, setSortAsc] = useState(true);

  const [analytics, setAnalytics] = useState<GatewayAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [reportType, setReportType] = useState('verification_summary');
  const [reportPreview, setReportPreview] = useState<{
    empty: boolean;
    headers: string[];
    records: any[];
    message?: string;
  } | null>(null);
  const [exporting, setExporting] = useState(false);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await ApiService.getAdminAnalytics({
        granularity,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
      });
      setAnalytics(data);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [granularity, startDate, endDate]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const handleLoadReportPreview = async () => {
    setExporting(true);
    try {
      const res = await ApiService.exportAdminReportJson({
        report_type: reportType,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
      });
      setReportPreview(res);
    } catch (err: unknown) {
      showToast({ type: 'error', title: 'Report Error', message: (err as Error).message });
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadCsv = async () => {
    setExporting(true);
    try {
      const blob = await ApiService.downloadAdminReportCsv({
        report_type: reportType,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `securevverify_${reportType}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      showToast({ type: 'warning', title: 'Export Unavailable', message: (err as Error).message });
    } finally {
      setExporting(false);
    }
  };

  const trend = (analytics?.trend_series || [])
    .filter((p) => !periodSearch.trim() || p.period.toLowerCase().includes(periodSearch.trim().toLowerCase()))
    .sort((a, b) => (sortAsc ? a.period.localeCompare(b.period) : b.period.localeCompare(a.period)));

  const maxTotal = Math.max(1, ...trend.map((t) => t.total));
  const totals = analytics?.totals;
  const totalAttempts = totals?.total_attempts || 0;

  return (
    <div className="space-y-6 text-[#243044] pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#243044] flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-blue-600" />
            <span>Analytics & Reports</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">
            Real-time analytics and CSV/PDF reports generated strictly from persisted backend verification records.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAnalytics}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-white border border-[#E8DFC1] text-xs font-semibold text-[#243044] flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-4 grid grid-cols-1 md:grid-cols-5 gap-3 no-print">
        <select
          value={granularity}
          onChange={(e) => setGranularity(e.target.value as any)}
          className="bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl px-3 py-2 text-xs text-[#243044]"
          aria-label="Trend granularity"
        >
          <option value="daily">Daily Trend</option>
          <option value="weekly">Weekly Trend</option>
          <option value="monthly">Monthly Trend</option>
        </select>

        <input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className="bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl px-3 py-2 text-xs text-[#243044]"
          aria-label="Analytics start date"
        />
        <input
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          className="bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl px-3 py-2 text-xs text-[#243044]"
          aria-label="Analytics end date"
        />

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#526174] absolute left-3 top-2.5" />
          <input
            type="text"
            value={periodSearch}
            onChange={(e) => setPeriodSearch(e.target.value)}
            placeholder="Filter period..."
            className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl pl-8 pr-3 py-2 text-xs text-[#243044]"
          />
        </div>

        <button
          type="button"
          onClick={() => setSortAsc((s) => !s)}
          className="px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-200 text-xs font-semibold text-[#243044] cursor-pointer"
        >
          Sort: {sortAsc ? 'Oldest → Newest' : 'Newest → Oldest'}
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>
      )}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Verification Trend Chart */}
        <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#243044]">Verification Trend ({granularity})</h2>
            <span className="text-xs font-mono text-[#526174]">{totalAttempts} total</span>
          </div>

          {trend.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#526174]">
              No verification attempts recorded in the selected date range.
            </div>
          ) : (
            <div className="space-y-3">
              {trend.map((b) => (
                <div key={b.period} className="space-y-1">
                  <div className="flex justify-between text-[11px] font-mono">
                    <span className="text-[#243044] font-semibold">{b.period}</span>
                    <span className="text-[#526174]">
                      {b.total} total (Valid: {b.valid}, Invalid: {b.invalid_expired}, Revoked: {b.revoked})
                    </span>
                  </div>
                  <div className="w-full h-3 rounded-full bg-slate-800/80 overflow-hidden flex">
                    <div
                      className="bg-emerald-500 h-full"
                      style={{ width: `${(b.valid / maxTotal) * 100}%` }}
                      title={`Valid: ${b.valid}`}
                    />
                    <div
                      className="bg-rose-500 h-full"
                      style={{ width: `${(b.invalid_expired / maxTotal) * 100}%` }}
                      title={`Invalid: ${b.invalid_expired}`}
                    />
                    <div
                      className="bg-amber-500 h-full"
                      style={{ width: `${(b.revoked / maxTotal) * 100}%` }}
                      title={`Revoked: ${b.revoked}`}
                    />
                    <div
                      className="bg-blue-500/100 h-full"
                      style={{ width: `${(b.unregistered / maxTotal) * 100}%` }}
                      title={`Unregistered: ${b.unregistered}`}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* OCR vs Manual + Outcome Percentages */}
        <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-6 space-y-5">
          <h2 className="text-sm font-bold text-[#243044]">OCR vs Manual & Outcome Percentages</h2>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/30">
              <span className="text-blue-300 font-semibold block">OCR Verifications</span>
              <span className="text-2xl font-bold text-blue-900 mt-1 block">{analytics?.ocr_vs_manual.ocr ?? 0}</span>
            </div>
            <div className="p-4 rounded-xl bg-indigo-500/10 border border-indigo-500/20 border border-indigo-500/30">
              <span className="text-indigo-400 font-semibold block">Manual Verifications</span>
              <span className="text-2xl font-bold text-indigo-200 mt-1 block">{analytics?.ocr_vs_manual.manual ?? 0}</span>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            {Object.entries(analytics?.outcome_percentages || {}).map(([key, pct]) => (
              <div key={key} className="flex items-center justify-between py-1 border-b border-[#E8DFC1]">
                <span className="font-mono text-[11px] text-[#243044]">{key}</span>
                <span className="font-mono font-semibold text-[#243044]">{pct}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Reports Section */}
      <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
          <div>
            <h2 className="text-sm font-bold text-[#243044]">Operational Reports & Export</h2>
            <p className="text-xs text-[#526174]">Exports CSV or print-ready PDF strictly when genuine records exist.</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
              className="bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl px-3 py-2 text-xs text-[#243044]"
              aria-label="Report type"
            >
              <option value="verification_summary">Verification Summary</option>
              <option value="vehicle_status">Vehicle Status</option>
              <option value="activity">Daily/Weekly/Monthly Activity</option>
              <option value="ocr_vs_manual">OCR vs Manual Verification</option>
              <option value="invalid_revoked">Invalid and Revoked Records</option>
              <option value="unregistered">Unregistered Records</option>
            </select>

            <button
              type="button"
              onClick={handleLoadReportPreview}
              disabled={exporting}
              className="px-3.5 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-200 text-[#243044] text-xs font-semibold cursor-pointer"
            >
              Preview Report
            </button>

            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled={exporting}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              disabled={!reportPreview || reportPreview.empty}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500/100 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / PDF</span>
            </button>
          </div>
        </div>

        {reportPreview && (
          reportPreview.empty ? (
            <div className="p-6 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1] text-xs text-[#526174] text-center">
              {reportPreview.message || 'No genuine backend records exist for this report.'}
            </div>
          ) : (
            <div className="overflow-x-auto border border-[#E8DFC1] rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FFF9E5] border-b border-[#E8DFC1] text-[10px] uppercase font-semibold text-[#526174]">
                  <tr>
                    {reportPreview.headers.map((h) => (
                      <th key={h} className="py-2.5 px-3">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8DFC1]">
                  {reportPreview.records.map((rec, idx) => (
                    <tr key={idx}>
                      {reportPreview.headers.map((h) => (
                        <td key={h} className="py-2.5 px-3 font-mono text-[11px] text-[#243044]">
                          {String(rec[h] ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>
    </div>
  );
};
