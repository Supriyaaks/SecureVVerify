import React, { useState, useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Car,
  Database,
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  UserPlus
} from 'lucide-react';
import { useApp } from '../../context/AppContext';

interface LoginPageProps {
  initialRole?: 'VERIFIER' | 'RTO_ADMIN' | 'RTO_APPROVER';
}

export const LoginPage: React.FC<LoginPageProps> = ({ initialRole = 'VERIFIER' }) => {
  const { isAuthenticated, user, loginWithGateway } = useApp();
  const navigate = useNavigate();

  const [selectedRole, setSelectedRole] = useState<'VERIFIER' | 'RTO_ADMIN' | 'RTO_APPROVER'>(initialRole);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedRole(initialRole);
    setError(null);
  }, [initialRole]);

  useEffect(() => {
    if (isAuthenticated && user) {
      const dest =
        user.role === 'RTO_ADMIN'
          ? '/admin'
          : user.role === 'RTO_APPROVER'
          ? '/approver'
          : '/verifier';
      navigate(dest, { replace: true });
    }
  }, [isAuthenticated, user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError(
        selectedRole === 'RTO_ADMIN'
          ? 'Please enter your authorized RTO Admin email and password.'
          : selectedRole === 'RTO_APPROVER'
          ? 'Please enter your authorized RTO Approver email and password.'
          : 'Please enter your email and password.'
      );
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const authed = await loginWithGateway(cleanEmail, password, selectedRole);
      const dest =
        authed.role === 'RTO_ADMIN'
          ? '/admin'
          : authed.role === 'RTO_APPROVER'
          ? '/approver'
          : '/verifier';
      navigate(dest, { replace: true });
    } catch (err: unknown) {
      setError((err as Error).message || 'Authentication failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFDF5] text-[#243044] flex flex-col justify-center py-10 px-4 relative overflow-hidden">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 left-1/4 w-[420px] h-[420px] rounded-full bg-[#FFF1A8]/25 blur-[140px]" />
        <div className="absolute bottom-0 right-1/4 w-[420px] h-[420px] rounded-full bg-[#FFE58A]/20 blur-[140px]" />
      </div>

      <div className="max-w-md w-full mx-auto relative z-10">
        <NavLink
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B18A24] hover:text-blue-300 transition-colors mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Home</span>
        </NavLink>

        <div className="rounded-2xl border border-[#E8DFC1] bg-[#FFFFFF] p-7 sm:p-8 shadow-xl shadow-[#243044]/8 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#B18A24] via-[#FFE58A] to-[#FFF1A8]" />

          {/* Header */}
          <div className="text-center mb-6">
            <div className="w-12 h-12 rounded-2xl bg-[#101D2B] text-[#FFE58A] border border-[#17283A] flex items-center justify-center mx-auto mb-3 shadow-md">
              <ShieldCheck className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-2xl font-bold text-[#243044] tracking-tight">
              {selectedRole === 'RTO_APPROVER' ? 'RTO Approver Portal' : 'Sign In to SecureVVerify'}
            </h1>
            <p className="text-xs text-[#718096] mt-1">
              {selectedRole === 'RTO_APPROVER'
                ? 'Independent 2-of-3 multisignature governance authentication.'
                : 'Select your operational role to access your secure console.'}
            </p>
          </div>

          {selectedRole === 'RTO_APPROVER' ? (
            <div className="mb-6 p-3 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1] flex items-center justify-between gap-2 text-xs">
              <span className="text-[#243044] font-semibold">RTO Approver (2-of-3 Multisig)</span>
              <NavLink
                to="/login"
                onClick={() => setSelectedRole('VERIFIER')}
                className="text-[#B18A24] hover:text-blue-300 font-semibold underline"
              >
                Verifier / Admin Login
              </NavLink>
            </div>
          ) : (
            /* Role Selector — preserves strictly two primary role tabs */
            <div className="grid grid-cols-2 gap-2 p-1.5 bg-[#FFF9E5] rounded-xl border border-[#E8DFC1] mb-6" role="tablist" aria-label="Role selection">
              <button
                type="button"
                role="tab"
                aria-selected={selectedRole === 'VERIFIER'}
                onClick={() => { setSelectedRole('VERIFIER'); setError(null); }}
                className={`py-2.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  selectedRole === 'VERIFIER'
                    ? 'bg-[#FFE58A] text-[#243044] font-bold border border-[#E8DFC1] shadow-xs'
                    : 'text-[#526174] hover:text-[#243044] font-semibold'
                }`}
              >
                <Car className="w-4 h-4" />
                <span>Verifier</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={selectedRole === 'RTO_ADMIN'}
                onClick={() => { setSelectedRole('RTO_ADMIN'); setError(null); }}
                className={`py-2.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  selectedRole === 'RTO_ADMIN'
                    ? 'bg-[#FFE58A] text-[#243044] font-bold border border-[#E8DFC1] shadow-xs'
                    : 'text-[#526174] hover:text-[#243044] font-semibold'
                }`}
              >
                <Database className="w-4 h-4" />
                <span>RTO Admin</span>
              </button>
            </div>
          )}

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-[#526174] mb-1.5">
                {selectedRole === 'RTO_ADMIN' || selectedRole === 'RTO_APPROVER' ? 'Authorized Email' : 'Email Address'}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#B18A24] absolute left-3.5 top-3" />
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={
                    selectedRole === 'RTO_ADMIN'
                      ? 'admin@rto.gov.in'
                      : selectedRole === 'RTO_APPROVER'
                      ? 'approver1@rto.gov.in'
                      : 'verifier@example.com'
                  }
                  className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-[#243044] font-medium placeholder-[#718096] focus:outline-none focus:border-[#B18A24] transition-colors"
                  autoComplete="email"
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-semibold text-[#526174] mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#B18A24] absolute left-3.5 top-3" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl pl-10 pr-10 py-2.5 text-xs text-[#243044] font-medium placeholder-[#718096] focus:outline-none focus:border-[#B18A24] transition-colors"
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-2.5 text-[#718096] hover:text-white cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 rounded-xl bg-[#101D2B] hover:bg-[#17283A] disabled:opacity-50 text-[#FFE58A] text-xs font-bold border border-[#B18A24] shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer mt-2"
            >
              <span>
                {loading
                  ? 'Authenticating...'
                  : selectedRole === 'RTO_ADMIN'
                  ? 'Login as RTO Admin'
                  : selectedRole === 'RTO_APPROVER'
                  ? 'Login as RTO Approver'
                  : 'Login as Verifier'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {selectedRole === 'VERIFIER' ? (
            <div className="mt-6 pt-5 border-t border-[#E8DFC1] text-center space-y-2.5">
              <p className="text-xs text-[#718096]">New field verifier?</p>
              <NavLink
                to="/register"
                className="w-full py-2.5 px-4 rounded-xl border border-[#E8DFC1] hover:border-blue-500/60 bg-white hover:bg-[#FFF9E5] text-[#243044] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <UserPlus className="w-4 h-4 text-[#B18A24]" />
                <span>Register New Account</span>
              </NavLink>
              <div className="pt-1">
                <NavLink
                  to="/login/approver"
                  className="text-[11px] font-semibold text-[#B18A24] hover:text-blue-300"
                >
                  RTO Multisig Approver? Sign in via Approver Portal
                </NavLink>
              </div>
            </div>
          ) : selectedRole === 'RTO_APPROVER' ? (
            <div className="mt-6 pt-5 border-t border-[#E8DFC1] text-center">
              <p className="text-[11px] text-[#718096]">
                Access is restricted to provisioned 2-of-3 RTO Approver slots (Slot 1–3). Your approver slot and bound wallet are determined strictly by the server.
              </p>
            </div>
          ) : (
            <div className="mt-6 pt-5 border-t border-[#E8DFC1] text-center space-y-2">
              <p className="text-[11px] text-[#718096]">
                Administrator access is restricted to the provisioned RTO Admin account. Registry keys are protected server-side.
              </p>
              <NavLink
                to="/login/approver"
                className="inline-block text-[11px] font-semibold text-[#B18A24] hover:text-blue-300"
              >
                RTO Multisig Approver Portal
              </NavLink>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
