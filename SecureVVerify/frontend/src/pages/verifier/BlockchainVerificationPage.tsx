import React, { useState, useEffect } from 'react';
import {
  Blocks,
  CheckCircle2,
  AlertCircle,
  Search,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  Server
} from 'lucide-react';
import { ApiService } from '../../services/api';
import type { SystemStatus, VerificationResult } from '../../types';
import { VerificationResultCard } from '../../components/verification/VerificationResultCard';

export const BlockchainVerificationPage: React.FC = () => {
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [plateQuery, setPlateQuery] = useState('');
  const [queryLoading, setQueryLoading] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerificationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchStatus = async () => {
    setLoading(true);
    try {
      const data = await ApiService.getSystemStatus();
      setSystemStatus(data);
    } catch {
      // Handled in UI
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const handleQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plateQuery.trim()) return;

    setQueryLoading(true);
    setError(null);
    setVerifyResult(null);

    try {
      const res = await ApiService.verifyVehicle(plateQuery.trim().toUpperCase(), 'manual');
      setVerifyResult(res);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to query blockchain record.');
    } finally {
      setQueryLoading(false);
    }
  };

  const blockchain = systemStatus?.blockchain;

  return (
    <div className="space-y-6 text-left max-w-5xl mx-auto">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#243044] flex items-center gap-2">
            <Blocks className="w-6 h-6 text-blue-400" />
            <span>Blockchain Proof & Smart Contract State</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">
            Real-time verification against decentralized EVM consensus smart contracts.
          </p>
        </div>

        <button
          onClick={fetchStatus}
          className="px-3 py-1.5 rounded-lg bg-[#FFF9E5] hover:bg-[#1A2434] text-[#243044] text-xs font-semibold border border-[#E8DFC1] flex items-center gap-1.5 transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Node State</span>
        </button>
      </div>

      {/* Network & Smart Contract Status Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-5">
          <span className="text-[10px] uppercase font-semibold text-[#526174] block mb-1">
            Blockchain Network Status
          </span>
          <div className="flex items-center gap-2">
            <span className={`w-2.5 h-2.5 rounded-full ${blockchain?.connected ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'}`} />
            <h3 className="text-base font-bold font-mono text-[#243044]">
              {blockchain?.connected ? 'NODE CONNECTED' : 'NODE OFFLINE'}
            </h3>
          </div>
          <p className="text-xs text-[#526174] mt-2 font-mono">
            Network: {blockchain?.networkName || 'EVM Localhost'} (Chain ID: {blockchain?.chainId ?? 'N/A'})
          </p>
        </div>

        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-5">
          <span className="text-[10px] uppercase font-semibold text-[#526174] block mb-1">
            Registry Contract Address
          </span>
          <h3 className="text-xs font-bold font-mono text-blue-400 truncate mt-1" title={blockchain?.contracts?.registrationRegistry?.address}>
            {blockchain?.contracts?.registrationRegistry?.address || '0x851356ae...891C'}
          </h3>
          <p className="text-xs text-[#526174] mt-2">
            Status: {blockchain?.contracts?.registrationRegistry?.deployed ? 'Deployed & Active' : 'Offline'}
          </p>
        </div>

        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-5">
          <span className="text-[10px] uppercase font-semibold text-[#526174] block mb-1">
            Governance Contract (2-of-3 Multisig)
          </span>
          <h3 className="text-xs font-bold font-mono text-blue-400 truncate mt-1" title={blockchain?.contracts?.governance?.address}>
            {blockchain?.contracts?.governance?.address || '0xf5059a5D...6f36'}
          </h3>
          <p className="text-xs text-[#526174] mt-2">
            Consensus: 2-of-3 Threshold Active
          </p>
        </div>
      </div>

      {/* Direct On-Chain Query Bar */}
      <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
        <h3 className="text-sm font-semibold text-[#243044] mb-1">Query On-Chain Vehicle Status</h3>
        <p className="text-xs text-[#526174] mb-4">
          Directly inspect whether a vehicle's commitment is confirmed on the immutable ledger.
        </p>

        <form onSubmit={handleQuery} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={plateQuery}
            onChange={e => setPlateQuery(e.target.value.toUpperCase())}
            placeholder="Enter plate number (e.g. KA03AB1234, KA01MJ2026)"
            className="flex-1 bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-4 py-2.5 text-xs font-mono text-[#243044] uppercase focus:outline-none focus:border-emerald-500"
            required
          />
          <button
            type="submit"
            disabled={queryLoading}
            className="px-6 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors shadow-xs"
          >
            {queryLoading ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Checking Ledger...</span>
              </>
            ) : (
              <>
                <Search className="w-3.5 h-3.5" />
                <span>Query Ledger</span>
              </>
            )}
          </button>
        </form>

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-red-950/40 border border-red-800/40 text-red-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Query Result */}
      {verifyResult && (
        <div>
          <h3 className="text-sm font-semibold text-[#243044] mb-3">On-Chain Verification State</h3>
          <VerificationResultCard
            result={verifyResult}
            onVerifyAnother={() => { setVerifyResult(null); setPlateQuery(''); }}
          />
        </div>
      )}
    </div>
  );
};
