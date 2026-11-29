import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  User,
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  ArrowRight
} from 'lucide-react';
import { ApiService } from '../../services/api';
import { useApp } from '../../context/AppContext';

export const RegisterPage: React.FC = () => {
  const { showToast } = useApp();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const checks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    digit: /[0-9]/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  };
  const passwordStrong = Object.values(checks).every(Boolean);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError('Full Name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!passwordStrong) {
      setError('Password must be at least 8 characters and include uppercase, lowercase, digit, and special character.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      await ApiService.registerVerifier({
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
        confirm_password: confirmPassword,
      });
      setSuccess(true);
      showToast({
        type: 'success',
        title: 'Account Created',
        message: 'Verifier account registered. You can now log in.',
      });
    } catch (err: unknown) {
      setError((err as Error).message || 'Registration failed. Please check your details.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFDF5] text-[#243044] flex flex-col justify-center py-10 px-4 relative overflow-hidden">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 right-1/4 w-[420px] h-[420px] rounded-full bg-[#FFF1A8]/25 blur-[140px]" />
        <div className="absolute bottom-0 left-1/4 w-[420px] h-[420px] rounded-full bg-[#FFE58A]/20 blur-[140px]" />
      </div>

      <div className="max-w-md w-full mx-auto relative z-10">
        <NavLink
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B18A24] hover:text-[#101D2B] transition-colors mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Login</span>
        </NavLink>

        <div className="rounded-2xl border border-[#E8DFC1] bg-[#FFFFFF] p-7 sm:p-8 shadow-xl shadow-[#243044]/8 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#B18A24] via-[#FFE58A] to-[#FFF1A8]" />

          <div className="text-center mb-6">
            <div className="w-12 h-12 rounded-2xl bg-[#101D2B] text-[#FFE58A] border border-[#17283A] flex items-center justify-center mx-auto mb-3 shadow-md">
              <ShieldCheck className="w-6 h-6 text-[#243044] font-medium" />
            </div>
            <span className="text-[10px] font-mono uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#FFF1A8] border border-[#FFE58A] text-[#101D2B]">
              Verifier Account Registration
            </span>
            <h1 className="text-2xl font-bold text-[#243044] mt-2">Create Verifier Account</h1>
            <p className="text-xs text-[#718096] mt-1">
              Public registration assigns the <span className="text-[#101D2B] font-semibold">VERIFIER</span> role automatically.
            </p>
          </div>

          {success ? (
            <div className="space-y-5 text-center py-4">
              <div className="w-14 h-14 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#243044] font-medium">Registration Complete</h2>
                <p className="text-xs text-[#718096] mt-1">
                  Your Verifier account has been created securely. Please sign in to access your dashboard.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/login', { replace: true })}
                className="w-full py-3 px-4 rounded-xl bg-[#101D2B] hover:bg-[#17283A] text-[#FFE58A] text-xs font-bold border border-[#B18A24] shadow-md flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Proceed to Login</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
              {error && (
                <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="reg-name" className="block text-xs font-semibold text-[#526174] mb-1.5">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#B18A24] absolute left-3.5 top-3" />
                    <input
                      id="reg-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Officer Full Name"
                      className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-[#243044] font-medium placeholder-[#718096] focus:outline-none focus:border-[#B18A24]"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-email" className="block text-xs font-semibold text-[#526174] mb-1.5">
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#B18A24] absolute left-3.5 top-3" />
                    <input
                      id="reg-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="verifier@example.com"
                      className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-[#243044] font-medium placeholder-[#718096] focus:outline-none focus:border-[#B18A24]"
                      autoComplete="email"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-password" className="block text-xs font-semibold text-[#526174] mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#B18A24] absolute left-3.5 top-3" />
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 8 chars, mixed case, digit, symbol"
                      className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl pl-10 pr-10 py-2.5 text-xs text-[#243044] font-medium placeholder-[#718096] focus:outline-none focus:border-[#B18A24]"
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-2.5 text-[#718096] hover:text-[#243044] font-medium cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {/* Password strength checklist */}
                  <div className="grid grid-cols-2 gap-1.5 mt-2 text-[11px]">
                    {[
                      ['8+ characters', checks.length],
                      ['Uppercase letter', checks.upper],
                      ['Lowercase letter', checks.lower],
                      ['Digit (0-9)', checks.digit],
                      ['Special character', checks.special],
                    ].map(([label, ok]) => (
                      <span
                        key={String(label)}
                        className={`flex items-center gap-1 ${ok ? 'text-emerald-400' : 'text-slate-500'}`}
                      >
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span>{label}</span>
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-confirm" className="block text-xs font-semibold text-[#526174] mb-1.5">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#B18A24] absolute left-3.5 top-3" />
                    <input
                      id="reg-confirm"
                      type={showConfirm ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl pl-10 pr-10 py-2.5 text-xs text-[#243044] font-medium placeholder-[#718096] focus:outline-none focus:border-[#B18A24]"
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((v) => !v)}
                      className="absolute right-3 top-2.5 text-[#718096] hover:text-[#243044] font-medium cursor-pointer"
                      aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                    >
                      {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 px-4 rounded-xl bg-[#101D2B] hover:bg-[#17283A] disabled:opacity-50 text-[#FFE58A] text-xs font-bold border border-[#B18A24] shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer mt-2"
                >
                  <span>{loading ? 'Creating Account...' : 'Create Verifier Account'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <p className="mt-5 text-center text-xs text-[#718096]">
                Already have an account?{' '}
                <NavLink to="/login" className="text-[#B18A24] hover:text-[#101D2B] font-semibold">
                  Sign in here
                </NavLink>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
