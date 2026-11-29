import React, { useState } from 'react';
import {
  Car,
  Search,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  ShieldCheck,
  Sparkles
} from 'lucide-react';
import { ApiService } from '../../services/api';
import type { VerificationResult } from '../../types';
import { VerificationResultCard } from '../../components/verification/VerificationResultCard';
import { APP_CONFIG } from '../../config/appConfig';

export const ManualVerificationPage: React.FC = () => {
  const [plateNumber, setPlateNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Normalize input
  const normalizedInput = plateNumber.replace(/[^A-Z0-9]/gi, '').toUpperCase();

  // Check matching category rule
  const matchedRule = APP_CONFIG.plateCategoryRules.find(rule => rule.regex.test(normalizedInput));

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!normalizedInput) return;

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await ApiService.verifyVehicle(normalizedInput, 'manual');
      setResult(res);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to verify vehicle registration.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 text-left max-w-4xl mx-auto pb-10">
      <div className="no-print space-y-6">
        {/* Title */}
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FFF9E5] border border-[#E8DFC1] text-[#B18A24] text-[11px] font-semibold mb-2">
            <Sparkles className="w-3 h-3" />
            <span>Manual Registry Query</span>
          </div>
          <h1 className="text-2xl font-bold text-[var(--text-main)] flex items-center gap-2.5">
            <Car className="w-7 h-7 text-[#B18A24]" />
            <span>Manual Vehicle Registration Verification</span>
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Perform a direct authoritative cryptographic commitment query using any standardized Indian vehicle registration number.
          </p>
        </div>

        {/* Input Card */}
        <div className="card-elegant p-6 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-blue-600 via-indigo-500 to-blue-400 opacity-60" />
          <form onSubmit={handleVerify} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1.5">
                Vehicle Registration Number
              </label>
              <div className="relative">
                <Car className="w-4 h-4 text-[#B18A24] absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  value={plateNumber}
                  onChange={e => setPlateNumber(e.target.value.toUpperCase())}
                  placeholder="e.g. KA03AB1234, DL01HH18, or 22BH1234AA"
                  className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl pl-10 pr-4 py-3 text-base font-mono font-bold text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-blue-500 tracking-wider uppercase transition-colors"
                  required
                />
              </div>
            </div>

            {/* Real-time Syntax Category Detection Banner */}
            <div className="p-3 bg-[var(--bg-app)] rounded-xl border border-[var(--border-subtle)] flex items-center justify-between text-xs">
              <span className="text-[var(--text-muted)] font-medium">Syntax Format Detected:</span>
              {matchedRule ? (
                <span className="font-mono text-[#B18A24] font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#B18A24]" />
                  {matchedRule.name} ({matchedRule.key})
                </span>
              ) : normalizedInput.length > 0 ? (
                <span className="font-mono text-[#B18A24] font-medium flex items-center gap-1.5">
                  <HelpCircle className="w-3.5 h-3.5 text-[#B18A24]" />
                  Validating Indian syntax structure...
                </span>
              ) : (
                <span className="text-[var(--text-muted)] font-mono">Awaiting character input</span>
              )}
            </div>

            <button
              type="submit"
              disabled={!normalizedInput || loading}
              className="w-full py-3 px-4 gradient-btn-primary hover:opacity-95 disabled:opacity-40 text-white text-xs font-bold uppercase tracking-wider rounded-xl transition-all flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Querying Authoritative Database & Cryptographic Ledger...</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>Execute Cryptographic Verification</span>
                </>
              )}
            </button>
          </form>

          {error && (
            <div className="mt-4 p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 dark:text-rose-400 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>
      </div>

      {/* Result Card */}
      {result && (
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-main)] mb-3 no-print">Verification Result</h2>
          <VerificationResultCard
            result={result}
            onVerifyAnother={() => { setResult(null); setPlateNumber(''); }}
          />
        </div>
      )}

      {/* Multi-Format Reference Table */}
      <div className="card-elegant p-6 no-print">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-3 flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-[#B18A24]" />
          <span>Supported Indian Registration Syntax Specifications</span>
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[10px] uppercase font-semibold text-[var(--text-muted)] font-mono">
                <th className="pb-2.5 px-3">Category</th>
                <th className="pb-2.5 px-3">Syntax Hint</th>
                <th className="pb-2.5 px-3 font-mono">Example</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {APP_CONFIG.plateCategoryRules.map(rule => (
                <tr key={rule.key} className="hover:bg-[var(--bg-app)] transition-colors">
                  <td className="py-2.5 px-3 font-medium text-[var(--text-main)]">{rule.name}</td>
                  <td className="py-2.5 px-3 text-[var(--text-muted)]">{rule.hint}</td>
                  <td className="py-2.5 px-3 font-mono text-[#B18A24] font-semibold">{rule.example}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
