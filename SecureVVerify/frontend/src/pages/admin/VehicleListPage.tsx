import React, { useState, useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  Car,
  Search,
  PlusCircle,
  RefreshCw,
  AlertTriangle,
  Blocks,
  Eye,
  CheckCircle2,
  Lock,
  Fuel,
  Building2,
  Calendar,
  ShieldCheck
} from 'lucide-react';
import { ApiService } from '../../services/api';
import type { RegistrationRecord } from '../../types';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Modal } from '../../components/common/Modal';
import { EmptyState } from '../../components/common/EmptyState';
import { useApp } from '../../context/AppContext';

export const VehicleListPage: React.FC = () => {
  const { showToast } = useApp();
  const [vehicles, setVehicles] = useState<RegistrationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [classFilter, setClassFilter] = useState('ALL');
  const [selectedVehicle, setSelectedVehicle] = useState<RegistrationRecord | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const fetchRecords = async () => {
    setLoading(true);
    setError(null);
    try {
      const records = await ApiService.getRegistrations(0, 200);
      setVehicles(records);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to load vehicle registrations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords();
  }, []);

  const handleSyncBlockchain = async (vehicle: RegistrationRecord) => {
    setSyncingId(vehicle.id || vehicle.registrationNumber);
    try {
      const updated = await ApiService.syncBlockchain(vehicle.id || vehicle.registrationNumber);
      showToast({
        type: 'success',
        title: 'Blockchain Synchronized',
        message: `Anchored ${vehicle.registrationNumber} on-chain with Tx ${updated.txHash?.slice(0, 10)}...`
      });
      fetchRecords();
      if (selectedVehicle?.id === vehicle.id) {
        setSelectedVehicle(updated);
      }
    } catch (err: unknown) {
      showToast({
        type: 'error',
        title: 'Sync Failed',
        message: (err as Error).message || 'Could not synchronize to blockchain node.'
      });
    } finally {
      setSyncingId(null);
    }
  };

  const filteredVehicles = vehicles.filter(v => {
    const term = search.toLowerCase();
    const matchesSearch = !search ||
      v.registrationNumber.toLowerCase().includes(term) ||
      (v.issuingRto && v.issuingRto.toLowerCase().includes(term)) ||
      (v.id && v.id.toLowerCase().includes(term));

    const matchesStatus = statusFilter === 'ALL' || v.status === statusFilter;
    const matchesClass = classFilter === 'ALL' || v.vehicleClass === classFilter;

    return matchesSearch && matchesStatus && matchesClass;
  });

  return (
    <div className="space-y-6 text-left max-w-7xl mx-auto">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#243044] flex items-center gap-2">
            <Car className="w-6 h-6 text-emerald-400" />
            <span>Vehicle Registration Records</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">
            Authoritative registry records stored off-chain and reconciled with smart contract state.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchRecords}
            disabled={loading}
            className="p-2 rounded-lg bg-[#FFF9E5] hover:bg-[#1A2434] text-[#526174] hover:text-[#243044] border border-[#E8DFC1] transition-colors"
            title="Refresh records"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <NavLink
            to="/admin/vehicles/add"
            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-2 transition-colors shadow-xs"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Register Vehicle</span>
          </NavLink>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-950/40 border border-red-800/40 text-red-300 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={fetchRecords} className="px-3 py-1 bg-red-900 text-white text-xs font-semibold rounded">
            Retry
          </button>
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-4 flex flex-col md:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-[#718096] absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by registration number, issuing RTO, or reference ID..."
            className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg pl-9 pr-3 py-2 text-xs text-[#243044] placeholder-gray-500 focus:outline-none focus:border-emerald-500 font-mono"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] font-mono focus:outline-none focus:border-emerald-500"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="REVOKED">REVOKED</option>
            <option value="SUSPENDED">SUSPENDED</option>
          </select>

          <select
            value={classFilter}
            onChange={e => setClassFilter(e.target.value)}
            className="bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] font-mono focus:outline-none focus:border-emerald-500"
          >
            <option value="ALL">All Classes</option>
            <option value="LMV">LMV (Light Motor Vehicle)</option>
            <option value="MCWG">MCWG (Motorcycle with Gear)</option>
            <option value="MCWOG">MCWOG (Scooter)</option>
            <option value="COMMERCIAL">COMMERCIAL</option>
            <option value="EV_LMV">Electric LMV</option>
          </select>
        </div>
      </div>

      {/* Records Table */}
      {filteredVehicles.length === 0 ? (
        <EmptyState
          icon={Car}
          title="No registration records found"
          description={
            vehicles.length === 0
              ? 'No vehicle records exist in the database.'
              : 'No records match your selected search and filter criteria.'
          }
        />
      ) : (
        <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E8DFC1] text-[10px] uppercase font-semibold text-[#526174] font-mono bg-[#101622]">
                  <th className="py-3 px-4">Registration</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Class</th>
                  <th className="py-3 px-4">Fuel</th>
                  <th className="py-3 px-4">Issuing Authority</th>
                  <th className="py-3 px-4">Ledger Anchoring</th>
                  <th className="py-3 px-4">Expiry</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F293D]">
                {filteredVehicles.map((v, idx) => (
                  <tr key={idx} className="hover:bg-[#101622] transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-[#243044]">
                      {v.registrationNumber}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge status={v.status} size="sm" />
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-[#526174]">
                      {v.vehicleClass}
                    </td>
                    <td className="py-3.5 px-4 text-[#243044] font-mono text-[11px]">
                      {v.fuelType}
                    </td>
                    <td className="py-3.5 px-4 text-[#243044] truncate max-w-[180px]" title={v.issuingRto}>
                      {v.issuingRto || '—'}
                    </td>
                    <td className="py-3.5 px-4">
                      {v.onChainRegistered ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400 bg-emerald-950/40 border border-emerald-800/40 px-2 py-0.5 rounded">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Anchored</span>
                        </span>
                      ) : (
                        <button
                          onClick={() => handleSyncBlockchain(v)}
                          disabled={syncingId === (v.id || v.registrationNumber)}
                          className="inline-flex items-center gap-1 text-[10px] font-mono text-blue-400 hover:text-blue-300 bg-blue-950/40 hover:bg-blue-900/60 border border-blue-800/40 px-2 py-0.5 rounded transition-colors"
                          title="Anchor this off-chain record on the EVM smart contract"
                        >
                          <Blocks className="w-3 h-3" />
                          <span>{syncingId === (v.id || v.registrationNumber) ? 'Syncing...' : 'Sync On-Chain'}</span>
                        </button>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-[#526174]">
                      {v.fitnessExpiry || '—'}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() => setSelectedVehicle(v)}
                        className="px-2.5 py-1 rounded bg-[#FFF9E5] hover:bg-[#1A2434] text-emerald-400 hover:text-emerald-300 font-semibold text-xs border border-[#E8DFC1] transition-colors"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Vehicle Detail Modal */}
      {selectedVehicle && (
        <Modal
          isOpen={Boolean(selectedVehicle)}
          onClose={() => setSelectedVehicle(null)}
          title={`Vehicle Record: ${selectedVehicle.registrationNumber}`}
          subtitle={`Reference: ${selectedVehicle.id || 'N/A'}`}
          maxWidth="lg"
        >
          <div className="space-y-4 text-left">
            <div className="flex items-center justify-between p-3 rounded-lg bg-[#101622] border border-[#E8DFC1]">
              <span className="text-xs text-[#526174]">Registration Status:</span>
              <StatusBadge status={selectedVehicle.status} size="md" />
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-[#101622] p-3 rounded-lg border border-[#E8DFC1]">
                <span className="text-[#718096] block uppercase font-mono text-[10px]">Vehicle Class</span>
                <span className="font-bold text-[#243044] mt-1 block">{selectedVehicle.vehicleClass}</span>
              </div>
              <div className="bg-[#101622] p-3 rounded-lg border border-[#E8DFC1]">
                <span className="text-[#718096] block uppercase font-mono text-[10px]">Fuel Type</span>
                <span className="font-bold text-[#243044] mt-1 block">{selectedVehicle.fuelType}</span>
              </div>
              <div className="bg-[#101622] p-3 rounded-lg border border-[#E8DFC1]">
                <span className="text-[#718096] block uppercase font-mono text-[10px]">Issuing RTO</span>
                <span className="font-bold text-[#243044] mt-1 block truncate" title={selectedVehicle.issuingRto}>
                  {selectedVehicle.issuingRto || 'N/A'}
                </span>
              </div>
              <div className="bg-[#101622] p-3 rounded-lg border border-[#E8DFC1]">
                <span className="text-[#718096] block uppercase font-mono text-[10px]">Fitness Expiry</span>
                <span className="font-bold text-[#243044] mt-1 block">{selectedVehicle.fitnessExpiry || 'N/A'}</span>
              </div>
            </div>

            <div className="bg-[#101622] p-3.5 rounded-lg border border-[#E8DFC1] font-mono text-[11px]">
              <span className="text-[#718096] block uppercase font-sans text-[10px] mb-1">
                Protected Identifier (SHA-256)
              </span>
              <p className="text-emerald-400 break-all bg-[#FFF9E5] p-2 rounded border border-[#E8DFC1]">
                {selectedVehicle.protectedIdentifier || 'Derived upon verification'}
              </p>
            </div>

            <div className="bg-[#101622] p-3.5 rounded-lg border border-[#E8DFC1] font-mono text-[11px]">
              <span className="text-[#718096] block uppercase font-sans text-[10px] mb-1">
                On-Chain Transaction Reference
              </span>
              <p className="text-blue-400 break-all bg-[#FFF9E5] p-2 rounded border border-[#E8DFC1]">
                {selectedVehicle.txHash || 'Record currently stored off-chain'}
              </p>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#E8DFC1]">
              {!selectedVehicle.onChainRegistered && (
                <button
                  onClick={() => handleSyncBlockchain(selectedVehicle)}
                  disabled={syncingId === (selectedVehicle.id || selectedVehicle.registrationNumber)}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <Blocks className="w-3.5 h-3.5" />
                  <span>Sync to Blockchain</span>
                </button>
              )}
              <button
                onClick={() => setSelectedVehicle(null)}
                className="px-4 py-2 bg-[#FFF9E5] hover:bg-[#1A2434] text-[#243044] rounded-lg text-xs font-semibold border border-[#E8DFC1]"
              >
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
