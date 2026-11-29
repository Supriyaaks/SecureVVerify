import React, { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Car,
  PlusCircle,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Unlock,
  KeyRound,
  Search,
  History,
  Edit3,
  X,
  ShieldCheck,
  Calendar,
  Fuel,
  Info,
  Clock,
  ArrowRight
} from 'lucide-react';
import { ApiService, ApiError } from '../../services/api';
import { StatusBadge } from '../../components/common/StatusBadge';
import type {
  Person2VehicleCreate,
  Person2VehicleUpdate,
  Person2VehicleDetail,
  Person2VehicleResponse,
  Person2HistoryResponse
} from '../../types';
import { useApp } from '../../context/AppContext';

const ADMIN_TOKEN_KEY = 'securevverify_admin_token';

export const AdminVehicleManagementPage: React.FC = () => {
  const { user, showToast } = useApp();

  // Admin Token State
  const [adminToken, setAdminToken] = useState<string>(() => {
    return sessionStorage.getItem(ADMIN_TOKEN_KEY) || (user?.role === 'RTO_ADMIN' ? user.accessToken : '') || '';
  });
  const [tokenInput, setTokenInput] = useState<string>('');
  const [isTokenModalOpen, setIsTokenModalOpen] = useState<boolean>(false);
  const [showTokenText, setShowTokenText] = useState<boolean>(false);

  useEffect(() => {
    if (!adminToken && user?.role === 'RTO_ADMIN' && user.accessToken) {
      setAdminToken(user.accessToken);
    }
  }, [user, adminToken]);

  // Active Tab: 'register' | 'records'
  const location = useLocation();
  const [activeTab, setActiveTab] = useState<'register' | 'records'>(() => {
    return (window.location.pathname.includes('/add') || window.location.pathname.includes('/register')) ? 'register' : 'records';
  });

  useEffect(() => {
    if (location.pathname.includes('/add') || location.pathname.includes('/register')) {
      setActiveTab('register');
    } else if (location.pathname === '/admin' || location.pathname === '/admin/manage' || location.pathname === '/admin/vehicles') {
      setActiveTab('records');
    }
  }, [location.pathname]);

  // Vehicle List & Search State
  const [records, setRecords] = useState<Person2VehicleDetail[]>([]);
  const [loadingRecords, setLoadingRecords] = useState<boolean>(false);
  const [recordsError, setRecordsError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Registration Form State (VehicleCreate schema)
  const [regNumber, setRegNumber] = useState<string>('');
  const [regDate, setRegDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [regYear, setRegYear] = useState<number>(new Date().getFullYear());
  const [stateCode, setStateCode] = useState<string>('KA');
  const [rtoOffice, setRtoOffice] = useState<string>('Bangalore Central (KA-01)');
  const [category, setCategory] = useState<string>('CAR');
  const [subType, setSubType] = useState<string>('SEDAN');
  const [brand, setBrand] = useState<string>('HONDA');
  const [fuelType, setFuelType] = useState<string>('PETROL');
  const [emissionNorm, setEmissionNorm] = useState<string>('BS6');
  const [engineCc, setEngineCc] = useState<number | ''>(1498);
  const [seatingCapacity, setSeatingCapacity] = useState<number | ''>(5);
  const [vehicleAge, setVehicleAge] = useState<number | ''>(0);
  const [regStatus, setRegStatus] = useState<string>('ACTIVE');
  const [regReason, setRegReason] = useState<string>('Initial RTO Registration');

  const [registering, setRegistering] = useState<boolean>(false);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [registeredVehicle, setRegisteredVehicle] = useState<Person2VehicleResponse | null>(null);

  // Update Vehicle Modal State (VehicleUpdate schema)
  const [selectedVehicle, setSelectedVehicle] = useState<Person2VehicleDetail | null>(null);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState<boolean>(false);
  const [updating, setUpdating] = useState<boolean>(false);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const [editStatus, setEditStatus] = useState<string>('ACTIVE');
  const [editBrand, setEditBrand] = useState<string>('');
  const [editFuelType, setEditFuelType] = useState<string>('');
  const [editEmissionNorm, setEditEmissionNorm] = useState<string>('');
  const [editEngineCc, setEditEngineCc] = useState<number | ''>('');
  const [editSeatingCapacity, setEditSeatingCapacity] = useState<number | ''>('');
  const [editVehicleAge, setEditVehicleAge] = useState<number | ''>('');
  const [editReason, setEditReason] = useState<string>('Administrative Status Update');

  // Audit History Modal State
  const [historyVehicle, setHistoryVehicle] = useState<Person2VehicleDetail | null>(null);
  const [historyList, setHistoryList] = useState<Person2HistoryResponse[]>([]);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState<boolean>(false);

  // Save Token
  const handleSaveToken = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = tokenInput.trim();
    if (!clean) return;
    sessionStorage.setItem(ADMIN_TOKEN_KEY, clean);
    setAdminToken(clean);
    setTokenInput('');
    setIsTokenModalOpen(false);
    showToast({
      type: 'success',
      title: 'Admin Token Saved',
      message: 'Token stored securely in session storage for this session.'
    });
  };

  const handleClearToken = () => {
    sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    setAdminToken('');
    showToast({
      type: 'info',
      title: 'Token Removed',
      message: 'Admin token removed from browser session.'
    });
  };

  // Fetch Records
  const fetchRecords = useCallback(async () => {
    if (!adminToken) {
      setRecordsError('Please provide your Admin Token (X-Admin-Token) to view existing vehicle records.');
      return;
    }
    setLoadingRecords(true);
    setRecordsError(null);
    try {
      const data = await ApiService.adminListVehicles(adminToken, searchQuery, statusFilter);
      setRecords(data);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.statusCode === 403) {
        setRecordsError('Admin authentication failed (HTTP 403). Please verify your Admin Token.');
      } else {
        setRecordsError((err as Error).message || 'Failed to fetch vehicle records.');
      }
    } finally {
      setLoadingRecords(false);
    }
  }, [adminToken, searchQuery, statusFilter]);

  useEffect(() => {
    if (adminToken && activeTab === 'records') {
      fetchRecords();
    }
  }, [adminToken, activeTab, fetchRecords]);

  // Handle Registration Submit
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) {
      setIsTokenModalOpen(true);
      return;
    }

    const norm = regNumber.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    if (!norm) {
      setRegisterError('Please enter a valid registration number.');
      return;
    }

    setRegistering(true);
    setRegisterError(null);
    setRegisteredVehicle(null);

    const payload: Person2VehicleCreate = {
      registration_number: norm,
      registration_date: regDate || null,
      reg_year: regYear ? Number(regYear) : null,
      state: stateCode.trim().toUpperCase() || null,
      rto_office: rtoOffice.trim() || null,
      category: category.trim().toUpperCase() || null,
      sub_type: subType.trim().toUpperCase() || null,
      brand: brand.trim().toUpperCase() || null,
      fuel_type: fuelType.trim().toUpperCase() || null,
      emission_norm: emissionNorm.trim().toUpperCase() || null,
      engine_cc: engineCc ? Number(engineCc) : null,
      seating_capacity: seatingCapacity ? Number(seatingCapacity) : null,
      vehicle_age: vehicleAge !== '' ? Number(vehicleAge) : null,
      status: regStatus,
      reason: regReason.trim() || 'New Registration'
    };

    try {
      const created = await ApiService.adminRegisterVehicle(adminToken, payload);
      setRegisteredVehicle(created);
      showToast({
        type: 'success',
        title: 'Vehicle Registered Successfully',
        message: `Registered ${created.registration_number} (ID: ${created.id.slice(0, 8)}...)`
      });
      // Reset form registration number
      setRegNumber('');
    } catch (err: unknown) {
      if (err instanceof ApiError && err.statusCode === 403) {
        setRegisterError('Unauthorized (HTTP 403): Invalid or missing Admin Token.');
      } else {
        setRegisterError((err as Error).message || 'Failed to register vehicle.');
      }
    } finally {
      setRegistering(false);
    }
  };

  // Open Update Modal
  const openUpdateModal = (vehicle: Person2VehicleDetail) => {
    setSelectedVehicle(vehicle);
    setEditStatus(vehicle.status);
    setEditBrand(vehicle.brand || '');
    setEditFuelType(vehicle.fuel_type || '');
    setEditEmissionNorm(vehicle.emission_norm || '');
    setEditEngineCc(vehicle.engine_cc !== null && vehicle.engine_cc !== undefined ? vehicle.engine_cc : '');
    setEditSeatingCapacity(vehicle.seating_capacity !== null && vehicle.seating_capacity !== undefined ? vehicle.seating_capacity : '');
    setEditVehicleAge(vehicle.vehicle_age !== null && vehicle.vehicle_age !== undefined ? vehicle.vehicle_age : '');
    setEditReason('Administrative Status Update');
    setUpdateError(null);
    setIsUpdateModalOpen(true);
  };

  // Handle Update Submit
  const handleUpdateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle || !adminToken) return;

    if (!editReason.trim()) {
      setUpdateError('An audit justification / reason is mandatory for vehicle updates.');
      return;
    }

    setUpdating(true);
    setUpdateError(null);

    const updates: Person2VehicleUpdate = {
      status: editStatus,
      reason: editReason.trim()
    };
    if (editBrand.trim()) updates.brand = editBrand.trim().toUpperCase();
    if (editFuelType.trim()) updates.fuel_type = editFuelType.trim().toUpperCase();
    if (editEmissionNorm.trim()) updates.emission_norm = editEmissionNorm.trim().toUpperCase();
    if (editEngineCc !== '') updates.engine_cc = Number(editEngineCc);
    if (editSeatingCapacity !== '') updates.seating_capacity = Number(editSeatingCapacity);
    if (editVehicleAge !== '') updates.vehicle_age = Number(editVehicleAge);

    try {
      const updated = await ApiService.adminUpdateVehicle(adminToken, selectedVehicle.id, updates);
      showToast({
        type: 'success',
        title: 'Status Updated',
        message: `Updated vehicle ${updated.registration_number} to ${updated.status}.`
      });
      setIsUpdateModalOpen(false);
      fetchRecords();
    } catch (err: unknown) {
      setUpdateError((err as Error).message || 'Failed to update vehicle.');
    } finally {
      setUpdating(false);
    }
  };

  // Open History Modal
  const openHistoryModal = async (vehicle: Person2VehicleDetail) => {
    setHistoryVehicle(vehicle);
    setHistoryList([]);
    setHistoryError(null);
    setIsHistoryModalOpen(true);
    setLoadingHistory(true);

    try {
      const logs = await ApiService.adminGetVehicleHistory(adminToken, vehicle.id);
      setHistoryList(logs);
    } catch (err: unknown) {
      setHistoryError((err as Error).message || 'Failed to load vehicle audit trail.');
    } finally {
      setLoadingHistory(false);
    }
  };

  const getStatusBadge = (status: string) => {
    return <StatusBadge status={status} size="sm" />;
  };

  return (
    <div className="space-y-6 text-left max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E8DFC1] pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-blue-400 px-2.5 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/30">
              Vehicle Registry System
            </span>
            <span className="text-xs text-[var(--text-muted)]">Database & Registry Management</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--text-main)] mt-1 flex items-center gap-2.5">
            <Car className="w-6 h-6 text-blue-400" />
            <span>Admin Vehicle Registration Management</span>
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Authoritative vehicle registry lifecycle: Creation, State Transitions, Non-repudiable Audit Logging, and Duplicate Prevention.
          </p>
        </div>

        {/* Admin Token Security Status */}
        <div className="flex items-center gap-2">
          {adminToken ? (
            <div className="flex items-center gap-2 bg-[var(--bg-card)] border border-blue-500/30 px-3 py-1.5 rounded-xl">
              <Lock className="w-3.5 h-3.5 text-blue-400" />
              <span className="text-xs font-mono text-blue-400 font-semibold">
                X-Admin-Token Active
              </span>
              <button
                onClick={() => setIsTokenModalOpen(true)}
                className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-main)] underline ml-1 cursor-pointer"
                title="Change admin token"
              >
                Change
              </button>
              <button
                onClick={handleClearToken}
                className="text-[11px] text-rose-400 hover:text-rose-300 ml-1 cursor-pointer"
                title="Clear admin token"
              >
                Lock
              </button>
            </div>
          ) : (
            <button
              onClick={() => setIsTokenModalOpen(true)}
              className="flex items-center gap-2 bg-amber-500/10 border border-amber-500/30 text-amber-500 px-3.5 py-1.5 rounded-xl text-xs font-semibold hover:bg-amber-500/20 transition-colors cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Unlock Admin Features (Enter Token)</span>
            </button>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-[var(--border-subtle)]">
        <button
          onClick={() => setActiveTab('records')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer ${
            activeTab === 'records'
              ? 'border-blue-500 text-blue-400 bg-blue-500/10'
              : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-app)]'
          }`}
        >
          <Car className="w-4 h-4" />
          <span>Existing Vehicle Records</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[var(--bg-app)] text-[var(--text-muted)] font-mono border border-[var(--border-subtle)]">
            {records.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('register')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer ${
            activeTab === 'register'
              ? 'border-blue-500 text-blue-400 bg-blue-500/10'
              : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-app)]'
          }`}
        >
          <PlusCircle className="w-4 h-4" />
          <span>Register New Vehicle</span>
        </button>
      </div>

      {/* ======================================================== */}
      {/* TAB 1: EXISTING VEHICLE RECORDS VIEW                     */}
      {/* ======================================================== */}
      {activeTab === 'records' && (
        <div className="space-y-4">
          {/* Controls Bar: Search & Status Filter */}
          <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-1 items-center gap-2 max-w-lg">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#718096] absolute left-3 top-3" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && fetchRecords()}
                  placeholder="Search by registration number (e.g. KA01AB1234) or UUID..."
                  className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg pl-9 pr-3 py-2 text-xs text-[#243044] placeholder-gray-500 focus:outline-none focus:border-blue-500 font-mono"
                />
              </div>
              <button
                onClick={fetchRecords}
                className="px-3 py-2 bg-white hover:bg-[#FFF9E5]/60 text-[#243044] rounded-lg text-xs font-semibold border border-[#E8DFC1] transition-colors cursor-pointer"
              >
                Search
              </button>
            </div>

            <div className="flex items-center gap-2">
              <label className="text-xs text-[#526174] font-medium">Status Filter:</label>
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-2.5 py-1.5 text-xs text-[#243044] focus:outline-none focus:border-blue-500 font-mono"
              >
                <option value="ALL">ALL STATUSES</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="EXPIRED">EXPIRED</option>
                <option value="REVOKED">REVOKED</option>
              </select>

              <button
                onClick={fetchRecords}
                disabled={loadingRecords}
                className="p-2 rounded-lg bg-white hover:bg-[#FFF9E5]/60 text-[#526174] hover:text-[#243044] border border-[#E8DFC1] transition-colors cursor-pointer"
                title="Refresh Records"
              >
                <RefreshCw className={`w-4 h-4 ${loadingRecords ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Records Error Alert */}
          {recordsError && (
            <div className="p-4 rounded-lg bg-red-950/40 border border-red-800/40 text-red-300 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{recordsError}</span>
              </div>
              {!adminToken && (
                <button
                  onClick={() => setIsTokenModalOpen(true)}
                  className="px-3 py-1 bg-red-900/60 hover:bg-red-800 text-white rounded text-xs font-semibold cursor-pointer"
                >
                  Enter Token
                </button>
              )}
            </div>
          )}

          {/* Records Table */}
          <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#080C13] border-b border-[#E8DFC1] text-[10px] uppercase font-bold text-[#526174] tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Registration No</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Vehicle Details</th>
                    <th className="py-3 px-4">RTO / State</th>
                    <th className="py-3 px-4">Specs</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F293D]/60 text-[#243044]">
                  {loadingRecords ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-[#718096]">
                        <RefreshCw className="w-6 h-6 animate-spin mx-auto text-blue-400 mb-2" />
                        <span>Querying verified database records...</span>
                      </td>
                    </tr>
                  ) : records.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-[#526174]">
                        <Car className="w-8 h-8 text-gray-600 mx-auto mb-2" />
                        <p className="font-semibold text-[#243044]">No Vehicle Records Found</p>
                        <p className="text-[11px] text-[#718096] mt-1">
                          {searchQuery
                            ? `No vehicle matches query "${searchQuery}".`
                            : 'Enter Admin Token or register your first vehicle.'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    records.map((r, idx) => (
                      <tr key={r.id || r.registration_number || idx} className="hover:bg-white/50 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-[#243044]">
                          <div className="flex items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-blue-400 font-mono font-bold">
                              {r.registration_number}
                            </span>
                          </div>
                          <span className="block text-[10px] text-[#718096] font-mono mt-0.5 truncate max-w-[120px]">
                            ID: {r.id}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {getStatusBadge(r.status)}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="font-semibold text-[#243044]">{r.brand || 'N/A'}</span>
                          <span className="block text-[11px] text-[#526174]">
                            {r.category || 'N/A'} {r.sub_type ? `• ${r.sub_type}` : ''}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="text-[#243044]">{r.rto_office || 'State Registry'}</span>
                          <span className="block text-[10px] text-[#718096] font-mono">
                            State: {r.state || 'N/A'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="text-[#243044] font-mono text-[11px]">
                            {r.fuel_type || 'N/A'} {r.emission_norm ? `• ${r.emission_norm}` : ''}
                          </span>
                          <span className="block text-[10px] text-[#718096]">
                            {r.engine_cc ? `${r.engine_cc}cc` : ''} {r.seating_capacity ? `• ${r.seating_capacity} Seats` : ''}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => openUpdateModal(r)}
                              className="px-2.5 py-1 bg-white hover:bg-[#FFF9E5]/60 text-blue-400 hover:text-blue-300 border border-[#E8DFC1] rounded-md font-semibold text-[11px] flex items-center gap-1 transition-colors cursor-pointer"
                              title="Update status & details"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Update</span>
                            </button>
                            <button
                              onClick={() => openHistoryModal(r)}
                              className="px-2.5 py-1 bg-white hover:bg-[#FFF9E5]/60 text-[#243044] hover:text-[#243044] border border-[#E8DFC1] rounded-md font-semibold text-[11px] flex items-center gap-1 transition-colors cursor-pointer"
                              title="View immutable audit trail"
                            >
                              <History className="w-3 h-3" />
                              <span>Audit</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 2: REGISTER VEHICLE FORM (Exact VehicleCreate Schema) */}
      {/* ======================================================== */}
      {activeTab === 'register' && (
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="bg-white border border-[#E8DFC1] rounded-2xl shadow-sm p-6">
            <div className="flex items-center justify-between border-b border-[#E8DFC1] pb-4 mb-6">
              <div>
                <h2 className="text-base font-bold text-[#243044] flex items-center gap-2">
                  <PlusCircle className="w-4 h-4 text-blue-400" />
                  <span>Register Vehicle (RTO Registry Schema)</span>
                </h2>
                <p className="text-xs text-[#526174] mt-0.5">
                  Sends payload strictly compliant with backend <code className="text-blue-400 font-mono">VehicleCreate</code> model with automatic audit logging.
                </p>
              </div>
              <span className="text-[11px] font-mono text-[#526174]">
                * Mandatory: Registration Number
              </span>
            </div>

            {registerError && (
              <div className="mb-6 p-4 rounded-lg bg-red-950/40 border border-red-800/40 text-red-300 text-xs flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Registration Failed</p>
                  <p className="mt-0.5 text-red-300">{registerError}</p>
                </div>
              </div>
            )}

            {registeredVehicle && (
              <div className="mb-6 p-4 rounded-lg bg-emerald-950/40 border border-emerald-800/40 text-emerald-300 text-xs flex items-start justify-between gap-4">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-emerald-200">Vehicle Successfully Created</p>
                    <p className="mt-1 font-mono text-[11px]">
                      Registration Number: <span className="font-bold text-white">{registeredVehicle.registration_number}</span>
                    </p>
                    <p className="font-mono text-[10px] text-[#526174]">
                      Internal UUID: {registeredVehicle.id}
                    </p>
                    <p className="text-[11px] text-emerald-400 mt-1">
                      Status: {registeredVehicle.status} {registeredVehicle.brand ? `• Brand: ${registeredVehicle.brand}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setActiveTab('records');
                    setSearchQuery(registeredVehicle.registration_number);
                  }}
                  className="px-3.5 py-1.5 gradient-btn-primary hover:opacity-95 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
                >
                  <span>View in Records</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <form onSubmit={handleRegisterSubmit} className="space-y-6">
              {/* Row 1: Registration Number & Initial Status */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-[#243044] uppercase tracking-wider mb-1.5">
                    Registration Number <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={regNumber}
                    onChange={e => setRegNumber(e.target.value)}
                    placeholder="e.g. KA01AB5555"
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2.5 text-sm text-[#243044] placeholder-gray-600 focus:outline-none focus:border-blue-500 font-mono tracking-wider"
                    required
                  />
                  <p className="text-[10px] text-[#718096] mt-1">
                    Standard Indian plates: 2 State letters + RTO code + Series + 4 digits. Spaces are normalized automatically.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#243044] uppercase tracking-wider mb-1.5">
                    Initial Status
                  </label>
                  <select
                    value={regStatus}
                    onChange={e => setRegStatus(e.target.value)}
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2.5 text-sm text-[#243044] focus:outline-none focus:border-blue-500 font-mono"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="EXPIRED">EXPIRED</option>
                    <option value="REVOKED">REVOKED</option>
                  </select>
                </div>
              </div>

              {/* Row 2: Brand, Category, Sub Type */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#243044] uppercase tracking-wider mb-1.5">
                    Brand / Manufacturer
                  </label>
                  <input
                    type="text"
                    value={brand}
                    onChange={e => setBrand(e.target.value)}
                    placeholder="e.g. HONDA, MARUTI, TATA"
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] focus:outline-none focus:border-blue-500 uppercase font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#243044] uppercase tracking-wider mb-1.5">
                    Category
                  </label>
                  <input
                    type="text"
                    value={category}
                    onChange={e => setCategory(e.target.value)}
                    placeholder="e.g. CAR, MOTORCYCLE, BUS"
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] focus:outline-none focus:border-blue-500 uppercase font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#243044] uppercase tracking-wider mb-1.5">
                    Sub Type
                  </label>
                  <input
                    type="text"
                    value={subType}
                    onChange={e => setSubType(e.target.value)}
                    placeholder="e.g. SEDAN, SUV, HATCHBACK"
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] focus:outline-none focus:border-blue-500 uppercase font-mono"
                  />
                </div>
              </div>

              {/* Row 3: Fuel Type, Emission Norm, Engine CC */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#243044] uppercase tracking-wider mb-1.5">
                    Fuel Type
                  </label>
                  <select
                    value={fuelType}
                    onChange={e => setFuelType(e.target.value)}
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] focus:outline-none focus:border-blue-500 font-mono"
                  >
                    <option value="PETROL">PETROL</option>
                    <option value="DIESEL">DIESEL</option>
                    <option value="ELECTRIC">ELECTRIC</option>
                    <option value="CNG">CNG</option>
                    <option value="HYBRID">HYBRID</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#243044] uppercase tracking-wider mb-1.5">
                    Emission Norm
                  </label>
                  <input
                    type="text"
                    value={emissionNorm}
                    onChange={e => setEmissionNorm(e.target.value)}
                    placeholder="e.g. BS6, BS4"
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] focus:outline-none focus:border-blue-500 uppercase font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#243044] uppercase tracking-wider mb-1.5">
                    Engine Displacement (CC)
                  </label>
                  <input
                    type="number"
                    value={engineCc}
                    onChange={e => setEngineCc(e.target.value ? Number(e.target.value) : '')}
                    placeholder="e.g. 1498"
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              {/* Row 4: Seating, Vehicle Age, State, RTO */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#243044] uppercase tracking-wider mb-1.5">
                    Seating Capacity
                  </label>
                  <input
                    type="number"
                    value={seatingCapacity}
                    onChange={e => setSeatingCapacity(e.target.value ? Number(e.target.value) : '')}
                    placeholder="e.g. 5"
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#243044] uppercase tracking-wider mb-1.5">
                    Vehicle Age (Years)
                  </label>
                  <input
                    type="number"
                    value={vehicleAge}
                    onChange={e => setVehicleAge(e.target.value !== '' ? Number(e.target.value) : '')}
                    placeholder="e.g. 0"
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#243044] uppercase tracking-wider mb-1.5">
                    State Code
                  </label>
                  <input
                    type="text"
                    maxLength={2}
                    value={stateCode}
                    onChange={e => setStateCode(e.target.value)}
                    placeholder="e.g. KA, MH"
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] focus:outline-none focus:border-blue-500 uppercase font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#243044] uppercase tracking-wider mb-1.5">
                    Registration Year
                  </label>
                  <input
                    type="number"
                    value={regYear}
                    onChange={e => setRegYear(Number(e.target.value))}
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              {/* Row 5: Registration Date, RTO Office */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#243044] uppercase tracking-wider mb-1.5">
                    Registration Date (YYYY-MM-DD)
                  </label>
                  <input
                    type="date"
                    value={regDate}
                    onChange={e => setRegDate(e.target.value)}
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#243044] uppercase tracking-wider mb-1.5">
                    RTO Office Jurisdiction
                  </label>
                  <input
                    type="text"
                    value={rtoOffice}
                    onChange={e => setRtoOffice(e.target.value)}
                    placeholder="e.g. Bangalore East (KA-03)"
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              {/* Row 6: Audit Reason */}
              <div>
                <label className="block text-xs font-semibold text-[#243044] uppercase tracking-wider mb-1.5">
                  Registration Audit Reason
                </label>
                <input
                  type="text"
                  value={regReason}
                  onChange={e => setRegReason(e.target.value)}
                  placeholder="e.g. New Vehicle Registration"
                  className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-xs text-[#243044] focus:outline-none focus:border-blue-500 font-mono"
                />
              </div>

              {/* Submit Button */}
              <div className="pt-4 border-t border-[#E8DFC1] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setRegNumber('');
                    setRegisterError(null);
                    setRegisteredVehicle(null);
                  }}
                  className="px-4 py-2 bg-white hover:bg-[#FFF9E5]/60 text-[#243044] rounded-lg text-xs font-semibold border border-[#E8DFC1] transition-colors cursor-pointer"
                >
                  Reset Form
                </button>
                <button
                  type="submit"
                  disabled={registering}
                  className="px-6 py-2.5 gradient-btn-primary hover:opacity-95 disabled:opacity-50 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-2 shadow-sm cursor-pointer"
                >
                  {registering ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Registering...</span>
                    </>
                  ) : (
                    <>
                      <PlusCircle className="w-3.5 h-3.5" />
                      <span>Create Vehicle Record</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 1: UPDATE VEHICLE (VehicleUpdate Schema)           */}
      {/* ======================================================== */}
      {isUpdateModalOpen && selectedVehicle && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#101622] border border-[#E8DFC1] rounded-xl max-w-lg w-full p-6 shadow-sm space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E8DFC1] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#243044] flex items-center gap-2">
                  <Edit3 className="w-4 h-4 text-blue-400" />
                  <span>Update Vehicle Record</span>
                </h3>
                <p className="text-[11px] font-mono text-blue-300 mt-0.5">
                  Plate: {selectedVehicle.registration_number} (ID: {selectedVehicle.id.slice(0, 8)}...)
                </p>
              </div>
              <button
                onClick={() => setIsUpdateModalOpen(false)}
                className="text-[#526174] hover:text-[#243044] p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {updateError && (
              <div className="p-3 rounded-lg bg-red-950/50 border border-red-800/50 text-red-300 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{updateError}</span>
              </div>
            )}

            <div className="p-2.5 rounded-lg bg-[#FFF9E5] border border-[#E8DFC1] text-[11px] text-[#526174] flex items-center gap-2">
              <Info className="w-4 h-4 text-blue-400 shrink-0" />
              <span>
                Field <code className="text-[#243044]">registration_number</code> and <code className="text-[#243044]">id</code> are immutable by design and cannot be modified.
              </span>
            </div>

            <form onSubmit={handleUpdateSubmit} className="space-y-4 text-xs">
              {/* Status Selector */}
              <div>
                <label className="block font-semibold text-[#243044] uppercase tracking-wider mb-1">
                  Vehicle Status <span className="text-red-400">*</span>
                </label>
                <select
                  value={editStatus}
                  onChange={e => setEditStatus(e.target.value)}
                  className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-[#243044] focus:outline-none focus:border-blue-500 font-mono"
                  required
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="EXPIRED">EXPIRED</option>
                  <option value="REVOKED">REVOKED</option>
                </select>
              </div>

              {/* Mandatory Reason for Audit */}
              <div>
                <label className="block font-semibold text-[#243044] uppercase tracking-wider mb-1">
                  Update Reason / Justification <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={editReason}
                  onChange={e => setEditReason(e.target.value)}
                  placeholder="e.g. Fitness expired, court revocation, annual re-validation"
                  className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-3 py-2 text-[#243044] focus:outline-none focus:border-blue-500 font-mono"
                  required
                />
                <p className="text-[10px] text-[#718096] mt-0.5">
                  This reason will be immutably recorded in the audit trail with UTC timestamp and admin actor ID.
                </p>
              </div>

              {/* Optional Specification Updates */}
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#E8DFC1]">
                <div>
                  <label className="block text-[11px] font-semibold text-[#526174] mb-1">Brand</label>
                  <input
                    type="text"
                    value={editBrand}
                    onChange={e => setEditBrand(e.target.value)}
                    placeholder="e.g. HONDA"
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-2.5 py-1.5 text-[#243044] uppercase font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#526174] mb-1">Fuel Type</label>
                  <select
                    value={editFuelType}
                    onChange={e => setEditFuelType(e.target.value)}
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-2.5 py-1.5 text-[#243044] font-mono"
                  >
                    <option value="">(No change)</option>
                    <option value="PETROL">PETROL</option>
                    <option value="DIESEL">DIESEL</option>
                    <option value="ELECTRIC">ELECTRIC</option>
                    <option value="CNG">CNG</option>
                    <option value="HYBRID">HYBRID</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#526174] mb-1">Emission Norm</label>
                  <input
                    type="text"
                    value={editEmissionNorm}
                    onChange={e => setEditEmissionNorm(e.target.value)}
                    placeholder="e.g. BS6"
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-2.5 py-1.5 text-[#243044] uppercase font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#526174] mb-1">Engine CC</label>
                  <input
                    type="number"
                    value={editEngineCc}
                    onChange={e => setEditEngineCc(e.target.value ? Number(e.target.value) : '')}
                    placeholder="e.g. 1500"
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg px-2.5 py-1.5 text-[#243044] font-mono"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-[#E8DFC1] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsUpdateModalOpen(false)}
                  className="px-3.5 py-1.5 bg-white hover:bg-[#FFF9E5]/60 text-[#243044] rounded-lg font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updating}
                  className="px-4 py-2 gradient-btn-primary hover:opacity-95 disabled:opacity-50 text-white rounded-xl font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  {updating ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Commit Update</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 2: AUDIT HISTORY TIMELINE VIEW                     */}
      {/* ======================================================== */}
      {isHistoryModalOpen && historyVehicle && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#101622] border border-[#E8DFC1] rounded-xl max-w-2xl w-full p-6 shadow-sm space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-[#E8DFC1] pb-3 shrink-0">
              <div>
                <h3 className="text-sm font-bold text-[#243044] flex items-center gap-2">
                  <History className="w-4 h-4 text-blue-400" />
                  <span>Audit History Trail</span>
                </h3>
                <p className="text-[11px] font-mono text-[#526174] mt-0.5">
                  Plate: <span className="font-bold text-blue-300">{historyVehicle.registration_number}</span> (UUID: {historyVehicle.id})
                </p>
              </div>
              <button
                onClick={() => setIsHistoryModalOpen(false)}
                className="text-[#526174] hover:text-[#243044] p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {historyError && (
              <div className="p-3 rounded-lg bg-red-950/50 border border-red-800/50 text-red-300 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{historyError}</span>
              </div>
            )}

            <div className="flex-1 overflow-y-auto pr-1 space-y-3">
              {loadingHistory ? (
                <div className="py-12 text-center text-[#718096]">
                  <RefreshCw className="w-6 h-6 animate-spin mx-auto text-blue-400 mb-2" />
                  <span>Fetching immutable audit logs...</span>
                </div>
              ) : historyList.length === 0 ? (
                <div className="py-12 text-center text-[#526174]">
                  <History className="w-8 h-8 text-gray-600 mx-auto mb-2" />
                  <p className="font-semibold text-[#243044]">No Prior Audit Logs Recorded</p>
                  <p className="text-[11px] text-[#718096] mt-1">
                    This vehicle was created without audit log entry or belongs to original baseline.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {historyList.map(item => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-lg bg-[#FFF9E5] border border-[#E8DFC1] space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                              item.action === 'CREATE'
                                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                                : 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/30'
                            }`}
                          >
                            {item.action}
                          </span>
                          <span className="font-mono text-[#243044]">
                            Field: <span className="font-semibold text-white">{item.changed_field || 'N/A'}</span>
                          </span>
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-[#718096] font-mono">
                          <Clock className="w-3 h-3" />
                          <span>{item.changed_at ? new Date(item.changed_at).toLocaleString() : 'N/A'}</span>
                        </div>
                      </div>

                      {/* Diff view */}
                      {(item.old_value !== null || item.new_value !== null) && (
                        <div className="bg-white p-2 rounded border border-[#E8DFC1] font-mono text-[11px] space-y-0.5">
                          {item.old_value !== null && (
                            <p className="text-red-400">
                              <span className="text-[#718096] mr-2">-</span>
                              Old: {item.old_value || 'null'}
                            </p>
                          )}
                          <p className="text-emerald-400">
                            <span className="text-[#718096] mr-2">+</span>
                            New: {item.new_value || 'null'}
                          </p>
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[11px] text-[#526174] pt-1 border-t border-[#E8DFC1]">
                        <span>
                          Actor: <span className="text-[#243044] font-mono font-semibold">{item.changed_by}</span>
                        </span>
                        <span>
                          Reason: <span className="text-[#243044] italic">{item.reason || 'N/A'}</span>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-[#E8DFC1] flex justify-end shrink-0">
              <button
                onClick={() => setIsHistoryModalOpen(false)}
                className="px-4 py-1.5 bg-white hover:bg-[#FFF9E5]/60 text-[#243044] rounded-lg text-xs font-semibold cursor-pointer"
              >
                Close Trail
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 3: ADMIN TOKEN INPUT (Stored in sessionStorage)    */}
      {/* ======================================================== */}
      {isTokenModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#101622] border border-[#E8DFC1] rounded-xl max-w-md w-full p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-[#E8DFC1] pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-center">
                  <KeyRound className="w-4 h-4 text-blue-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#243044]">Admin Token (X-Admin-Token)</h3>
                  <p className="text-[10px] text-[#526174]">Required for Vehicle Registration Management</p>
                </div>
              </div>
              <button
                onClick={() => setIsTokenModalOpen(false)}
                className="text-[#526174] hover:text-[#243044] p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#243044]">
              Enter the authoritative <code className="text-blue-400 font-mono">ADMIN_API_KEY</code> configured on the server. It will be sent via the secure <code className="text-blue-400 font-mono">X-Admin-Token</code> HTTP header.
            </p>

            <form onSubmit={handleSaveToken} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#243044] uppercase tracking-wider mb-1.5">
                  Admin Key / Token
                </label>
                <div className="relative">
                  <input
                    type={showTokenText ? 'text' : 'password'}
                    value={tokenInput}
                    onChange={e => setTokenInput(e.target.value)}
                    placeholder="Enter ADMIN_API_KEY..."
                    className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-lg pl-3 pr-10 py-2.5 text-xs text-[#243044] focus:outline-none focus:border-blue-500 font-mono"
                    required
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setShowTokenText(!showTokenText)}
                    className="absolute right-2.5 top-2.5 text-[#526174] hover:text-[#243044] text-xs cursor-pointer"
                  >
                    {showTokenText ? 'Hide' : 'Show'}
                  </button>
                </div>
                <p className="text-[10px] text-[#718096] mt-1">
                  Stored exclusively in browser <code className="text-[#526174]">sessionStorage</code> and cleared upon tab close. Never logged or exposed in bundles.
                </p>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsTokenModalOpen(false)}
                  className="px-3.5 py-1.5 bg-white hover:bg-[#FFF9E5]/60 text-[#526174] rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 gradient-btn-primary hover:opacity-95 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer"
                >
                  Save & Authenticate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminVehicleManagementPage;
