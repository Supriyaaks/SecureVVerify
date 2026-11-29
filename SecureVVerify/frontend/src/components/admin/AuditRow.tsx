import React, { useState } from 'react';
import { AuditEvent } from '../../types';
import { formatDateTime } from '../../utils/formatters';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ChevronDown,
  ChevronUp,
  FileText,
  Clock
} from 'lucide-react';

interface AuditRowProps {
  event: AuditEvent;
}

export const AuditRow: React.FC<AuditRowProps> = ({ event }) => {
  const [expanded, setExpanded] = useState(false);

  const getStatusBadge = () => {
    const st = (event.operationStatus || event.status || 'SUCCESS').toUpperCase();
    if (st === 'SUCCESS') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium bg-[#E3F2E6] text-[#25603A] px-2.5 py-0.5 rounded-full border border-[#A3D3AD]">
          <CheckCircle2 className="w-3 h-3" />
          SUCCESS
        </span>
      );
    }
    if (st === 'WARNING' || st === 'FLAGGED') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium bg-[#FFF9E5] text-[#E68A2E] px-2.5 py-0.5 rounded-full border border-[#F8E7A1]">
          <AlertTriangle className="w-3 h-3" />
          FLAGGED
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium bg-[#F4D5DE]/70 text-[#C05638] px-2.5 py-0.5 rounded-full border border-[#F4D5DE]">
        <XCircle className="w-3 h-3" />
        FAILED
      </span>
    );
  };

  return (
    <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-4 shadow-xs hover:border-[#D7BFA8] transition-all">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1] text-[#243044] flex items-center justify-center shrink-0 mt-0.5">
            <FileText className="w-4 h-4 text-[#4A8EB8]" />
          </div>

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-xs text-[#243044]">
                {event.eventType.replace(/_/g, ' ')}
              </span>
              <code className="text-[10px] font-mono text-[#526174] bg-[#FFF9E5] px-2 py-0.5 rounded-full border border-[#E8DFC1]">
                {event.id}
              </code>
              {getStatusBadge()}
            </div>
            <p className="text-xs text-[#526174] mt-1 leading-snug">
              {event.summary}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#E8DFC1]/60">
          <div className="text-right">
            <span className="text-xs text-[#526174] block flex items-center gap-1 sm:justify-end">
              <Clock className="w-3 h-3" />
              {formatDateTime(event.timestamp)}
            </span>
            <span className="text-[10px] text-[#243044] font-medium block">
              Actor: {event.actorId}
            </span>
          </div>

          <button
            onClick={() => setExpanded(!expanded)}
            className="p-1.5 rounded-xl text-[#526174] hover:text-[#243044] hover:bg-[#FFF9E5] transition-colors"
            aria-label="Toggle details"
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-3 pt-3 border-t border-[#E8DFC1] bg-[#FFF9E5]/50 p-3 rounded-2xl text-xs space-y-1.5 font-mono">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-sans text-xs">
            <div>
              <span className="text-xs text-[#526174] block">Reference Object ID:</span>
              <code className="font-mono text-[#243044] font-semibold">{event.referenceId}</code>
            </div>
            {event.blockId && (
              <div>
                <span className="text-xs text-[#526174] block">Committed Block ID:</span>
                <code className="font-mono text-[#243044]">{event.blockId}</code>
              </div>
            )}
            <div>
              <span className="text-xs text-[#526174] block">Actor Classification:</span>
              <span className="font-medium text-[#243044]">{event.actorRole}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
