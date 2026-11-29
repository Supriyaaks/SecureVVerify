import React from 'react';
import { Menu, Shield, Settings, UserCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { NavLink, useLocation } from 'react-router-dom';

interface TopbarProps {
  onToggleSidebar: () => void;
}

export const Topbar: React.FC<TopbarProps> = ({ onToggleSidebar }) => {
  const {
    user,
    isPerson1Online,
    isPerson2Online,
    isGatewayOnline,
    checkBackendHealth,
    triggerRefresh
  } = useApp();
  const location = useLocation();
  const isApproverRoute = location.pathname.startsWith('/approver');
  const isAdminRoute = location.pathname.startsWith('/admin') || isApproverRoute;

  return (
    <header className="h-16 backdrop-blur-xl border-b border-[#E8DFC1] bg-[#FFFDF5]/95 text-[#243044] px-3 sm:px-4 lg:px-8 flex items-center justify-between gap-2 sticky top-0 z-30 transition-colors no-print overflow-x-hidden">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="p-1.5 sm:p-2 rounded-xl lg:hidden transition-colors cursor-pointer shrink-0 text-[#526174] hover:text-[#243044] hover:bg-[#FFF9E5]"
          aria-label="Toggle navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <div className="hidden min-[420px]:flex w-7 h-7 rounded-lg bg-gradient-to-tr from-[#B18A24] to-[#FFE58A] border border-[#E8DFC1] text-[#101D2B] items-center justify-center shrink-0 shadow-xs">
            <Shield className="w-4 h-4 text-[#101D2B]" />
          </div>
          <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider truncate text-[#243044]">
            SecureVVerify<span className="hidden sm:inline"> Platform</span>
          </span>
          <span className="opacity-40 hidden sm:inline shrink-0 text-[#718096]">/</span>
          <span className="text-[11px] font-mono text-[#526174] hidden sm:inline truncate">
            {location.pathname.startsWith('/admin')
              ? 'RTO Administration'
              : isApproverRoute
              ? 'RTO Multisig Governance'
              : 'Field Verification'}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0 min-w-0">
        <button
          type="button"
          onClick={() => { checkBackendHealth(); triggerRefresh(); }}
          title="Refresh backend service connectivity"
          className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#E8DFC1] bg-[#FFFFFF] hover:border-[#B18A24] text-[11px] font-mono text-[#526174] hover:text-[#243044] transition-colors cursor-pointer shadow-xs"
        >
          <span className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${isGatewayOnline ? 'bg-emerald-500' : 'bg-rose-500'}`} />
            <span>Auth Gateway</span>
          </span>
          <span className="opacity-40 text-[#718096]">|</span>
          <span className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${isPerson2Online ? 'bg-emerald-500' : 'bg-rose-500'}`} />
            <span>Vehicle Verification</span>
          </span>
          <span className="opacity-40 text-[#718096]">|</span>
          <span className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${isPerson1Online ? 'bg-emerald-500' : 'bg-rose-500'}`} />
            <span>ANPR OCR</span>
          </span>
        </button>

        <NavLink
          to={
            location.pathname.startsWith('/admin')
              ? '/admin/settings'
              : isApproverRoute
              ? '/approver/settings'
              : '/verifier/settings'
          }
          title="Settings"
          className="p-2 rounded-xl border border-[#E8DFC1] bg-[#FFFFFF] text-[#526174] hover:text-[#243044] hover:bg-[#FFF9E5] hover:border-[#B18A24] transition-colors shadow-xs"
        >
          <Settings className="w-4 h-4" />
        </NavLink>

        {user && (
          <div
            title={`${user.name || user.email} (${user.role})`}
            className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1.5 rounded-xl border border-[#E8DFC1] bg-[#FFFFFF] text-[#243044] text-xs min-w-0 max-w-[185px] sm:max-w-none shadow-xs"
          >
            <UserCheck className="w-3.5 h-3.5 text-[#B18A24] shrink-0" />
            <span className="font-semibold max-w-[76px] sm:max-w-[140px] truncate">{user.name || user.email}</span>
            <span className="text-[9px] sm:text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-[#FFF1A8] text-[#101D2B] border border-[#FFE58A] shrink-0">
              {user.role}
            </span>
          </div>
        )}
      </div>
    </header>
  );
};
