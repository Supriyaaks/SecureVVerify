import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  Database,
  Search,
  RefreshCw,
  PlusCircle,
  Edit3,
  History,
  X,
  AlertTriangle
} from 'lucide-react';
import { ApiService } from '../../services/api';
import type { Person2VehicleDetail, Person2HistoryResponse } from '../../types';
import { useApp } from '../../context/AppContext';

export const AdminRegistryPage: React.FC = () => {
  const { showToast } = useApp();
  const [vehicles, setVehicles] = useState<Person2VehicleDetail[]>([]);
  const [isCapped, setIsCapped] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  const [loading, setLoading] = useState(true);
  const [slowLoad, setSlowLoad] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [newReg, setNewReg] = useState('');
  const [newBrand, setNewBrand] = useState('HONDA');
  const [newFuel, setNewFuel] = useState('PETROL');
  const [newState, setNewState] = useState('KA');
  const [newRto, setNewRto] = useState('KA-01');
  const [newStatus, setNewStatus] = useState('ACTIVE');
  const [creating, setCreating] = useState(false);

  // Edit modal
  const [editTarget, setEditTarget] = useState<Person2VehicleDetail | null>(null);
  const [editStatus, setEditStatus] = useState('ACTIVE');
  const [editReason, setEditReason] = useState('Administrative review update');
  const [updating, setUpdating] = useState(false);

  // History modal
  const [historyTarget, setHistoryTarget] = useState<Person2VehicleDetail | null>(null);
  const [historyItems, setHistoryItems] = useState<Person2HistoryResponse[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    if (!search.trim()) {
      setDebouncedSearch('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadVehicles = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setSlowLoad(false);
    setError(null);
    const slowTimer = window.setTimeout(() => {
      if (requestIdRef.current === reqId) {
        setSlowLoad(true);
      }
    }, 6000);
    try {
      const res = await ApiService.gatewayListVehicles(debouncedSearch, statusFilter, page, pageSize);
      if (requestIdRef.current !== reqId) return;
      setVehicles(res.items);
      setIsCapped(res.is_capped_at_50);
      setTotal(res.total ?? res.items.length);
      setTotalPages(res.total_pages ?? 1);
      setHasNext(Boolean(res.has_next));
      setHasPrev(Boolean(res.has_prev));
    } catch (err: unknown) {
      if (requestIdRef.current !== reqId) return;
      setError((err as Error).message || 'Failed to load vehicle registry.');
    } finally {
      window.clearTimeout(slowTimer);
      if (requestIdRef.current === reqId) {
        setSlowLoad(false);
        setLoading(false);
      }
    }
  }, [debouncedSearch, statusFilter, page, pageSize]);

  useEffect(() => {
    loadVehicles();
  }, [loadVehicles]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const norm = newReg.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    if (!norm) return;
    setCreating(true);
    try {
      await ApiService.gatewayCreateVehicle({
        registration_number: norm,
        brand: newBrand.trim().toUpperCase(),
        fuel_type: newFuel.trim().toUpperCase(),
        state: newState.trim().toUpperCase(),
        rto_office: newRto.trim(),
        status: newStatus,
        registration_date: new Date().toISOString().split('T')[0],
        reg_year: new Date().getFullYear(),
        category: 'CAR',
        sub_type: 'SEDAN',
        emission_norm: 'BS6',
        engine_cc: 1498,
        seating_capacity: 5,
        vehicle_age: 0,
        reason: 'RTO Admin Portal Registration',
      });
      showToast({ type: 'success', title: 'Vehicle Registered', message: `Added ${norm} to registry.` });
      setShowCreate(false);
      setNewReg('');
      loadVehicles();
    } catch (err: unknown) {
      showToast({ type: 'error', title: 'Registration Failed', message: (err as Error).message });
    } finally {
      setCreating(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setUpdating(true);
    try {
      await ApiService.gatewayUpdateVehicle(editTarget.id, {
        status: editStatus,
        reason: editReason.trim() || 'Administrative update',
      });
      showToast({ type: 'success', title: 'Record Updated', message: `Updated ${editTarget.registration_number}.` });
      setEditTarget(null);
      loadVehicles();
    } catch (err: unknown) {
      showToast({ type: 'error', title: 'Update Failed', message: (err as Error).message });
    } finally {
      setUpdating(false);
    }
  };

  const openHistory = async (v: Person2VehicleDetail) => {
    setHistoryTarget(v);
    setLoadingHistory(true);
    setHistoryItems([]);
    try {
      const items = await ApiService.gatewayGetVehicleHistory(v.id);
      setHistoryItems(items);
    } catch (err: unknown) {
      showToast({ type: 'error', title: 'History Unavailable', message: (err as Error).message });
    } finally {
      setLoadingHistory(false);
    }
  };

  return (
    <div className="space-y-6 text-[#243044] pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#243044] flex items-center gap-2">
            <Database className="w-6 h-6 text-blue-600" />
            <span>Vehicle Registry</span>
          </h1>
          <p className="text-xs text-[#526174] mt-1">
            Authoritative Supabase vehicle registry accessed securely through the Gateway proxy.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadVehicles}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-white border border-[#E8DFC1] text-xs font-semibold text-[#243044] flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="px-4 py-2 rounded-xl bg-[#FFE58A] hover:bg-[#FFF1A8] text-[#101D2B] font-bold border border-[#B18A24]/30 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Register Vehicle</span>
          </button>
        </div>
      </div>

      {isCapped && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
          <span>
            Showing 50 records (Vehicle Registry management API page cap). Use search or status filters to locate specific vehicles.
          </span>
        </div>
      )}

      <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#526174] absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search registration number across all records (e.g. KA03)..."
            className="w-full bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl pl-9 pr-3 py-2 text-xs text-[#243044] focus:outline-none focus:border-blue-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl px-3 py-2 text-xs text-[#243044]"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="EXPIRED">EXPIRED</option>
          <option value="REVOKED">REVOKED</option>
        </select>
        <select
          aria-label="Page size"
          value={pageSize}
          onChange={(e) => {
            setPageSize(Number(e.target.value));
            setPage(1);
          }}
          className="bg-[#FFF9E5] border border-[#E8DFC1] rounded-xl px-3 py-2 text-xs text-[#243044]"
        >
          <option value={25}>25 / page</option>
          <option value={50}>50 / page</option>
          <option value={100}>100 / page</option>
        </select>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex flex-wrap items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={loadVehicles}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-[#243044] font-semibold cursor-pointer disabled:opacity-50"
          >
            Retry
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-[#E8DFC1] bg-white shadow-sm overflow-hidden">
        {loading && vehicles.length === 0 ? (
          <div className="p-5 space-y-3" aria-label="Loading registry vehicles">
            {slowLoad && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Querying upstream vehicle registry via Gateway (response taking longer than usual)...
              </p>
            )}
            {[0, 1, 2, 3, 4].map((idx) => (
              <div key={idx} className="h-10 rounded-lg bg-slate-800/80 animate-pulse" />
            ))}
          </div>
        ) : error && vehicles.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-xs font-medium text-rose-700">Unable to load vehicle registry records.</p>
            <button
              type="button"
              onClick={loadVehicles}
              className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-[#FFF9E5]/60 text-white text-xs font-semibold cursor-pointer"
            >
              Retry Query
            </button>
          </div>
        ) : vehicles.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#526174]">
            {debouncedSearch.trim() || statusFilter !== 'ALL'
              ? 'No vehicle records match the current search or status filters.'
              : 'No vehicle records returned.'}
          </div>
        ) : (
          <>
            <p className="px-4 py-2 text-[11px] text-[#526174] bg-[#FFF9E5] border-b border-[#E8DFC1] sm:hidden">
              Swipe horizontally to view all registry columns and actions →
            </p>
            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead className="bg-[#FFF9E5] border-b border-[#E8DFC1] text-[10px] uppercase font-semibold text-[#526174]">
                  <tr>
                    <th className="py-3 px-4 whitespace-nowrap">Registration Number</th>
                    <th className="py-3 px-4 whitespace-nowrap">Status</th>
                    <th className="py-3 px-4 whitespace-nowrap">Brand</th>
                    <th className="py-3 px-4 whitespace-nowrap">Fuel / Norm</th>
                    <th className="py-3 px-4 whitespace-nowrap">State / RTO</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8DFC1]">
                  {vehicles.map((v) => (
                    <tr key={v.id} className="hover:bg-[#FFF9E5]/80">
                      <td className="py-3 px-4 font-mono font-bold text-[#243044] whitespace-nowrap">{v.registration_number}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            v.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : v.status === 'REVOKED'
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {v.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">{v.brand || '—'}</td>
                      <td className="py-3 px-4 font-mono text-[11px] whitespace-nowrap">{[v.fuel_type, v.emission_norm].filter(Boolean).join(' / ') || '—'}</td>
                      <td className="py-3 px-4 text-[#526174] whitespace-nowrap">{[v.state, v.rto_office].filter(Boolean).join(' — ') || '—'}</td>
                      <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setEditTarget(v);
                            setEditStatus(v.status);
                            setEditReason('Administrative review update');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-blue-500/10 hover:bg-blue-100 text-blue-300 font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openHistory(v)}
                          className="px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-200 text-[#243044] font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <History className="w-3 h-3" />
                          <span>History</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <div className="px-4 py-3 border-t border-[#E8DFC1] bg-[#FFF9E5]/70 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#526174]">
          <span>
            {loading && vehicles.length === 0
              ? 'Loading vehicles...'
              : error && total === 0
              ? 'Registry records unavailable due to API error'
              : total > 0
              ? `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total.toLocaleString()} vehicles`
              : 'Showing 0 vehicles'}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={!hasPrev || loading}
              className="px-3 py-1.5 rounded-lg border border-[#E8DFC1] bg-white text-[#243044] font-semibold disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <span className="font-mono text-[11px] px-2">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => p + 1)}
              disabled={!hasNext || loading}
              className="px-3 py-1.5 rounded-lg border border-[#E8DFC1] bg-white text-[#243044] font-semibold disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-white/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8DFC1] max-w-md w-full p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E8DFC1] pb-3">
              <h3 className="text-base font-bold text-[#243044]">Register New Vehicle</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="p-1 text-[#526174] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#243044] mb-1">Registration Number</label>
                <input
                  type="text"
                  value={newReg}
                  onChange={(e) => setNewReg(e.target.value.toUpperCase())}
                  placeholder="KA03AB1234"
                  className="w-full border border-[#E8DFC1] rounded-xl px-3 py-2 font-mono uppercase"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#243044] mb-1">Status</label>
                  <select value={newStatus} onChange={(e) => setNewStatus(e.target.value)} className="w-full border border-[#E8DFC1] rounded-xl px-3 py-2">
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="EXPIRED">EXPIRED</option>
                    <option value="REVOKED">REVOKED</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#243044] mb-1">State</label>
                  <input type="text" value={newState} onChange={(e) => setNewState(e.target.value)} className="w-full border border-[#E8DFC1] rounded-xl px-3 py-2" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#243044] mb-1">Brand</label>
                  <input type="text" value={newBrand} onChange={(e) => setNewBrand(e.target.value)} className="w-full border border-[#E8DFC1] rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold text-[#243044] mb-1">Fuel Type</label>
                  <input type="text" value={newFuel} onChange={(e) => setNewFuel(e.target.value)} className="w-full border border-[#E8DFC1] rounded-xl px-3 py-2" />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-[#243044] mb-1">RTO Office</label>
                <input type="text" value={newRto} onChange={(e) => setNewRto(e.target.value)} className="w-full border border-[#E8DFC1] rounded-xl px-3 py-2" />
              </div>
              <button
                type="submit"
                disabled={creating}
                className="w-full py-2.5 rounded-xl bg-[#FFE58A] hover:bg-[#FFF1A8] text-[#101D2B] font-bold border border-[#B18A24]/30 font-semibold cursor-pointer"
              >
                {creating ? 'Submitting...' : 'Create Registration'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 bg-white/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8DFC1] max-w-md w-full p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E8DFC1] pb-3">
              <h3 className="text-base font-bold text-[#243044]">Update {editTarget.registration_number}</h3>
              <button type="button" onClick={() => setEditTarget(null)} className="p-1 text-[#526174] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUpdate} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#243044] mb-1">Status</label>
                <select value={editStatus} onChange={(e) => setEditStatus(e.target.value)} className="w-full border border-[#E8DFC1] rounded-xl px-3 py-2">
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="EXPIRED">EXPIRED</option>
                  <option value="REVOKED">REVOKED</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#243044] mb-1">Audit Reason</label>
                <input
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  className="w-full border border-[#E8DFC1] rounded-xl px-3 py-2"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={updating}
                className="w-full py-2.5 rounded-xl bg-[#FFE58A] hover:bg-[#FFF1A8] text-[#101D2B] font-bold border border-[#B18A24]/30 font-semibold cursor-pointer"
              >
                {updating ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* History Modal */}
      {historyTarget && (
        <div className="fixed inset-0 z-50 bg-white/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8DFC1] max-w-lg w-full p-6 space-y-4 shadow-sm max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E8DFC1] pb-3">
              <h3 className="text-base font-bold text-[#243044]">Audit History: {historyTarget.registration_number}</h3>
              <button type="button" onClick={() => setHistoryTarget(null)} className="p-1 text-[#526174] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {loadingHistory ? (
              <p className="text-xs text-[#526174]">Loading vehicle history...</p>
            ) : historyItems.length === 0 ? (
              <p className="text-xs text-[#526174]">No audit mutations recorded for this vehicle.</p>
            ) : (
              <div className="space-y-2.5 text-xs">
                {historyItems.map((h) => (
                  <div key={h.id} className="p-3 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1]">
                    <div className="flex justify-between font-semibold text-[#243044]">
                      <span>{h.action} ({h.changed_field || 'record'})</span>
                      <span className="font-mono text-[10px] text-[#526174]">{h.changed_at}</span>
                    </div>
                    <p className="text-[#526174] mt-1">
                      {h.old_value || '—'} → <span className="font-semibold text-[#243044]">{h.new_value || '—'}</span>
                    </p>
                    <p className="text-[11px] text-[#526174] mt-1">Reason: {h.reason || 'N/A'}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
