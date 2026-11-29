import React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Camera,
  History,
  LayoutDashboard,
  Car,
  Database,
  Settings,
  LogOut,
  X,
  Clock,
  ListChecks,
  CheckCircle2,
  XCircle,
  AlertOctagon,
  HelpCircle,
  BarChart3,
  FileSearch,
  Users,
  Activity,
  Blocks
} from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import { useApp } from '../../context/AppContext';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  exact?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const { user, logout } = useApp();
  const location = useLocation();
  const navigate = useNavigate();

  const isAdmin = user?.role === 'RTO_ADMIN' || location.pathname.startsWith('/admin');
  const isApprover = !isAdmin && (user?.role === 'RTO_APPROVER' || location.pathname.startsWith('/approver'));

  // Preserved Verifier Experience (Phase 13)
  const verifierLinks: NavItem[] = [
    { to: '/verifier', label: 'Verifier Dashboard', icon: LayoutDashboard, exact: true },
    { to: '/verifier/ocr', label: 'OCR Verification', icon: Camera },
    { to: '/verifier/manual', label: 'Manual Verification', icon: Car },
    { to: '/verifier/history', label: 'Verification History', icon: History },
    { to: '/verifier/settings', label: 'Settings', icon: Settings },
  ];

  // Dedicated RTO Approver Console (2-of-3 Governance)
  const approverLinks: NavItem[] = [
    { to: '/approver', label: 'Approver Dashboard', icon: LayoutDashboard, exact: true },
    { to: '/approver/proposals', label: 'Proposals & Signing', icon: Blocks },
    { to: '/approver/history', label: 'Approval History', icon: History },
    { to: '/approver/settings', label: 'Settings', icon: Settings },
  ];

  // RTO Admin Sidebar (Preserves all existing links + Blockchain Governance)
  const adminLinks: NavItem[] = [
    { to: '/admin', label: 'Dashboard Overview', icon: LayoutDashboard, exact: true },
    { to: '/admin/verifications/overview', label: 'Verification Overview', icon: Activity },
    { to: '/admin/pending', label: 'Pending Verifications', icon: Clock },
    { to: '/admin/verifications', label: 'All Verifications', icon: ListChecks },
    { to: '/admin/registry', label: 'Vehicle Registry', icon: Database },
    { to: '/admin/vehicles/valid', label: 'Valid Vehicles', icon: CheckCircle2 },
    { to: '/admin/vehicles/invalid', label: 'Invalid Vehicles', icon: XCircle },
    { to: '/admin/vehicles/revoked', label: 'Revoked Vehicles', icon: AlertOctagon },
    { to: '/admin/vehicles/unregistered', label: 'Unregistered Vehicles', icon: HelpCircle },
    { to: '/admin/analytics', label: 'Analytics & Reports', icon: BarChart3 },
    { to: '/admin/audit', label: 'Audit Trail', icon: FileSearch },
    { to: '/admin/governance', label: 'Blockchain Governance', icon: Blocks },
    { to: '/admin/users', label: 'User Management', icon: Users },
    { to: '/admin/settings', label: 'Settings', icon: Settings },
  ];

  const currentLinks = isAdmin ? adminLinks : isApprover ? approverLinks : verifierLinks;

  const handleLogout = async () => {
    onClose();
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Approved Dark Navy Sidebar */}
      <aside
        aria-label="Primary navigation"
        className={`fixed inset-y-0 left-0 z-40 w-64 max-w-[85vw] bg-[#101D2B] text-white border-r border-[#1E2D3E] flex flex-col overflow-x-hidden transition-transform duration-150 ease-out lg:translate-x-0 lg:visible lg:pointer-events-auto no-print ${
          isOpen
            ? 'translate-x-0 visible pointer-events-auto shadow-2xl'
            : '-translate-x-full invisible pointer-events-none'
        }`}
      >
        {/* Brand Header */}
        <div className="h-16 px-4 sm:px-5 flex items-center justify-between gap-2 border-b border-[#1E2D3E] bg-[#101D2B] shrink-0">
          <NavLink
            to={isAdmin ? '/admin' : isApprover ? '/approver' : '/verifier'}
            className="flex items-center gap-2.5 group min-w-0 flex-1"
            onClick={onClose}
          >
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-[#B18A24] to-[#FFE58A] flex items-center justify-center text-[#101D2B] shadow-md shrink-0">
              <ShieldCheck className="w-5 h-5 text-[#101D2B]" />
            </div>
            <div className="min-w-0">
              <span className="font-bold text-sm text-white tracking-tight block truncate">
                {APP_CONFIG.brandName}
              </span>
              <span className="block text-[10px] text-[#FFE58A] tracking-wider uppercase font-mono truncate">
                {isAdmin ? 'RTO Admin Console' : isApprover ? 'Approver Console' : 'Verifier Portal'}
              </span>
            </div>
          </NavLink>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#D0D8E1] hover:text-white hover:bg-[#17283A] lg:hidden cursor-pointer shrink-0 inline-flex items-center justify-center"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
          {currentLinks.map((link) => {
            const Icon = link.icon;
            return (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.exact}
                onClick={onClose}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs transition-all ${
                    isActive
                      ? 'bg-[#FFF1A8] text-[#101D2B] font-bold shadow-sm border border-[#FFE58A]'
                      : 'text-[#D0D8E1] hover:text-white hover:bg-[#17283A] font-medium'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#B18A24]' : 'text-[#D0D8E1]'}`} />
                    <span className="truncate">{link.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}

          {/* Logout as 14th Admin Item / Verifier Exit */}
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs text-rose-300 hover:text-white hover:bg-rose-900/30 font-medium transition-all cursor-pointer mt-2"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Logout</span>
          </button>
        </nav>

        {/* User Footer */}
        {user && (
          <div className="p-3 border-t border-[#1E2D3E] bg-[#101D2B]">
            <div className="p-2.5 rounded-xl bg-[#17283A] border border-[#22364D]">
              <p className="text-xs font-semibold text-white truncate">{user.name || user.email}</p>
              <p className="text-[10px] font-mono text-[#D0D8E1] truncate">{user.email}</p>
              <span className="inline-block mt-1 text-[9px] font-mono uppercase font-bold px-2 py-0.5 rounded bg-[#FFF1A8] text-[#101D2B] border border-[#FFE58A]">
                {user.role}{user.role === 'RTO_APPROVER' && user.approverSlot ? ` • SLOT ${user.approverSlot}` : ''}
              </span>
            </div>
          </div>
        )}
      </aside>
    </>
  );
};
