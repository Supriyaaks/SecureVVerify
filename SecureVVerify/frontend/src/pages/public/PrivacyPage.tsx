import React from 'react';
import {
  Lock,
  Cpu,
  Database,
  Users,
  EyeOff,
  AlertTriangle,
  Workflow
} from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';

export const PrivacyPage: React.FC = () => {
  const steps = [
    {
      num: '1',
      title: 'Input Capture',
      desc: 'User uploads an image, captures a live snapshot, or inputs the alphanumeric characters manually.'
    },
    {
      num: '2',
      title: 'ANPR / OCR Isolation',
      desc: 'Optical recognition isolates the rectangular plate area and reads the alphanumeric character glyphs.'
    },
    {
      num: '3',
      title: 'Format Validation',
      desc: 'A deterministic syntax parser verifies that the sequence conforms to state transport format rules.'
    },
    {
      num: '4',
      title: 'Identifier Protection',
      desc: 'A salted cryptographic commitment (hash + client nonce) is computed to disguise the identifier in transit.'
    },
    {
      num: '5',
      title: 'Permissioned Ledger Query',
      desc: 'The cryptographic commitment is evaluated against authorized smart contract records on the blockchain.'
    },
    {
      num: '6',
      title: 'Tamper-Resistant Audit',
      desc: 'The transaction reference and consensus state are verified across peer validator nodes.'
    },
    {
      num: '7',
      title: 'Privacy-Filtered Response',
      desc: 'Only permitted roadworthiness attributes (fuel type, class, RTO) are returned. Owner PII is never exposed.'
    }
  ];

  return (
    <div className="space-y-12 max-w-4xl mx-auto py-2">
      {/* Title */}
      <div className="space-y-2">
        <span className="text-xs uppercase tracking-wider font-semibold text-[#243044] bg-[#FFF9E5] border border-[#E8DFC1] px-3.5 py-1 rounded-full">
          Educational Whitepaper & Architecture
        </span>
        <h1 className="text-3xl sm:text-4xl font-serif font-bold text-[#243044]">
          Privacy-Preserving Vehicle Number Verification
        </h1>
        <p className="text-xs sm:text-sm text-[#526174] max-w-2xl leading-relaxed">
          How VeraPlate combines optical number plate extraction with cryptographic commitments and distributed multi-approval consensus to eliminate counterfeit plates while respecting citizen privacy.
        </p>
      </div>

      {/* Visual End-to-End Pipeline Diagram */}
      <section className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-6 sm:p-8 shadow-xs space-y-6">
        <div className="flex items-center gap-2">
          <Workflow className="w-5 h-5 text-[#4A8EB8]" />
          <h2 className="text-lg font-serif font-semibold text-[#243044]">
            Architectural Request Lifecycle
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {steps.map(step => (
            <div
              key={step.num}
              className="bg-[#FFF9E5]/50 p-4 rounded-2xl border border-[#E8DFC1] space-y-2 hover:bg-[#FFF9E5] transition-colors"
            >
              <div className="w-6 h-6 rounded-full bg-[#FFF1A8] text-[#243044] border border-[#E8DFC1] text-xs font-bold flex items-center justify-center">
                {step.num}
              </div>
              <h3 className="font-serif font-semibold text-xs text-[#243044]">
                {step.title}
              </h3>
              <p className="text-xs text-[#526174] leading-relaxed">
                {step.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Structured Conceptual Breakdown in Curated Editorial Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Concept 1: What is ANPR/OCR */}
        <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-6 shadow-xs space-y-3 hover:shadow-sm transition-shadow">
          <div className="w-10 h-10 rounded-2xl bg-[#FFE58A]/40 text-[#243044] border border-[#E8D450] flex items-center justify-center">
            <Cpu className="w-5 h-5" />
          </div>
          <h3 className="text-base font-serif font-bold text-[#243044]">
            What is ANPR / OCR?
          </h3>
          <p className="text-xs text-[#526174] leading-relaxed">
            Automatic Number Plate Recognition (ANPR) uses computer vision models (such as YOLO or Contour Detection) to locate the physical retro-reflective plate in an image, followed by Optical Character Recognition (OCR, e.g. Tesseract or CRNN) to read the alphanumeric characters. In this prototype, OCR accuracy depends on image resolution, contrast, and illumination.
          </p>
        </div>

        {/* Concept 2: Format vs Verification */}
        <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-6 shadow-xs space-y-3 hover:shadow-sm transition-shadow">
          <div className="w-10 h-10 rounded-2xl bg-[#F4C6AD]/60 text-[#243044] border border-[#F4C6AD] flex items-center justify-center">
            <AlertTriangle className="w-5 h-5 text-[#C05638]" />
          </div>
          <h3 className="text-base font-serif font-bold text-[#243044]">
            Format Validation vs. Genuine Registration
          </h3>
          <p className="text-xs text-[#526174] leading-relaxed">
            A syntax regex (e.g. <code>[A-Z]{'{2}'}[0-9]{'{2}'}...</code>) checks only whether characters resemble a plausible state sequence. Anyone can print a syntactically valid number plate on metal. True verification requires confirming that the cryptographic commitment has been issued and remains active on the authorized ledger.
          </p>
        </div>

        {/* Concept 3: Why Owner Info Remains Private */}
        <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-6 shadow-xs space-y-3 hover:shadow-sm transition-shadow">
          <div className="w-10 h-10 rounded-2xl bg-[#F4D5DE]/70 text-[#243044] border border-[#F4D5DE] flex items-center justify-center">
            <Lock className="w-5 h-5 text-[#243044]" />
          </div>
          <h3 className="text-base font-serif font-bold text-[#243044]">
            Why Owner Information Must Remain Private
          </h3>
          <p className="text-xs text-[#526174] leading-relaxed">
            Vehicle registration lookups often leak sensitive Personally Identifiable Information (PII) including owner names, phone numbers, and residential home addresses, enabling stalking, harassment, and identity theft. VeraPlate applies selective disclosure: verifiers confirm roadworthiness without discovering who owns the vehicle.
          </p>
        </div>

        {/* Concept 4: Protected Identifier */}
        <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-6 shadow-xs space-y-3 hover:shadow-sm transition-shadow">
          <div className="w-10 h-10 rounded-2xl bg-[#DCEEFF] text-[#243044] border border-[#FFF1A8] flex items-center justify-center">
            <EyeOff className="w-5 h-5 text-[#4A8EB8]" />
          </div>
          <h3 className="text-base font-serif font-bold text-[#243044]">
            What is a Protected Identifier?
          </h3>
          <p className="text-xs text-[#526174] leading-relaxed">
            Rather than broadcasting raw registration strings across the network, the client generates a cryptographic commitment (e.g. <code>SHA-256(plate || salt || nonce)</code>). <em>Note:</em> While a fresh nonce guarantees request freshness and prevents replay attacks, unlinkability across multiple queries requires pairing with zero-knowledge proofs (ZKP) or blinded signatures.
          </p>
        </div>

        {/* Concept 5: Why Permissioned Blockchain */}
        <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-6 shadow-xs space-y-3 hover:shadow-sm transition-shadow">
          <div className="w-10 h-10 rounded-2xl bg-[#FFF1A8]/50 text-[#243044] border border-[#E8DFC1] flex items-center justify-center">
            <Database className="w-5 h-5 text-[#4A8EB8]" />
          </div>
          <h3 className="text-base font-serif font-bold text-[#243044]">
            Why a Permissioned Blockchain?
          </h3>
          <p className="text-xs text-[#526174] leading-relaxed">
            A traditional centralized database allows a single corrupted administrator to secretly alter records or backdate revocations. A permissioned consortium blockchain (e.g. Hyperledger Fabric or private Ethereum) ensures an immutable, tamper-evident audit trail where multiple regional authorities co-validate state transitions.
          </p>
        </div>

        {/* Concept 6: Multi-Approval Authorization */}
        <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-6 shadow-xs space-y-3 hover:shadow-sm transition-shadow">
          <div className="w-10 h-10 rounded-2xl bg-[#FFF9E5] text-[#243044] border border-[#E8DFC1] flex items-center justify-center">
            <Users className="w-5 h-5 text-[#243044]" />
          </div>
          <h3 className="text-base font-serif font-bold text-[#243044]">
            What is Multi-Approval Authorization?
          </h3>
          <p className="text-xs text-[#526174] leading-relaxed">
            High-impact administrative changes—such as revoking a commercial vehicle permit or cancelling a registration—cannot be enacted by a single person. VeraPlate enforces an M-of-N threshold multisig rule (2 approvals required out of 3 authorized transport inspectors) before any state transition is committed.
          </p>
        </div>
      </div>

      {/* Critical System Limitations */}
      <section className="bg-[#FFF9E5]/70 rounded-3xl border border-[#F4C6AD] p-6 sm:p-8 space-y-3 shadow-xs">
        <div className="flex items-center gap-2 text-[#C05638]">
          <AlertTriangle className="w-5 h-5" />
          <h3 className="font-serif font-bold text-base text-[#243044]">
            System Boundaries: What an Image Alone Cannot Determine
          </h3>
        </div>
        <p className="text-xs text-[#526174] leading-relaxed">
          It is crucial to recognize that optical plate recognition and digital blockchain verification cannot definitively determine if a vehicle is a physical clone. If a counterfeiter manufactures an identical metal plate bearing the genuine number of another valid vehicle of the same model and color, the digital ledger will confirm the plate is valid. Physical chassis inspection (VIN stamping), RF/RFID High-Security Registration Plate (HSRP) cryptographic chips, and dual-geofence scan telemetry are required to detect physical cloning.
        </p>
      </section>

      {/* Academic Disclaimer Callout */}
      <div className="p-5 rounded-3xl bg-[#FFFFFF] border border-[#E8DFC1] text-xs text-[#526174] space-y-2 shadow-2xs">
        <h4 className="font-semibold text-[#243044]">
          Academic College Mini Project Prototype Disclaimer
        </h4>
        <p className="leading-relaxed">
          {APP_CONFIG.academicProjectInfo.disclaimer} This demonstration focuses on the frontend user experience and cryptographic workflows designed for Person 4 of the team.
        </p>
      </div>
    </div>
  );
};
