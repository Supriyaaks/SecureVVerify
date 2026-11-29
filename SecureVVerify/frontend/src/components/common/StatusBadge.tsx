import React from 'react';
import { CheckCircle2, AlertTriangle, AlertOctagon, XCircle, HelpCircle } from 'lucide-react';

interface StatusBadgeProps {
  status: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  showIcon?: boolean;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  size = 'md',
  className = '',
  showIcon = true
}) => {
  const norm = (status || 'UNKNOWN').toUpperCase();

  const sizeClasses = {
    sm: 'text-[10px] px-2 py-0.5 font-semibold',
    md: 'text-xs px-2.5 py-1 font-semibold',
    lg: 'text-sm px-3.5 py-1.5 font-bold'
  }[size];

  const iconSizes = {
    sm: 'w-3 h-3',
    md: 'w-3.5 h-3.5',
    lg: 'w-4 h-4'
  }[size];

  // 1. VALID / VERIFIED (Green) - Used ONLY when actual verification result indicates active valid vehicle
  if (['ACTIVE', 'VALID', 'CONFIRMED', 'VERIFIED', 'OPERATIONAL', 'HEALTHY', 'SUCCESS'].includes(norm)) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full font-mono uppercase tracking-wider bg-[#F0FDF4] bg-emerald-500/15 text-[#166534] text-emerald-500 border border-[#BBF7D0] ${sizeClasses} ${className}`}
      >
        {showIcon && <CheckCircle2 className={`${iconSizes} text-[#166534] shrink-0`} />}
        <span>{norm}</span>
      </span>
    );
  }

  // 2. READY FOR EXECUTION (Blue/Indigo - Distinct from CONFIRMED)
  if (['READY_FOR_EXECUTION'].includes(norm)) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full font-mono uppercase tracking-wider bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE] ${sizeClasses} ${className}`}
      >
        {showIcon && <CheckCircle2 className={`${iconSizes} text-[#1E40AF] shrink-0`} />}
        <span>{norm}</span>
      </span>
    );
  }

  // 3. REVOKED / SUSPENDED / AWAITING / PENDING (Yellow/Amber) - Must not be displayed as valid
  if (['REVOKED', 'SUSPENDED', 'PENDING', 'WARNING', 'NEEDS_REVIEW', 'PROPOSAL_PENDING', 'AWAITING_APPROVALS', 'TRANSACTION_SUBMITTED'].includes(norm)) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full font-mono uppercase tracking-wider bg-[#FFFBEB] bg-amber-500/15 text-[#92400E] text-amber-500 border border-[#FDE68A] ${sizeClasses} ${className}`}
      >
        {showIcon && <AlertTriangle className={`${iconSizes} text-[#92400E] shrink-0`} />}
        <span>{norm}</span>
      </span>
    );
  }

  // 4. NOT SUBMITTED / DISABLED (Neutral Slate)
  if (['NOT_SUBMITTED', 'DISABLED'].includes(norm)) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full font-mono uppercase tracking-wider bg-[#FFF9E5] text-[#526174] border border-[#E8DFC1] ${sizeClasses} ${className}`}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-[#718096] shrink-0" />
        <span>{norm}</span>
      </span>
    );
  }

  // 5. INVALID / EXPIRED / CANCELLED / FAILED (Red) - Clearly display actual invalid/expired result
  if (['INVALID', 'EXPIRED', 'CANCELLED', 'FAILED', 'REJECTED', 'ON_CHAIN_FAILED'].includes(norm)) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full font-mono uppercase tracking-wider bg-[#FEF2F2] bg-rose-500/15 text-[#991B1B] text-rose-500 border border-[#FECACA] ${sizeClasses} ${className}`}
      >
        {showIcon && <XCircle className={`${iconSizes} text-[#991B1B] shrink-0`} />}
        <span>{norm}</span>
      </span>
    );
  }

  // 4. NOT FOUND / UNREGISTERED (Red-tinted) - Clearly identify not found in database
  if (['UNREGISTERED', 'NOT_FOUND', 'VERIFIED_NOT_FOUND', 'UNKNOWN', 'INCONCLUSIVE'].includes(norm)) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full font-mono uppercase tracking-wider bg-[#FEF2F2] bg-rose-500/10 text-[#991B1B] text-rose-400 border border-[#FECACA] ${sizeClasses} ${className}`}
      >
        {showIcon && <HelpCircle className={`${iconSizes} text-[#991B1B] shrink-0`} />}
        <span>{norm}</span>
      </span>
    );
  }

  // 5. MALFORMED / INVALID FORMAT (Red-tinted) - Clearly identify format problem
  if (['MALFORMED', 'INVALID_FORMAT', 'INVALID_STRUCTURE'].includes(norm)) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full font-mono uppercase tracking-wider bg-[#FEF2F2] bg-rose-500/10 text-[#991B1B] text-rose-400 border border-[#FECACA] ${sizeClasses} ${className}`}
      >
        {showIcon && <AlertOctagon className={`${iconSizes} text-[#991B1B] shrink-0`} />}
        <span>{norm}</span>
      </span>
    );
  }

  // 6. DATABASE ERROR / SERVICE UNAVAILABLE (Neutral / Red error styling)
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-mono uppercase tracking-wider bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA] ${sizeClasses} ${className}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-[#991B1B] shrink-0" />
      <span>{norm}</span>
    </span>
  );
};
