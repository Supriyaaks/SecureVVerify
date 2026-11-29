import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Cpu,
  RotateCcw,
  LogOut,
  CheckCircle2,
  Activity,
  AlertCircle
} from 'lucide-react';
import { Button } from '../../components/common/Button';
import { Modal } from '../../components/common/Modal';
import { useApp } from '../../context/AppContext';
import { ApiService } from '../../services/api';

export const SettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const { setRole, apiConfig, updateApiConfig, resetDemoData, showToast, activeOfficer } = useApp();

  const [baseUrl, setBaseUrl] = useState(apiConfig.baseUrl);
  const [isDemoMode, setIsDemoMode] = useState(apiConfig.isDemoMode);
  const [latencyMs, setLatencyMs] = useState(apiConfig.simulateLatencyMs);
  const [timeoutMs, setTimeoutMs] = useState(apiConfig.requestTimeoutMs);

  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [connectionResult, setConnectionResult] = useState<{
    reachable: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);

  const handleTestConnection = async () => {
    setIsTestingConnection(true);
    setConnectionResult(null);
    try {
      const result = await ApiService.testBackendConnectivity(baseUrl, timeoutMs);
      setConnectionResult(result);
    } catch (err: unknown) {
      setConnectionResult({
        reachable: false,
        message: `Connection failed: ${(err as Error).message}`
      });
    } finally {
      setIsTestingConnection(false);
    }
  };

  const handleSaveApiSettings = (e: React.FormEvent) => {
    e.preventDefault();
    updateApiConfig({
      baseUrl,
      isDemoMode,
      simulateLatencyMs: Number(latencyMs),
      requestTimeoutMs: Number(timeoutMs)
    });
    showToast({
      type: 'success',
      title: 'API Settings Saved',
      message: `System operating in ${isDemoMode ? 'Mock Simulation Mode' : 'Live Backend Mode'}.`
    });
  };

  const handleConfirmReset = () => {
    resetDemoData();
    setIsResetConfirmOpen(false);
    showToast({
      type: 'info',
      title: 'Demo Store Reset',
      message: 'Initial mock registration records and audit trail re-seeded.'
    });
  };

  const handleSignOutToPublic = () => {
    setRole('public');
    showToast({
      type: 'info',
      title: 'Inspector Signed Out',
      message: 'Switched back to Public Verifier portal.'
    });
    navigate('/');
  };

  const initials = activeOfficer.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0])
    .join('')
    .toUpperCase();

  return (
    <div className="space-y-8 max-w-4xl mx-auto py-2">
      {/* Title */}
      <div>
        <h1 className="text-3xl font-sans font-bold text-[#F1F5F9]">
          Inspector Profile & Terminal Settings
        </h1>
        <p className="text-xs sm:text-sm text-[#94A3B8] mt-0.5">
          Manage officer credentials, multisig authority, and backend API integration endpoints.
        </p>
      </div>

      {/* Simulated Officer Identity Card */}
      <div className="bg-white rounded-3xl border border-[#1E293B] p-6 sm:p-8 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#1E293B] pb-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-3xl bg-[#1E3A8A] text-[#F1F5F9] border border-[#2563EB] flex items-center justify-center font-sans text-2xl font-bold shadow-xs">
              {initials}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-sans font-bold text-[#F1F5F9]">
                  {activeOfficer.name}
                </h2>
                <span className="text-xs font-semibold bg-[#FFF9E5] text-[#F1F5F9] px-2.5 py-0.5 rounded-full border border-[#1E293B]">
                  Authorized Inspector
                </span>
              </div>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                {activeOfficer.designation}
              </p>
              <p className="text-xs text-[#94A3B8]">
                Jurisdiction: {activeOfficer.jurisdiction} • Badge: {activeOfficer.badgeNumber}
              </p>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            leftIcon={<LogOut className="w-3.5 h-3.5" />}
            onClick={handleSignOutToPublic}
          >
            Switch to Public View
          </Button>
        </div>

        {/* Assigned Roles & Multisig Permissions */}
        <div className="space-y-3">
          <h3 className="font-sans font-semibold text-sm text-[#F1F5F9]">
            Cryptographic Authority & Permissions
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-2xl bg-[#FFF9E5]/50 border border-[#1E293B] flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
              <div>
                <strong className="text-[#F1F5F9] block">Ledger Write Authority</strong>
                <span className="text-[#94A3B8]">Permitted to issue new vehicle registration commitments for KA-03 region.</span>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#FFF9E5]/50 border border-[#1E293B] flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
              <div>
                <strong className="text-[#F1F5F9] block">2-of-3 Multisig Signing Key</strong>
                <span className="text-[#94A3B8]">Authorized to vote on status revocation proposals and suspension actions.</span>
              </div>
            </div>
          </div>
        </div>

        {/* Simulation Notice */}
        <div className="p-4 rounded-2xl bg-[#FFF9E5]/70 border border-[#1E293B] text-xs text-[#94A3B8] leading-relaxed">
          <strong className="text-[#F1F5F9]">Demo simulation notice:</strong> Officer account and permission roles are simulated for academic evaluation. In accordance with guidelines, fake password inputs and nonfunctional security controls are intentionally omitted.
        </div>
      </div>

      {/* Backend API Integration Settings Panel */}
      <div className="bg-white rounded-3xl border border-[#1E293B] p-6 sm:p-8 shadow-xs space-y-6">
        <div>
          <div className="flex items-center gap-2">
            <Cpu className="w-5 h-5 text-[#38BDF8]" />
            <h2 className="text-xl font-sans font-bold text-[#F1F5F9]">
              Backend & API Integration Controls
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
            Configure integration endpoints for ANPR/OCR and Vehicle Registry & Blockchain services.
          </p>
        </div>

        <form onSubmit={handleSaveApiSettings} className="space-y-4">
          {/* Mode Switcher */}
          <div className="p-4 rounded-2xl bg-[#FFF9E5]/50 border border-[#1E293B] flex items-center justify-between">
            <div>
              <span className="font-semibold text-xs text-[#F1F5F9] block">
                Operation Mode
              </span>
              <span className="text-xs text-[#94A3B8]">
                {isDemoMode
                  ? 'Mock simulation with deterministic sample records'
                  : 'Live REST API requests dispatched to configured Base URL'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setIsDemoMode(!isDemoMode)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                isDemoMode
                  ? 'bg-[#1E3A8A] text-[#F1F5F9] border-[#2563EB] shadow-xs'
                  : 'bg-[#2563EB] text-[#F1F5F9] border-[#38BDF8]'
              }`}
            >
              {isDemoMode ? 'Mock Simulation Mode' : 'Live API Mode'}
            </button>
          </div>

          {/* Base URL and Connection Test */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-[#F1F5F9]">
                Backend API Base URL
              </label>
              <Button
                variant="ghost"
                size="sm"
                type="button"
                isLoading={isTestingConnection}
                leftIcon={<Activity className="w-3.5 h-3.5" />}
                onClick={handleTestConnection}
              >
                Test Connection
              </Button>
            </div>

            <input
              type="url"
              value={baseUrl}
              onChange={e => setBaseUrl(e.target.value)}
              placeholder="http://localhost:8000/api/v1"
              className="w-full text-xs p-3 rounded-2xl border border-[#1E293B] bg-[#FFF9E5]/50 text-[#F1F5F9] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            />
            <p className="text-xs text-[#94A3B8] mt-1">
              Expected endpoints: <code>/ocr/extract</code>, <code>/verify</code>, <code>/registrations</code>, <code>/approvals</code>.
            </p>

            {/* Connection Test Result */}
            {connectionResult && (
              <div
                className={`mt-2.5 p-3 rounded-2xl text-xs flex items-center justify-between border ${
                  connectionResult.reachable
                    ? 'bg-[#064E3B] text-[#6EE7B7] border-[#059669]'
                    : 'bg-[#881337] text-[#FDA4AF] border-[#E11D48]'
                }`}
              >
                <div className="flex items-center gap-2">
                  {connectionResult.reachable ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{connectionResult.message}</span>
                </div>
                {connectionResult.latencyMs !== undefined && (
                  <span className="font-mono text-xs font-semibold">
                    {connectionResult.latencyMs}ms
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Latency */}
            <div>
              <label className="text-xs font-semibold text-[#F1F5F9] block mb-1">
                Simulated Latency ({latencyMs}ms)
              </label>
              <input
                type="range"
                min={200}
                max={3000}
                step={100}
                value={latencyMs}
                onChange={e => setLatencyMs(Number(e.target.value))}
                className="w-full accent-[#F1F5F9]"
              />
              <span className="text-xs text-[#94A3B8]">
                Allows evaluator to observe verification timeline progress.
              </span>
            </div>

            {/* Timeout */}
            <div>
              <label className="text-xs font-semibold text-[#F1F5F9] block mb-1">
                Request Timeout ({timeoutMs / 1000}s)
              </label>
              <input
                type="range"
                min={5000}
                max={60000}
                step={5000}
                value={timeoutMs}
                onChange={e => setTimeoutMs(Number(e.target.value))}
                className="w-full accent-[#F1F5F9]"
              />
              <span className="text-xs text-[#94A3B8]">
                Provides sufficient time window for CPU OCR inference.
              </span>
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between border-t border-[#1E293B]">
            <Button
              variant="outline"
              type="button"
              size="sm"
              leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
              onClick={() => setIsResetConfirmOpen(true)}
            >
              Reset All Demo Store Records
            </Button>

            <Button
              variant="primary"
              type="submit"
              size="sm"
            >
              Save Configuration
            </Button>
          </div>
        </form>
      </div>

      {/* Reset Confirmation Modal */}
      <Modal
        isOpen={isResetConfirmOpen}
        onClose={() => setIsResetConfirmOpen(false)}
        title="Reset Demo Records?"
        description="This will restore all registration records, verifications, and audit entries to their original factory demo state."
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsResetConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
              onClick={handleConfirmReset}
            >
              Confirm Reset
            </Button>
          </>
        }
      >
        <p className="text-xs text-[#94A3B8] leading-relaxed">
          Any custom vehicle registrations or multisig approval votes created during this session will be replaced with the standard demo dataset.
        </p>
      </Modal>
    </div>
  );
};
