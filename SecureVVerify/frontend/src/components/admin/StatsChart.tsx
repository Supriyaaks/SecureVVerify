import React from 'react';
import { VerificationResult } from '../../types';

interface StatsChartProps {
  verifications: VerificationResult[];
}

export const StatsChart: React.FC<StatsChartProps> = ({ verifications }) => {
  const total = verifications.length || 1;

  const validCount = verifications.filter(v => (v.category || v.status) === 'VALID' || (v.status === 'ACTIVE')).length;
  const revokedCount = verifications.filter(v => (v.category || v.status) === 'REVOKED').length;
  const unmatchedCount = verifications.filter(v => (v.category || v.status) === 'UNREGISTERED').length;
  const suspiciousCount = verifications.filter(v => ['SUSPICIOUS', 'INVALID_FORMAT', 'OCR_ERROR'].includes(v.category || v.status)).length;

  const validPct = Math.round((validCount / total) * 100);
  const revokedPct = Math.round((revokedCount / total) * 100);
  const unmatchedPct = Math.round((unmatchedCount / total) * 100);
  const suspiciousPct = Math.max(0, 100 - validPct - revokedPct - unmatchedPct);

  return (
    <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-6 shadow-xs space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h3 className="font-serif font-semibold text-base text-[#243044]">
            Verification Outcome Distribution
          </h3>
          <p className="text-xs text-[#526174]">
            Public query verification results across current demo dataset
          </p>
        </div>
        <span className="text-xs font-semibold px-3 py-1 rounded-full bg-[#FFF9E5] text-[#243044] border border-[#E8DFC1]">
          Total: {verifications.length} Queries
        </span>
      </div>

      {/* Multi-segment distribution bar */}
      <div className="w-full h-4 rounded-full overflow-hidden bg-[#FFF9E5] flex border border-[#E8DFC1]">
        <div
          title={`Valid: ${validCount} (${validPct}%)`}
          className="bg-[#25603A] transition-all duration-500 hover:opacity-90"
          style={{ width: `${validPct}%` }}
        />
        <div
          title={`Revoked: ${revokedCount} (${revokedPct}%)`}
          className="bg-[#E07A5F] transition-all duration-500 hover:opacity-90"
          style={{ width: `${revokedPct}%` }}
        />
        <div
          title={`Unmatched: ${unmatchedCount} (${unmatchedPct}%)`}
          className="bg-[#D7BFA8] transition-all duration-500 hover:opacity-90"
          style={{ width: `${unmatchedPct}%` }}
        />
        <div
          title={`Suspicious/Audit: ${suspiciousCount} (${suspiciousPct}%)`}
          className="bg-[#FFE58A] transition-all duration-500 hover:opacity-90"
          style={{ width: `${suspiciousPct}%` }}
        />
      </div>

      {/* Legend & Breakdown Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
        <div className="p-3.5 rounded-2xl bg-[#FFF9E5]/50 border border-[#E8DFC1]">
          <div className="flex items-center gap-1.5 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#25603A]" />
            <span className="text-xs font-medium text-[#526174]">Valid</span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-lg font-serif font-bold text-[#243044]">{validCount}</span>
            <span className="text-xs text-[#526174]">({validPct}%)</span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-[#FFF9E5]/50 border border-[#E8DFC1]">
          <div className="flex items-center gap-1.5 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#E07A5F]" />
            <span className="text-xs font-medium text-[#526174]">Revoked</span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-lg font-serif font-bold text-[#243044]">{revokedCount}</span>
            <span className="text-xs text-[#526174]">({revokedPct}%)</span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-[#FFF9E5]/50 border border-[#E8DFC1]">
          <div className="flex items-center gap-1.5 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#D7BFA8]" />
            <span className="text-xs font-medium text-[#526174]">Unmatched</span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-lg font-serif font-bold text-[#243044]">{unmatchedCount}</span>
            <span className="text-xs text-[#526174]">({unmatchedPct}%)</span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-[#FFF9E5]/50 border border-[#E8DFC1]">
          <div className="flex items-center gap-1.5 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FFE58A]" />
            <span className="text-xs font-medium text-[#526174]">Needs Review</span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-lg font-serif font-bold text-[#243044]">{suspiciousCount}</span>
            <span className="text-xs text-[#526174]">({suspiciousPct}%)</span>
          </div>
        </div>
      </div>
    </div>
  );
};
