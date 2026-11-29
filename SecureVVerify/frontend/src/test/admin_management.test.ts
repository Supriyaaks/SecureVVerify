import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ApiService, ApiError } from '../services/api';
import type { Person2VehicleCreate, Person2VehicleUpdate } from '../types';

describe('Person 2 Feature 6: Registration Management API Client', () => {
  const mockToken = 'mock-admin-token-xyz';

  beforeEach(() => {
    vi.restoreAllMocks();
    // Ensure localStorage is safely mocked in node test environment
    if (typeof globalThis.localStorage === 'undefined' || typeof globalThis.localStorage.getItem !== 'function') {
      const store: Record<string, string> = {};
      globalThis.localStorage = {
        getItem: (k: string) => store[k] || null,
        setItem: (k: string, v: string) => { store[k] = v; },
        removeItem: (k: string) => { delete store[k]; },
        clear: () => {},
        key: () => null,
        length: 0
      } as Storage;
    }
  });

  it('should reject registration if admin token is missing', async () => {
    const payload: Person2VehicleCreate = {
      registration_number: 'KA01AB9999',
      status: 'ACTIVE'
    };

    await expect(ApiService.adminRegisterVehicle('', payload)).rejects.toThrow(ApiError);
  });

  it('should post vehicle registration with X-Admin-Token and exact VehicleCreate fields', async () => {
    const payload: Person2VehicleCreate = {
      registration_number: 'KA01AB9999',
      brand: 'HONDA',
      status: 'ACTIVE',
      reason: 'New Registration',
      registration_date: '2026-03-01',
      reg_year: 2026,
      state: 'KA',
      rto_office: 'Bangalore East',
      category: 'CAR',
      sub_type: 'SEDAN',
      fuel_type: 'PETROL',
      emission_norm: 'BS6',
      engine_cc: 1498,
      seating_capacity: 5,
      vehicle_age: 0
    };

    const mockResponse = {
      id: 'uuid-12345',
      registration_number: 'KA01AB9999',
      status: 'ACTIVE',
      brand: 'HONDA'
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => mockResponse
    } as Response);

    const result = await ApiService.adminRegisterVehicle(mockToken, payload);

    expect(result).toEqual(mockResponse);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [calledUrl, calledInit] = fetchSpy.mock.calls[0];
    expect(calledUrl).toContain('/management/vehicles');
    expect(calledInit?.method).toBe('POST');
    expect((calledInit?.headers as Record<string, string>)['X-Admin-Token']).toBe(mockToken);

    const parsedBody = JSON.parse(calledInit?.body as string);
    expect(parsedBody.registration_number).toBe('KA01AB9999');
    expect(parsedBody.brand).toBe('HONDA');
    expect(parsedBody.status).toBe('ACTIVE');
  });

  it('should update vehicle status with PATCH and X-Admin-Token', async () => {
    const vehicleId = 'uuid-12345';
    const updatePayload: Person2VehicleUpdate = {
      status: 'REVOKED',
      reason: 'Court order revocation'
    };

    const mockResponse = {
      id: vehicleId,
      registration_number: 'KA01AB9999',
      status: 'REVOKED',
      brand: 'HONDA'
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => mockResponse
    } as Response);

    const result = await ApiService.adminUpdateVehicle(mockToken, vehicleId, updatePayload);

    expect(result.status).toBe('REVOKED');
    const [calledUrl, calledInit] = fetchSpy.mock.calls[0];
    expect(calledUrl).toContain(`/management/vehicles/${vehicleId}`);
    expect(calledInit?.method).toBe('PATCH');
    expect((calledInit?.headers as Record<string, string>)['X-Admin-Token']).toBe(mockToken);

    const parsedBody = JSON.parse(calledInit?.body as string);
    expect(parsedBody.status).toBe('REVOKED');
    expect(parsedBody.reason).toBe('Court order revocation');
  });

  it('should fetch vehicle audit history with X-Admin-Token', async () => {
    const vehicleId = 'uuid-12345';
    const mockHistory = [
      {
        id: 'log-1',
        action: 'CREATE',
        changed_field: 'all',
        old_value: null,
        new_value: 'KA01AB9999',
        changed_at: '2026-03-01T10:00:00Z',
        changed_by: 'admin_user',
        reason: 'Initial Registration'
      },
      {
        id: 'log-2',
        action: 'UPDATE',
        changed_field: 'status',
        old_value: 'ACTIVE',
        new_value: 'REVOKED',
        changed_at: '2026-03-02T12:00:00Z',
        changed_by: 'admin_user',
        reason: 'Court order revocation'
      }
    ];

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => mockHistory
    } as Response);

    const history = await ApiService.adminGetVehicleHistory(mockToken, vehicleId);

    expect(history.length).toBe(2);
    expect(history[0].action).toBe('CREATE');
    expect(history[1].action).toBe('UPDATE');

    const [calledUrl, calledInit] = fetchSpy.mock.calls[0];
    expect(calledUrl).toContain(`/management/vehicles/${vehicleId}/history`);
    expect((calledInit?.headers as Record<string, string>)['X-Admin-Token']).toBe(mockToken);
  });
});
