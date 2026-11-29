import React, { useState, useEffect } from 'react';
import {
  Blocks,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Car
} from 'lucide-react';
import { ApiService } from '../../services/api';
import type { SystemStatus, RegistrationRecord } from '../../types';

export const BlockchainMonitoringPage: React.FC = () => {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [anchoredVehicles, setAnchoredVehicles] = useState<RegistrationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedTx, setCopiedTx] = useState<string | null>(null);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [sysStatus, regs] = await Promise.all([
        ApiService.getSystemStatus().catch(() => null),
        ApiService.getRegistrations(0, 100).catch(() => [])
      ]);
      setStatus(sysStatus);
      setAnchoredVehicles(regs.filter(r => r.onChainRegistered && r.txHash));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCopy = (tx: string) => {
    navigator.clipboard.writeText(tx);
    setCopiedTx(tx);
    setTimeout(() => setCopiedTx(null), 2000);
  };

  const bc = status?.blockchain;

  return (
    <div className="space-y-6 text-left max-w-6xl mx-auto">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#243044] flex items-center gap-2">
            <Blocks className="w-6 h-6 text-blue-400" />
            <span>Decentralized Blockchain & Node Telemetry</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">
            Real-time inspection of EVM consensus nodes, smart contract addresses, and on-chain anchored commitments.
          </p>
        </div>

        <button
          onClick={fetchData}
          disabled={loading}
          className="p-2 rounded-lg bg-[#FFF9E5] hover:bg-[#1A2434] text-[#526174] hover:text-[#243044] border border-[#E8DFC1] transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Node Status Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-5">
          <span className="text-[10px] uppercase font-semibold text-[#526174] block mb-1">
            RPC Node Health
          </span>
          <div className="flex items-center gap-2">
            <span className={`w-2.5 h-2.5 rounded-full ${bc?.connected ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'}`} />
            <h3 className="text-base font-bold font-mono text-[#243044]">
              {bc?.connected ? 'ONLINE' : 'STANDBY'}
            </h3>
          </div>
          <p className="text-xs text-[#526174] mt-2 font-mono truncate" title={bc?.rpcUrl}>
            {bc?.rpcUrl || 'http://127.0.0.1:8545'}
          </p>
        </div>

        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-5">
          <span className="text-[10px] uppercase font-semibold text-[#526174] block mb-1">
            Chain ID & Consensus
          </span>
          <h3 className="text-base font-bold font-mono text-blue-400">
            {bc?.chainId ?? 31337} (Hardhat / EVM)
          </h3>
          <p className="text-xs text-[#526174] mt-2">
            Consensus: Proof of Authority / Local EVM
          </p>
        </div>

        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-5">
          <span className="text-[10px] uppercase font-semibold text-[#526174] block mb-1">
            Latest Block Height
          </span>
          <h3 className="text-base font-bold font-mono text-emerald-400">
            {bc?.latestBlock !== undefined && bc?.latestBlock !== null ? `#${bc.latestBlock}` : 'Synced'}
          </h3>
          <p className="text-xs text-[#526174] mt-2">
            Transaction Finality: Instant / Deterministic
          </p>
        </div>
      </div>

      {/* On-Chain Anchored Registrations */}
      <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-semibold text-[#243044]">On-Chain Anchored Vehicle Transactions</h3>
            <p className="text-xs text-[#526174] mt-0.5">Real verified transaction hashes confirmed on the smart contract</p>
          </div>
          <span className="text-xs font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-800/40 px-2.5 py-1 rounded">
            {anchoredVehicles.length} Anchored Records
          </span>
        </div>

        {anchoredVehicles.length === 0 ? (
          <div className="p-8 text-center text-[#718096] text-xs bg-[#FFF9E5] rounded-lg border border-[#E8DFC1]">
            No vehicles currently have on-chain transaction receipts recorded.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead>
                <tr className="border-b border-[#E8DFC1] text-[10px] uppercase text-[#526174] bg-[#101622]">
                  <th className="py-3 px-4">Registration</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Ledger Status</th>
                  <th className="py-3 px-4">Transaction Hash</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F293D]">
                {anchoredVehicles.map(v => (
                  <tr key={v.id || v.registrationNumber} className="hover:bg-[#101622] transition-colors">
                    <td className="py-3.5 px-4 font-bold text-[#243044]">
                      {v.registrationNumber}
                    </td>
                    <td className="py-3.5 px-4 text-emerald-400">
                      {v.status}
                    </td>
                    <td className="py-3.5 px-4 text-blue-400 text-[11px]">
                      {v.blockchainStatus}
                    </td>
                    <td className="py-3.5 px-4 text-[#243044] truncate max-w-xs" title={v.txHash}>
                      {v.txHash}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() => handleCopy(v.txHash || '')}
                        className="px-2.5 py-1 rounded bg-[#FFF9E5] hover:bg-[#1A2434] text-emerald-400 border border-[#E8DFC1] text-[11px] inline-flex items-center gap-1"
                      >
                        {copiedTx === v.txHash ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedTx === v.txHash ? 'Copied' : 'Copy'}</span>
                      </button>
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
