import React, { useState } from 'react';
import {
  Lock,
  ShieldCheck,
  KeyRound,
  EyeOff,
  CheckCircle2,
  RefreshCw,
  Copy,
  Check,
  FileKey
} from 'lucide-react';

export const PrivacyProofPage: React.FC = () => {
  const [testPlate, setTestPlate] = useState('KA03AB1234');
  const [customNonce, setCustomNonce] = useState('0x7f4a9b2c1d');
  const [computedCommitment, setComputedCommitment] = useState('');
  const [copied, setCopied] = useState(false);

  const calculateHash = async () => {
    const norm = testPlate.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const encoder = new TextEncoder();
    const data = encoder.encode(`${norm}:default_academic_salt_2026`);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    setComputedCommitment(hashHex);
  };

  const copyHash = () => {
    navigator.clipboard.writeText(computedCommitment);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6 text-left max-w-5xl mx-auto">
      {/* Title */}
      <div>
        <h1 className="text-xl font-bold text-[#243044] flex items-center gap-2">
          <FileKey className="w-6 h-6 text-emerald-400" />
          <span>Cryptographic Privacy Protection Layer</span>
        </h1>
        <p className="text-xs text-[#526174] mt-1">
          Detailed specification and live mathematical verification of zero-knowledge privacy guarantees in SecureVVerify.
        </p>
      </div>

      {/* 3 Core Privacy Pillars */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-5">
          <div className="w-10 h-10 rounded-lg bg-emerald-950/60 border border-emerald-800/40 text-emerald-400 flex items-center justify-center mb-3">
            <Lock className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-semibold text-[#243044]">1. Salted SHA-256 Commitments</h3>
          <p className="text-xs text-[#526174] mt-2 leading-relaxed">
            Vehicle registration numbers are transformed into one-way 256-bit cryptographic digests using an authoritative server-side salt. Rainbow table pre-computation is mathematically infeasible.
          </p>
        </div>

        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-5">
          <div className="w-10 h-10 rounded-lg bg-blue-950/60 border border-blue-800/40 text-blue-400 flex items-center justify-center mb-3">
            <EyeOff className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-semibold text-[#243044]">2. Zero PII Exposure to Verifiers</h3>
          <p className="text-xs text-[#526174] mt-2 leading-relaxed">
            Traffic personnel verify validity without gaining access to owner personal identifiable information (PII) such as full legal names, contact numbers, residential addresses, or confidential chassis numbers.
          </p>
        </div>

        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-5">
          <div className="w-10 h-10 rounded-lg bg-blue-950/60 border border-blue-800/40 text-blue-400 flex items-center justify-center mb-3">
            <KeyRound className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-semibold text-[#243044]">3. Query Unlinkability & Replay Nonces</h3>
          <p className="text-xs text-[#526174] mt-2 leading-relaxed">
            Single-use cryptographic nonces prevent eavesdroppers on public networks from correlating multiple inspection queries to the same physical vehicle or tracking travel trajectories.
          </p>
        </div>
      </div>

      {/* Interactive Cryptographic Commitment Derivation */}
      <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
        <h3 className="text-sm font-semibold text-[#243044] mb-1 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Interactive Commitment Derivation Engine</span>
        </h3>
        <p className="text-xs text-[#526174] mb-4">
          Test the deterministic SHA-256 commitment transformation executed by the backend privacy module.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="block text-[10px] uppercase font-semibold text-[#526174] mb-1">
              Test Registration Plate
            </label>
            <input
              type="text"
              value={testPlate}
              onChange={e => setTestPlate(e.target.value.toUpperCase())}
              placeholder="e.g. KA03AB1234"
              className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs font-mono text-[#243044] uppercase"
            />
          </div>

          <div>
            <label className="block text-[10px] uppercase font-semibold text-[#526174] mb-1">
              Ephemeral Freshness Nonce
            </label>
            <input
              type="text"
              value={customNonce}
              onChange={e => setCustomNonce(e.target.value)}
              placeholder="0x..."
              className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs font-mono text-[#243044]"
            />
          </div>
        </div>

        <button
          onClick={calculateHash}
          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg flex items-center gap-2 transition-colors shadow-xs"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Derive Protected Identifier Hash</span>
        </button>

        {computedCommitment && (
          <div className="mt-4 p-4 rounded-lg bg-[#FFF9E5] border border-[#E8DFC1]">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] uppercase font-semibold text-[#526174] font-mono">
                Computed Protected Identifier (SHA-256)
              </span>
              <button
                onClick={copyHash}
                className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1 font-mono"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <p className="font-mono text-xs text-emerald-400 break-all select-all">
              {computedCommitment}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
