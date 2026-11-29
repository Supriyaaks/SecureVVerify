import React from 'react';
import {
  CheckCircle2,
  Loader2,
  FileText,
  ScanLine,
  CheckCheck,
  ShieldCheck,
  Database,
  Award
} from 'lucide-react';

export interface TimelineStepItem {
  key: string;
  label: string;
  detail: string;
  status: 'pending' | 'active' | 'completed';
}

interface VerificationTimelineProps {
  currentStepIndex: number;
  isDemoSimulation: boolean;
}

export const VerificationTimeline: React.FC<VerificationTimelineProps> = ({
  currentStepIndex,
  isDemoSimulation
}) => {
  const steps: TimelineStepItem[] = [
    {
      key: 'input',
      label: 'Input Received',
      detail: 'Number plate image or text acquired',
      status: currentStepIndex > 0 ? 'completed' : currentStepIndex === 0 ? 'active' : 'pending'
    },
    {
      key: 'ocr',
      label: 'Number Recognition (OCR)',
      detail: 'ANPR character isolation & confidence check',
      status: currentStepIndex > 1 ? 'completed' : currentStepIndex === 1 ? 'active' : 'pending'
    },
    {
      key: 'format',
      label: 'Format Validation',
      detail: 'Regional transport syntax rules check',
      status: currentStepIndex > 2 ? 'completed' : currentStepIndex === 2 ? 'active' : 'pending'
    },
    {
      key: 'privacy',
      label: 'Privacy Protection',
      detail: 'Salted cryptographic commitment hash generated',
      status: currentStepIndex > 3 ? 'completed' : currentStepIndex === 3 ? 'active' : 'pending'
    },
    {
      key: 'status',
      label: 'Authorized Status Query',
      detail: 'Permissioned blockchain state checked',
      status: currentStepIndex > 4 ? 'completed' : currentStepIndex === 4 ? 'active' : 'pending'
    },
    {
      key: 'result',
      label: 'Result Prepared',
      detail: 'Privacy-filtered verification report generated',
      status: currentStepIndex >= 5 ? 'completed' : 'pending'
    }
  ];

  const icons = [FileText, ScanLine, CheckCheck, ShieldCheck, Database, Award];

  return (
    <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-6 shadow-xs">
      <div className="flex items-center justify-between pb-4 mb-4 border-b border-[#E8DFC1]">
        <div>
          <h3 className="font-serif font-semibold text-base text-[#243044]">
            Verification Processing Pipeline
          </h3>
          <p className="text-xs text-[#526174]">
            Sequential privacy and cryptographic validation steps
          </p>
        </div>
        {isDemoSimulation && (
          <span className="text-xs font-medium bg-[#FFF9E5] text-[#526174] px-3 py-1 rounded-full border border-[#E8DFC1]">
            Simulated Demonstration
          </span>
        )}
      </div>

      <div className="space-y-4">
        {steps.map((step, idx) => {
          const StepIcon = icons[idx];
          const isActive = step.status === 'active';
          const isCompleted = step.status === 'completed';

          return (
            <div key={step.key} className="flex items-start gap-3.5">
              {/* Step indicator circle */}
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-all ${
                  isCompleted
                    ? 'bg-[#FFF1A8] text-[#243044] border border-[#E8DFC1]'
                    : isActive
                    ? 'bg-[#FFE58A] text-[#243044] border border-[#E8D450] animate-pulse shadow-xs'
                    : 'bg-[#FFF9E5] text-[#526174] border border-[#E8DFC1]'
                }`}
              >
                {isCompleted ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : isActive ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <StepIcon className="w-4 h-4" />
                )}
              </div>

              {/* Step text */}
              <div className="flex-1 min-w-0 pt-0.5">
                <div className="flex items-center justify-between">
                  <p
                    className={`text-sm font-medium ${
                      isActive
                        ? 'text-[#243044] font-semibold'
                        : isCompleted
                        ? 'text-[#243044]'
                        : 'text-[#526174]'
                    }`}
                  >
                    {step.label}
                  </p>
                  <span className="text-[10px] uppercase tracking-wider text-[#526174]">
                    Step {idx + 1} of 6
                  </span>
                </div>
                <p className="text-xs text-[#526174] mt-0.5">{step.detail}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
