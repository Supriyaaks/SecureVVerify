import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppProvider } from '../context/AppContext';
import { LoginPage } from '../pages/auth/LoginPage';
import { StatusBadge } from '../components/common/StatusBadge';
import { Sidebar } from '../components/layout/Sidebar';
import { ApiService } from '../services/api';

describe('Design Redesign & Navigation Verification', () => {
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
        length: 0
      } as Storage;
    };
    globalThis.sessionStorage = createMockStorage();
    globalThis.localStorage = createMockStorage();
    vi.spyOn(ApiService, 'getGatewayMe').mockRejectedValue(new Error('Unauthenticated'));
  });

  it('1. Combined LoginPage displays strictly TWO role options: Verifier and RTO Admin', () => {
    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/login']}>
          <LoginPage />
        </MemoryRouter>
      </AppProvider>
    );

    expect(screen.getByRole('tab', { name: /Verifier/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /RTO Admin/i })).toBeTruthy();
    expect(screen.queryByText('Management Portal')).toBeNull();
    expect(screen.queryByText('System Portal')).toBeNull();
  });

  it('2. Dedicated /login/admin route pre-selects RTO Admin without API key inputs', () => {
    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/login/admin']}>
          <LoginPage initialRole="RTO_ADMIN" />
        </MemoryRouter>
      </AppProvider>
    );

    expect(screen.getByText('Authorized Email')).toBeTruthy();
    expect(screen.getByText('Login as RTO Admin')).toBeTruthy();
    expect(screen.queryByPlaceholderText(/X-Admin-Token/i)).toBeNull();
  });

  it('3. Semantic status badges adhere strictly to required colors', () => {
    const { container: validContainer } = render(<StatusBadge status="ACTIVE" />);
    expect(validContainer.querySelector('.text-emerald-500, .text-emerald-400')).toBeTruthy();
    expect(validContainer.querySelector('.bg-emerald-500\\/15')).toBeTruthy();
    cleanup();

    const { container: revokedContainer } = render(<StatusBadge status="REVOKED" />);
    expect(revokedContainer.querySelector('.text-amber-600, .text-amber-400, .text-amber-500')).toBeTruthy();
    expect(revokedContainer.querySelector('.bg-amber-500\\/15')).toBeTruthy();
    cleanup();

    const { container: expiredContainer } = render(<StatusBadge status="EXPIRED" />);
    expect(expiredContainer.querySelector('.text-rose-600, .text-rose-400, .text-rose-500')).toBeTruthy();
    expect(expiredContainer.querySelector('.bg-rose-500\\/15')).toBeTruthy();
    cleanup();

    const { container: unregContainer } = render(<StatusBadge status="UNREGISTERED" />);
    expect(unregContainer.querySelector('.text-rose-600, .text-rose-400')).toBeTruthy();
    expect(unregContainer.querySelector('.bg-rose-500\\/10')).toBeTruthy();
    cleanup();

    const { container: malformedContainer } = render(<StatusBadge status="MALFORMED" />);
    expect(malformedContainer.querySelector('.text-rose-600, .text-rose-400')).toBeTruthy();
    expect(malformedContainer.querySelector('.bg-rose-500\\/10')).toBeTruthy();
  });

  it('4. Sidebar preserves Verifier links and renders 14 RTO Admin links on /admin', () => {
    const { unmount } = render(
      <AppProvider>
        <MemoryRouter initialEntries={['/verifier']}>
          <Sidebar isOpen={true} onClose={() => {}} />
        </MemoryRouter>
      </AppProvider>
    );

    expect(screen.getByText('Verifier Dashboard')).toBeTruthy();
    expect(screen.getByText('OCR Verification')).toBeTruthy();
    expect(screen.getByText('Manual Verification')).toBeTruthy();
    expect(screen.getByText('Verification History')).toBeTruthy();
    expect(screen.getByText('Settings')).toBeTruthy();
    expect(screen.getByText('Logout')).toBeTruthy();
    unmount();

    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/admin']}>
          <Sidebar isOpen={true} onClose={() => {}} />
        </MemoryRouter>
      </AppProvider>
    );

    expect(screen.getByText('Dashboard Overview')).toBeTruthy();
    expect(screen.getByText('Verification Overview')).toBeTruthy();
    expect(screen.getByText('Pending Verifications')).toBeTruthy();
    expect(screen.getByText('All Verifications')).toBeTruthy();
    expect(screen.getByText('Vehicle Registry')).toBeTruthy();
    expect(screen.getByText('Valid Vehicles')).toBeTruthy();
    expect(screen.getByText('Invalid Vehicles')).toBeTruthy();
    expect(screen.getByText('Revoked Vehicles')).toBeTruthy();
    expect(screen.getByText('Unregistered Vehicles')).toBeTruthy();
    expect(screen.getByText('Analytics & Reports')).toBeTruthy();
    expect(screen.getByText('Audit Trail')).toBeTruthy();
    expect(screen.getByText('User Management')).toBeTruthy();
    expect(screen.getByText('Settings')).toBeTruthy();
    expect(screen.getByText('Logout')).toBeTruthy();
  });
});
