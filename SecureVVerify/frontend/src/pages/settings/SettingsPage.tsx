import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { ApiService } from '../../services/api';
import {
  User,
  Shield,
  Sun,
  Moon,
  Activity,
  LogOut,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Palette,
  Lock,
  Clock
} from 'lucide-react';

export const SettingsPage: React.FC = () => {
  const {
    user,
    sessionInfo,
    role,
    theme,
    setTheme,
    logout,
    refreshSession,
    checkBackendHealth,
    isPerson1Online,
    isPerson2Online,
    isPerson3Online,
    isGatewayOnline,
    showToast
  } = useApp();

  const location = useLocation();
  const navigate = useNavigate();
  const isAdminRoute = location.pathname.startsWith('/admin');

  const [testingHealth, setTestingHealth] = useState(false);
  const [refreshingSession, setRefreshingSession] = useState(false);

  // Password Change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const handleTestConnections = async () => {
    setTestingHealth(true);
    try {
      await checkBackendHealth();
      showToast({
        type: 'info',
        title: 'Service Health Updated',
        message: 'Live backend service indicators have been refreshed.'
      });
    } finally {
      setTestingHealth(false);
    }
  };

  const handleRefreshSession = async () => {
    setRefreshingSession(true);
    try {
      await refreshSession();
      showToast({
        type: 'success',
        title: 'Session Renewed',
        message: 'Your session token has been rotated securely.'
      });
    } catch (err: unknown) {
      showToast({
        type: 'error',
        title: 'Session Renewal Failed',
        message: (err as Error).message || 'Please log in again.'
      });
    } finally {
      setRefreshingSession(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }
    setChangingPassword(true);
    try {
      await ApiService.changeGatewayPassword({
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast({
        type: 'success',
        title: 'Password Updated',
        message: 'Your password was changed and other active sessions were revoked.'
      });
    } catch (err: unknown) {
      setPasswordError((err as Error).message || 'Failed to update password.');
    } finally {
      setChangingPassword(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const cardClass = 'bg-white border border-[#E8DFC1] rounded-2xl p-6 space-y-4 shadow-sm';
  const headingClass = 'text-[#243044]';
  const mutedClass = 'text-[#526174]';
  const boxClass = 'p-2.5 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1]';
  const inputClass = 'w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl px-3.5 py-2 text-xs text-[#243044] placeholder-[#718096] focus:outline-none focus:border-[#B18A24]';

  const services = [
    { name: 'Auth, Session & Audit Gateway', online: isGatewayOnline, desc: 'Session validation, RBAC & audit logging' },
    { name: 'ANPR / OCR Recognition Service', online: isPerson1Online, desc: 'License plate detection & text extraction' },
    { name: 'Vehicle Registry Service', online: isPerson2Online, desc: 'Authoritative state vehicle verification' },
    { name: 'Privacy & Cryptographic Service', online: isPerson3Online, desc: 'HMAC IDs, commitments, nonces & AES-GCM' },
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      <div>
        <h1 className={`text-2xl font-bold ${headingClass}`}>Settings & Account Security</h1>
        <p className={`text-xs mt-1 ${mutedClass}`}>
          Manage profile details, account password, session security, and live service health.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Profile Information */}
        <div className={cardClass}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1] text-[#B18A24] flex items-center justify-center">
              <User className="w-5 h-5" />
            </div>
            <div>
              <h2 className={`text-sm font-bold ${headingClass}`}>Profile Information</h2>
              <p className={`text-[11px] ${mutedClass}`}>Authenticated account metadata</p>
            </div>
          </div>

          <div className="space-y-2.5 pt-2 text-xs">
            <div className={`${boxClass} flex items-center justify-between`}>
              <span className={mutedClass}>Full Name</span>
              <span className={`font-semibold ${headingClass}`}>{user?.name || 'Not signed in'}</span>
            </div>
            <div className={`${boxClass} flex items-center justify-between`}>
              <span className={mutedClass}>Email</span>
              <span className={`font-mono ${headingClass}`}>{user?.email || '—'}</span>
            </div>
            <div className={`${boxClass} flex items-center justify-between`}>
              <span className={mutedClass}>Assigned Role</span>
              <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-blue-500/10 text-[#B18A24] border border-blue-500/20">
                {role}
              </span>
            </div>
            <div className={`${boxClass} flex items-center justify-between`}>
              <span className={mutedClass}>Account Status</span>
              <span className="font-mono font-semibold text-emerald-600">{user?.status || 'ACTIVE'}</span>
            </div>
          </div>
        </div>

        {/* Session Information & Security */}
        <div className={cardClass}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h2 className={`text-sm font-bold ${headingClass}`}>Session Information</h2>
                <p className={`text-[11px] ${mutedClass}`}>HttpOnly cookie + CSRF-protected session</p>
              </div>
            </div>
            {user && (
              <button
                type="button"
                onClick={handleRefreshSession}
                disabled={refreshingSession}
                className="px-3 py-1.5 rounded-lg bg-[#FFE58A] hover:bg-[#FFF1A8] text-[#101D2B] font-bold border border-[#B18A24]/30 text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${refreshingSession ? 'animate-spin' : ''}`} />
                <span>Renew</span>
              </button>
            )}
          </div>

          <div className="space-y-2.5 pt-2 text-xs">
            <div className={`${boxClass} flex items-center justify-between`}>
              <span className={mutedClass}>Session ID</span>
              <span className={`font-mono text-[11px] ${headingClass}`}>
                {sessionInfo?.jti ? `${sessionInfo.jti.slice(0, 14)}...` : 'No active session'}
              </span>
            </div>
            <div className={`${boxClass} flex items-center justify-between`}>
              <span className={mutedClass}>Issued At</span>
              <span className={`font-mono text-[11px] ${headingClass}`}>
                {sessionInfo?.issued_at ? new Date(sessionInfo.issued_at).toLocaleString() : '—'}
              </span>
            </div>
            <div className={`${boxClass} flex items-center justify-between`}>
              <span className={mutedClass}>Expires At</span>
              <span className={`font-mono text-[11px] ${headingClass}`}>
                {sessionInfo?.expires_at ? new Date(sessionInfo.expires_at).toLocaleString() : '—'}
              </span>
            </div>
            <div className={`${boxClass} flex items-center justify-between`}>
              <span className={mutedClass}>Max Session Ceiling</span>
              <span className={`font-mono text-[11px] ${headingClass}`}>
                {sessionInfo?.absolute_expires_at ? new Date(sessionInfo.absolute_expires_at).toLocaleString() : '—'}
              </span>
            </div>
          </div>
        </div>

        {/* Account Security / Password Change */}
        <div className={cardClass}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1] text-[#B18A24] flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className={`text-sm font-bold ${headingClass}`}>Account Security & Password</h2>
              <p className={`text-[11px] ${mutedClass}`}>Update password (Argon2id hashed)</p>
            </div>
          </div>

          {passwordError && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/60 text-rose-300 text-xs">
              {passwordError}
            </div>
          )}

          <form onSubmit={handlePasswordChange} className="space-y-3">
            <div>
              <label className={`block text-xs font-semibold mb-1 ${mutedClass}`}>Current Password</label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className={inputClass}
                required
              />
            </div>
            <div>
              <label className={`block text-xs font-semibold mb-1 ${mutedClass}`}>New Password</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={inputClass}
                required
              />
            </div>
            <div>
              <label className={`block text-xs font-semibold mb-1 ${mutedClass}`}>Confirm New Password</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={inputClass}
                required
              />
            </div>
            <button
              type="submit"
              disabled={changingPassword || !user}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {changingPassword ? 'Updating Password...' : 'Change Password'}
            </button>
          </form>
        </div>

        {/* Theme Preferences & Service Health */}
        <div className="space-y-6">
          

          <div className={cardClass}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 flex items-center justify-center">
                  <Activity className="w-5 h-5" />
                </div>
                <div>
                  <h2 className={`text-sm font-bold ${headingClass}`}>Service Health</h2>
                  <p className={`text-[11px] ${mutedClass}`}>Live status of connected backend services</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleTestConnections}
                disabled={testingHealth}
                className="p-2 rounded-lg border border-[#E8DFC1] hover:border-[#B18A24] cursor-pointer"
                title="Refresh service health"
              >
                <RefreshCw className={`w-4 h-4 text-[#B18A24] ${testingHealth ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              {services.map((svc) => (
                <div key={svc.name} className={`${boxClass} flex items-center justify-between`}>
                  <div>
                    <p className={`font-semibold ${headingClass}`}>{svc.name}</p>
                    <p className={`text-[11px] ${mutedClass}`}>{svc.desc}</p>
                  </div>
                  {svc.online ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 bg-emerald-500/10 px-2.5 py-0.5 rounded-full">
                      <CheckCircle2 className="w-3 h-3" /> Online
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 bg-rose-500/10 px-2.5 py-0.5 rounded-full">
                      <XCircle className="w-3 h-3" /> Offline
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Sign Out Bar */}
      <div className={`${cardClass} flex flex-col sm:flex-row items-center justify-between gap-4`}>
        <div className="flex items-center gap-2.5 text-xs">
          <Shield className="w-4 h-4 text-[#B18A24]" />
          <span className={mutedClass}>Signing out revokes your active server session immediately.</span>
        </div>
        {user && (
          <button
            type="button"
            onClick={handleLogout}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        )}
      </div>
    </div>
  );
};
