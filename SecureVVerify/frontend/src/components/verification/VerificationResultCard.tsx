import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  FileQuestion,
  AlertOctagon,
  Copy,
  Check,
  Printer,
  ChevronDown,
  ChevronUp,
  Lock,
  RotateCcw,
  Blocks,
  Car,
  Fuel,
  ShieldCheck,
  XCircle,
  HelpCircle,
  FileText
} from 'lucide-react';
import type { VerificationResult } from '../../types';
import { StatusBadge } from '../common/StatusBadge';
import { Modal } from '../common/Modal';
import { VehicleVerificationReport } from './VehicleVerificationReport';

interface VerificationResultCardProps {
  result: VerificationResult;
  onVerifyAnother?: () => void;
}

export const VerificationResultCard: React.FC<VerificationResultCardProps> = ({
  result,
  onVerifyAnother
}) => {
  const [copied, setCopied] = useState(false);
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);
  const [showReportPreview, setShowReportPreview] = useState(false);

  const handleCopyId = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const status = (result.verification_status || result.status || 'UNKNOWN').toUpperCase();

  // Strict semantic status mapping adhering to specification
  const getStatusTheme = () => {
    // 1. VALID / VERIFIED: Green background, Green icon. Used only when active valid vehicle.
    if (['ACTIVE', 'VALID', 'CONFIRMED', 'VERIFIED'].includes(status)) {
      return {
        bg: 'bg-[#F0FDF4] border-[#BBF7D0]',
        text: 'text-[#166534]',
        icon: CheckCircle2,
        title: 'Registration Valid & Active',
        summary: result.message || result.verificationMessage || 'Vehicle registration is active and securely verified against authoritative state records.'
      };
    }
    // 2. REVOKED: Yellow/amber background, Amber status icon. Must not be displayed as valid.
    else if (['REVOKED'].includes(status) || result.classification === 'REVOKED_REGISTRATION') {
      return {
        bg: 'bg-[#FFFBEB] border-[#FDE68A]',
        text: 'text-[#92400E]',
        icon: AlertTriangle,
        title: 'Registration Formally Revoked',
        summary: result.message || result.verificationMessage || 'Vehicle registration has been revoked by transport enforcement order. Vehicle is not authorized for operation.'
      };
    }
    // 3. INVALID / EXPIRED: Red background, Red status icon. Clearly display actual result.
    else if (['EXPIRED', 'INVALID', 'FAILED', 'REJECTED'].includes(status)) {
      return {
        bg: 'bg-[#FEF2F2] border-[#FECACA]',
        text: 'text-[#991B1B]',
        icon: XCircle,
        title: 'Registration Expired / Invalid',
        summary: result.message || result.verificationMessage || 'Vehicle registration is expired or marked invalid in the registry.'
      };
    }
    // 4. NOT FOUND / UNREGISTERED: Red-tinted badge/card. Clearly identify vehicle not found.
    else if (['UNREGISTERED', 'NOT_FOUND', 'VERIFIED_NOT_FOUND', 'UNKNOWN'].includes(status) || result.classification === 'UNREGISTERED_VEHICLE') {
      return {
        bg: 'bg-[#FEF2F2] border-[#FECACA]',
        text: 'text-[#991B1B]',
        icon: HelpCircle,
        title: 'Vehicle Not Found in Registry (Unregistered)',
        summary: result.message || result.verificationMessage || 'No matching record exists for this registration number in the state vehicle registry.'
      };
    }
    // 5. MALFORMED / INVALID FORMAT: Red-tinted badge. Clearly identify format problem.
    else if (['MALFORMED', 'INVALID_FORMAT', 'INVALID_STRUCTURE'].includes(status) || result.classification === 'INVALID_STRUCTURE') {
      return {
        bg: 'bg-[#FEF2F2] border-[#FECACA]',
        text: 'text-[#991B1B]',
        icon: AlertOctagon,
        title: 'Invalid Registration Syntax (Malformed)',
        summary: result.message || result.verificationMessage || 'The input number does not conform to standardized Indian vehicle registration syntax rules.'
      };
    }
    // 6. DATABASE ERROR / SERVICE UNAVAILABLE: Red error styling. Never display as successful.
    else {
      return {
        bg: 'bg-[#FEF2F2] border-[#FECACA]',
        text: 'text-[#991B1B]',
        icon: AlertOctagon,
        title: 'Verification System / Database Error',
        summary: result.message || result.verificationMessage || 'A service error occurred while querying the vehicle registry.'
      };
    }
  };

  const theme = getStatusTheme();
  const Icon = theme.icon;

  return (
    <>
      <div className="card-elegant overflow-hidden text-left shadow-lg no-print">
        {/* Status Header Banner */}
        <div className={`p-6 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${theme.bg}`}>
          <div className="flex items-center gap-3.5">
            <div className={`w-12 h-12 rounded-xl flex items-center justify-center border shrink-0 bg-[var(--bg-card)] ${theme.text} border-current/20 shadow-sm`}>
              <Icon className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <StatusBadge status={result.verification_status || result.status} size="md" />
                {result.classification && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[var(--bg-card)] text-blue-400 border border-blue-500/30">
                    {result.classification}
                  </span>
                )}
                {result.blockchainStatus && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[var(--bg-card)] text-indigo-400 border border-indigo-500/20">
                    CHAIN: {result.blockchainStatus}
                  </span>
                )}
              </div>
              <h3 className="text-base font-bold text-[var(--text-main)] mt-1">{theme.title}</h3>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-center flex-wrap">
            {onVerifyAnother && (
              <button
                onClick={onVerifyAnother}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--bg-card)] hover:bg-blue-500/10 border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-main)] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-blue-400" />
                <span>Verify Another</span>
              </button>
            )}
            <button
              onClick={() => setShowReportPreview(true)}
              className="px-3 py-1.5 rounded-xl bg-[var(--bg-card)] hover:bg-blue-500/10 border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-main)] flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Inspect Official A4 Verification Report"
            >
              <FileText className="w-3.5 h-3.5 text-blue-400" />
              <span>View Official Report</span>
            </button>
            <button
              onClick={() => window.print()}
              className="px-3.5 py-1.5 rounded-xl gradient-btn-primary text-xs font-semibold text-white flex items-center gap-1.5 shadow-sm hover:opacity-95 transition-all cursor-pointer"
              title="Print Dedicated A4 Verification Document"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Report</span>
            </button>
          </div>
        </div>

      <div className="p-6 space-y-6">
        {/* Verification Summary */}
        <p className="text-xs text-[var(--text-main)] leading-relaxed bg-[var(--bg-app)] p-4 rounded-xl border border-[var(--border-subtle)]">
          {theme.summary}
        </p>

        {/* Primary Identifier & Metadata Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-[var(--bg-app)] p-4 rounded-xl border border-[var(--border-subtle)]">
            <p className="text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-1">
              Vehicle Registration Identifier
            </p>
            <div className="flex items-center justify-between">
              <span className="text-xl font-mono font-bold text-blue-400 tracking-wider">
                {result.maskedPlate || result.registration_number || '••••••••'}
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-[var(--bg-card)] text-[var(--text-muted)] border border-[var(--border-subtle)]">
                {result.inputMode === 'ocr' ? 'ANPR OCR' : 'MANUAL INPUT'}
              </span>
            </div>
            <p className="text-[10px] text-[var(--text-muted)] mt-2 flex items-center gap-1">
              <Lock className="w-3 h-3 text-blue-400" />
              Preserving Privacy: Characters verified against authoritative ledger
            </p>
          </div>

          <div className="bg-[var(--bg-app)] p-4 rounded-xl border border-[var(--border-subtle)]">
            <p className="text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-1">
              Authoritative Verification Source
            </p>
            <p className="text-sm font-semibold text-[var(--text-main)]">
              {result.authoritativeSource || 'State Transport Authority (Vehicle Registry Database)'}
            </p>
            <p className="text-[10px] text-[var(--text-muted)] mt-2 font-mono">
              Timestamp: {result.timestamp ? new Date(result.timestamp).toLocaleString() : 'N/A'}
            </p>
            {result.correlation_id && (
              <p className="text-[10px] text-[var(--text-muted)] font-mono mt-1 truncate" title={result.correlation_id}>
                Correlation ID: <span className="text-[var(--text-secondary)] select-all">{result.correlation_id}</span>
              </p>
            )}
          </div>
        </div>

        {/* Permitted Vehicle Specifications (Zero PII Exposed) */}
        {result.permittedDetails && (
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-3 flex items-center gap-1.5">
              <Car className="w-4 h-4 text-blue-400" />
              Permitted Vehicle Specifications (Non-Confidential)
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-[var(--bg-app)] p-3 rounded-xl border border-[var(--border-subtle)]">
                <span className="text-[10px] uppercase font-semibold text-[var(--text-muted)] block mb-0.5">Vehicle Class</span>
                <span className="text-xs font-bold text-[var(--text-main)] font-mono">
                  {result.permittedDetails.vehicleClass || 'N/A'}
                </span>
              </div>
              <div className="bg-[var(--bg-app)] p-3 rounded-xl border border-[var(--border-subtle)]">
                <span className="text-[10px] uppercase font-semibold text-[var(--text-muted)] block mb-0.5">Fuel Type</span>
                <span className="text-xs font-bold text-[var(--text-main)] font-mono flex items-center gap-1">
                  <Fuel className="w-3 h-3 text-blue-400" />
                  {result.permittedDetails.fuelType || 'N/A'}
                </span>
              </div>
              <div className="bg-[var(--bg-app)] p-3 rounded-xl border border-[var(--border-subtle)]">
                <span className="text-[10px] uppercase font-semibold text-[var(--text-muted)] block mb-0.5">Issuing Authority</span>
                <span className="text-xs font-bold text-[var(--text-main)] truncate block" title={result.permittedDetails.issuingRto}>
                  {result.permittedDetails.issuingRto || 'N/A'}
                </span>
              </div>
              <div className="bg-[var(--bg-app)] p-3 rounded-xl border border-[var(--border-subtle)]">
                <span className="text-[10px] uppercase font-semibold text-[var(--text-muted)] block mb-0.5">Fitness Expiry</span>
                <span className="text-xs font-bold text-[var(--text-main)] font-mono">
                  {result.permittedDetails.fitnessExpiry || 'N/A'}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Owner Privacy Protection Guarantee Notice */}
        <div className="p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
          <div className="text-xs">
            <span className="font-semibold text-blue-400 block mb-0.5">Privacy Protection Active:</span>
            <span className="text-[var(--text-secondary)]">
              Zero owner personal information (Name, Phone, Address, Confidential VIN) is exposed to field verifiers. Verification is conducted via one-way salted cryptographic commitments.
            </span>
          </div>
        </div>

        {/* Technical Blockchain & Cryptographic Details Toggle */}
        <div className="border-t border-[var(--border-subtle)] pt-4">
          <button
            onClick={() => setShowTechnicalDetails(prev => !prev)}
            className="w-full flex items-center justify-between text-xs font-semibold text-[var(--text-muted)] hover:text-blue-400 transition-colors py-1 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Blocks className="w-4 h-4 text-blue-400" />
              Cryptographic Commitment & Blockchain Proof
            </span>
            {showTechnicalDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showTechnicalDetails && (
            <div className="mt-3 space-y-3 bg-[var(--bg-app)] p-4 rounded-xl border border-[var(--border-subtle)] font-mono text-[11px]">
              <div>
                <span className="text-[var(--text-muted)] block text-[10px] uppercase font-sans font-semibold mb-1">
                  HMAC-SHA-256 Protected Identifier
                </span>
                <div className="flex items-center justify-between bg-[var(--bg-card)] p-2.5 rounded-lg border border-[var(--border-subtle)]">
                  <span className="text-blue-400 truncate pr-2">{result.protectedId || 'N/A (Ineligible / Suppressed)'}</span>
                  {result.protectedId && (
                    <button
                      onClick={() => handleCopyId(result.protectedId)}
                      className="text-[var(--text-muted)] hover:text-blue-400 shrink-0 cursor-pointer"
                      title="Copy hash"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-blue-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>
              </div>

              {result.commitmentHash && (
                <div>
                  <span className="text-[var(--text-muted)] block text-[10px] uppercase font-sans font-semibold mb-1">
                    Salted SHA-256 Commitment Hash
                  </span>
                  <div className="flex items-center justify-between bg-[var(--bg-card)] p-2.5 rounded-lg border border-[var(--border-subtle)]">
                    <span className="text-blue-400 truncate pr-2">{result.commitmentHash}</span>
                    <button
                      onClick={() => handleCopyId(result.commitmentHash!)}
                      className="text-[var(--text-muted)] hover:text-blue-400 shrink-0 cursor-pointer"
                      title="Copy commitment hash"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {result.sessionNonce && (
                <div>
                  <span className="text-[var(--text-muted)] block text-[10px] uppercase font-sans font-semibold mb-1">
                    Session Nonce (Atomic Replay Protection)
                  </span>
                  <div className="flex items-center justify-between bg-[var(--bg-card)] p-2.5 rounded-lg border border-[var(--border-subtle)]">
                    <span className="text-indigo-400 truncate pr-2">{result.sessionNonce}</span>
                    <button
                      onClick={() => handleCopyId(result.sessionNonce!)}
                      className="text-[var(--text-muted)] hover:text-blue-400 shrink-0 cursor-pointer"
                      title="Copy session nonce"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <div>
                <span className="text-[var(--text-muted)] block text-[10px] uppercase font-sans font-semibold mb-1">
                  Blockchain Transaction Reference (On-Chain Proof)
                </span>
                <div className="flex items-center justify-between bg-[var(--bg-card)] p-2.5 rounded-lg border border-[var(--border-subtle)]">
                  <span className="text-indigo-400 truncate pr-2">
                    {result.txReference || result.traceableReference || 'N/A (Pending Settlement)'}
                  </span>
                  {result.txReference && !result.txReference.startsWith('N/A') && (
                    <button
                      onClick={() => handleCopyId(result.txReference)}
                      className="text-[var(--text-muted)] hover:text-blue-400 shrink-0 cursor-pointer"
                      title="Copy transaction hash"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[10px] text-[var(--text-muted)] font-sans pt-1">
                <div>
                  <span className="text-[var(--text-muted)]">Consensus Status:</span>{' '}
                  <span className="text-[var(--text-main)] font-mono font-semibold">
                    {result.blockchainStatus === 'CONFIRMED' ? 'Confirmed On-Chain' : result.blockchainStatus === 'PENDING' ? 'Pending Settlement' : 'Off-Chain Verified'}
                  </span>
                </div>
                <div>
                  <span className="text-[var(--text-muted)]">Query Unlinkability:</span>{' '}
                  <span className="text-blue-400 font-semibold">Active (Ephemeral Freshness)</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>

      {/* Formal A4 Document (Strictly isolated: only rendered/visible when printing) */}
      <div className="print-only">
        <VehicleVerificationReport result={result} />
      </div>

      {/* On-screen preview modal to inspect the formal A4 report */}
      {showReportPreview && (
        <Modal
          isOpen={showReportPreview}
          onClose={() => setShowReportPreview(false)}
          title="Official Verification Report Preview"
          subtitle="Statutory A4 Document Layout (Times New Roman)"
          maxWidth="4xl"
        >
          <div className="p-4 bg-gray-100 dark:bg-gray-900 rounded-xl overflow-y-auto max-h-[75vh]">
            <VehicleVerificationReport result={result} />
          </div>
          <div className="p-4 border-t border-[var(--border-subtle)] flex justify-end gap-3 no-print">
            <button
              onClick={() => setShowReportPreview(false)}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-[var(--text-secondary)] bg-[var(--bg-app)] hover:bg-gray-200 dark:hover:bg-gray-800 transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              onClick={() => {
                setShowReportPreview(false);
                setTimeout(() => window.print(), 150);
              }}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-white gradient-btn-primary flex items-center gap-2 cursor-pointer shadow-sm"
            >
              <Printer className="w-4 h-4" />
              <span>Print A4 Document</span>
            </button>
          </div>
        </Modal>
      )}
    </>
  );
};
