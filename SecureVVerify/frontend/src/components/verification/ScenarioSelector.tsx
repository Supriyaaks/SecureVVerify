import React from 'react';
import { SAMPLE_SCENARIOS, SampleScenario } from '../../data/mockData';
import { StatusBadge } from '../common/StatusBadge';
import { Sparkles } from 'lucide-react';

interface ScenarioSelectorProps {
  onSelectScenario: (scenario: SampleScenario) => void;
  disabled?: boolean;
}

export const ScenarioSelector: React.FC<ScenarioSelectorProps> = ({
  onSelectScenario,
  disabled = false
}) => {
  return (
    <div className="bg-[#FFF9E5]/60 border border-[#E8DFC1] rounded-3xl p-5 mb-6 shadow-xs">
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#E68A2E]" />
          <h3 className="font-serif font-semibold text-sm text-[#243044]">
            Evaluator Testing Scenarios (1-Click Testbed)
          </h3>
        </div>
        <span className="text-xs text-[#526174]">
          Select any case to test all 6 verification outcomes
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {SAMPLE_SCENARIOS.map(scenario => (
          <button
            key={scenario.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelectScenario(scenario)}
            className="text-left p-3.5 rounded-2xl bg-[#FFFFFF] hover:bg-[#FFF9E5] border border-[#E8DFC1] hover:border-[#D7BFA8] transition-all group shadow-xs hover:shadow-sm hover:-translate-y-0.5 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-[#FFE58A]"
          >
            <div className="flex items-center justify-between mb-2 flex-wrap gap-1">
              <span className="font-mono font-semibold text-xs text-[#243044] bg-[#FFF9E5] group-hover:bg-[#F8E7A1] px-2.5 py-0.5 rounded-full border border-[#E8DFC1] transition-colors">
                {scenario.plateNumber}
              </span>
              <StatusBadge status={scenario.category} size="sm" />
            </div>
            <div className="flex items-center justify-between gap-1">
              <p className="text-xs font-semibold text-[#243044] line-clamp-1">
                {scenario.name}
              </p>
              {scenario.formatType && (
                <span className="text-[10px] text-[#526174] bg-[#FFF9E5] px-2 py-0.5 rounded-full border border-[#E8DFC1] shrink-0">
                  {scenario.formatType}
                </span>
              )}
            </div>
            <p className="text-xs text-[#526174] mt-1.5 line-clamp-2 leading-relaxed">
              {scenario.description}
            </p>
          </button>
        ))}
      </div>
    </div>
  );
};
