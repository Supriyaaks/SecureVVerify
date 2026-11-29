import React, { useState, useEffect } from 'react';
import {
  ScrollText,
  Search,
  RefreshCw,
  Printer,
  Filter,
  CheckCircle2,
  Clock,
  ShieldCheck
} from 'lucide-react';
import { ApiService } from '../../services/api';
import type { AuditEvent } from '../../types';
import { EmptyState } from '../../components/common/EmptyState';

export const SystemAuditPage: React.FC = () => {
  const [logs, setLogs] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [eventFilter, setEventFilter] = useState('ALL');
  const [error, setError] = useState<string | null>(null);

  const fetchLogs = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await ApiService.getAuditLogs(0, 200);
      setLogs(data);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to fetch system audit records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  const eventTypes = Array.from(new Set(logs.map(l => l.eventType)));

  const filtered = logs.filter(l => {
    const term = search.toLowerCase();
    const matchesSearch = !search ||
      l.eventType.toLowerCase().includes(term) ||
      (l.details && l.details.toLowerCase().includes(term)) ||
      (l.actorId && l.actorId.toLowerCase().includes(term)) ||
      (l.requestReference && l.requestReference.toLowerCase().includes(term));

    const matchesEvent = eventFilter === 'ALL' || l.eventType === eventFilter;

    return matchesSearch && matchesEvent;
  });

  return (
    <div className="space-y-6 text-left max-w-7xl mx-auto">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#243044] flex items-center gap-2">
            <ScrollText className="w-6 h-6 text-emerald-400" />
            <span>Comprehensive System Audit Trail</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">
            Privacy-preserving audit logging without plaintext vehicle numbers, confidential secrets, or private keys.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => window.print()}
            className="px-3 py-1.5 rounded-lg bg-[#FFF9E5] hover:bg-[#1A2434] text-[#243044] text-xs font-semibold border border-[#E8DFC1] flex items-center gap-1.5 transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Trail</span>
          </button>
          <button
            onClick={fetchLogs}
            disabled={loading}
            className="p-2 rounded-lg bg-[#FFF9E5] hover:bg-[#1A2434] text-[#526174] hover:text-[#243044] border border-[#E8DFC1] transition-colors"
            title="Refresh logs"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-950/40 border border-red-800/40 text-red-300 text-xs">
          {error}
        </div>
      )}

      {/* Search & Filter */}
      <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-4 flex flex-col md:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-[#718096] absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by event type, actor ID, reference, or details..."
            className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg pl-9 pr-3 py-2 text-xs text-[#243044] placeholder-gray-500 focus:outline-none focus:border-emerald-500 font-mono"
          />
        </div>

        <div className="w-full md:w-auto">
          <select
            value={eventFilter}
            onChange={e => setEventFilter(e.target.value)}
            className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] font-mono focus:outline-none focus:border-emerald-500"
          >
            <option value="ALL">All Event Types ({logs.length})</option>
            {eventTypes.map(t => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Logs Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="No audit events found"
          description={logs.length === 0 ? 'No events recorded in the system audit log.' : 'No events match your search query.'}
        />
      ) : (
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E8DFC1] text-[10px] uppercase font-semibold text-[#526174] font-mono bg-[#101622]">
                  <th className="py-3 px-4">Event Classification</th>
                  <th className="py-3 px-4">Actor ID</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Action Summary</th>
                  <th className="py-3 px-4">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F293D]">
                {filtered.map(l => (
                  <tr key={l.id} className="hover:bg-[#101622] transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-emerald-400 text-[11px]">
                      {l.eventType}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[#243044]">
                      {l.actorId || 'SYSTEM'}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[10px] text-[#526174]">
                      {l.actorRole}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-blue-400">
                      {l.requestReference || '—'}
                    </td>
                    <td className="py-3.5 px-4 text-[#243044] max-w-sm truncate" title={l.details}>
                      {l.details || '—'}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[10px] text-[#526174]">
                      {new Date(l.timestamp).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
