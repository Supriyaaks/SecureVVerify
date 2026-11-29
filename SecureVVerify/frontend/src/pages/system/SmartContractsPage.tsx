import React, { useState, useEffect } from 'react';
import {
  FileKey,
  Blocks,
  Copy,
  Check,
  CheckCircle2,
  ExternalLink,
  ShieldCheck
} from 'lucide-react';
import { ApiService } from '../../services/api';
import type { SystemStatus } from '../../types';

export const SmartContractsPage: React.FC = () => {
  const [copied, setCopied] = useState<string | null>(null);
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);

  useEffect(() => {
    ApiService.getSystemStatus()
      .then(setSystemStatus)
      .catch(() => {});
  }, []);

  const copyAddress = (addr: string) => {
    navigator.clipboard.writeText(addr);
    setCopied(addr);
    setTimeout(() => setCopied(null), 2000);
  };

  const regAddr = systemStatus?.blockchain?.contracts?.registrationRegistry?.address || '0x5FbDB2315678afecb367f032d93F642f64180aa3';
  const govAddr = systemStatus?.blockchain?.contracts?.governance?.address || '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512';

  const contracts = [
    {
      name: 'RegistrationRegistry.sol',
      role: 'Vehicle State & Status Storage',
      address: regAddr,
      standard: 'Solidity ^0.8.20',
      description: 'Stores vehicle commitments as bytes32 hashes mapped to uint8 status codes (0=UNKNOWN, 1=ACTIVE, 2=SUSPENDED, 3=REVOKED). Never stores plaintext registration plates.',
      functions: [
        'registerVehicle(bytes32 protectedId, uint8 status)',
        'updateVehicleStatus(bytes32 protectedId, uint8 newStatus)',
        'getStatus(bytes32 protectedId) view returns (uint8)'
      ]
    },
    {
      name: 'Governance.sol',
      role: '2-of-3 Multisig Threshold Consensus',
      address: govAddr,
      standard: 'Threshold Multi-Signature (2/3)',
      description: 'Manages status change proposals. An approved proposal requires 2 distinct cryptographic signatures from authorized approvers before invoking RegistrationRegistry.updateVehicleStatus.',
      functions: [
        'proposeStatusChange(bytes32 protectedId, uint8 newStatus)',
        'voteOnProposal(uint256 proposalId, bool approve)',
        'executeProposal(uint256 proposalId)',
        'getProposal(uint256 proposalId) view'
      ]
    }
  ];

  return (
    <div className="space-y-6 text-left max-w-5xl mx-auto">
      {/* Title */}
      <div>
        <h1 className="text-xl font-bold text-[#243044] flex items-center gap-2">
          <FileKey className="w-6 h-6 text-blue-400" />
          <span>Smart Contract Architecture & Specifications</span>
        </h1>
        <p className="text-xs text-[#526174] mt-1">
          Detailed technical specifications of Solidity smart contracts deployed on the EVM consensus layer.
        </p>
      </div>

      <div className="space-y-4">
        {contracts.map(c => (
          <div key={c.name} className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-base font-bold font-mono text-[#243044]">{c.name}</h3>
                <span className="text-xs text-emerald-400 font-semibold">{c.role}</span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-400 border border-emerald-800/40 self-start sm:self-auto">
                {c.standard}
              </span>
            </div>

            <p className="text-xs text-[#243044] leading-relaxed mb-4">
              {c.description}
            </p>

            {/* Address bar */}
            <div className="bg-[#FFF9E5] p-3 rounded-lg border border-[#E8DFC1] flex items-center justify-between font-mono text-xs mb-4">
              <div>
                <span className="text-[10px] uppercase text-[#718096] font-sans block">Contract Address</span>
                <span className="text-blue-400 font-bold select-all">{c.address}</span>
              </div>
              <button
                onClick={() => copyAddress(c.address)}
                className="px-2.5 py-1 rounded bg-[#FFF9E5] hover:bg-[#1A2434] text-[#243044] border border-[#E8DFC1] text-[11px] flex items-center gap-1 transition-colors"
              >
                {copied === c.address ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied === c.address ? 'Copied' : 'Copy Address'}</span>
              </button>
            </div>

            {/* Functions */}
            <div>
              <span className="text-[10px] uppercase font-semibold text-[#526174] font-mono block mb-2">
                Public Interface Functions (ABI Methods):
              </span>
              <div className="space-y-1">
                {c.functions.map(f => (
                  <div key={f} className="bg-[#101622] px-3 py-1.5 rounded border border-[#E8DFC1] font-mono text-[11px] text-[#243044]">
                    {f}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
