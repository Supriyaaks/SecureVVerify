import React from 'react';
import { NavLink } from 'react-router-dom';
import { ShieldAlert, ArrowLeft, LogIn } from 'lucide-react';

export const UnauthorizedPage: React.FC = () => {
  return (
    <div className="max-w-lg mx-auto py-16 text-center">
      <div className="bg-white border border-[#E8DFC1] rounded-2xl p-8 shadow-sm">
        <div className="w-14 h-14 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] flex items-center justify-center mx-auto mb-4">
          <ShieldAlert className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-bold text-[#243044] mb-2">Access Restricted</h2>
        <p className="text-xs text-[#526174] mb-6 leading-relaxed">
          Your authenticated officer role does not possess authorization privileges for this dashboard section.
          Please authenticate with an authorized account or navigate to the Verifier portal.
        </p>

        <div className="flex items-center justify-center gap-3">
          <NavLink
            to="/verifier"
            className="px-4 py-2 bg-[#FFF9E5] hover:bg-[#FFF1A8] text-[#101D2B] text-xs font-bold rounded-xl border border-[#E8DFC1] flex items-center gap-2 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Verifier Dashboard</span>
          </NavLink>
          <NavLink
            to="/login"
            className="px-4 py-2 bg-[#FFE58A] hover:bg-[#FFF1A8] text-[#101D2B] font-bold rounded-xl border border-[#B18A24]/30 text-xs font-semibold rounded-lg flex items-center gap-2 transition-colors shadow-xs"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In with Different Role</span>
          </NavLink>
        </div>
      </div>
    </div>
  );
};
