import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Search,
  Eye,
  Lock,
  CheckCircle2,
  Users,
  FileCheck,
  ChevronRight,
  ScanLine,
  Database,
  Info,
  Sparkles
} from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import { Button } from '../../components/common/Button';

export const HomePage: React.FC = () => {
  const navigate = useNavigate();

  const features = [
    {
      icon: ScanLine,
      iconBg: 'bg-[#FFE58A]/40 text-[#243044]',
      badge: 'Step 01',
      title: 'Automatic Number-Plate Recognition',
      desc: 'Optical character extraction isolates plate contours and normalizes registration syntax across standard state and Bharat series formats.'
    },
    {
      icon: CheckCircle2,
      iconBg: 'bg-[#FFF1A8]/50 text-[#243044]',
      badge: 'Step 02',
      title: 'Registration Status Verification',
      desc: 'Cross-verifies vehicle roadworthiness, fitness certification, fuel type, and active status against authorized ledger commitments.'
    },
    {
      icon: Lock,
      iconBg: 'bg-[#F4D5DE]/60 text-[#243044]',
      badge: 'Privacy Core',
      title: 'Privacy-Preserving Identification',
      desc: 'Cryptographic salted commitments ensure sensitive citizen identities, residential addresses, and phone numbers are never stored or exposed.'
    },
    {
      icon: Database,
      iconBg: 'bg-[#F8E7A1]/60 text-[#243044]',
      badge: 'Audit Trail',
      title: 'Blockchain-Backed Auditability',
      desc: 'Distributed ledger architecture logs state transitions and queries, preventing retrospective tampering or unauthorized record modifications.'
    },
    {
      icon: Users,
      iconBg: 'bg-[#DCEEFF] text-[#243044]',
      badge: 'Governance',
      title: 'Secure Multi-Approval Workflows',
      desc: 'High-impact administrative actions like permit revocation require 2-of-3 threshold consensus among authorized regional transport inspectors.'
    },
    {
      icon: FileCheck,
      iconBg: 'bg-[#F4C6AD]/60 text-[#243044]',
      badge: 'Verifiable Proof',
      title: 'Transparent Verification Reports',
      desc: 'Clear, structured outcomes (Valid, Revoked, Unregistered, Needs Review) formatted with cryptographic proofs and print-ready audit references.'
    }
  ];

  const workflowSteps = [
    { step: '01', title: 'Input Acquisition', desc: 'Upload plate image, capture live snapshot, or enter characters' },
    { step: '02', title: 'ANPR / OCR Extraction', desc: 'Isolates characters and evaluates optical confidence' },
    { step: '03', title: 'Format Validation', desc: 'Validates pattern against state, BH series, or diplomatic rules' },
    { step: '04', title: 'Identifier Protection', desc: 'Computes salted cryptographic commitment hash' },
    { step: '05', title: 'Authorized Ledger Query', desc: 'Checks commitment against permissioned blockchain state' },
    { step: '06', title: 'Privacy-Filtered Report', desc: 'Renders roadworthiness status without exposing owner PII' }
  ];

  return (
    <div className="space-y-16 py-4">
      {/* Hero Section — Sunlit Pastel Mood Board Canvas */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#FFF9E5]/80 via-[#FFFFFF] to-[#DCEEFF]/40 border border-[#E8DFC1] p-8 sm:p-12 lg:p-16 shadow-xs">
        {/* Soft Background Pastel Shapes */}
        <div className="absolute -top-12 -right-12 w-64 h-64 rounded-full bg-[#FFE58A]/20 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 -left-12 w-72 h-72 rounded-full bg-[#FFF1A8]/30 blur-3xl pointer-events-none" />
        <div className="absolute top-1/2 right-1/4 w-48 h-48 rounded-full bg-[#F4D5DE]/20 blur-2xl pointer-events-none" />

        <div className="relative z-10 max-w-3xl space-y-6">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#FFFFFF] border border-[#E8DFC1] text-xs font-semibold text-[#243044] shadow-2xs">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FFE58A] border border-[#E8D450] animate-pulse" />
            <span>{APP_CONFIG.brandName} Privacy Verification Protocol</span>
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-serif font-bold text-[#243044] tracking-tight leading-[1.15]">
            A smarter way to verify vehicle identities.
            <span className="block text-[#526174] italic font-normal text-3xl sm:text-4xl lg:text-5xl mt-2">
              Protect every citizen's privacy.
            </span>
          </h1>

          <p className="text-base sm:text-lg text-[#526174] max-w-2xl leading-relaxed">
            A blockchain-backed architecture for detecting invalid, counterfeit, and revoked vehicle registration numbers while keeping citizen personal information strictly confidential.
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <Button
              variant="primary"
              size="lg"
              leftIcon={<Search className="w-5 h-5 text-[#243044]" />}
              onClick={() => navigate('/verify')}
            >
              Verify a Vehicle
            </Button>
            <Button
              variant="secondary"
              size="lg"
              rightIcon={<ChevronRight className="w-4 h-4 text-[#243044]" />}
              onClick={() => navigate('/privacy')}
            >
              How It Works
            </Button>
          </div>

          <div className="pt-4 flex items-center gap-6 text-xs text-[#526174] flex-wrap">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#4A8EB8]" />
              <span>Zero-knowledge commitments</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#4A8EB8]" />
              <span>2-of-3 Multisig RTO consensus</span>
            </div>
          </div>
        </div>

        {/* Decorative Editorial Scrapbook Hero Card */}
        <div className="mt-10 lg:mt-0 lg:absolute lg:right-10 lg:top-1/2 lg:-translate-y-1/2 w-full lg:w-96 relative z-10">
          <div className="bg-[#FFFFFF]/95 backdrop-blur-md rounded-3xl border border-[#E8DFC1] p-6 shadow-md space-y-4 transform lg:rotate-1 hover:rotate-0 transition-transform duration-300">
            {/* Top Floating Badges */}
            <div className="flex items-center justify-between border-b border-[#E8DFC1] pb-3.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#4A8EB8]" />
                <span className="text-xs font-semibold text-[#243044]">
                  Sample Plate Scan
                </span>
              </div>
              <span className="text-[10px] font-mono bg-[#E3F2E6] text-[#25603A] border border-[#A3D3AD] px-2.5 py-0.5 rounded-full font-semibold">
                ACTIVE & MATCHED
              </span>
            </div>

            {/* Visual Number Plate graphic */}
            <div className="bg-[#FFF9E5] border-2 border-[#243044] rounded-2xl p-4 flex items-center justify-between shadow-2xs">
              <div className="flex items-center gap-2.5">
                <span className="bg-[#FFF1A8] text-[#243044] text-[10px] font-bold px-2 py-0.5 rounded-md border border-[#E8DFC1]">
                  IND
                </span>
                <span className="font-mono text-xl sm:text-2xl font-bold tracking-widest text-[#243044]">
                  KA 03 •••• 1234
                </span>
              </div>
              <Lock className="w-4 h-4 text-[#243044]" />
            </div>

            {/* Floating stickers */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-medium bg-[#FFF9E5] text-[#243044] px-2.5 py-1 rounded-full border border-[#E8DFC1]">
                Privacy first
              </span>
              <span className="text-[10px] font-medium bg-[#DCEEFF] text-[#243044] px-2.5 py-1 rounded-full border border-[#FFF1A8]">
                Salted hash check
              </span>
              <span className="text-[10px] font-medium bg-[#F4D5DE]/70 text-[#243044] px-2.5 py-1 rounded-full border border-[#F4D5DE]">
                Zero PII
              </span>
            </div>

            <div className="space-y-2 text-xs text-[#526174] pt-1 border-t border-[#E8DFC1]/60">
              <div className="flex justify-between">
                <span>Classification:</span>
                <span className="font-medium text-[#243044]">Light Motor Vehicle (Petrol)</span>
              </div>
              <div className="flex justify-between">
                <span>Jurisdiction:</span>
                <span className="font-medium text-[#243044]">KA-03 Indiranagar, Bengaluru</span>
              </div>
              <div className="flex justify-between">
                <span>Owner Privacy:</span>
                <span className="font-medium text-[#25603A]">Protected (Zero PII Exposed)</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Crucial Distinctions Notice: Screening vs Official Verification */}
      <section className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-6 sm:p-8 shadow-xs flex items-start gap-4">
        <div className="w-10 h-10 rounded-2xl bg-[#DCEEFF] text-[#243044] flex items-center justify-center shrink-0 mt-0.5 border border-[#FFF1A8]">
          <Info className="w-5 h-5 text-[#4A8EB8]" />
        </div>
        <div className="space-y-1 text-xs">
          <h3 className="font-serif font-bold text-sm sm:text-base text-[#243044]">
            Digital Screening vs. Official Physical Inspection
          </h3>
          <p className="text-[#526174] leading-relaxed">
            VeraPlate performs non-invasive digital screening by evaluating optical plate characters and querying cryptographic commitments. 
            An unmatched or non-conforming result flags anomalies for manual inquiry, but does <em>not</em> independently prove a vehicle is counterfeit. 
            Likewise, a matching digital status confirms regulatory standing but cannot detect physical plate cloning without chassis VIN inspection.
          </p>
        </div>
      </section>

      {/* Feature Section — Pinterest Editorial Cards */}
      <section className="space-y-6">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <span className="text-xs uppercase tracking-wider font-semibold text-[#243044] bg-[#FFF9E5] border border-[#E8DFC1] px-3.5 py-1 rounded-full">
            Core Architecture
          </span>
          <h2 className="text-2xl sm:text-3xl font-serif font-bold text-[#243044]">
            Engineered for Security, Trust, and Privacy
          </h2>
          <p className="text-xs sm:text-sm text-[#526174]">
            Combines optical plate parsing with privacy-preserving commitments and distributed consensus.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {features.map((feat, i) => {
            const Icon = feat.icon;
            return (
              <div
                key={i}
                className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-6 shadow-xs hover:border-[#D7BFA8] hover:shadow-sm hover:-translate-y-0.5 transition-all duration-200 group flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className={`w-11 h-11 rounded-2xl ${feat.iconBg} border border-[#E8DFC1] flex items-center justify-center transition-transform group-hover:scale-105`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-[10px] font-mono text-[#526174] bg-[#FFF9E5] px-2.5 py-0.5 rounded-full border border-[#E8DFC1]">
                      {feat.badge}
                    </span>
                  </div>
                  <h3 className="text-base font-serif font-semibold text-[#243044] mb-2">
                    {feat.title}
                  </h3>
                  <p className="text-xs text-[#526174] leading-relaxed">
                    {feat.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* How It Works Sequential Workflow */}
      <section className="bg-[#FFF9E5]/60 rounded-3xl border border-[#E8DFC1] p-8 sm:p-12 shadow-xs">
        <div className="max-w-2xl mb-8 space-y-2">
          <span className="text-xs uppercase tracking-wider font-semibold text-[#526174] bg-[#FFFFFF] border border-[#E8DFC1] px-3 py-1 rounded-full">
            End-to-End Workflow
          </span>
          <h2 className="text-2xl sm:text-3xl font-serif font-bold text-[#243044]">
            From Plate Capture to Cryptographic Assurance
          </h2>
          <p className="text-xs sm:text-sm text-[#526174]">
            The sequential lifecycle that safeguards public privacy while providing verifiable roadworthiness checks.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {workflowSteps.map(step => (
            <div
              key={step.step}
              className="bg-[#FFFFFF] rounded-3xl p-5 border border-[#E8DFC1] shadow-2xs space-y-2 hover:shadow-xs hover:-translate-y-0.5 transition-all"
            >
              <span className="font-serif text-2xl font-bold text-[#D7BFA8]">
                {step.step}
              </span>
              <h4 className="font-serif font-semibold text-sm text-[#243044]">
                {step.title}
              </h4>
              <p className="text-xs text-[#526174] leading-relaxed">
                {step.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Dual Portal Distinction: Public Verifier vs Authorized RTO */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-8 shadow-xs space-y-4 hover:shadow-sm transition-shadow">
          <div className="w-11 h-11 rounded-2xl bg-[#FFE58A]/40 text-[#243044] border border-[#E8D450] flex items-center justify-center font-bold">
            <Eye className="w-5 h-5" />
          </div>
          <h3 className="text-xl font-serif font-semibold text-[#243044]">
            Public Verifier Experience
          </h3>
          <p className="text-xs sm:text-sm text-[#526174] leading-relaxed">
            Accessible by citizens, toll operators, and insurance adjusters. Verifies whether a number plate matches an active, revoked, or suspicious registration without exposing private owner records.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/verify')}
          >
            Launch Public Verifier
          </Button>
        </div>

        <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-8 shadow-xs space-y-4 hover:shadow-sm transition-shadow">
          <div className="w-11 h-11 rounded-2xl bg-[#FFF1A8]/60 text-[#243044] border border-[#E8DFC1] flex items-center justify-center font-bold">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h3 className="text-xl font-serif font-semibold text-[#243044]">
            Authorized RTO Administration
          </h3>
          <p className="text-xs sm:text-sm text-[#526174] leading-relaxed">
            Restricted to regional transport officers. Allows proposing status updates (e.g. revoking a commercial permit) which require multi-approval consensus before committing to the blockchain.
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => navigate('/admin')}
          >
            Open Admin Dashboard
          </Button>
        </div>
      </section>

      {/* CTA Box — Sunlit Pastel Editorial Panel */}
      <section className="rounded-3xl bg-gradient-to-r from-[#FFF9E5] via-[#F8E7A1]/50 to-[#FFF1A8]/40 border border-[#E8DFC1] text-[#243044] p-8 sm:p-12 text-center space-y-5 shadow-xs">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFFFFF] border border-[#E8DFC1] text-xs font-medium text-[#243044]">
          <Sparkles className="w-3.5 h-3.5 text-[#E68A2E]" />
          Instant Interactive Demo
        </div>
        <h2 className="text-2xl sm:text-3xl font-serif font-bold max-w-xl mx-auto">
          Ready to verify a vehicle number plate?
        </h2>
        <p className="text-xs sm:text-sm text-[#526174] max-w-md mx-auto">
          Test any of the 6 verification outcomes using our instant preset scenarios, camera capture, or manual input.
        </p>
        <div className="pt-2">
          <Button
            variant="primary"
            size="lg"
            leftIcon={<Search className="w-4 h-4 text-[#243044]" />}
            onClick={() => navigate('/verify')}
          >
            Start Verification Now
          </Button>
        </div>
      </section>
    </div>
  );
};
