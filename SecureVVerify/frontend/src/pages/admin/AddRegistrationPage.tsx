import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  PlusCircle,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Lock
} from 'lucide-react';
import { Button } from '../../components/common/Button';
import { Modal } from '../../components/common/Modal';
import { StorageService } from '../../services/storage';
import { ApiService } from '../../services/api';
import {
  RegistrationRecord,
  VehicleClass,
  FuelType,
  RegistrationStatus
} from '../../types';
import { validatePlateFormat, normalizePlateNumber, prettyFormatPlate } from '../../utils/formatters';
import { useApp } from '../../context/AppContext';

export const AddRegistrationPage: React.FC = () => {
  const navigate = useNavigate();
  const { showToast, triggerRefresh, activeOfficer } = useApp();

  const [plateNumber, setPlateNumber] = useState('');
  const [vehicleClass, setVehicleClass] = useState<VehicleClass>('LMV');
  const [fuelType, setFuelType] = useState<FuelType>('Petrol');
  const [issuingRto, setIssuingRto] = useState('KA-03 Indiranagar, Bengaluru');
  const [status, setStatus] = useState<RegistrationStatus>('ACTIVE');
  const [registrationDate, setRegistrationDate] = useState('2026-03-01');
  const [fitnessExpiry, setFitnessExpiry] = useState('2041-02-28');
  const [ownerCategory, setOwnerCategory] = useState<'INDIVIDUAL' | 'COMMERCIAL' | 'STATE_TRANS'>('INDIVIDUAL');

  const [formError, setFormError] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handlePlateChange = (val: string) => {
    const cleaned = normalizePlateNumber(val);
    setPlateNumber(cleaned);
    setFormError(null);

    // Check duplicate
    if (cleaned.length >= 8) {
      const records = StorageService.getRegistrations();
      const existing = records.find(r => r.registrationNumber === cleaned);
      if (existing) {
        setDuplicateWarning(`Warning: Registration ${cleaned} is already registered in the ledger (Status: ${existing.status}).`);
      } else {
        setDuplicateWarning(null);
      }
    } else {
      setDuplicateWarning(null);
    }
  };

  const handlePreSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const validation = validatePlateFormat(plateNumber);
    if (!validation.isValid) {
      setFormError(validation.errorMessage || 'Invalid registration syntax.');
      return;
    }

    if (duplicateWarning) {
      setFormError('Cannot register duplicate vehicle number.');
      return;
    }

    const todayStr = new Date().toISOString().split('T')[0];
    if (registrationDate > todayStr) {
      setFormError('Registration date cannot be in the future.');
      return;
    }

    if (fitnessExpiry <= registrationDate) {
      setFormError('Fitness expiry date must be strictly after the registration date.');
      return;
    }

    setIsConfirmModalOpen(true);
  };

  const handleFinalSubmit = async () => {
    setIsSubmitting(true);
    setFormError(null);

    const newRecord: RegistrationRecord = {
      id: `REG-${plateNumber.slice(0, 2)}-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      registrationNumber: plateNumber,
      status,
      vehicleClass,
      fuelType,
      issuingRto,
      registrationDate,
      fitnessExpiry,
      ownerCategory,
      lastUpdated: new Date().toISOString()
    };

    try {
      await ApiService.createRegistration(newRecord);
      triggerRefresh();
      setIsSubmitting(false);
      setIsConfirmModalOpen(false);

      showToast({
        type: 'success',
        title: 'Registration Committed',
        message: `Issued cryptographic commitment for ${prettyFormatPlate(plateNumber)}.`
      });

      navigate('/admin/registrations');
    } catch (err: unknown) {
      setIsSubmitting(false);
      setIsConfirmModalOpen(false);
      setFormError((err as Error).message || 'Failed to submit registration.');
      showToast({
        type: 'error',
        title: 'Registration Failed',
        message: (err as Error).message || 'Server error'
      });
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 py-2">
      <div className="flex items-center justify-between">
        <Button
          variant="outline"
          size="sm"
          leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}
          onClick={() => navigate('/admin/registrations')}
        >
          Back to List
        </Button>

        <span className="text-xs text-[#526174]">
          Officer: <strong className="text-[#243044]">{activeOfficer.name}</strong>
        </span>
      </div>

      <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-6 sm:p-8 shadow-xs space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#243044]">
            Add Vehicle Registration
          </h1>
          <p className="text-xs sm:text-sm text-[#526174] mt-1">
            Create an authorized vehicle record and issue a cryptographic commitment to the permissioned blockchain ledger.
          </p>
        </div>

        {/* Privacy Note */}
        <div className="p-4 rounded-2xl bg-[#DCEEFF]/50 border border-[#FFF1A8] text-xs text-[#243044] flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-[#4A8EB8] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong className="text-[#243044]">Privacy architecture rule:</strong> Citizen personal data (owner name, home address, phone number) is restricted from ledger commitments. Only generalized category, RTO, and technical vehicle parameters are stored.
          </p>
        </div>

        <form onSubmit={handlePreSubmit} className="space-y-5">
          {/* Registration Number */}
          <div>
            <label className="text-xs uppercase tracking-wider font-semibold text-[#243044] block mb-1.5">
              Vehicle Registration Number *
            </label>
            <input
              type="text"
              value={plateNumber}
              onChange={e => handlePlateChange(e.target.value)}
              placeholder="e.g. KA03AB1234"
              maxLength={11}
              required
              className="w-full font-mono text-xl uppercase px-4 py-3 rounded-2xl border border-[#E8DFC1] bg-[#FFF9E5]/50 text-[#243044] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FFE58A]"
            />
            {plateNumber && (
              <p className="text-xs text-[#25603A] font-mono mt-1">
                Formatted: {prettyFormatPlate(plateNumber)}
              </p>
            )}
            {duplicateWarning && (
              <p className="text-xs text-[#C05638] flex items-center gap-1 mt-1.5 font-medium">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {duplicateWarning}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Vehicle Class */}
            <div>
              <label className="text-xs font-semibold text-[#243044] block mb-1.5">
                Vehicle Classification *
              </label>
              <select
                value={vehicleClass}
                onChange={e => setVehicleClass(e.target.value as VehicleClass)}
                className="w-full text-xs p-3 rounded-2xl border border-[#E8DFC1] bg-[#FFF9E5]/50 text-[#243044] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FFE58A]"
              >
                <option value="LMV">LMV (Light Motor Vehicle - Car)</option>
                <option value="MCWG">MCWG (Motorcycle with Gear)</option>
                <option value="MCWOG">MCWOG (Scooter / Without Gear)</option>
                <option value="HMV">HMV (Heavy Motor Vehicle)</option>
                <option value="EV_LMV">EV_LMV (Electric Passenger Car)</option>
                <option value="COMMERCIAL">COMMERCIAL (Commercial Transport)</option>
              </select>
            </div>

            {/* Fuel Type */}
            <div>
              <label className="text-xs font-semibold text-[#243044] block mb-1.5">
                Fuel Specification *
              </label>
              <select
                value={fuelType}
                onChange={e => setFuelType(e.target.value as FuelType)}
                className="w-full text-xs p-3 rounded-2xl border border-[#E8DFC1] bg-[#FFF9E5]/50 text-[#243044] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FFE58A]"
              >
                <option value="Petrol">Petrol</option>
                <option value="Diesel">Diesel</option>
                <option value="Electric">Electric</option>
                <option value="CNG">CNG</option>
                <option value="Hybrid">Hybrid</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Issuing RTO */}
            <div>
              <label className="text-xs font-semibold text-[#243044] block mb-1.5">
                Issuing RTO Jurisdiction *
              </label>
              <input
                type="text"
                value={issuingRto}
                onChange={e => setIssuingRto(e.target.value)}
                required
                className="w-full text-xs p-3 rounded-2xl border border-[#E8DFC1] bg-[#FFF9E5]/50 text-[#243044] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FFE58A]"
              />
            </div>

            {/* Initial Status */}
            <div>
              <label className="text-xs font-semibold text-[#243044] block mb-1.5">
                Initial Registration Status *
              </label>
              <select
                value={status}
                onChange={e => setStatus(e.target.value as RegistrationStatus)}
                className="w-full text-xs p-3 rounded-2xl border border-[#E8DFC1] bg-[#FFF9E5]/50 text-[#243044] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FFE58A]"
              >
                <option value="ACTIVE">ACTIVE (Authorized for Road Use)</option>
                <option value="PENDING">PENDING (Awaiting Document Verification)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Registration Date */}
            <div>
              <label className="text-xs font-semibold text-[#243044] block mb-1.5">
                Registration Date *
              </label>
              <input
                type="date"
                value={registrationDate}
                onChange={e => setRegistrationDate(e.target.value)}
                required
                className="w-full text-xs p-3 rounded-2xl border border-[#E8DFC1] bg-[#FFF9E5]/50 text-[#243044] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FFE58A]"
              />
            </div>

            {/* Fitness Expiry */}
            <div>
              <label className="text-xs font-semibold text-[#243044] block mb-1.5">
                Fitness Certificate Expiry *
              </label>
              <input
                type="date"
                value={fitnessExpiry}
                onChange={e => setFitnessExpiry(e.target.value)}
                required
                className="w-full text-xs p-3 rounded-2xl border border-[#E8DFC1] bg-[#FFF9E5]/50 text-[#243044] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FFE58A]"
              />
            </div>
          </div>

          {/* Owner Category (Privacy Preserving) */}
          <div>
            <label className="text-xs font-semibold text-[#243044] block mb-1.5">
              Owner Category (Non-identifying classification)
            </label>
            <div className="flex items-center gap-3">
              {(['INDIVIDUAL', 'COMMERCIAL', 'STATE_TRANS'] as const).map(cat => (
                <label
                  key={cat}
                  className="flex items-center gap-2 text-xs text-[#526174] cursor-pointer"
                >
                  <input
                    type="radio"
                    name="ownerCategory"
                    checked={ownerCategory === cat}
                    onChange={() => setOwnerCategory(cat)}
                    className="accent-[#243044]"
                  />
                  <span>{cat.replace('_', ' ')}</span>
                </label>
              ))}
            </div>
          </div>

          {formError && (
            <div className="p-3.5 rounded-2xl bg-[#FBF0EC] border border-[#F4C6AD] text-xs text-[#C05638] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Buttons */}
          <div className="pt-4 border-t border-[#E8DFC1] flex items-center justify-end gap-3">
            <Button
              variant="outline"
              type="button"
              onClick={() => navigate('/admin/registrations')}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
              leftIcon={<PlusCircle className="w-4 h-4" />}
            >
              Review & Submit Registration
            </Button>
          </div>
        </form>
      </div>

      {/* Review Summary Modal */}
      <Modal
        isOpen={isConfirmModalOpen}
        onClose={() => setIsConfirmModalOpen(false)}
        title="Confirm New Registration"
        description="Verify vehicle details before committing commitment to ledger"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsConfirmModalOpen(false)}
              disabled={isSubmitting}
            >
              Back to Edit
            </Button>
            <Button
              variant="primary"
              size="sm"
              isLoading={isSubmitting}
              leftIcon={<CheckCircle2 className="w-4 h-4" />}
              onClick={handleFinalSubmit}
            >
              Confirm & Issue to Ledger
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="p-3 bg-[#FFF9E5]/60 rounded-2xl border border-[#E8DFC1] flex items-center justify-between">
            <span className="text-[#526174]">Plate Number:</span>
            <span className="font-mono font-bold text-sm text-[#243044]">
              {prettyFormatPlate(plateNumber)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="p-3 bg-[#FFF9E5]/50 rounded-2xl border border-[#E8DFC1]">
              <span className="text-xs text-[#526174] block">Class:</span>
              <span className="font-semibold text-[#243044]">{vehicleClass}</span>
            </div>
            <div className="p-3 bg-[#FFF9E5]/50 rounded-2xl border border-[#E8DFC1]">
              <span className="text-xs text-[#526174] block">Fuel:</span>
              <span className="font-semibold text-[#243044]">{fuelType}</span>
            </div>
            <div className="p-3 bg-[#FFF9E5]/50 rounded-2xl border border-[#E8DFC1]">
              <span className="text-xs text-[#526174] block">Status:</span>
              <span className="font-semibold text-[#25603A]">{status}</span>
            </div>
            <div className="p-3 bg-[#FFF9E5]/50 rounded-2xl border border-[#E8DFC1]">
              <span className="text-xs text-[#526174] block">Expiry:</span>
              <span className="font-semibold text-[#243044]">{fitnessExpiry}</span>
            </div>
          </div>

          <div className="p-3 bg-[#FFF9E5]/50 rounded-2xl border border-[#E8DFC1]">
            <span className="text-xs text-[#526174] block">Issuing RTO:</span>
            <span className="font-medium text-[#243044]">{issuingRto}</span>
          </div>

          <p className="text-xs text-[#526174] pt-1">
            This will log an immutable registration event in the audit trail.
          </p>
        </div>
      </Modal>
    </div>
  );
};
