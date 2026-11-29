import React, { useState, useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  ShieldCheck,
  Search,
  History,
  CheckCircle2,
  AlertTriangle,
  Car,
  Camera,
  ArrowRight,
  RefreshCw,
  Blocks,
  Lock,
  Sparkles
} from 'lucide-react';
import { StatCard } from '../../components/common/StatCard';
import { StatusBadge } from '../../components/common/StatusBadge';
import { VerificationResultCard } from '../../components/verification/VerificationResultCard';
import { ApiService } from '../../services/api';
import type { VerificationResult } from '../../types';
import { useApp } from '../../context/AppContext';

export const VerifierOverviewPage: React.FC = () => {
  const { refreshTrigger } = useApp();
  const [history, setHistory] = useState<VerificationResult[]>([]);
  const [quickPlate, setQuickPlate] = useState('');
  const [loading, setLoading] = useState(false);
  const [activeResult, setActiveResult] = useState<VerificationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Load local verification records dynamically
    const items = ApiService.getVerificationHistory();
    setHistory(items);
  }, [refreshTrigger]);

  const handleQuickVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPlate.trim()) return;

    setLoading(true);
    setError(null);
    setActiveResult(null);

    try {
      const res = await ApiService.verifyVehicle(quickPlate.trim().toUpperCase(), 'manual');
      setActiveResult(res);
      setHistory(ApiService.getVerificationHistory());
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to verify vehicle.');
    } finally {
      setLoading(false);
    }
  };

  // Compute dynamic stats from actual verifications performed
  const totalVerifications = history.length;
  const validCount = history.filter(h => ['ACTIVE', 'VALID', 'CONFIRMED'].includes((h.status || '').toUpperCase())).length;
  const invalidCount = history.filter(h => ['REVOKED', 'INVALID', 'INVALID_FORMAT'].includes((h.status || '').toUpperCase())).length;
  const unmatchedCount = history.filter(h => ['UNREGISTERED', 'UNKNOWN', 'INCONCLUSIVE', 'VERIFIED_NOT_FOUND'].includes((h.status || '').toUpperCase())).length;
  const successRate = totalVerifications > 0 ? Math.round((validCount / totalVerifications) * 100) : 0;

  return (
    <div className="space-y-6 text-left pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FFF9E5] border border-[#E8DFC1] text-[#B18A24] text-[11px] font-semibold mb-2">
            <Sparkles className="w-3 h-3" />
            <span>Operational Console</span>
          </div>
          <h1 className="text-2xl font-bold text-[var(--text-main)] flex items-center gap-2.5">
            <ShieldCheck className="w-7 h-7 text-[#B18A24]" />
            <span>Traffic Verifier Dashboard</span>
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-1 font-mono">
            Cryptographic Vehicle Number Verification & Authenticity Validation
          </p>
        </div>

        <div className="flex items-center gap-2">
          <NavLink
            to="/verifier/ocr"
            className="px-4 py-2.5 rounded-xl gradient-btn-primary text-[#101D2B] text-xs font-semibold flex items-center gap-2 shadow-sm hover:opacity-95 transition-opacity"
          >
            <Camera className="w-4 h-4" />
            <span>Launch ANPR Scanner</span>
          </NavLink>
        </div>
      </div>

      {/* Dynamic Statistics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Verifications"
          value={totalVerifications}
          icon={Search}
          sublabel="Stored session queries"
          color="blue"
        />
        <StatCard
          label="Valid / Active"
          value={validCount}
          icon={CheckCircle2}
          sublabel="Matched active records"
          color="emerald"
        />
        <StatCard
          label="Revoked / Invalid"
          value={invalidCount}
          icon={AlertTriangle}
          sublabel="Enforcement flags detected"
          color="red"
        />
        <StatCard
          label="Verification Rate"
          value={`${successRate}%`}
          icon={ShieldCheck}
          sublabel={`${unmatchedCount} unmatched records`}
          color="blue"
        />
      </div>

      {/* Quick Manual Verification Bar */}
      <div className="card-elegant p-6 relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-blue-600 via-indigo-500 to-blue-400 opacity-60" />
        <h2 className="text-sm font-semibold text-[var(--text-main)] mb-1">Instant Plate Verification</h2>
        <p className="text-xs text-[var(--text-muted)] mb-4">
          Query the live vehicle database & cryptographic ledger using a normalized Indian registration number.
        </p>

        <form onSubmit={handleQuickVerify} className="flex flex-col sm:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <Car className="w-4 h-4 text-[#B18A24] absolute left-3.5 top-3.5" />
            <input
              type="text"
              value={quickPlate}
              onChange={e => setQuickPlate(e.target.value.toUpperCase())}
              placeholder="e.g. KA01AB9999, DL01HH18, or PB22XS9653"
              className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl pl-10 pr-4 py-2.5 text-xs font-mono text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-blue-500 uppercase transition-colors"
              required
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full sm:w-auto px-6 py-2.5 rounded-xl gradient-btn-primary hover:opacity-95 disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider transition-opacity flex items-center justify-center gap-2 shrink-0 shadow-sm cursor-pointer"
          >
            {loading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Verifying...</span>
              </>
            ) : (
              <>
                <span>Verify Status</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        {error && (
          <div className="mt-4 p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Active Verification Result Card */}
      {activeResult && (
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-main)] mb-3">Verification Result</h2>
          <VerificationResultCard
            result={activeResult}
            onVerifyAnother={() => { setActiveResult(null); setQuickPlate(''); }}
          />
        </div>
      )}

      {/* Recent Verifications Section */}
      <div className="card-elegant p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-[var(--text-main)] flex items-center gap-2">
            <History className="w-4 h-4 text-[#B18A24]" />
            <span>Recent Verification Log</span>
          </h3>
          <NavLink
            to="/verifier/history"
            className="text-xs text-[#B18A24] hover:text-[#B18A24] flex items-center gap-1 font-medium transition-colors"
          >
            <span>View Full History</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </NavLink>
        </div>

        {history.length === 0 ? (
          <div className="p-8 text-center text-[var(--text-muted)] text-xs bg-[var(--bg-app)] rounded-xl border border-[var(--border-subtle)]">
            No verification records logged in this session yet. Run an ANPR image scan or manual verification above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[10px] uppercase font-semibold text-[var(--text-muted)] font-mono">
                  <th className="pb-3 px-3">Vehicle Plate</th>
                  <th className="pb-3 px-3">Status</th>
                  <th className="pb-3 px-3">Method</th>
                  <th className="pb-3 px-3">Blockchain Status</th>
                  <th className="pb-3 px-3">Timestamp</th>
                  <th className="pb-3 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {history.slice(0, 5).map((item, idx) => (
                  <tr key={idx} className="hover:bg-[var(--bg-app)] transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-[var(--text-main)]">
                      {item.maskedPlate || '••••••••'}
                    </td>
                    <td className="py-3 px-3">
                      <StatusBadge status={item.status} size="sm" />
                    </td>
                    <td className="py-3 px-3 font-mono text-[var(--text-muted)] uppercase text-[10px]">
                      {item.inputMode === 'ocr' ? 'ANPR Scan' : 'Manual'}
                    </td>
                    <td className="py-3 px-3 text-[var(--text-muted)] font-mono text-[10px]">
                      {item.blockchainStatus || 'OFF_CHAIN'}
                    </td>
                    <td className="py-3 px-3 text-[var(--text-muted)] font-mono text-[10px]">
                      {new Date(item.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        onClick={() => setActiveResult(item)}
                        className="text-[#B18A24] hover:text-[#B18A24] font-semibold text-[11px] cursor-pointer transition-colors"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Security Architecture Callout */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="card-elegant p-5 flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1] text-[#B18A24] shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-[var(--text-main)] uppercase tracking-wider">Salted Commitment Privacy</h4>
            <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
              Every query hashes plate identifiers with a cryptographic salt. Verifiers cannot extract registered owner personal names, contact records, or residential addresses.
            </p>
          </div>
        </div>

        <div className="card-elegant p-5 flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1] text-[#B18A24] shrink-0">
            <Blocks className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-[var(--text-main)] uppercase tracking-wider">Immutable EVM Ledger</h4>
            <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
              Validated vehicle statuses are queried against smart contract commitments on-chain. Unauthorized tampering or retroactive status changes without 2-of-3 consensus are mathematically rejected.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
