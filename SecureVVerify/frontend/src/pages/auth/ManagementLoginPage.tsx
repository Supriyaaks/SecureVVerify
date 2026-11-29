import React, { useState } from 'react';
import { useNavigate, NavLink } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { Users, Lock, User, AlertCircle, ArrowRight, Shield, ArrowLeft } from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';

export const ManagementLoginPage: React.FC = () => {
  const { login } = useApp();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setError('Please provide your management officer username and password.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await login(username.trim(), password);
      navigate('/management');
    } catch (err: unknown) {
      setError((err as Error).message || 'Authentication failed. Please verify management credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-10 px-4">
      {/* Back to Portal Hub Link */}
      <NavLink
        to="/login"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B18A24] hover:text-[#101D2B] transition-colors mb-6"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Portal Chooser</span>
      </NavLink>

      <div className="card-elegant p-8 relative overflow-hidden">
        {/* Subtle top accent gradient */}
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#B18A24] via-[#FFE58A] to-[#FFF1A8]" />

        <div className="text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-900/30 to-indigo-700/20 border border-blue-500/30 text-[#101D2B] flex items-center justify-center mx-auto mb-3 shadow-[0_0_20px_rgba(37,99,235,0.15)]">
            <Users className="w-7 h-7 text-[#101D2B]" />
          </div>
          <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#101D2B] px-2.5 py-0.5 rounded-full bg-[#FFF1A8] border border-[#FFE58A] text-[#101D2B] font-bold">
            Management Portal
          </span>
          <h1 className="text-2xl font-bold text-[var(--text-main)] mt-2">
            Supervisor & Management Login
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-1 max-w-xs mx-auto">
            Authorized oversight for Transport Department leadership, governance officers, and multisig approvers.
          </p>
        </div>

        {error && (
          <div className="mb-5 p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
              Supervisor / Manager Username
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[#B18A24] absolute left-3.5 top-3" />
              <input
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="e.g. manager_rto or admin"
                className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[#B18A24] transition-colors"
                autoComplete="username"
                autoFocus
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
              Access Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#B18A24] absolute left-3.5 top-3" />
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[#B18A24] transition-colors"
                autoComplete="current-password"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-xl gradient-btn-primary font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer mt-2"
          >
            {loading ? (
              <span>Authenticating...</span>
            ) : (
              <>
                <span>Sign In to Management Dashboard</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        {/* Portal links */}
        <div className="mt-6 pt-5 border-t border-[var(--border-subtle)] text-center text-xs text-[var(--text-muted)] space-y-2">
          <div>
            Looking for a different portal?
          </div>
          <div className="flex items-center justify-center gap-4 text-xs font-semibold">
            <NavLink to="/login/verifier" className="text-[#B18A24] hover:text-[#101D2B] transition-colors">
              ← Verifier Portal
            </NavLink>
            <span className="text-[var(--border-subtle)]">|</span>
            <NavLink to="/login/admin" className="text-[#B18A24] hover:text-[#101D2B] transition-colors">
              RTO Admin Portal →
            </NavLink>
          </div>
        </div>
      </div>
    </div>
  );
};
