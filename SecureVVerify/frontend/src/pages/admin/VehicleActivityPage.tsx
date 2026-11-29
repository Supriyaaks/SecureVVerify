import React, { useState, useEffect } from 'react';
import {
  ScrollText,
  Search,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Car
} from 'lucide-react';
import { ApiService } from '../../services/api';
import type { AuditEvent } from '../../types';
import { StatusBadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/common/EmptyState';

export const VehicleActivityPage: React.FC = () => {
  const [logs, setLogs] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const fetchLogs = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await ApiService.getAuditLogs(0, 100);
      setLogs(data);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to fetch activity logs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  const filtered = logs.filter(l => {
    const term = search.toLowerCase();
    return !search ||
      l.eventType.toLowerCase().includes(term) ||
      (l.details && l.details.toLowerCase().includes(term)) ||
      (l.actorId && l.actorId.toLowerCase().includes(term)) ||
      (l.requestReference && l.requestReference.toLowerCase().includes(term));
  });

  return (
    <div className="space-y-6 text-left max-w-6xl mx-auto">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#243044] flex items-center gap-2">
            <ScrollText className="w-6 h-6 text-emerald-400" />
            <span>Vehicle Activity & Lifecycle Audit Trail</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">
            Immutable application-level audit logging of registrations, on-chain reconciliations, and status changes.
          </p>
        </div>

        <button
          onClick={fetchLogs}
          disabled={loading}
          className="p-2 rounded-lg bg-[#FFF9E5] hover:bg-[#1A2434] text-[#526174] hover:text-[#243044] border border-[#E8DFC1] transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-950/40 border border-red-800/40 text-red-300 text-xs flex items-center justify-between">
          <span>{error}</span>
          <button onClick={fetchLogs} className="px-3 py-1 bg-red-900 text-white rounded text-xs font-semibold">
            Retry
          </button>
        </div>
      )}

      {/* Search Bar */}
      <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-4">
        <div className="relative">
          <Search className="w-4 h-4 text-[#718096] absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by event type, officer ID, reference number, or action detail..."
            className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg pl-9 pr-3 py-2 text-xs text-[#243044] placeholder-gray-500 focus:outline-none focus:border-emerald-500 font-mono"
          />
        </div>
      </div>

      {/* Logs Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="No activity events found"
          description={logs.length === 0 ? 'No activity events recorded in audit log.' : 'No events match your search query.'}
        />
      ) : (
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E8DFC1] text-[10px] uppercase font-semibold text-[#526174] font-mono bg-[#101622]">
                  <th className="py-3 px-4">Event Type</th>
                  <th className="py-3 px-4">Actor / Officer</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Event Details</th>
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
