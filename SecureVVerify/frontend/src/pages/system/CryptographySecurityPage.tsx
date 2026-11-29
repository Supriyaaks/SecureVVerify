import React from 'react';
import {
  Lock,
  ShieldCheck,
  KeyRound,
  FileCode,
  EyeOff,
  CheckCircle2,
  Database
} from 'lucide-react';

export const CryptographySecurityPage: React.FC = () => {
  return (
    <div className="space-y-6 text-left max-w-5xl mx-auto">
      {/* Title */}
      <div>
        <h1 className="text-xl font-bold text-[#243044] flex items-center gap-2">
          <Lock className="w-6 h-6 text-emerald-400" />
          <span>Cryptographic Security & Privacy Architecture</span>
        </h1>
        <p className="text-xs text-[#526174] mt-1">
          Rigorous mathematical protocols ensuring tamper resistance and absolute owner privacy in SecureVVerify.
        </p>
      </div>

      {/* Security Pillars Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
          <div className="flex items-center gap-2 mb-2 text-emerald-400">
            <ShieldCheck className="w-5 h-5" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-[#243044]">
              1. Salted Commitment Generation
            </h3>
          </div>
          <p className="text-xs text-[#243044] leading-relaxed">
            The privacy module normalizes the plate input and derives a deterministic cryptographic digest:
          </p>
          <div className="bg-[#FFF9E5] p-3 rounded-lg border border-[#E8DFC1] font-mono text-[11px] text-emerald-400 my-3">
            protected_id = SHA-256( normalized_plate + ":" + secret_salt )
          </div>
          <p className="text-xs text-[#526174] leading-relaxed">
            Because the salt is stored in the secure backend vault, offline dictionary attacks and rainbow table lookups by malicious adversaries are impossible.
          </p>
        </div>

        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
          <div className="flex items-center gap-2 mb-2 text-blue-400">
            <KeyRound className="w-5 h-5" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-[#243044]">
              2. Replay Protection Nonces
            </h3>
          </div>
          <p className="text-xs text-[#243044] leading-relaxed">
            Administrative and governance operations mandate a single-use time-bound nonce:
          </p>
          <div className="bg-[#FFF9E5] p-3 rounded-lg border border-[#E8DFC1] font-mono text-[11px] text-blue-400 my-3">
            nonce_token = H( actor_id + ":" + request_ref + ":" + timestamp )
          </div>
          <p className="text-xs text-[#526174] leading-relaxed">
            Nonces expire in 10 minutes and are consumed on first use in the ACID-compliant SQLite table, preventing replay attacks.
          </p>
        </div>

        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
          <div className="flex items-center gap-2 mb-2 text-indigo-400">
            <EyeOff className="w-5 h-5" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-[#243044]">
              3. Zero Confidential PII Storage
            </h3>
          </div>
          <p className="text-xs text-[#243044] leading-relaxed">
            The smart contract ledger and verifier responses NEVER store:
          </p>
          <ul className="text-xs text-[#526174] mt-2 space-y-1 list-disc list-inside">
            <li>Owner Full Legal Name</li>
            <li>Residential Address & Contact Numbers</li>
            <li>Bank Details or Insurance Identifiers</li>
            <li>Confidential Chassis (VIN) Numbers</li>
          </ul>
        </div>

        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
          <div className="flex items-center gap-2 mb-2 text-amber-400">
            <FileCode className="w-5 h-5" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-[#243044]">
              4. 2-of-3 Multisig Threshold Consensus
            </h3>
          </div>
          <p className="text-xs text-[#243044] leading-relaxed">
            High-consequence state modifications (revocations or suspensions) are governed by EVM smart contract logic:
          </p>
          <div className="bg-[#FFF9E5] p-3 rounded-lg border border-[#E8DFC1] font-mono text-[11px] text-amber-400 my-3">
            require(proposal.approvalCount &gt;= 2, "Consensus threshold unmet");
          </div>
          <p className="text-xs text-[#526174] leading-relaxed">
            No single administrative account can unilaterally revoke or invalidate a citizen's motor vehicle registration.
          </p>
        </div>
      </div>
    </div>
  );
};
