import React from 'react';
import type { LucideIcon } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: string | number | null | undefined;
  icon: LucideIcon;
  sublabel?: string;
  color?: 'emerald' | 'blue' | 'indigo' | 'sky' | 'amber' | 'red' | 'purple' | 'pink' | 'gray';
  loading?: boolean;
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  icon: Icon,
  sublabel,
  color = 'blue',
  loading = false
}) => {
  const colorMap: Record<string, string> = {
    emerald: 'text-[#166534] bg-[#F0FDF4] border-[#BBF7D0]',
    blue: 'text-[#1E40AF] bg-[#EFF6FF] border-[#BFDBFE]',
    indigo: 'text-[#1E40AF] bg-[#EFF6FF] border-[#BFDBFE]',
    sky: 'text-[#0369A1] bg-[#F0F9FF] border-[#BAE6FD]',
    amber: 'text-[#92400E] bg-[#FFFBEB] border-[#FDE68A]',
    red: 'text-[#991B1B] bg-[#FEF2F2] border-[#FECACA]',
    purple: 'text-[#B18A24] bg-[#FFF1A8] border-[#FFE58A]',
    pink: 'text-[#B18A24] bg-[#FFF1A8] border-[#FFE58A]',
    gray: 'text-[#526174] bg-[#FFF9E5] border-[#E8DFC1]'
  };

  const activeColor = colorMap[color] || colorMap.blue;

  return (
    <div className="card-elegant p-5 relative overflow-hidden transition-all">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] break-words">{label}</p>
          {loading ? (
            <div className="h-8 w-20 bg-[var(--border-subtle)] animate-pulse rounded mt-2" />
          ) : (
            <h3 className="text-2xl font-bold font-mono text-[var(--text-main)] mt-1">
              {value !== undefined && value !== null ? value : '—'}
            </h3>
          )}
          {sublabel && (
            <p className="text-xs text-[var(--text-muted)] mt-1 font-sans break-words">{sublabel}</p>
          )}
        </div>
        <div className={`p-2.5 rounded-xl border shrink-0 ${activeColor}`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
    </div>
  );
};
