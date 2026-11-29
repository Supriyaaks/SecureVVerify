import React, { useState, useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  AlertOctagon,
  Search,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Lock,
  ArrowRight,
  ShieldAlert,
  Car
} from 'lucide-react';
import { ApiService } from '../../services/api';
import type { RegistrationRecord, PendingApproval } from '../../types';
import { StatusBadge } from '../../components/common/StatusBadge';
import { useApp } from '../../context/AppContext';

export const RevokeVehiclePage: React.FC = () => {
  const { showToast } = useApp();
  const [vehicles, setVehicles] = useState<RegistrationRecord[]>([]);
  const [search, setSearch] = useState('');
  const [selectedVehicle, setSelectedVehicle] = useState<RegistrationRecord | null>(null);
  const [justification, setJustification] = useState('Non-compliance with motor vehicle fitness standards.');
  const [loading, setLoading] = useState(false);
  const [submittedProposal, setSubmittedProposal] = useState<PendingApproval | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ApiService.getRegistrations(0, 100)
      .then(setVehicles)
      .catch(() => {});
  }, []);

  const handleSelect = (v: RegistrationRecord) => {
    setSelectedVehicle(v);
    setSubmittedProposal(null);
    setError(null);
  };

  const handleRevoke = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle || !justification.trim()) return;

    setLoading(true);
    setError(null);
    setSubmittedProposal(null);

    try {
      const proposal = await ApiService.revokeRegistration(
        selectedVehicle.registrationNumber,
        justification.trim()
      );
      setSubmittedProposal(proposal);
      showToast({
        type: 'warning',
        title: 'Revocation Proposal Initiated',
        message: `Proposal ${proposal.id} created. Requires 2-of-3 officer consensus before execution.`
      });
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to submit revocation proposal.');
    } finally {
      setLoading(false);
    }
  };

  const filtered = vehicles.filter(v =>
    v.status !== 'REVOKED' &&
    (!search || v.registrationNumber.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="space-y-6 text-left max-w-4xl mx-auto">
      {/* Title */}
      <div>
        <h1 className="text-xl font-bold text-[#243044] flex items-center gap-2">
          <AlertOctagon className="w-6 h-6 text-red-400" />
          <span>Vehicle Registration Revocation Portal</span>
        </h1>
        <p className="text-xs text-[#526174] mt-1">
          Initiate formal legal revocation governed by the 2-of-3 threshold multi-signature smart contract workflow.
        </p>
      </div>

      {/* Workflow Explanation Banner */}
      <div className="p-4 rounded-lg bg-amber-950/20 border border-amber-800/40 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs">
          <span className="font-semibold text-amber-400 block mb-0.5">
            2-of-3 Multisig Threshold Governance Enforcement:
          </span>
          <span className="text-[#243044] leading-relaxed">
            Revocation is a sensitive administrative action and cannot be executed unilaterally by a single officer.
            Submitting this request triggers a formal proposal that requires cryptographic confirmation from at least 2 authorized transport approvers.
          </span>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-950/40 border border-red-800/40 text-red-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Success / Proposal Created Callout */}
      {submittedProposal && (
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6 border-emerald-800/50 bg-emerald-950/20">
          <div className="flex items-center gap-3 mb-2">
            <CheckCircle2 className="w-6 h-6 text-emerald-400" />
            <h3 className="text-sm font-bold text-emerald-300">
              Revocation Proposal Successfully Created: {submittedProposal.id}
            </h3>
          </div>
          <p className="text-xs text-[#243044] leading-relaxed mb-4">
            The proposal targeting status <span className="font-bold font-mono text-red-400">REVOKED</span> for vehicle{' '}
            <span className="font-bold font-mono text-emerald-400">{submittedProposal.registrationNumber}</span> has been persisted.
            It is awaiting threshold voting by authorized regional transport approvers.
          </p>
          <div className="flex items-center gap-3">
            <NavLink
              to="/management/approvals"
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs"
            >
              <span>View in Multisig Approvals Queue</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </NavLink>
            <button
              onClick={() => { setSubmittedProposal(null); setSelectedVehicle(null); }}
              className="px-4 py-2 bg-[#FFF9E5] hover:bg-[#1A2434] text-[#243044] rounded-lg text-xs font-semibold border border-[#E8DFC1]"
            >
              Revoke Another Vehicle
            </button>
          </div>
        </div>
      )}

      {/* Step 1: Select Active Vehicle to Revoke */}
      {!submittedProposal && (
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#243044] mb-3 flex items-center gap-2">
            <Car className="w-4 h-4 text-emerald-400" />
            <span>Step 1: Select Active Vehicle to Revoke</span>
          </h2>

          <div className="relative mb-3">
            <Search className="w-4 h-4 text-[#718096] absolute left-3 top-3" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search active vehicles by registration number..."
              className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg pl-9 pr-3 py-2 text-xs text-[#243044] placeholder-gray-500 focus:outline-none focus:border-emerald-500 font-mono"
            />
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-[#1F293D] border border-[#E8DFC1] rounded-lg bg-[#FFF9E5]">
            {filtered.length === 0 ? (
              <div className="p-4 text-center text-xs text-[#718096]">No active vehicles match search</div>
            ) : (
              filtered.map(v => (
                <div
                  key={v.id || v.registrationNumber}
                  onClick={() => handleSelect(v)}
                  className={`p-3 flex items-center justify-between text-xs cursor-pointer transition-colors ${
                    selectedVehicle?.registrationNumber === v.registrationNumber
                      ? 'bg-red-950/30 border-l-4 border-red-500'
                      : 'hover:bg-[#FFF9E5]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-bold text-[#243044]">{v.registrationNumber}</span>
                    <span className="text-[10px] font-mono text-[#526174]">{v.vehicleClass}</span>
                    <span className="text-[11px] text-[#526174]">{v.issuingRto}</span>
                  </div>
                  <StatusBadge status={v.status} size="sm" />
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Step 2: Confirm & Submit Revocation Proposal */}
      {!submittedProposal && selectedVehicle && (
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6 border-red-900/40">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-red-400 mb-3 flex items-center gap-2">
            <AlertOctagon className="w-4 h-4 text-red-400" />
            <span>Step 2: Formal Revocation Justification</span>
          </h2>

          <div className="bg-[#101622] p-3.5 rounded-lg border border-[#E8DFC1] mb-4 text-xs font-mono">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="text-[#718096] block text-[10px] uppercase font-sans">Target Vehicle</span>
                <span className="font-bold text-[#243044]">{selectedVehicle.registrationNumber}</span>
              </div>
              <div>
                <span className="text-[#718096] block text-[10px] uppercase font-sans">Current Status</span>
                <span className="font-bold text-emerald-400">{selectedVehicle.status}</span>
              </div>
            </div>
          </div>

          <form onSubmit={handleRevoke} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#243044] mb-1.5">
                Revocation Justification / Statutory Cause
              </label>
              <textarea
                value={justification}
                onChange={e => setJustification(e.target.value)}
                rows={3}
                placeholder="Specify regulatory violation, chassis tampering, total loss, or court order reference..."
                className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg p-3 text-xs text-[#243044] focus:outline-none focus:border-red-500 leading-relaxed"
                required
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setSelectedVehicle(null)}
                className="px-4 py-2 bg-[#FFF9E5] hover:bg-[#1A2434] text-[#243044] rounded-lg text-xs font-semibold border border-[#E8DFC1]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || !justification.trim()}
                className="px-6 py-2 bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-2 shadow-xs transition-colors"
              >
                {loading ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Broadcasting Governance Proposal...</span>
                  </>
                ) : (
                  <>
                    <AlertOctagon className="w-4 h-4" />
                    <span>Submit Revocation Proposal</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
