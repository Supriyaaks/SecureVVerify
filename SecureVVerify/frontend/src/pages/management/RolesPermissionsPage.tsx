import React from 'react';
import {
  Lock,
  ShieldCheck,
  Check,
  X,
  KeyRound,
  FileCheck
} from 'lucide-react';

export const RolesPermissionsPage: React.FC = () => {
  const permissions = [
    {
      feature: 'Perform ANPR / OCR Image Verification',
      superAdmin: true,
      rtoAdmin: true,
      approver: true,
      verifier: true,
      publicUser: true
    },
    {
      feature: 'Manual Vehicle Number Verification',
      superAdmin: true,
      rtoAdmin: true,
      approver: true,
      verifier: true,
      publicUser: true
    },
    {
      feature: 'Inspect Verification Cryptographic Proofs',
      superAdmin: true,
      rtoAdmin: true,
      approver: true,
      verifier: true,
      publicUser: true
    },
    {
      feature: 'Register New Off-Chain Vehicles',
      superAdmin: true,
      rtoAdmin: true,
      approver: false,
      verifier: false,
      publicUser: false
    },
    {
      feature: 'Reconcile & Anchor Vehicles On-Chain',
      superAdmin: true,
      rtoAdmin: true,
      approver: false,
      verifier: false,
      publicUser: false
    },
    {
      feature: 'Initiate Status Revocation Proposal',
      superAdmin: true,
      rtoAdmin: true,
      approver: true,
      verifier: false,
      publicUser: false
    },
    {
      feature: 'Cast Vote on 2-of-3 Multisig Proposals',
      superAdmin: true,
      rtoAdmin: false,
      approver: true,
      verifier: false,
      publicUser: false
    },
    {
      feature: 'Access Full System Health & Node Telemetry',
      superAdmin: true,
      rtoAdmin: false,
      approver: false,
      verifier: false,
      publicUser: false
    },
    {
      feature: 'Inspect Complete System Audit Trail',
      superAdmin: true,
      rtoAdmin: true,
      approver: true,
      verifier: false,
      publicUser: false
    }
  ];

  return (
    <div className="space-y-6 text-left max-w-5xl mx-auto">
      {/* Title */}
      <div>
        <h1 className="text-xl font-bold text-[#243044] flex items-center gap-2">
          <Lock className="w-6 h-6 text-emerald-400" />
          <span>Role-Based Access Control (RBAC) Architecture</span>
        </h1>
        <p className="text-xs text-[#526174] mt-1">
          Cryptographically enforced server-side authorization boundaries & permission delegations.
        </p>
      </div>

      {/* RBAC Matrix Table */}
      <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 border-b border-[#E8DFC1] bg-[#101622]">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#243044]">
            Permission Matrix by Role
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E8DFC1] text-[10px] uppercase font-semibold text-[#526174] font-mono bg-[#FFF9E5]">
                <th className="py-3 px-4">Feature / Operation</th>
                <th className="py-3 px-3 text-center">Public</th>
                <th className="py-3 px-3 text-center">Verifier</th>
                <th className="py-3 px-3 text-center">RTO Admin</th>
                <th className="py-3 px-3 text-center">Approver</th>
                <th className="py-3 px-3 text-center">Super Admin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F293D]">
              {permissions.map((p, idx) => (
                <tr key={idx} className="hover:bg-[#101622] transition-colors">
                  <td className="py-3 px-4 font-medium text-[#243044]">{p.feature}</td>
                  <td className="py-3 px-3 text-center">
                    {p.publicUser ? <Check className="w-4 h-4 text-emerald-400 mx-auto" /> : <X className="w-4 h-4 text-gray-600 mx-auto" />}
                  </td>
                  <td className="py-3 px-3 text-center">
                    {p.verifier ? <Check className="w-4 h-4 text-emerald-400 mx-auto" /> : <X className="w-4 h-4 text-gray-600 mx-auto" />}
                  </td>
                  <td className="py-3 px-3 text-center">
                    {p.rtoAdmin ? <Check className="w-4 h-4 text-emerald-400 mx-auto" /> : <X className="w-4 h-4 text-gray-600 mx-auto" />}
                  </td>
                  <td className="py-3 px-3 text-center">
                    {p.approver ? <Check className="w-4 h-4 text-emerald-400 mx-auto" /> : <X className="w-4 h-4 text-gray-600 mx-auto" />}
                  </td>
                  <td className="py-3 px-3 text-center">
                    {p.superAdmin ? <Check className="w-4 h-4 text-indigo-400 mx-auto" /> : <X className="w-4 h-4 text-gray-600 mx-auto" />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Security Enforcement Callouts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-5">
          <div className="flex items-center gap-2 mb-2">
            <KeyRound className="w-4 h-4 text-emerald-400" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#243044]">
              Ephemeral Replay Nonce Protection
            </h4>
          </div>
          <p className="text-xs text-[#526174] leading-relaxed">
            Sensitive operations (Registration, Propose, Vote) mandate a single-use 10-minute cryptographic nonce issued by the backend. Duplicate submissions or intercepted requests are immediately invalidated.
          </p>
        </div>

        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-5">
          <div className="flex items-center gap-2 mb-2">
            <ShieldCheck className="w-4 h-4 text-blue-400" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#243044]">
              Server-Side JWT Enforcement
            </h4>
          </div>
          <p className="text-xs text-[#526174] leading-relaxed">
            Role validation is not merely decorative on the frontend. The backend FastAPI layer validates HS256 HMAC cryptographic signatures on every request, preventing role spoofing.
          </p>
        </div>
      </div>
    </div>
  );
};
