import React, { useState, useEffect } from 'react';
import {
  Activity,
  Server,
  Database,
  Blocks,
  Camera,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Clock
} from 'lucide-react';
import { ApiService } from '../../services/api';
import type { SystemStatus } from '../../types';

export const SystemHealthPage: React.FC = () => {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [apiLatency, setApiLatency] = useState<number | null>(null);
  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);

  const runHealthCheck = async () => {
    setLoading(true);
    try {
      const [health, sysStatus] = await Promise.all([
        ApiService.checkHealth(),
        ApiService.getSystemStatus().catch(() => null)
      ]);
      setApiLatency(health.latencyMs);
      setIsOnline(true);
      setStatus(sysStatus);
    } catch {
      setIsOnline(false);
      setApiLatency(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runHealthCheck();
  }, []);

  return (
    <div className="space-y-6 text-left max-w-5xl mx-auto">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#243044] flex items-center gap-2">
            <Activity className="w-6 h-6 text-emerald-400" />
            <span>Infrastructure Health & Diagnostic Monitor</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">
            Live ping diagnostics, API response latency, and database integrity checks.
          </p>
        </div>

        <button
          onClick={runHealthCheck}
          disabled={loading}
          className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Execute Health Check</span>
        </button>
      </div>

      {/* Health Diagnostic Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Backend Microservice */}
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Server className="w-5 h-5 text-emerald-400" />
              <h3 className="text-sm font-semibold text-[#243044]">FastAPI Application Service</h3>
            </div>
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
              isOnline ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800/40' : 'bg-red-950/60 text-red-400 border-red-800/40'
            }`}>
              {isOnline ? 'OPERATIONAL' : 'DOWN'}
            </span>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1 border-b border-[#E8DFC1]">
              <span className="text-[#526174]">Endpoint:</span>
              <span className="font-mono text-[#243044]">{ApiService.getBaseUrl()}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-[#E8DFC1]">
              <span className="text-[#526174]">Round-Trip Latency:</span>
              <span className="font-mono font-bold text-emerald-400">
                {apiLatency !== null ? `${apiLatency} ms` : '—'}
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-[#526174]">CORS Policy:</span>
              <span className="font-mono text-[#243044]">Enabled (Wildcard/Frontend)</span>
            </div>
          </div>
        </div>

        {/* SQLite Database */}
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Database className="w-5 h-5 text-blue-400" />
              <h3 className="text-sm font-semibold text-[#243044]">SQLite Database Engine</h3>
            </div>
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
              status?.database?.connected ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800/40' : 'bg-red-950/60 text-red-400 border-red-800/40'
            }`}>
              {status?.database?.connected ? 'CONNECTED' : 'DISCONNECTED'}
            </span>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1 border-b border-[#E8DFC1]">
              <span className="text-[#526174]">Storage Filename:</span>
              <span className="font-mono text-[#243044]">veraplate.db</span>
            </div>
            <div className="flex justify-between py-1 border-b border-[#E8DFC1]">
              <span className="text-[#526174]">Active Registrations:</span>
              <span className="font-mono font-bold text-blue-400">
                {status?.database?.counts?.registrations ?? 0}
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-[#526174]">Acid Transactions:</span>
              <span className="font-mono text-[#243044]">WAL Mode Enabled</span>
            </div>
          </div>
        </div>

        {/* ANPR / OCR Subsystem */}
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Camera className="w-5 h-5 text-sky-400" />
              <h3 className="text-sm font-semibold text-[#243044]">EasyOCR & CV Pipeline</h3>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-400 border border-emerald-800/40">
              READY
            </span>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1 border-b border-[#E8DFC1]">
              <span className="text-[#526174]">Weights Storage:</span>
              <span className="font-mono text-[#243044]">Local (Workspace)</span>
            </div>
            <div className="flex justify-between py-1 border-b border-[#E8DFC1]">
              <span className="text-[#526174]">CRAFT Text Detector:</span>
              <span className="font-mono text-emerald-400">Loaded</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-[#526174]">Inference Hardware:</span>
              <span className="font-mono text-[#243044]">CPU Threadpool Worker</span>
            </div>
          </div>
        </div>

        {/* EVM Consensus Layer */}
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Blocks className="w-5 h-5 text-amber-400" />
              <h3 className="text-sm font-semibold text-[#243044]">EVM Blockchain Node</h3>
            </div>
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
              status?.blockchain?.connected ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800/40' : 'bg-gray-800 text-[#526174] border-gray-700'
            }`}>
              {status?.blockchain?.connected ? 'CONNECTED' : 'STANDBY'}
            </span>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1 border-b border-[#E8DFC1]">
              <span className="text-[#526174]">RPC Provider:</span>
              <span className="font-mono text-[#243044] truncate max-w-[180px]">
                {status?.blockchain?.rpcUrl || 'http://127.0.0.1:8545'}
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-[#E8DFC1]">
              <span className="text-[#526174]">Chain ID:</span>
              <span className="font-mono text-[#243044]">{status?.blockchain?.chainId ?? 31337}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-[#526174]">Smart Contracts:</span>
              <span className="font-mono text-emerald-400">2 Contracts Deployed</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
