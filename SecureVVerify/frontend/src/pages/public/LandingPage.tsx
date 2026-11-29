import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  ShieldCheck,
  Camera,
  ScanText,
  Database,
  Lock,
  KeyRound,
  FileCheck2,
  Blocks,
  Upload,
  Cpu,
  CheckCircle2,
  EyeOff,
  MonitorCheck,
  ArrowRight,
  Menu,
  X,
  Mail,
  Building2,
  Shield,
  ChevronRight
} from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const LandingPage: React.FC = () => {
  const { isAuthenticated, user } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const dashboardPath =
    user?.role === 'RTO_ADMIN'
      ? '/admin'
      : user?.role === 'RTO_APPROVER'
      ? '/approver'
      : '/verifier';

  const navLinks = [
    { label: 'Home', href: '#home' },
    { label: 'Features', href: '#features' },
    { label: 'How It Works', href: '#how-it-works' },
    { label: 'Security', href: '#security' },
    { label: 'About', href: '#about' },
    { label: 'Contact', href: '#contact' },
  ];

  const features = [
    {
      title: 'ANPR',
      badge: 'Computer Vision',
      description: 'Automated License Plate Detection locates vehicle registration plates from uploaded checkpoint and patrol imagery with bounding-box precision.',
      icon: Camera,
      accent: 'from-blue-500/20 to-cyan-500/20 border-blue-500/30 text-[#B18A24]',
    },
    {
      title: 'OCR',
      badge: 'Text Extraction',
      description: 'Optical Character Recognition normalizes regional plate formats, resolves character ambiguity, and computes confidence scores for verification.',
      icon: ScanText,
      accent: 'from-indigo-500/20 to-blue-500/20 border-indigo-500/30 text-indigo-400',
    },
    {
      title: 'Vehicle Registry Verification',
      badge: 'Authoritative Check',
      description: 'Validates registration syntax and checks authoritative state vehicle registry status across active, expired, revoked, and unregistered records.',
      icon: Database,
      accent: 'from-blue-500/20 to-indigo-500/20 border-blue-500/30 text-sky-400',
    },
    {
      title: 'Privacy Protection',
      badge: 'Data Minimization',
      description: 'Masks registration plates in UI and audit views and enforces strict boundary controls so raw plates are never persisted in verification logs.',
      icon: EyeOff,
      accent: 'from-emerald-500/20 to-teal-500/20 border-emerald-500/30 text-emerald-400',
    },
    {
      title: 'Cryptographic Proof',
      badge: 'Integrity Evidence',
      description: 'Generates HMAC-SHA-256 protected identifiers, salted SHA-256 commitments, and single-use session nonces for tamper-evident verification records.',
      icon: KeyRound,
      accent: 'from-blue-500/20 to-cyan-500/20 border-blue-500/30 text-blue-300',
    },
    {
      title: 'Secure Audit Trail',
      badge: 'AES-256-GCM',
      description: 'Encrypts audit preimages with AES-256-GCM authenticated encryption and records traceable correlation references for authorized RTO oversight.',
      icon: FileCheck2,
      accent: 'from-blue-600/20 to-indigo-500/20 border-blue-500/30 text-blue-300',
    },
    {
      title: 'Blockchain Integration',
      badge: 'Pending Settlement',
      description: 'Produces standardized Blockchain Governance settlement contracts with confirmation status tracked truthfully as PENDING until blockchain ledger anchoring is integrated.',
      icon: Blocks,
      accent: 'from-slate-500/20 to-indigo-500/20 border-indigo-400/30 text-indigo-300',
    },
  ];

  const pipelineSteps = [
    {
      step: '01',
      title: 'Upload',
      desc: 'Field verifiers upload a vehicle plate image or enter a registration number.',
      icon: Upload,
    },
    {
      step: '02',
      title: 'Extract',
      desc: 'ANPR & OCR isolate the plate region, normalize text, and score confidence.',
      icon: Cpu,
    },
    {
      step: '03',
      title: 'Verify',
      desc: 'Authoritative registry lookup classifies active, expired, revoked, or unregistered status.',
      icon: CheckCircle2,
    },
    {
      step: '04',
      title: 'Protect',
      desc: 'Privacy engine applies plate masking, HMAC ID, salted commitment, nonce, and AES-256-GCM.',
      icon: Lock,
    },
    {
      step: '05',
      title: 'Display Result',
      desc: 'Presents clear operational status, cryptographic reference, and downloadable report.',
      icon: MonitorCheck,
    },
  ];

  return (
    <div id="home" className="min-h-screen bg-[#FFFDF5] text-[#243044] selection:bg-blue-500/30 selection:text-white">
      {/* Ambient Background Gradients */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-40 left-1/4 w-[520px] h-[520px] rounded-full bg-[#FFF1A8]/25 blur-[140px]" />
        <div className="absolute top-1/3 -right-32 w-[460px] h-[460px] rounded-full bg-[#FFE58A]/20 blur-[140px]" />
      </div>

      {/* Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-[#E8DFC1] bg-[#FFFDF5]/95 backdrop-blur-xl border-b border-[#E8DFC1]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <a href="#home" className="flex items-center gap-3 group">
            <div className="w-9 h-9 rounded-xl bg-[#101D2B] border border-[#17283A] flex items-center justify-center shadow-sm text-[#FFE58A] group-hover:scale-105 transition-transform">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="font-bold text-base tracking-tight text-[#243044] block leading-none">
                SecureVVerify
              </span>
              <span className="text-[10px] font-mono uppercase tracking-widest text-[#B18A24]">
                GovTech Verification
              </span>
            </div>
          </a>

          {/* Desktop Links */}
          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-[#526174]">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="hover:text-white transition-colors py-1"
              >
                {item.label}
              </a>
            ))}
          </nav>

          {/* Desktop Actions */}
          <div className="hidden md:flex items-center gap-3">
            {isAuthenticated ? (
              <NavLink
                to={dashboardPath}
                className="px-4 py-2 rounded-xl bg-[#101D2B] hover:bg-[#17283A] text-[#FFE58A] text-xs font-bold border border-[#B18A24] shadow-md flex items-center gap-1.5 transition-all"
              >
                <span>Open Dashboard</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </NavLink>
            ) : (
              <NavLink
                to="/login"
                className="px-4 py-2 rounded-xl bg-[#101D2B] hover:bg-[#17283A] text-[#FFE58A] text-xs font-bold border border-[#B18A24] shadow-md flex items-center gap-1.5 transition-all"
              >
                <span>Login</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </NavLink>
            )}
          </div>

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden p-2 rounded-xl border border-[#E8DFC1] bg-[#FFF9E5] text-[#243044] cursor-pointer"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[#E8DFC1] bg-[#FFF9E5] px-4 py-4 space-y-2">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="block px-3 py-2 rounded-lg text-sm text-[#526174] hover:text-white hover:bg-[#FFF1A8]/60"
              >
                {item.label}
              </a>
            ))}
            <NavLink
              to={isAuthenticated ? dashboardPath : '/login'}
              onClick={() => setMobileMenuOpen(false)}
              className="mt-2 w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-sm font-semibold flex items-center justify-center gap-2"
            >
              <span>{isAuthenticated ? 'Open Dashboard' : 'Login'}</span>
              <ArrowRight className="w-4 h-4" />
            </NavLink>
          </div>
        )}
      </header>

      <main className="relative z-10">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-20 lg:pt-24 lg:pb-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-7 space-y-6 animate-fade-up">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#FFF1A8] border border-[#FFE58A] text-[#101D2B] text-xs font-semibold">
                <Shield className="w-3.5 h-3.5 text-[#B18A24]" />
                <span>Authoritative Transport Registry & Cryptographic Privacy</span>
              </div>

              <h1 className="text-3xl sm:text-5xl lg:text-[3.25rem] font-extrabold tracking-tight text-[#243044] leading-[1.12]">
                Privacy-First Vehicle Verification, Powered by{' '}
                <span className="bg-gradient-to-r from-[#B18A24] via-[#92400E] to-[#B18A24] bg-clip-text text-transparent">
                  Blockchain Trust
                </span>
              </h1>

              <p className="text-base sm:text-lg text-[#526174] leading-relaxed max-w-2xl">
                Reliable vehicle registration verification through intelligent number plate recognition, authoritative registry checks and privacy-preserving cryptographic proof.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <NavLink
                  to={isAuthenticated ? dashboardPath : '/login'}
                  className="px-6 py-3.5 rounded-xl bg-[#101D2B] hover:bg-[#17283A] text-[#FFE58A] text-sm font-bold border border-[#B18A24] shadow-md flex items-center gap-2 transition-all hover:-translate-y-0.5"
                >
                  <span>Get Started</span>
                  <ArrowRight className="w-4 h-4" />
                </NavLink>
                <a
                  href="#features"
                  className="px-6 py-3.5 rounded-xl border border-[#E8DFC1] bg-[#FFF9E5] hover:bg-[#FFF1A8] text-[#243044] text-sm font-semibold flex items-center gap-2 transition-all"
                >
                  <span>Explore Features</span>
                  <ChevronRight className="w-4 h-4 text-[#B18A24]" />
                </a>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-6 border-t border-[#E8DFC1] max-w-xl">
                <div>
                  <span className="block text-xs font-mono uppercase tracking-wider text-[#B18A24]">ANPR + OCR</span>
                  <span className="text-xs text-[#718096] mt-1 block">Multi-format Indian plates</span>
                </div>
                <div>
                  <span className="block text-xs font-mono uppercase tracking-wider text-indigo-400">HMAC + AES-GCM</span>
                  <span className="text-xs text-[#718096] mt-1 block">Privacy-preserving proofs</span>
                </div>
                <div>
                  <span className="block text-xs font-mono uppercase tracking-wider text-amber-400">Ledger Ready</span>
                  <span className="text-xs text-[#718096] mt-1 block">Settlement status: PENDING</span>
                </div>
              </div>
            </div>

            {/* Architecture Summary Visual Card */}
            <div className="lg:col-span-5 animate-fade-up">
              <div className="rounded-2xl border border-[#E8DFC1] bg-[#FFFFFF] p-6 shadow-2xl shadow-blue-950/50 space-y-4">
                <div className="flex items-center justify-between border-b border-[#E8DFC1] pb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-[#B18A24]">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#243044]">Verification Pipeline</p>
                      <p className="text-[11px] font-mono text-[#718096]">SVV-Gov-v1.0 Contract</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                    Privacy Enforced
                  </span>
                </div>

                <div className="space-y-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[#526174] font-medium">1. ANPR / OCR Extraction</span>
                    <span className="font-mono text-[#B18A24]">Plate + Confidence</span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[#526174] font-medium">2. Authoritative Registry</span>
                    <span className="font-mono text-emerald-400">VALID / INVALID / REVOKED</span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[#526174] font-medium">3. Cryptographic Layer</span>
                    <span className="font-mono text-indigo-400">HMAC + SHA-256 + Nonce</span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[#526174] font-medium">4. Blockchain Settlement</span>
                    <span className="font-mono text-amber-400">PENDING (Pre-Integration)</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Feature Cards Section */}
        <section id="features" className="border-t border-[#E8DFC1] bg-[#FFF9E5]/60 py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-12">
              <span className="text-xs font-mono uppercase tracking-widest text-[#B18A24] font-semibold">
                Platform Capabilities
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#243044] mt-2">
                End-to-End Verification & Privacy Architecture
              </h2>
              <p className="text-sm text-[#718096] mt-2">
                Modular components coordinate automated extraction, registry validation, cryptographic protection, and audit accountability.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {features.map((feat) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={feat.title}
                    className="rounded-2xl border border-[#E8DFC1] bg-[#FFFFFF] p-6 hover:border-blue-500/40 transition-all duration-200 hover:-translate-y-0.5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <div className={`w-11 h-11 rounded-xl bg-gradient-to-br border flex items-center justify-center ${feat.accent}`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <span className="text-[10px] font-mono uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#FFF9E5] border border-[#E8DFC1] text-[#526174]">
                          {feat.badge}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-[#243044] mb-2">{feat.title}</h3>
                      <p className="text-xs text-[#718096] leading-relaxed">{feat.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* How It Works Section */}
        <section id="how-it-works" className="border-t border-[#E8DFC1] py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto mb-14">
              <span className="text-xs font-mono uppercase tracking-widest text-indigo-400 font-semibold">
                Operational Workflow
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#243044] mt-2">
                How SecureVVerify Works
              </h2>
              <p className="text-sm text-[#718096] mt-2">
                Upload → Extract → Verify → Protect → Display Result
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5">
              {pipelineSteps.map((s) => {
                const Icon = s.icon;
                return (
                  <div
                    key={s.step}
                    className="rounded-2xl border border-[#E8DFC1] bg-[#FFFFFF] p-5 relative hover:border-indigo-500/40 transition-colors"
                  >
                    <div className="flex items-center justify-between mb-4">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600/20 to-indigo-600/20 border border-blue-500/30 flex items-center justify-center text-[#B18A24]">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-mono font-bold text-indigo-400">{s.step}</span>
                    </div>
                    <h3 className="text-sm font-bold text-[#243044] mb-1.5">{s.title}</h3>
                    <p className="text-xs text-[#718096] leading-relaxed">{s.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Security & Privacy Section */}
        <section id="security" className="border-t border-[#E8DFC1] bg-[#FFF9E5]/60 py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
              <div className="space-y-4">
                <span className="text-xs font-mono uppercase tracking-widest text-[#B18A24] font-semibold">
                  Security & Privacy Controls
                </span>
                <h2 className="text-2xl sm:text-3xl font-bold text-[#243044]">
                  Defense-in-Depth Without Exposing Raw Vehicle Data
                </h2>
                <p className="text-sm text-[#526174] leading-relaxed">
                  Every verification passes through strict privacy transformation and role-based authorization before reaching administrative dashboards or audit views.
                </p>
                <ul className="space-y-3 text-xs text-[#526174] pt-2">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#B18A24] shrink-0 mt-0.5" />
                    <span><strong>Server-Side Plate Masking:</strong> Only masked identifiers (e.g., <code className="font-mono text-blue-300">KA 03 •••• 1234</code>) are persisted in verification audit logs.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                    <span><strong>HMAC-SHA-256 & Salted Commitments:</strong> Deterministically binds verification results with single-use consumed nonces and AES-256-GCM audit encryption.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span><strong>Zero Browser Secrets:</strong> Registry API keys remain strictly server-side; sessions use HttpOnly cookies, Argon2id hashes, and CSRF validation.</span>
                  </li>
                </ul>
              </div>

              <div className="rounded-2xl border border-[#E8DFC1] bg-[#FFFFFF] p-6 space-y-4">
                <h3 className="text-sm font-bold text-[#243044] flex items-center gap-2">
                  <Lock className="w-4 h-4 text-indigo-400" />
                  <span>Truthful Operational Guarantees</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1]">
                    <p className="font-semibold text-[#243044]">Role Separation</p>
                    <p className="text-[#718096] mt-1">Public registration creates Verifier accounts only; RTO Admin access is single-account provisioned.</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1]">
                    <p className="font-semibold text-[#243044]">Honest Error Classification</p>
                    <p className="text-[#718096] mt-1">OCR, network, or database errors are logged separately and never counted as invalid vehicles.</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1]">
                    <p className="font-semibold text-[#243044]">Replay Prevention</p>
                    <p className="text-[#718096] mt-1">Atomic SQLite WAL nonces and request idempotency keys prevent duplicate logging on retries.</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1]">
                    <p className="font-semibold text-[#243044]">Blockchain Transparency</p>
                    <p className="text-[#718096] mt-1">On-chain anchoring remains marked PENDING until blockchain governance integration is active.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* About Section */}
        <section id="about" className="border-t border-[#E8DFC1] py-20">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-4">
            <span className="text-xs font-mono uppercase tracking-widest text-indigo-400 font-semibold">
              About SecureVVerify
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#243044]">
              Built for Modern Transport Authorities & Field Verification Teams
            </h2>
            <p className="text-sm text-[#526174] leading-relaxed max-w-3xl mx-auto">
              SecureVVerify unifies automated number plate recognition, authoritative vehicle registry inspection, and cryptographic auditability into one cohesive platform—giving checkpoint verifiers fast roadside answers while providing Regional Transport Office administrators transparent oversight and privacy-safe reporting.
            </p>
            <div className="pt-4 flex justify-center gap-4">
              <NavLink
                to="/login"
                className="px-5 py-2.5 rounded-xl bg-[#101D2B] hover:bg-[#17283A] text-[#FFE58A] border border-[#B18A24] text-xs font-semibold transition-colors"
              >
                Access Verifier or Admin Portal
              </NavLink>
              <NavLink
                to="/register"
                className="px-5 py-2.5 rounded-xl border border-[#E8DFC1] hover:border-blue-500 text-[#243044] text-xs font-semibold transition-colors"
              >
                Register Verifier Account
              </NavLink>
            </div>
          </div>
        </section>
      </main>

      {/* Professional Footer & Contact */}
      <footer id="contact" className="border-t border-[#E8DFC1] bg-[#101D2B] text-white py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-8 text-xs">
          <div className="md:col-span-2 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <span className="font-bold text-sm text-white">SecureVVerify</span>
            </div>
            <p className="text-[#718096] max-w-md leading-relaxed">
              Privacy-first vehicle registration verification platform combining ANPR/OCR extraction, authoritative registry checks, and tamper-evident cryptographic audit trails.
            </p>
          </div>

          <div className="space-y-2">
            <p className="font-semibold text-[#243044] uppercase tracking-wider text-[11px]">Navigation</p>
            <div className="flex flex-col gap-1.5 text-[#718096]">
              <a href="#features" className="hover:text-white">Features</a>
              <a href="#how-it-works" className="hover:text-white">How It Works</a>
              <a href="#security" className="hover:text-white">Security & Privacy</a>
              <NavLink to="/login" className="hover:text-white">Portal Login</NavLink>
              <NavLink to="/register" className="hover:text-white">Verifier Registration</NavLink>
            </div>
          </div>

          <div className="space-y-2">
            <p className="font-semibold text-[#243044] uppercase tracking-wider text-[11px]">Contact & Support</p>
            <div className="space-y-2 text-[#718096]">
              <p className="flex items-center gap-2">
                <Building2 className="w-3.5 h-3.5 text-[#B18A24] shrink-0" />
                <span>Transport Verification & Audit Operations</span>
              </p>
              <p className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                <span>support@securevverify.gov.local</span>
              </p>
            </div>
          </div>
        </div>
        <div className="max-w-7xl mx-auto mt-10 pt-6 border-t border-[#E8DFC1] flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>© {new Date().getFullYear()} SecureVVerify Platform. Privacy-Preserving Vehicle Verification.</span>
          <span className="font-mono">Blockchain Settlement Status: PENDING Integration</span>
        </div>
      </footer>
    </div>
  );
};
