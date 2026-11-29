import React from 'react';
import { useLocation } from 'react-router-dom';
import { Shield, Lock, Blocks } from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';

export const Footer: React.FC = () => {
  return (
    <footer className="mt-auto border-t border-[#E8DFC1] bg-[#FFF9E5] py-5 px-4 lg:px-8 text-xs text-[#526174] transition-colors no-print">
      <div className="flex flex-col md:flex-row items-center justify-between gap-4 max-w-7xl mx-auto">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#B18A24]" />
          <span className="font-bold text-[#243044]">
            {APP_CONFIG.brandName}
          </span>
          <span className="text-[#718096]">—</span>
          <span className="text-[#526174]">{APP_CONFIG.tagline}</span>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-[11px] font-mono text-[#526174]">
          <span className="flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-[#B18A24]" />
            Salted SHA-256 Commitments
          </span>
          <span className="flex items-center gap-1.5">
            <Blocks className="w-3.5 h-3.5 text-[#B18A24]" />
            Blockchain Governance
          </span>
        </div>
      </div>
    </footer>
  );
};
