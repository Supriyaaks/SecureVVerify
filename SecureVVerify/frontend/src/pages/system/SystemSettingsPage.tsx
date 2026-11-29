import React, { useState } from 'react';
import {
  Settings,
  Server,
  Lock,
  Blocks,
  Save,
  RefreshCw,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import { ApiService } from '../../services/api';
import { APP_CONFIG } from '../../config/appConfig';
import { useApp } from '../../context/AppContext';

export const SystemSettingsPage: React.FC = () => {
  const { showToast, checkBackendHealth } = useApp();
  const [baseUrl, setBaseUrl] = useState(ApiService.getBaseUrl());
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; msg: string } | null>(null);

  const [anprUrl, setAnprUrl] = useState(ApiService.getAnprBaseUrl());
  const [anprTesting, setAnprTesting] = useState(false);
  const [anprTestResult, setAnprTestResult] = useState<{ success: boolean; msg: string } | null>(null);

  const handleSaveApi = async (e: React.FormEvent) => {
    e.preventDefault();
    ApiService.setBaseUrl(baseUrl.trim());
    showToast({
      type: 'success',
      title: 'Configuration Updated',
      message: `API base URL updated to ${baseUrl.trim()}`
    });
    checkBackendHealth();
  };

  const handleSaveAnpr = (e: React.FormEvent) => {
    e.preventDefault();
    ApiService.setAnprBaseUrl(anprUrl.trim());
    showToast({
      type: 'success',
      title: 'ANPR Configuration Updated',
      message: `ANPR base URL updated to ${anprUrl.trim()}`
    });
  };

  const handleTestPing = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await ApiService.checkHealth();
      setTestResult({
        success: true,
        msg: `Connection successful (${res.latencyMs} ms latency). Module: ${res.module}`
      });
    } catch (err: unknown) {
      setTestResult({
        success: false,
        msg: (err as Error).message || 'Failed to reach API endpoint.'
      });
    } finally {
      setTesting(false);
    }
  };

  const handleTestAnpr = async () => {
    setAnprTesting(true);
    setAnprTestResult(null);
    try {
      const res = await ApiService.checkAnprHealth();
      const readyRes = await ApiService.checkAnprReady().catch(() => ({ status: 'initializing' }));
      setAnprTestResult({
        success: true,
        msg: `Connection successful (${res.latencyMs} ms latency). Health: ${res.status}, Pipeline: ${readyRes.status}`
      });
    } catch (err: unknown) {
      setAnprTestResult({
        success: false,
        msg: (err as Error).message || 'Failed to reach ANPR & Number Plate Recognition API endpoint.'
      });
    } finally {
      setAnprTesting(false);
    }
  };

  return (
    <div className="space-y-6 text-left max-w-4xl mx-auto">
      {/* Title */}
      <div>
        <h1 className="text-xl font-bold text-[#243044] flex items-center gap-2">
          <Settings className="w-6 h-6 text-emerald-400" />
          <span>System & Environment Configuration</span>
        </h1>
        <p className="text-xs text-[#526174] mt-1">
          Inspect server parameters, configure backend endpoints, and review security settings.
        </p>
      </div>

      {/* Section 1: Backend Connection Settings */}
      <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
        <h3 className="text-sm font-semibold text-[#243044] mb-1 flex items-center gap-2">
          <Server className="w-4 h-4 text-emerald-400" />
          <span>Backend Microservice Endpoint</span>
        </h3>
        <p className="text-xs text-[#526174] mb-4">
          Base URL for REST API communication. Updates persist in browser local storage.
        </p>

        <form onSubmit={handleSaveApi} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#243044] mb-1.5">
              API Base URL
            </label>
            <input
              type="text"
              value={baseUrl}
              onChange={e => setBaseUrl(e.target.value)}
              placeholder="http://127.0.0.1:8001/api/v1"
              className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs font-mono text-[#243044] focus:outline-none focus:border-emerald-500"
              required
            />
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Base URL</span>
            </button>

            <button
              type="button"
              onClick={handleTestPing}
              disabled={testing}
              className="px-4 py-2 bg-white hover:bg-[#FFF9E5]/60 text-[#243044] rounded-lg text-xs font-semibold border border-[#E8DFC1] flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
              <span>Test Connectivity</span>
            </button>
          </div>
        </form>

        {testResult && (
          <div className={`mt-4 p-3 rounded-lg border text-xs flex items-center gap-2 ${
            testResult.success
              ? 'bg-emerald-950/40 border-emerald-800/40 text-emerald-300'
              : 'bg-red-950/40 border-red-800/40 text-red-300'
          }`}>
            {testResult.success ? <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" /> : <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />}
            <span>{testResult.msg}</span>
          </div>
        )}
      </div>

      {/* Section 1b: ANPR/OCR Backend Connection Settings */}
      <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
        <h3 className="text-sm font-semibold text-[#243044] mb-1 flex items-center gap-2">
          <Server className="w-4 h-4 text-emerald-400" />
          <span>ANPR & Number Plate Recognition FastAPI Endpoint</span>
        </h3>
        <p className="text-xs text-[#526174] mb-4">
          Base URL for ANPR / OCR FastAPI server (/anpr/recognize). Updates persist in browser local storage.
        </p>

        <form onSubmit={handleSaveAnpr} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#243044] mb-1.5">
              ANPR API Base URL
            </label>
            <input
              type="text"
              value={anprUrl}
              onChange={e => setAnprUrl(e.target.value)}
              placeholder="http://127.0.0.1:8000"
              className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs font-mono text-[#243044] focus:outline-none focus:border-emerald-500"
              required
            />
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save ANPR URL</span>
            </button>

            <button
              type="button"
              onClick={handleTestAnpr}
              disabled={anprTesting}
              className="px-4 py-2 bg-white hover:bg-[#FFF9E5]/60 text-[#243044] rounded-lg text-xs font-semibold border border-[#E8DFC1] flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${anprTesting ? 'animate-spin' : ''}`} />
              <span>Test ANPR Service</span>
            </button>
          </div>
        </form>

        {anprTestResult && (
          <div className={`mt-4 p-3 rounded-lg border text-xs flex items-center gap-2 ${
            anprTestResult.success
              ? 'bg-emerald-950/40 border-emerald-800/40 text-emerald-300'
              : 'bg-red-950/40 border-red-800/40 text-red-300'
          }`}>
            {anprTestResult.success ? <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" /> : <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />}
            <span>{anprTestResult.msg}</span>
          </div>
        )}
      </div>

      {/* Section 2: Security & Privacy Governance (Read-Only / Backend Enforced) */}
      <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
        <h3 className="text-sm font-semibold text-[#243044] mb-1 flex items-center gap-2">
          <Lock className="w-4 h-4 text-blue-400" />
          <span>Security & Cryptographic Governance (Backend Enforced)</span>
        </h3>
        <p className="text-xs text-[#526174] mb-4">
          These policies are enforced server-side and by smart contract bytecode; they cannot be overridden on the client.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="bg-[#FFF9E5] p-3.5 rounded-lg border border-[#E8DFC1]">
            <span className="text-[10px] uppercase font-mono text-[#718096] block mb-1">
              Multisig Policy
            </span>
            <span className="font-bold text-[#243044]">2-of-3 Threshold Approval</span>
            <p className="text-[11px] text-[#526174] mt-1">
              Required for all status revocation & suspension actions.
            </p>
          </div>

          <div className="bg-[#FFF9E5] p-3.5 rounded-lg border border-[#E8DFC1]">
            <span className="text-[10px] uppercase font-mono text-[#718096] block mb-1">
              Replay Nonce TTL
            </span>
            <span className="font-bold text-[#243044]">10 Minutes (Single-Use)</span>
            <p className="text-[11px] text-[#526174] mt-1">
              Bound to actor username and consumed upon execution.
            </p>
          </div>

          <div className="bg-[#FFF9E5] p-3.5 rounded-lg border border-[#E8DFC1]">
            <span className="text-[10px] uppercase font-mono text-[#718096] block mb-1">
              Commitment Vault Salt
            </span>
            <span className="font-bold text-emerald-400 font-mono">Configured (Vault Managed)</span>
            <p className="text-[11px] text-[#526174] mt-1">
              Protected in backend environment; never transmitted to browser.
            </p>
          </div>

          <div className="bg-[#FFF9E5] p-3.5 rounded-lg border border-[#E8DFC1]">
            <span className="text-[10px] uppercase font-mono text-[#718096] block mb-1">
              JWT Signature Scheme
            </span>
            <span className="font-bold text-[#243044] font-mono">HMAC-SHA256 (HS256)</span>
            <p className="text-[11px] text-[#526174] mt-1">
              Tokens expire 60 minutes after officer issuance.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
