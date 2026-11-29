import React from 'react';
import { useApp } from '../../context/AppContext';
import { CheckCircle2, AlertTriangle, AlertCircle, Info, X } from 'lucide-react';

export const ToastContainer: React.FC = () => {
  const { toasts, removeToast } = useApp();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none no-print">
      {toasts.map(toast => {
        const icons = {
          success: <CheckCircle2 className="w-4 h-4 text-[#166534] shrink-0 mt-0.5" />,
          error: <AlertCircle className="w-4 h-4 text-[#991B1B] shrink-0 mt-0.5" />,
          warning: <AlertTriangle className="w-4 h-4 text-[#92400E] shrink-0 mt-0.5" />,
          info: <Info className="w-4 h-4 text-[#1E40AF] shrink-0 mt-0.5" />
        };

        const borderColors = {
          success: 'border-[#BBF7D0] bg-[#F0FDF4]',
          error: 'border-[#FECACA] bg-[#FEF2F2]',
          warning: 'border-[#FDE68A] bg-[#FFFBEB]',
          info: 'border-[#BFDBFE] bg-[#EFF6FF]'
        };

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto p-3.5 rounded-xl border shadow-xl flex items-start gap-3 text-left transition-all ${borderColors[toast.type]}`}
          >
            {icons[toast.type]}
            <div className="flex-1 min-w-0">
              <h4 className="text-xs font-bold text-[#243044]">{toast.title}</h4>
              {toast.message && (
                <p className="text-xs text-[#526174] mt-0.5 leading-relaxed break-words">{toast.message}</p>
              )}
            </div>
            <button
              onClick={() => removeToast(toast.id)}
              className="text-[#718096] hover:text-[#243044] transition-colors shrink-0"
              aria-label="Close notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
