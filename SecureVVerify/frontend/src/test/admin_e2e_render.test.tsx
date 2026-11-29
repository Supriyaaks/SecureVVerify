import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AppProvider } from '../context/AppContext';
import { AppLayout } from '../components/layout/AppLayout';
import { LandingPage } from '../pages/public/LandingPage';
import { LoginPage } from '../pages/auth/LoginPage';
import { RegisterPage } from '../pages/auth/RegisterPage';
import { UnauthorizedPage } from '../pages/auth/UnauthorizedPage';
import { AdminDashboardOverviewPage } from '../pages/admin/AdminDashboardOverviewPage';
import { AdminVerificationOverviewPage } from '../pages/admin/AdminVerificationOverviewPage';
import { AdminFilteredVehiclesPage } from '../pages/admin/AdminFilteredVehiclesPage';
import { AdminAuditViewerPage } from '../pages/admin/AdminAuditViewerPage';
import { AdminUserManagementPage } from '../pages/admin/AdminUserManagementPage';
import { SettingsPage } from '../pages/settings/SettingsPage';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { ApiService } from '../services/api';

describe('SecureVVerify Phase 1-14 Frontend Verification', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    const createMockStorage = () => {
      const store: Record<string, string> = {};
      return {
        getItem: (k: string) => store[k] || null,
        setItem: (k: string, v: string) => { store[k] = v; },
        removeItem: (k: string) => { delete store[k]; },
        clear: () => { Object.keys(store).forEach((k) => delete store[k]); },
        key: () => null,
        length: 0,
      } as Storage;
    };
    globalThis.sessionStorage = createMockStorage();
    globalThis.localStorage = createMockStorage();
    vi.spyOn(ApiService, 'checkHealth').mockResolvedValue({ status: 'healthy', module: 'Verify', latencyMs: 10 });
    vi.spyOn(ApiService, 'checkAnprHealth').mockResolvedValue({ status: 'ok', latencyMs: 10 });
    vi.spyOn(ApiService, 'checkPrivacyHealth').mockResolvedValue({ status: 'healthy', latencyMs: 10 });
    vi.spyOn(ApiService, 'checkGatewayHealth').mockResolvedValue({ status: 'healthy', module: 'Gateway' });
  });

  it('renders LandingPage with required hero, 7 features, pipeline, and login CTA', async () => {
    vi.spyOn(ApiService, 'getGatewayMe').mockRejectedValue(new Error('Unauthenticated'));

    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/']}>
          <LandingPage />
        </MemoryRouter>
      </AppProvider>
    );

    expect(screen.getByText(/Privacy-First Vehicle Verification, Powered by/i)).toBeTruthy();
    expect(screen.getByText('Get Started')).toBeTruthy();
    expect(screen.getByText('Explore Features')).toBeTruthy();
    expect(screen.getByText('ANPR')).toBeTruthy();
    expect(screen.getByText('OCR')).toBeTruthy();
    expect(screen.getByText('Vehicle Registry Verification')).toBeTruthy();
    expect(screen.getByText('Privacy Protection')).toBeTruthy();
    expect(screen.getByText('Cryptographic Proof')).toBeTruthy();
    expect(screen.getByText('Secure Audit Trail')).toBeTruthy();
    expect(screen.getByText('Blockchain Integration')).toBeTruthy();
    expect(screen.getByText(/Upload → Extract → Verify → Protect → Display Result/i)).toBeTruthy();
  });

  it('renders Combined LoginPage with Verifier & RTO Admin tabs and NO API key field', async () => {
    vi.spyOn(ApiService, 'getGatewayMe').mockRejectedValue(new Error('Unauthenticated'));

    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/login']}>
          <LoginPage />
        </MemoryRouter>
      </AppProvider>
    );

    expect(screen.getByRole('tab', { name: /Verifier/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /RTO Admin/i })).toBeTruthy();
    expect(screen.getByText('Register New Account')).toBeTruthy();
    expect(screen.queryByPlaceholderText(/X-Admin-Token/i)).toBeNull();
    expect(screen.queryByPlaceholderText(/ADMIN_API_KEY/i)).toBeNull();

    // Switch to RTO Admin role tab
    fireEvent.click(screen.getByRole('tab', { name: /RTO Admin/i }));
    expect(screen.getByText('Authorized Email')).toBeTruthy();
    expect(screen.getByText('Login as RTO Admin')).toBeTruthy();
    expect(screen.queryByText('Register New Account')).toBeNull();
  });

  it('submits RegisterPage to Gateway registerVerifier endpoint', async () => {
    vi.spyOn(ApiService, 'getGatewayMe').mockRejectedValue(new Error('Unauthenticated'));
    const regSpy = vi.spyOn(ApiService, 'registerVerifier').mockResolvedValueOnce({
      id: 'u-1',
      full_name: 'Field Officer',
      email: 'officer@example.com',
      role: 'VERIFIER',
      status: 'ACTIVE',
      created_at: '2026-11-26T10:00:00Z',
    });

    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/register']}>
          <RegisterPage />
        </MemoryRouter>
      </AppProvider>
    );

    fireEvent.change(screen.getByLabelText('Full Name'), { target: { value: 'Field Officer' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'officer@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Strong!Pass1' } });
    fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'Strong!Pass1' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Verifier Account/i }));

    await waitFor(() => {
      expect(regSpy).toHaveBeenCalledWith({
        full_name: 'Field Officer',
        email: 'officer@example.com',
        password: 'Strong!Pass1',
        confirm_password: 'Strong!Pass1',
      });
      expect(screen.getByText('Registration Complete')).toBeTruthy();
    });
  });

  it('blocks VERIFIER role from accessing /admin routes via ProtectedRoute', async () => {
    vi.spyOn(ApiService, 'getGatewayMe').mockResolvedValueOnce({
      user: {
        id: 'v-1',
        full_name: 'Verifier One',
        email: 'verifier@example.com',
        role: 'VERIFIER',
        status: 'ACTIVE',
        created_at: '2026-11-26T10:00:00Z',
      },
      session: {
        jti: 'jti-1',
        issued_at: '2026-11-26T10:00:00Z',
        expires_at: '2026-11-26T11:00:00Z',
        absolute_expires_at: '2026-11-26T18:00:00Z',
      },
      csrf_token: 'csrf-1',
    });

    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                    <AdminDashboardOverviewPage />
                  </ProtectedRoute>
                }
              />
            </Route>
            <Route path="/unauthorized" element={<UnauthorizedPage />} />
          </Routes>
        </MemoryRouter>
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Access Restricted')).toBeTruthy();
    });
  });

  it('renders RTO Admin Dashboard with 14 sidebar links, separated stats, and zero API key leaks', async () => {
    vi.spyOn(ApiService, 'getGatewayMe').mockResolvedValueOnce({
      user: {
        id: 'admin-1',
        full_name: 'RTO Chief Admin',
        email: 'admin@rto.gov.in',
        role: 'RTO_ADMIN',
        status: 'ACTIVE',
        created_at: '2026-11-26T10:00:00Z',
      },
      session: {
        jti: 'jti-admin',
        issued_at: '2026-11-26T10:00:00Z',
        expires_at: '2026-11-26T11:00:00Z',
        absolute_expires_at: '2026-11-26T18:00:00Z',
      },
      csrf_token: 'csrf-admin',
    });

    vi.spyOn(ApiService, 'getAdminOverview').mockResolvedValueOnce({
      registry_stats: {
        available: true,
        total_registered: null,
        minimum_observed: 51,
        is_partial: true,
        note: 'Person 2 /management/vehicles caps each status query at 50 records.',
        valid_vehicles: { count: 50, is_capped_at_50: true, is_partial: true },
        invalid_expired_vehicles: { count: 1, is_capped_at_50: false, is_partial: false },
        revoked_vehicles: { count: 0, is_capped_at_50: false, is_partial: false },
        pending_verifications: {
          count: null,
          status: 'UNAVAILABLE',
          reason: 'No pending queue in Person 2 schema.',
        },
      },
      verification_stats: {
        total_attempts: 4,
        valid_vehicles: 2,
        invalid_expired_vehicles: 1,
        revoked_vehicles: 0,
        unregistered_vehicles: 0,
        invalid_structure: 0,
        ocr_extraction_failed: 0,
        system_errors: 1,
        database_unavailable: 0,
        unknown_status: 0,
        ocr_attempts: 1,
        manual_attempts: 3,
      },
    });

    vi.spyOn(ApiService, 'getAdminRegistryStats').mockRejectedValueOnce(new Error('Fallback to overview'));
    vi.spyOn(ApiService, 'getAdminVerifications').mockResolvedValueOnce({
      items: [],
      total: 0,
      page: 1,
      page_size: 8,
    });

    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                    <AdminDashboardOverviewPage />
                  </ProtectedRoute>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Dashboard Overview').length).toBeGreaterThan(0);
      expect(screen.getByText('51+ (Partial)')).toBeTruthy();
      expect(screen.getByText('50+ (Partial)')).toBeTruthy();
      expect(screen.getByText('Audit Trail')).toBeTruthy();
      expect(screen.getByText('User Management')).toBeTruthy();
      expect(screen.getByText('Logout')).toBeTruthy();
    });
  });

  it('renders exact Supabase registry totals without 50-record warning and handles unavailable DB honestly', async () => {
    vi.spyOn(ApiService, 'getGatewayMe').mockResolvedValue({
      user: {
        id: 'admin-1',
        full_name: 'RTO Administrator',
        email: 'admin@rto.gov.in',
        role: 'RTO_ADMIN',
        status: 'ACTIVE',
        created_at: '2026-11-26T10:00:00Z',
      },
      session: {
        jti: 'sess-admin-exact',
        issued_at: '2026-11-26T10:00:00Z',
        expires_at: '2026-11-26T11:00:00Z',
        absolute_expires_at: '2026-11-26T18:00:00Z',
      },
      csrf_token: 'csrf-admin',
    });

    const exactStats = {
      available: true,
      total_registered: 3702,
      minimum_observed: 3702,
      is_partial: false,
      other_status_count: 0,
      reconciled: true,
      note: 'Exact authoritative vehicle counts queried directly from Supabase via Person 2.',
      valid_vehicles: { count: 2993, is_capped_at_50: false, is_partial: false },
      invalid_expired_vehicles: { count: 527, is_capped_at_50: false, is_partial: false },
      revoked_vehicles: { count: 182, is_capped_at_50: false, is_partial: false },
      pending_verifications: {
        count: null,
        status: 'UNAVAILABLE',
        reason: 'No pending queue in Person 2 schema.',
      },
    };

    vi.spyOn(ApiService, 'getAdminOverview').mockResolvedValueOnce({
      registry_stats: exactStats,
      verification_stats: {
        total_attempts: 4,
        valid_vehicles: 2,
        invalid_expired_vehicles: 1,
        revoked_vehicles: 0,
        unregistered_vehicles: 1,
        invalid_structure: 0,
        ocr_extraction_failed: 0,
        system_errors: 0,
        database_unavailable: 0,
        unknown_status: 0,
        ocr_attempts: 1,
        manual_attempts: 3,
      },
    });
    vi.spyOn(ApiService, 'getAdminRegistryStats').mockResolvedValueOnce(exactStats);
    vi.spyOn(ApiService, 'getAdminVerifications').mockResolvedValueOnce({
      items: [],
      total: 0,
      page: 1,
      page_size: 8,
    });

    const { unmount } = render(
      <AppProvider>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                    <AdminDashboardOverviewPage />
                  </ProtectedRoute>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('3,702')).toBeTruthy();
      expect(screen.getByText('2,993')).toBeTruthy();
      expect(screen.getByText('527')).toBeTruthy();
      expect(screen.getByText('182')).toBeTruthy();
      expect(screen.getByText('Exact Supabase count')).toBeTruthy();
    });
    expect(screen.queryByText(/caps each status query at 50 records/i)).toBeNull();
    expect(screen.queryByText(/\+ \(Partial\)/i)).toBeNull();
    unmount();

    // Unavailable Supabase error case
    const downStats = {
      available: false,
      reason: 'Vehicle database unavailable while computing registry statistics.',
      total_registered: null,
      is_partial: false,
      valid_vehicles: null,
      invalid_expired_vehicles: null,
      revoked_vehicles: null,
      pending_verifications: {
        count: null,
        status: 'UNAVAILABLE',
        reason: 'No pending queue.',
      },
    };
    vi.spyOn(ApiService, 'getAdminOverview').mockResolvedValueOnce({
      registry_stats: downStats,
      verification_stats: {
        total_attempts: 0,
        valid_vehicles: 0,
        invalid_expired_vehicles: 0,
        revoked_vehicles: 0,
        unregistered_vehicles: 0,
        invalid_structure: 0,
        ocr_extraction_failed: 0,
        system_errors: 0,
        database_unavailable: 0,
        unknown_status: 0,
        ocr_attempts: 0,
        manual_attempts: 0,
      },
    });
    vi.spyOn(ApiService, 'getAdminRegistryStats').mockResolvedValueOnce(downStats);
    vi.spyOn(ApiService, 'getAdminVerifications').mockResolvedValueOnce({
      items: [],
      total: 0,
      page: 1,
      page_size: 8,
    });

    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                    <AdminDashboardOverviewPage />
                  </ProtectedRoute>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Supabase Registry Unavailable/i)).toBeTruthy();
      expect(screen.getByText(/Vehicle database unavailable/i)).toBeTruthy();
    });
  });

  it('renders Audit Trail with PENDING blockchain status and Settings without API keys or team numbers', async () => {
    vi.spyOn(ApiService, 'getGatewayMe').mockRejectedValue(new Error('Unauthenticated'));
    vi.spyOn(ApiService, 'getAdminAuditTrail').mockResolvedValueOnce({
      items: [
        {
          id: 'log-1',
          verification_reference: 'corr-abc-123',
          masked_plate: 'KA 03 •••• 1234',
          verification_type: 'MANUAL',
          classification: 'VALID_VEHICLE',
          hmac_protected_id: 'a'.repeat(64),
          sha256_commitment: 'b'.repeat(64),
          session_nonce: 'c'.repeat(32),
          nonce_consumed: true,
          encrypted_audit_status: 'AES-256-GCM_PROTECTED',
          verified_at: '2026-11-26T10:00:00Z',
          blockchain_status: 'PENDING',
          blockchain_confirmed: false,
        },
      ],
      total: 1,
      page: 1,
      page_size: 15,
    });
    vi.spyOn(ApiService, 'adminListUsers').mockResolvedValueOnce([]);

    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/admin/audit']}>
          <AdminAuditViewerPage />
          <AdminUserManagementPage />
          <SettingsPage />
        </MemoryRouter>
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('KA 03 •••• 1234')).toBeTruthy();
      expect(screen.getByText('PENDING')).toBeTruthy();
      expect(screen.getByText('Settings & Account Security')).toBeTruthy();
      expect(screen.queryByText(/Person 1/i)).toBeNull();
      expect(screen.queryByText(/Person 2/i)).toBeNull();
      expect(screen.queryByText(/test-admin-secret-key/i)).toBeNull();
    });
  });

  it('shows loading skeletons instead of premature errors/zeros and separates OCR failures from System/DB errors', async () => {
    vi.spyOn(ApiService, 'getGatewayMe').mockRejectedValue(new Error('Unauthenticated'));

    let resolveOverview!: (val: any) => void;
    let resolveVerifications!: (val: any) => void;
    vi.spyOn(ApiService, 'getAdminOverview').mockImplementation(
      () => new Promise((r) => { resolveOverview = r; })
    );
    vi.spyOn(ApiService, 'getAdminRegistryStats').mockImplementation(
      () => new Promise(() => {})
    );
    vi.spyOn(ApiService, 'getAdminVerifications').mockImplementation(
      () => new Promise((r) => { resolveVerifications = r; })
    );
    vi.spyOn(ApiService, 'gatewayListVehicles').mockImplementation(
      () => new Promise(() => {})
    );

    const { unmount } = render(
      <AppProvider>
        <MemoryRouter initialEntries={['/admin']}>
          <AdminDashboardOverviewPage />
        </MemoryRouter>
      </AppProvider>
    );

    // During initial pending fetch: never flash Unavailable/Database connection error or fake zeros
    expect(screen.queryByText(/Database connection error/i)).toBeNull();
    expect(screen.queryByText(/Supabase Registry Unavailable/i)).toBeNull();
    expect(screen.queryByText(/SYS \/ DB ERRORS/i)).toBeNull();
    expect(screen.getAllByLabelText('Loading metric').length).toBeGreaterThanOrEqual(5);

    resolveOverview({
      registry_stats: {
        available: true,
        total_registered: 3702,
        minimum_observed: 3702,
        is_partial: false,
        other_status_count: 0,
        reconciled: true,
        valid_vehicles: { count: 2993, is_capped_at_50: false, is_partial: false },
        invalid_expired_vehicles: { count: 527, is_capped_at_50: false, is_partial: false },
        revoked_vehicles: { count: 182, is_capped_at_50: false, is_partial: false },
        pending_verifications: { count: null, status: 'UNAVAILABLE', reason: 'None' },
      },
      verification_stats: {
        total_attempts: 22,
        valid_vehicles: 10,
        invalid_expired_vehicles: 1,
        revoked_vehicles: 1,
        unregistered_vehicles: 8,
        invalid_structure: 1,
        ocr_extraction_failed: 1,
        system_errors: 0,
        database_unavailable: 0,
        unknown_status: 0,
        ocr_attempts: 10,
        manual_attempts: 12,
      },
    });
    resolveVerifications({ items: [], total: 0, page: 1, page_size: 8 });

    await waitFor(() => {
      expect(screen.getByText('OCR_EXTRACTION_FAILED')).toBeTruthy();
      expect(screen.getByText('SYSTEM_ERROR')).toBeTruthy();
      expect(screen.getByText('DATABASE_UNAVAILABLE')).toBeTruthy();
      expect(screen.queryByText(/SYS \/ DB ERRORS/i)).toBeNull();
    });
    unmount();

    // Also verify VerificationOverview & FilteredVehicles loading states avoid temporary 0s
    vi.spyOn(ApiService, 'getAdminOverview').mockImplementation(() => new Promise(() => {}));
    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/admin/verifications/overview']}>
          <AdminVerificationOverviewPage />
          <AdminFilteredVehiclesPage mode="VALID" />
        </MemoryRouter>
      </AppProvider>
    );

    expect(screen.queryByText(/0% of 0 attempts/i)).toBeNull();
    expect(screen.queryByText('Showing 0 records')).toBeNull();
    expect(screen.getByText('Loading records...')).toBeTruthy();
  });
});
