import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Car,
  PlusCircle,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  ArrowLeft,
  ShieldCheck
} from 'lucide-react';
import { ApiService } from '../../services/api';
import { APP_CONFIG } from '../../config/appConfig';
import { useApp } from '../../context/AppContext';

export const AddVehiclePage: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useApp();

  const [registrationNumber, setRegistrationNumber] = useState('');
  const [vehicleClass, setVehicleClass] = useState('LMV');
  const [fuelType, setFuelType] = useState('Petrol');
  const [issuingRto, setIssuingRto] = useState('KA-03 Indiranagar, Bengaluru');
  const [registrationDate, setRegistrationDate] = useState(new Date().toISOString().split('T')[0]);
  const [fitnessExpiry, setFitnessExpiry] = useState(
    new Date(Date.now() + 15 * 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  );
  const [ownerCategory, setOwnerCategory] = useState('INDIVIDUAL');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalized = registrationNumber.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  const matchedRule = APP_CONFIG.plateCategoryRules.find(r => r.regex.test(normalized));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!normalized) {
      setError('Please provide a valid registration number.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await ApiService.createRegistration({
        registration_number: normalized,
        vehicle_class: vehicleClass,
        fuel_type: fuelType,
        issuing_rto: issuingRto.trim(),
        registration_date: registrationDate,
        fitness_expiry: fitnessExpiry,
        owner_category: ownerCategory,
        status: 'ACTIVE',
        registration_reference: `REG-${normalized}`
      });

      showToast({
        type: 'success',
        title: 'Registration Created',
        message: `Vehicle ${normalized} registered and protected identifier generated.`
      });

      navigate('/admin/vehicles');
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to submit registration record.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 text-left max-w-3xl mx-auto">
      {/* Title */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => navigate('/admin/vehicles')}
          className="p-2 rounded-lg bg-[#FFF9E5] hover:bg-[#1A2434] text-[#526174] hover:text-[#243044] border border-[#E8DFC1] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-[#243044] flex items-center gap-2">
            <PlusCircle className="w-5 h-5 text-emerald-400" />
            <span>Register New Vehicle Record</span>
          </h1>
          <p className="text-xs text-[#526174] mt-0.5">
            Persist off-chain registration with authoritative SHA-256 salted commitment generation.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-950/40 border border-red-800/40 text-red-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Form Card */}
      <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Registration Number */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#243044] mb-1.5">
              Registration Number (Standard State or Bharat Series)
            </label>
            <input
              type="text"
              value={registrationNumber}
              onChange={e => setRegistrationNumber(e.target.value.toUpperCase())}
              placeholder="e.g. KA03AB1234 or 22BH1234AA"
              className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-4 py-2.5 text-sm font-mono font-bold text-[#243044] placeholder-gray-600 focus:outline-none focus:border-emerald-500 uppercase tracking-wider"
              required
            />
            <div className="mt-2 text-xs flex items-center justify-between">
              <span className="text-[#718096] text-[11px]">Format Syntax Validation:</span>
              {matchedRule ? (
                <span className="text-emerald-400 font-semibold flex items-center gap-1 font-mono text-[11px]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {matchedRule.name} ({matchedRule.key})
                </span>
              ) : normalized.length > 0 ? (
                <span className="text-amber-400 font-mono text-[11px]">
                  Awaiting valid format syntax...
                </span>
              ) : (
                <span className="text-[#718096] font-mono text-[11px]">Required</span>
              )}
            </div>
          </div>

          {/* Vehicle Class & Fuel Type */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#243044] mb-1.5">
                Vehicle Category Class
              </label>
              <select
                value={vehicleClass}
                onChange={e => setVehicleClass(e.target.value)}
                className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] font-mono focus:outline-none focus:border-emerald-500"
              >
                <option value="LMV">LMV — Light Motor Vehicle</option>
                <option value="MCWG">MCWG — Motorcycle with Gear</option>
                <option value="MCWOG">MCWOG — Motorcycle without Gear (Scooter)</option>
                <option value="HMV">HMV — Heavy Motor Vehicle</option>
                <option value="EV_LMV">EV_LMV — Electric Light Motor Vehicle</option>
                <option value="COMMERCIAL">COMMERCIAL — Commercial Transport</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#243044] mb-1.5">
                Fuel / Propulsion Type
              </label>
              <select
                value={fuelType}
                onChange={e => setFuelType(e.target.value)}
                className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] font-mono focus:outline-none focus:border-emerald-500"
              >
                <option value="Petrol">Petrol</option>
                <option value="Diesel">Diesel</option>
                <option value="Electric">Electric</option>
                <option value="CNG">CNG</option>
                <option value="Hybrid">Hybrid</option>
              </select>
            </div>
          </div>

          {/* Issuing RTO */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#243044] mb-1.5">
              Issuing Regional Transport Office (RTO)
            </label>
            <input
              type="text"
              value={issuingRto}
              onChange={e => setIssuingRto(e.target.value)}
              placeholder="e.g. KA-03 Indiranagar, Bengaluru"
              className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] focus:outline-none focus:border-emerald-500"
              required
            />
          </div>

          {/* Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#243044] mb-1.5">
                Registration Date
              </label>
              <input
                type="date"
                value={registrationDate}
                onChange={e => setRegistrationDate(e.target.value)}
                className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] font-mono focus:outline-none focus:border-emerald-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#243044] mb-1.5">
                Fitness Certificate Expiry
              </label>
              <input
                type="date"
                value={fitnessExpiry}
                onChange={e => setFitnessExpiry(e.target.value)}
                className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] font-mono focus:outline-none focus:border-emerald-500"
                required
              />
            </div>
          </div>

          {/* Owner Classification */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#243044] mb-1.5">
              Owner Classification
            </label>
            <select
              value={ownerCategory}
              onChange={e => setOwnerCategory(e.target.value)}
              className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] font-mono focus:outline-none focus:border-emerald-500"
            >
              <option value="INDIVIDUAL">INDIVIDUAL (Private Citizen)</option>
              <option value="COMMERCIAL">COMMERCIAL (Commercial Enterprise)</option>
              <option value="STATE_TRANS">STATE_TRANS (State Transport Undertaking)</option>
            </select>
          </div>

          {/* Submit */}
          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => navigate('/admin/vehicles')}
              className="px-4 py-2 bg-[#FFF9E5] hover:bg-[#1A2434] text-[#243044] rounded-lg text-xs font-semibold border border-[#E8DFC1]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !matchedRule}
              className="px-6 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-2 shadow-xs transition-colors"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Submitting to Database...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Register & Compute Commitment</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
