import React, { useEffect, useState } from 'react';
import { Clock, Info } from 'lucide-react';
import { ApiService } from '../../services/api';
import type { GatewayAdminOverview } from '../../types';

export const AdminPendingVerificationsPage: React.FC = () => {
  const [overview, setOverview] = useState<GatewayAdminOverview | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    ApiService.getAdminOverview()
      .then(setOverview)
      .catch(() => setOverview(null))
      .finally(() => setLoading(false));
  }, []);

  const pendingInfo = overview?.registry_stats?.pending_verifications;

  return (
    <div className="space-y-6 text-[#243044] pb-10">
      <div>
        <h1 className="text-2xl font-bold text-[#243044] flex items-center gap-2">
          <Clock className="w-6 h-6 text-blue-400" />
          <span>Pending Verifications</span>
        </h1>
        <p className="text-xs text-[#526174] mt-1">
          Verification requests awaiting asynchronous processing or manual registry review.
        </p>
      </div>

      <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-8 max-w-2xl space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 border border-indigo-500/30 text-blue-400 flex items-center justify-center">
          <Info className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-[#243044]">
          {loading ? 'Checking Pending Queue...' : 'Pending Verification Queue Unavailable'}
        </h2>
        <p className="text-xs text-[#526174] leading-relaxed">
          {pendingInfo?.reason ||
            'The authoritative vehicle registry schema supports ACTIVE, EXPIRED, and REVOKED statuses only, and all verifier OCR and manual queries execute synchronously without a pending request queue.'}
        </p>
        <div className="p-3.5 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1] text-[11px] font-mono text-[#526174]">
          Status: {pendingInfo?.status || 'UNAVAILABLE'} — Zero fabricated pending requests displayed.
        </div>
      </div>
    </div>
  );
};
