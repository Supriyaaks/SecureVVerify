import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { Database } from 'lucide-react';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description: string;
  actionText?: string;
  onAction?: () => void;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon = Database,
  title,
  description,
  actionText,
  onAction,
  className = ''
}) => {
  return (
    <div className={`bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-12 text-center flex flex-col items-center justify-center ${className}`}>
      <div className="w-14 h-14 rounded-xl bg-gray-800/80 border border-gray-700/80 flex items-center justify-center text-[#526174] mb-4">
        <Icon className="w-7 h-7 text-[#526174]" />
      </div>
      <h3 className="text-base font-semibold text-[#243044] mb-1">{title}</h3>
      <p className="text-sm text-[#526174] max-w-md mb-6">{description}</p>
      {actionText && onAction && (
        <button
          onClick={onAction}
          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg transition-colors shadow-xs"
        >
          {actionText}
        </button>
      )}
    </div>
  );
};
