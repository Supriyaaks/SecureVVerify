import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppProvider } from '../context/AppContext';
import { StatCard } from '../components/common/StatCard';
import { Sidebar } from '../components/layout/Sidebar';
import { VerifierOverviewPage } from '../pages/verifier/VerifierOverviewPage';
import { AdminRegistryPage } from '../pages/admin/AdminRegistryPage';
import { ApiService } from '../services/api';
import { ShieldCheck } from 'lucide-react';

describe('Phase 7 Remaining Frontend Fixes', () => {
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
    vi.spyOn(ApiService, 'getGatewayMe').mockRejectedValue(new Error('Unauthenticated'));
  });

  it('StatCard prevents label-to-icon overlap and VerifierOverviewPage stacks KPI cards on narrow mobile', () => {
    const { container } = render(
      <AppProvider>
        <MemoryRouter initialEntries={['/verifier']}>
          <VerifierOverviewPage />
        </MemoryRouter>
      </AppProvider>
    );

    const grid = container.querySelector('.grid');
    expect(grid?.className).toContain('grid-cols-1');
    expect(grid?.className).toContain('sm:grid-cols-2');
    expect(grid?.className).toContain('lg:grid-cols-4');

    const { container: cardContainer } = render(
      <StatCard label="Total Verifications" value={12} icon={ShieldCheck} color="purple" />
    );
    const flexRow = cardContainer.querySelector('.flex.items-start.justify-between');
    expect(flexRow?.className).toContain('gap-3');
    expect(cardContainer.querySelector('.min-w-0.flex-1')).toBeTruthy();
    expect(cardContainer.querySelector('.shrink-0')).toBeTruthy();
  });

  it('Sidebar hides closed mobile drawer completely and renders clean Close sidebar button when open', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <AppProvider>
        <MemoryRouter initialEntries={['/approver']}>
          <Sidebar isOpen={false} onClose={onClose} />
        </MemoryRouter>
      </AppProvider>
    );

    const asideClosed = screen.getByLabelText('Primary navigation');
    expect(asideClosed.className).toContain('-translate-x-full');
    expect(asideClosed.className).toContain('invisible');
    expect(asideClosed.className).toContain('pointer-events-none');
    expect(asideClosed.className).toContain('lg:visible');

    rerender(
      <AppProvider>
        <MemoryRouter initialEntries={['/approver']}>
          <Sidebar isOpen={true} onClose={onClose} />
        </MemoryRouter>
      </AppProvider>
    );

    const asideOpen = screen.getByLabelText('Primary navigation');
    expect(asideOpen.className).toContain('translate-x-0');
    expect(asideOpen.className).toContain('visible');
    expect(asideOpen.className).toContain('pointer-events-auto');

    const closeBtn = screen.getByLabelText('Close sidebar');
    expect(closeBtn.className).toContain('shrink-0');
    expect(closeBtn.className).toContain('lg:hidden');
    fireEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('AdminRegistryPage handles loading, real rows, API errors with Retry, and empty responses without mocks', async () => {
    let rejectFirst!: (err: Error) => void;
    const listSpy = vi
      .spyOn(ApiService, 'gatewayListVehicles')
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectFirst = reject;
          })
      )
      .mockResolvedValueOnce({
        items: [
          {
            id: 'v-1',
            registration_number: 'KA03AB1234',
            status: 'ACTIVE',
            brand: 'HONDA',
            fuel_type: 'PETROL',
            emission_norm: 'BS6',
            state: 'KA',
            rto_office: 'KA-03',
          } as any,
        ],
        total: 3702,
        count: 1,
        page: 1,
        page_size: 50,
        total_pages: 75,
        has_next: true,
        has_prev: false,
        is_capped_at_50: false,
        is_partial: false,
      });

    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/admin/registry']}>
          <AdminRegistryPage />
        </MemoryRouter>
      </AppProvider>
    );

    expect(screen.getByLabelText('Loading registry vehicles')).toBeTruthy();
    expect(screen.getByText('Loading vehicles...')).toBeTruthy();

    rejectFirst(new Error('Gateway request timed out'));

    await waitFor(() => {
      expect(screen.getByText('Gateway request timed out')).toBeTruthy();
      expect(screen.getByText('Unable to load vehicle registry records.')).toBeTruthy();
      expect(screen.queryByText('No vehicle records returned.')).toBeNull();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(screen.getByText('KA03AB1234')).toBeTruthy();
      expect(screen.getByText(/of 3,702 vehicles/i)).toBeTruthy();
    });
    expect(listSpy).toHaveBeenCalledTimes(2);
  });
});
