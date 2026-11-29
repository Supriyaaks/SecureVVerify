import React, { useState, useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  Car,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  PlusCircle,
  RefreshCw,
  ArrowRight,
  ShieldCheck,
  Blocks,
  Clock
} from 'lucide-react';
import { StatCard } from '../../components/common/StatCard';
import { StatusBadge } from '../../components/common/StatusBadge';
import { ApiService } from '../../services/api';
import type { RegistrationRecord } from '../../types';
import { useApp } from '../../context/AppContext';

export const AdminOverviewPage: React.FC = () => {
  const { refreshTrigger } = useApp();
  const [vehicles, setVehicles] = useState<RegistrationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchRecords = async () => {
    setLoading(true);
    setError(null);
    try {
      const records = await ApiService.getRegistrations(0, 100);
      setVehicles(records);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to fetch vehicle registrations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords();
  }, [refreshTrigger]);

  // Compute dynamic stats from actual database records
  const total = vehicles.length;
  const activeCount = vehicles.filter(v => v.status === 'ACTIVE').length;
  const revokedCount = vehicles.filter(v => v.status === 'REVOKED').length;
  const suspendedCount = vehicles.filter(v => v.status === 'SUSPENDED' || v.status === 'PENDING').length;
  const onChainCount = vehicles.filter(v => v.onChainRegistered).length;

  return (
    <div className="space-y-6 text-left">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#243044] flex items-center gap-2">
            <Car className="w-6 h-6 text-emerald-400" />
            <span>Vehicle Administrator Dashboard</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">
            Regional Transport Office (RTO) Vehicle Registry & Status Lifecycle Management
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchRecords}
            disabled={loading}
            className="p-2 rounded-lg bg-[#FFF9E5] hover:bg-[#1A2434] text-[#526174] hover:text-[#243044] border border-[#E8DFC1] transition-colors"
            title="Refresh database records"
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
          <button
            onClick={fetchRecords}
            className="px-3 py-1 bg-red-900/60 hover:bg-red-800 text-white rounded text-xs font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {/* Dynamic Statistics from Actual Database */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Registered"
          value={total}
          icon={Car}
          sublabel="Authoritative database records"
          color="blue"
          loading={loading}
        />
        <StatCard
          label="Active Status"
          value={activeCount}
          icon={CheckCircle2}
          sublabel="In good legal standing"
          color="emerald"
          loading={loading}
        />
        <StatCard
          label="Revoked Vehicles"
          value={revokedCount}
          icon={AlertOctagon}
          sublabel="Enforcement orders applied"
          color="red"
          loading={loading}
        />
        <StatCard
          label="On-Chain Anchored"
          value={onChainCount}
          icon={Blocks}
          sublabel={`${total - onChainCount} pending ledger sync`}
          color="indigo"
          loading={loading}
        />
      </div>

      {/* Quick Action Navigation Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <NavLink
          to="/admin/vehicles"
          className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm bg-white border border-[#E8DFC1] rounded-2xl shadow-sm-hover p-5 block group text-left"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#243044] group-hover:text-emerald-400 transition-colors">
              Manage Vehicle Records
            </span>
            <ArrowRight className="w-4 h-4 text-[#718096] group-hover:text-emerald-400 group-hover:translate-x-1 transition-all" />
          </div>
          <p className="text-xs text-[#526174]">
            Search, filter, view metadata, and trigger on-chain reconciliation for existing vehicles.
          </p>
        </NavLink>

        <NavLink
          to="/admin/vehicles/add"
          className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm bg-white border border-[#E8DFC1] rounded-2xl shadow-sm-hover p-5 block group text-left"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#243044] group-hover:text-emerald-400 transition-colors">
              New Registration Form
            </span>
            <PlusCircle className="w-4 h-4 text-[#718096] group-hover:text-emerald-400 group-hover:scale-110 transition-all" />
          </div>
          <p className="text-xs text-[#526174]">
            Add a new vehicle record with format validation and SHA-256 protected commitment generation.
          </p>
        </NavLink>

        <NavLink
          to="/admin/revocations"
          className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm bg-white border border-[#E8DFC1] rounded-2xl shadow-sm-hover p-5 block group text-left"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#243044] group-hover:text-red-400 transition-colors">
              Vehicle Revocation Portal
            </span>
            <AlertOctagon className="w-4 h-4 text-[#718096] group-hover:text-red-400 group-hover:scale-110 transition-all" />
          </div>
          <p className="text-xs text-[#526174]">
            Submit a formal status revocation proposal requiring 2-of-3 multi-signature consensus.
          </p>
        </NavLink>
      </div>

      {/* Database Registrations Table */}
      <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-semibold text-[#243044]">Registered Vehicles</h3>
            <p className="text-xs text-[#526174] mt-0.5">Authoritative records persisted in SQLite database</p>
          </div>
          <NavLink
            to="/admin/vehicles"
            className="text-xs text-emerald-400 hover:text-emerald-300 font-medium flex items-center gap-1"
          >
            <span>View All</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </NavLink>
        </div>

        {vehicles.length === 0 ? (
          <div className="p-8 text-center text-[#718096] text-xs bg-[#FFF9E5] rounded-lg border border-[#E8DFC1]">
            {loading ? 'Loading database records...' : 'No vehicle records found in database.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E8DFC1] text-[10px] uppercase font-semibold text-[#526174] font-mono bg-[#101622]">
                  <th className="py-3 px-3">Registration Number</th>
                  <th className="py-3 px-3">Class</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Issuing RTO</th>
                  <th className="py-3 px-3">On-Chain State</th>
                  <th className="py-3 px-3">Fitness Expiry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F293D]">
                {vehicles.slice(0, 6).map((v, idx) => (
                  <tr key={idx} className="hover:bg-[#101622] transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-[#243044]">
                      {v.registrationNumber}
                    </td>
                    <td className="py-3 px-3 font-mono text-[#526174] text-[11px]">
                      {v.vehicleClass}
                    </td>
                    <td className="py-3 px-3">
                      <StatusBadge status={v.status} size="sm" />
                    </td>
                    <td className="py-3 px-3 text-[#243044] truncate max-w-[160px]" title={v.issuingRto}>
                      {v.issuingRto || '—'}
                    </td>
                    <td className="py-3 px-3">
                      <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                        v.onChainRegistered
                          ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800/50'
                          : 'bg-gray-800 text-[#526174] border-gray-700'
                      }`}>
                        {v.blockchainStatus || (v.onChainRegistered ? 'ACTIVE' : 'OFF_CHAIN')}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-[#526174] font-mono text-[11px]">
                      {v.fitnessExpiry || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
