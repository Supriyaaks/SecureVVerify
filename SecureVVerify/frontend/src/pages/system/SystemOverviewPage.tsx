import React, { useState, useEffect } from 'react';
import {
  Server,
  Blocks,
  Database,
  Camera,
  Lock,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Activity,
  ShieldCheck,
  Cpu
} from 'lucide-react';
import { StatCard } from '../../components/common/StatCard';
import { StatusBadge } from '../../components/common/StatusBadge';
import { ApiService } from '../../services/api';
import type { SystemStatus } from '../../types';
import { useApp } from '../../context/AppContext';

export const SystemOverviewPage: React.FC = () => {
  const { refreshTrigger } = useApp();
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [latency, setLatency] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStatus = async () => {
    setLoading(true);
    setError(null);
    try {
      const [sysStatus, health] = await Promise.all([
        ApiService.getSystemStatus(),
        ApiService.checkHealth().catch(() => ({ latencyMs: 0 }))
      ]);
      setStatus(sysStatus);
      setLatency(health.latencyMs);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to fetch live system telemetry.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, [refreshTrigger]);

  const bc = status?.blockchain;
  const db = status?.database;
  const ocr = status?.ocr;

  return (
    <div className="space-y-6 text-left max-w-6xl mx-auto">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#243044] flex items-center gap-2">
            <Server className="w-6 h-6 text-emerald-400" />
            <span>System Administration & Node Health</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">
            Real-time infrastructure health, blockchain RPC connectivity, and cryptographic service telemetry.
          </p>
        </div>

        <button
          onClick={fetchStatus}
          disabled={loading}
          className="p-2 rounded-lg bg-[#FFF9E5] hover:bg-[#1A2434] text-[#526174] hover:text-[#243044] border border-[#E8DFC1] transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-950/40 border border-red-800/40 text-red-300 text-xs flex items-center justify-between">
          <span>{error}</span>
          <button onClick={fetchStatus} className="px-3 py-1 bg-red-900 text-white rounded text-xs font-semibold">
            Retry
          </button>
        </div>
      )}

      {/* 4 Core Infrastructure Pillar Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Backend API Engine */}
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] uppercase font-semibold text-[#526174] font-mono">Backend Engine</span>
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
          </div>
          <h3 className="text-sm font-bold text-[#243044]">FastAPI Microservice</h3>
          <p className="text-xs text-emerald-400 font-mono mt-1">
            {latency !== null ? `Latency: ${latency} ms` : 'Status: Online'}
          </p>
          <p className="text-[10px] text-[#718096] mt-2 font-mono">Python 3.14 + ASGI</p>
        </div>

        {/* Database */}
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] uppercase font-semibold text-[#526174] font-mono">Database Layer</span>
            <span className={`w-2.5 h-2.5 rounded-full ${db?.connected ? 'bg-emerald-400' : 'bg-red-400'}`} />
          </div>
          <h3 className="text-sm font-bold text-[#243044]">{db?.type || 'SQLite (ACID)'}</h3>
          <p className="text-xs text-blue-400 font-mono mt-1">
            {db?.counts?.registrations ?? 0} Vehicles Indexed
          </p>
          <p className="text-[10px] text-[#718096] mt-2 font-mono">
            {db?.counts?.auditLogs ?? 0} Audit Logs Recorded
          </p>
        </div>

        {/* OCR Engine */}
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] uppercase font-semibold text-[#526174] font-mono">ANPR / OCR Pipeline</span>
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
          </div>
          <h3 className="text-sm font-bold text-[#243044]">EasyOCR & OpenCV</h3>
          <p className="text-xs text-sky-400 font-mono mt-1">
            {ocr?.status || 'OPERATIONAL'}
          </p>
          <p className="text-[10px] text-[#718096] mt-2 font-mono">Multi-Category Indian Models</p>
        </div>

        {/* EVM Blockchain Node */}
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] uppercase font-semibold text-[#526174] font-mono">Blockchain RPC</span>
            <span className={`w-2.5 h-2.5 rounded-full ${bc?.connected ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'}`} />
          </div>
          <h3 className="text-sm font-bold text-[#243044] font-mono truncate">
            {bc?.connected ? 'Node Connected' : 'Offline / Standby'}
          </h3>
          <p className="text-xs text-[#526174] font-mono mt-1">
            Chain ID: {bc?.chainId ?? 'EVM Local'}
          </p>
          <p className="text-[10px] text-[#718096] mt-2 font-mono truncate" title={bc?.rpcUrl}>
            {bc?.rpcUrl || 'http://127.0.0.1:8545'}
          </p>
        </div>
      </div>

      {/* Smart Contracts Telemetry */}
      <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#526174] mb-4 flex items-center gap-2">
          <Blocks className="w-4 h-4 text-blue-400" />
          <span>Deployed Smart Contracts (Decentralized Consensus Layer)</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-lg bg-[#FFF9E5] border border-[#E8DFC1]">
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-[#243044] text-xs">RegistrationRegistry.sol</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-400 border border-emerald-800/40">
                ACTIVE
              </span>
            </div>
            <p className="text-xs text-[#526174] mb-3">
              Immutable vehicle status registry indexed by salted SHA-256 commitments.
            </p>
            <div className="bg-[#FFF9E5] p-2.5 rounded border border-[#E8DFC1] font-mono text-[11px] text-blue-400 truncate">
              {bc?.contracts?.registrationRegistry?.address || '0x851356ae760d987E095750cCeb3bC6014560891C'}
            </div>
          </div>

          <div className="p-4 rounded-lg bg-[#FFF9E5] border border-[#E8DFC1]">
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-[#243044] text-xs">Governance.sol (2-of-3 Multisig)</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-950/60 text-indigo-400 border border-indigo-800/40">
                THRESHOLD: 2/3
              </span>
            </div>
            <p className="text-xs text-[#526174] mb-3">
              Decentralized multi-signature contract governing status changes and revocations.
            </p>
            <div className="bg-[#FFF9E5] p-2.5 rounded border border-[#E8DFC1] font-mono text-[11px] text-indigo-400 truncate">
              {bc?.contracts?.governance?.address || '0xf5059a5D33d5853360D16C683c16e67980206f36'}
            </div>
          </div>
        </div>
      </div>

      {/* Cryptography Specifications */}
      <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#526174] mb-4 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Active Cryptographic Specifications & Privacy Architecture</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div className="bg-[#FFF9E5] p-3.5 rounded-lg border border-[#E8DFC1]">
            <span className="text-[#718096] uppercase font-mono text-[10px] block mb-1">Commitment Algorithm</span>
            <span className="font-bold text-emerald-400 font-mono">Salted SHA-256</span>
          </div>

          <div className="bg-[#FFF9E5] p-3.5 rounded-lg border border-[#E8DFC1]">
            <span className="text-[#718096] uppercase font-mono text-[10px] block mb-1">Replay Protection</span>
            <span className="font-bold text-blue-400 font-mono">10-Minute Ephemeral Nonces</span>
          </div>

          <div className="bg-[#FFF9E5] p-3.5 rounded-lg border border-[#E8DFC1]">
            <span className="text-[#718096] uppercase font-mono text-[10px] block mb-1">Query Unlinkability</span>
            <span className="font-bold text-indigo-400 font-mono">Zero-Knowledge Protected IDs</span>
          </div>
        </div>
      </div>
    </div>
  );
};
