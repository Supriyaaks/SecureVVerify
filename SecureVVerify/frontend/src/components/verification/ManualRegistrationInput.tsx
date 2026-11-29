import React from 'react';
import { X, Sparkles, AlertCircle, Info, CheckCircle2 } from 'lucide-react';
import { normalizePlateNumber, validatePlateFormat, prettyFormatPlate } from '../../utils/formatters';

interface ManualRegistrationInputProps {
  value: string;
  onChange: (val: string) => void;
  onClear: () => void;
  disabled?: boolean;
}

export const ManualRegistrationInput: React.FC<ManualRegistrationInputProps> = ({
  value,
  onChange,
  onClear,
  disabled = false
}) => {
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const cleaned = normalizePlateNumber(raw);
    onChange(cleaned);
  };

  const validation = value ? validatePlateFormat(value) : null;
  const pretty = value ? prettyFormatPlate(value) : '';

  const sampleSuggestions = ['KA03AB1234', '22BH1234AA', 'DL04CD5678', 'HR26XY4321'];

  return (
    <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-5 sm:p-6 shadow-xs">
      <div className="flex items-center justify-between mb-2">
        <label
          htmlFor="manual-reg-input"
          className="text-xs uppercase tracking-wider font-semibold text-[#243044]"
        >
          Vehicle Registration Number
        </label>
        {value && (
          <button
            type="button"
            onClick={onClear}
            disabled={disabled}
            className="text-xs text-[#526174] hover:text-[#243044] flex items-center gap-1 transition-colors"
            aria-label="Clear registration input"
          >
            <X className="w-3.5 h-3.5" />
            Clear
          </button>
        )}
      </div>

      <div className="relative">
        <input
          id="manual-reg-input"
          type="text"
          value={value}
          onChange={handleInputChange}
          placeholder="e.g. KA03AB1234 or 22BH1234AA"
          disabled={disabled}
          maxLength={12}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={validation ? !validation.isValid : undefined}
          aria-describedby="manual-input-format-desc"
          className={`w-full text-xl sm:text-2xl font-mono tracking-wider px-4 py-3.5 rounded-2xl border bg-[#FFF9E5]/40 text-[#243044] uppercase focus:bg-white focus:outline-none focus:ring-2 transition-all ${
            validation && !validation.isValid
              ? 'border-[#F4C6AD] focus:ring-[#E07A5F]'
              : validation && validation.isValid
              ? 'border-[#A3D3AD] focus:ring-[#25603A]'
              : 'border-[#E8DFC1] focus:ring-[#FFE58A]'
          } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        />

        {value && validation && (
          <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center">
            {validation.isValid ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600" aria-label="Format syntax valid" />
            ) : (
              <AlertCircle className="w-5 h-5 text-[#C05638]" aria-label="Format syntax invalid" />
            )}
          </div>
        )}
      </div>

      {/* Formatting & Syntax Category Preview */}
      {value && validation && (
        <div id="manual-input-format-desc" className="mt-2.5 flex items-center justify-between text-xs flex-wrap gap-2">
          {validation.isValid ? (
            <span className="text-[#25603A] font-medium flex items-center gap-1.5 flex-wrap">
              <span>{validation.categoryName || 'Recognized Format'}:</span>
              <strong className="font-mono bg-[#E3F2E6] text-[#25603A] px-2.5 py-0.5 rounded-full border border-[#A3D3AD]">
                {pretty}
              </strong>
            </span>
          ) : (
            <span className="text-[#C05638] flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              {validation.errorMessage}
            </span>
          )}
        </div>
      )}

      {/* Architectural Caution Callout */}
      <div className="mt-4 p-3.5 rounded-2xl bg-[#FFF9E5]/70 border border-[#E8DFC1] text-xs text-[#526174] flex items-start gap-2.5">
        <Info className="w-4 h-4 text-[#4A8EB8] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-[#243044]">Architectural notice:</strong> Conforming registration syntax does <em>not</em> establish that a physical plate is genuine or registered with authorities. Verification checks the cryptographic commitment against authorized records.
        </p>
      </div>

      {/* Quick Clickable Suggestions */}
      <div className="mt-4 pt-3.5 border-t border-[#E8DFC1] flex items-center gap-2 flex-wrap">
        <span className="text-xs font-medium text-[#526174] flex items-center gap-1">
          <Sparkles className="w-3.5 h-3.5 text-[#E68A2E]" />
          Sample plates:
        </span>
        {sampleSuggestions.map(sample => (
          <button
            key={sample}
            type="button"
            onClick={() => onChange(sample)}
            disabled={disabled}
            className="text-xs font-mono font-medium px-2.5 py-1 rounded-xl bg-[#FFF9E5] hover:bg-[#F8E7A1] text-[#243044] border border-[#E8DFC1] hover:border-[#D7BFA8] transition-all"
          >
            {sample}
          </button>
        ))}
      </div>
    </div>
  );
};
