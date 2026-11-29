import React, { useState } from 'react';
import { useNavigate, NavLink } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { Shield, KeyRound, Lock, User, AlertCircle, ArrowRight, ArrowLeft, Database, Key } from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';

export const AdminLoginPage: React.FC = () => {
  const { login, loginWithAdminToken } = useApp();
  const navigate = useNavigate();

  const [authMode, setAuthMode] = useState<'token' | 'credentials'>('token');
  const [adminToken, setAdminToken] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      if (authMode === 'token') {
        const cleanToken = adminToken.trim();
        if (!cleanToken) {
          setError('Please provide an authorized RTO Admin Token.');
          setLoading(false);
          return;
        }
        await loginWithAdminToken(cleanToken);
        navigate('/admin');
      } else {
        if (!username.trim() || !password.trim()) {
          setError('Please provide both administrator username and password.');
          setLoading(false);
          return;
        }
        const user = await login(username.trim(), password);
        if (user.role === 'RTO_ADMIN' || user.role === 'SUPER_ADMIN') {
          navigate('/admin');
        } else {
          // If a non-admin logs in through admin portal, route to appropriate area
          navigate(user.role === 'APPROVER' ? '/management' : '/verifier');
        }
      }
    } catch (err: unknown) {
      setError((err as Error).message || 'Authentication failed. Please verify credentials or token.');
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
            <Database className="w-7 h-7 text-[#101D2B]" />
          </div>
          <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#101D2B] px-2.5 py-0.5 rounded-full bg-[#FFF1A8] border border-[#FFE58A] text-[#101D2B] font-bold">
            RTO Administration Portal
          </span>
          <h1 className="text-2xl font-bold text-[var(--text-main)] mt-2">
            RTO Admin Login
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-1 max-w-xs mx-auto">
            Authorized registry console for Regional Transport Officers and database administrators.
          </p>
        </div>

        {/* Auth Mode Toggle */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-[var(--bg-app)] rounded-xl border border-[var(--border-subtle)] mb-6">
          <button
            type="button"
            onClick={() => { setAuthMode('token'); setError(null); }}
            className={`py-2 px-3 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              authMode === 'token'
                ? 'bg-[#FFE58A] text-[#243044] font-bold border border-[#E8DFC1] text-[#243044] font-medium shadow-sm'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            <Key className="w-3.5 h-3.5" />
            <span>Admin Token</span>
          </button>
          <button
            type="button"
            onClick={() => { setAuthMode('credentials'); setError(null); }}
            className={`py-2 px-3 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              authMode === 'credentials'
                ? 'bg-[#FFE58A] text-[#243044] font-bold border border-[#E8DFC1] text-[#243044] font-medium shadow-sm'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>Credentials</span>
          </button>
        </div>

        {error && (
          <div className="mb-5 p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {authMode === 'token' ? (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  Authorized Admin Token
                </label>
                <button
                  type="button"
                  onClick={() => setAdminToken('test-admin-secret-key-12345')}
                  className="text-[10px] text-[#B18A24] hover:text-[#101D2B] transition-colors font-medium underline underline-offset-2"
                >
                  Use Default Key
                </button>
              </div>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#B18A24] absolute left-3.5 top-3" />
                <input
                  type="password"
                  value={adminToken}
                  onChange={e => setAdminToken(e.target.value)}
                  placeholder="Enter X-Admin-Token secret key..."
                  className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[#B18A24] transition-colors font-mono"
                  autoComplete="off"
                  autoFocus
                />
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-1.5">
                Sent directly via <span className="font-mono text-[#B18A24]">X-Admin-Token</span> to authenticate live database actions.
              </p>
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                  Admin Username
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#B18A24] absolute left-3.5 top-3" />
                  <input
                    type="text"
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                    placeholder="e.g. admin"
                    className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[#B18A24] transition-colors"
                    autoComplete="username"
                    autoFocus
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                  Password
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
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-xl font-semibold text-xs text-[#243044] font-medium gradient-btn-primary hover:opacity-95 transition-all shadow-md shadow-blue-500/20 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer mt-2"
          >
            {loading ? (
              <span className="inline-block animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" />
            ) : (
              <>
                <span>Access RTO Admin Dashboard</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[var(--border-subtle)] text-center">
          <p className="text-[11px] text-[var(--text-muted)] mb-2">Need Field Verifier access?</p>
          <div className="flex items-center justify-center text-xs font-semibold">
            <NavLink to="/login/verifier" className="text-[#B18A24] hover:text-[#101D2B] transition-colors flex items-center gap-1">
              <span>Switch to Field Verifier Portal</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </NavLink>
          </div>
        </div>
      </div>
    </div>
  );
};
