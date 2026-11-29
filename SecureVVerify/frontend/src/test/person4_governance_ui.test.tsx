import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AppProvider } from '../context/AppContext';
import { AppLayout } from '../components/layout/AppLayout';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { UnauthorizedPage } from '../pages/auth/UnauthorizedPage';
import { LoginPage } from '../pages/auth/LoginPage';
import { AdminGovernancePage } from '../pages/admin/AdminGovernancePage';
import { ApproverDashboardPage } from '../pages/approver/ApproverDashboardPage';
import { ManualVerificationPage } from '../pages/verifier/ManualVerificationPage';
import { StatusBadge } from '../components/common/StatusBadge';
import { ApiError, ApiService } from '../services/api';
import type {
  GatewayAuthResponse,
  GatewayGovernanceProposalDetailResponse,
  GatewayGovernanceReadiness,
  GatewayVerificationLog,
} from '../types';

const WALLET_1 = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';
const WALLET_2 = '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC';
const WALLET_3 = '0x90F79bf6EB2c4f870365E785982E1f101E93b906';
const REGISTRY_ADDR = '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512';
const GOV_ADDR = '0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0';
const PROP_ID = '0x' + 'aa'.repeat(32);
const VER_ID = '0x' + 'bb'.repeat(32);
const COMM_HASH = '0x' + 'cc'.repeat(32);

function makeAuth(role: 'RTO_ADMIN' | 'RTO_APPROVER' | 'VERIFIER', slot?: number, wallet?: string): GatewayAuthResponse {
  return {
    user: {
      id: `user-${role}-${slot ?? 0}`,
      full_name: role === 'RTO_APPROVER' ? `RTO Approver ${slot}` : role === 'RTO_ADMIN' ? 'RTO Admin' : 'Field Verifier',
      email:
        role === 'RTO_APPROVER'
          ? `approver${slot}@rto.gov.in`
          : role === 'RTO_ADMIN'
          ? 'admin@rto.gov.in'
          : 'verifier@example.com',
      role,
      status: 'ACTIVE',
      created_at: '2026-11-27T00:00:00Z',
      approver_slot: role === 'RTO_APPROVER' ? slot ?? 1 : null,
      wallet_address: role === 'RTO_APPROVER' ? wallet ?? WALLET_1 : null,
    },
    session: {
      jti: 'jti-test-1',
      issued_at: '2026-11-27T08:00:00Z',
      expires_at: '2099-01-01T00:00:00Z',
      absolute_expires_at: '2099-01-01T08:00:00Z',
    },
    csrf_token: 'csrf-test-token',
  };
}

function makeProposalLog(overrides: Partial<GatewayVerificationLog> = {}): GatewayVerificationLog {
  return {
    id: 'log-1',
    correlation_id: 'corr-1',
    actor_email: 'verifier@example.com',
    masked_plate: 'KA ** ** 1234',
    verification_type: 'MANUAL',
    classification: 'VALID_VEHICLE',
    verification_status: 'VALID',
    processing_status: 'COMPLETED',
    http_status: 200,
    message: 'Active vehicle registration verified',
    encrypted_audit_status: 'AES-256-GCM_PROTECTED',
    sha256_commitment: COMM_HASH,
    verification_id: VER_ID,
    proposal_id: PROP_ID,
    operation_hash: '0x' + 'dd'.repeat(32),
    approval_count: 0,
    required_approvals: 2,
    blockchain_status: 'PROPOSAL_PENDING',
    blockchain_tx_hash: null,
    blockchain_block_number: null,
    blockchain_contract_address: REGISTRY_ADDR,
    blockchain_confirmed: false,
    verified_at: '2026-11-27T08:30:00Z',
    ...overrides,
  };
}

function makeReadiness(overrides: Partial<GatewayGovernanceReadiness> = {}): GatewayGovernanceReadiness {
  return {
    person4_enabled: true,
    ready: true,
    reason: null,
    required_approvals: 2,
    registry_address: REGISTRY_ADDR,
    governance_address: GOV_ADDR,
    chain_approvers: [WALLET_1, WALLET_2, WALLET_3],
    provisioned_slots: {
      '1': { email: 'approver1@rto.gov.in', wallet_address: WALLET_1 },
      '2': { email: 'approver2@rto.gov.in', wallet_address: WALLET_2 },
      '3': { email: 'approver3@rto.gov.in', wallet_address: WALLET_3 },
    },
    ...overrides,
  };
}

function makeDetail(
  logOverrides: Partial<GatewayVerificationLog> = {},
  onChainOverrides: Partial<NonNullable<GatewayGovernanceProposalDetailResponse['on_chain']>> = {}
): GatewayGovernanceProposalDetailResponse {
  const rec = makeProposalLog(logOverrides);
  return {
    proposal_id: rec.proposal_id!,
    record: rec,
    on_chain: {
      proposal_id: rec.proposal_id!,
      operation_hash: rec.operation_hash!,
      operation_type: 'REGISTER_PROOF',
      verification_id: VER_ID,
      commitment_hash: COMM_HASH,
      reason_code: 0,
      proposer: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
      created_at: 1795760000,
      expires_at: 1795763600,
      approval_count: rec.approval_count ?? 0,
      required_approvals: 2,
      state: 'PENDING',
      executed: Boolean(rec.blockchain_confirmed),
      executed_at: 0,
      executed_by: '0x0000000000000000000000000000000000000000',
      cancelled: false,
      expired: false,
      approvers_by_slot: {
        '1': { address: WALLET_1, approved: false },
        '2': { address: WALLET_2, approved: false },
        '3': { address: WALLET_3, approved: false },
      },
      registry_address: REGISTRY_ADDR,
      governance_address: GOV_ADDR,
      ...onChainOverrides,
    },
    on_chain_error: null,
    audit_events: [
      {
        id: 'ev-1',
        proposal_id: rec.proposal_id,
        verification_id: VER_ID,
        correlation_id: 'corr-1',
        action: 'PROPOSAL_CREATED',
        actor_email: 'verifier@example.com',
        actor_role: 'VERIFIER',
        blockchain_status: 'PROPOSAL_PENDING',
        details: 'Created blockchain registration proposal (0/2 approvals).',
        created_at: '2026-11-27T08:30:00Z',
      },
    ],
  };
}

describe('Person 4 Governance & RTO Approver Frontend Suite', () => {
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
    vi.spyOn(ApiService, 'checkGatewayReady').mockResolvedValue({
      status: 'ready',
      database: 'OPERATIONAL',
      upstreams: {
        person1_anpr: 'online',
        person2_registry: 'online',
        person3_privacy: 'online',
        person4_blockchain: 'online',
      },
      admin_proxy_configured: true,
    });
  });

  it('allows RTO_ADMIN on /admin/governance and denies approver-only signing button', async () => {
    vi.spyOn(ApiService, 'getGatewayMe').mockResolvedValue(makeAuth('RTO_ADMIN'));
    vi.spyOn(ApiService, 'getGovernanceReadiness').mockResolvedValue(makeReadiness());
    vi.spyOn(ApiService, 'getGovernanceProposals').mockResolvedValue({
      items: [makeProposalLog({ approval_count: 1, blockchain_status: 'AWAITING_APPROVALS' })],
      total: 1,
      page: 1,
      page_size: 20,
    });
    vi.spyOn(ApiService, 'getGovernanceProposalDetail').mockResolvedValue(
      makeDetail({ approval_count: 1, blockchain_status: 'AWAITING_APPROVALS' })
    );
    vi.spyOn(ApiService, 'getGovernanceProof').mockResolvedValue({ exists: false, verification_id: VER_ID });
    vi.spyOn(ApiService, 'adminListUsers').mockResolvedValue([
      makeAuth('RTO_APPROVER', 1, WALLET_1).user,
      makeAuth('RTO_APPROVER', 2, WALLET_2).user,
      makeAuth('RTO_APPROVER', 3, WALLET_3).user,
    ]);
    vi.spyOn(ApiService, 'getGovernanceAudit').mockResolvedValue({ items: [], total: 0, page: 1, page_size: 15 });

    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/admin/governance']}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route
                path="/admin/governance"
                element={
                  <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                    <AdminGovernancePage />
                  </ProtectedRoute>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Blockchain Governance').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/approver1@rto\.gov\.in/i)).toBeTruthy();
      expect(screen.getByText(/approver2@rto\.gov\.in/i)).toBeTruthy();
      expect(screen.getByText(/approver3@rto\.gov\.in/i)).toBeTruthy();
      expect(screen.getByText(/SHA-256 Commitment Reference \(Integrity Hash — Not a Zero-Knowledge Proof\)/i)).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: /Review & Approve Proposal/i })).toBeNull();
  });

  it('denies VERIFIER from governance routes and isolates RTO_APPROVER from admin routes', async () => {
    vi.spyOn(ApiService, 'getGatewayMe').mockResolvedValue(makeAuth('VERIFIER'));

    const { unmount } = render(
      <AppProvider>
        <MemoryRouter initialEntries={['/approver']}>
          <Routes>
            <Route path="/unauthorized" element={<UnauthorizedPage />} />
            <Route
              path="/approver"
              element={
                <ProtectedRoute allowedRoles={['RTO_APPROVER']}>
                  <ApproverDashboardPage />
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Access Restricted/i)).toBeTruthy();
    });
    unmount();

    vi.spyOn(ApiService, 'getGatewayMe').mockResolvedValue(makeAuth('RTO_APPROVER', 1, WALLET_1));
    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/admin/governance']}>
          <Routes>
            <Route path="/unauthorized" element={<UnauthorizedPage />} />
            <Route
              path="/admin/governance"
              element={
                <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                  <AdminGovernancePage />
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Access Restricted/i)).toBeTruthy();
    });
  });

  it('supports dedicated /login/approver authentication and renders bound slot #2 on ApproverDashboardPage', async () => {
    vi.spyOn(ApiService, 'getGatewayMe').mockRejectedValueOnce(new Error('Unauth'));
    const loginSpy = vi.spyOn(ApiService, 'loginGateway').mockResolvedValueOnce(makeAuth('RTO_APPROVER', 2, WALLET_2));
    vi.spyOn(ApiService, 'getGovernanceReadiness').mockResolvedValue(makeReadiness());
    vi.spyOn(ApiService, 'getGovernanceProposals').mockResolvedValue({ items: [], total: 0, page: 1, page_size: 20 });
    vi.spyOn(ApiService, 'getGovernanceAudit').mockResolvedValue({ items: [], total: 0, page: 1, page_size: 25 });

    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/login/approver']}>
          <Routes>
            <Route path="/login/approver" element={<LoginPage initialRole="RTO_APPROVER" />} />
            <Route
              path="/approver"
              element={
                <ProtectedRoute allowedRoles={['RTO_APPROVER']}>
                  <ApproverDashboardPage />
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AppProvider>
    );

    await waitFor(() => expect(screen.getByText('RTO Approver Portal')).toBeTruthy());
    fireEvent.change(screen.getByLabelText(/Authorized Email/i), { target: { value: 'approver2@rto.gov.in' } });
    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: 'StrongTempPass!2026' } });
    fireEvent.click(screen.getByRole('button', { name: /Login as RTO Approver/i }));

    await waitFor(() => {
      expect(loginSpy).toHaveBeenCalledWith('approver2@rto.gov.in', 'StrongTempPass!2026', 'RTO_APPROVER');
      expect(screen.getByText('RTO Multisig Approver Console')).toBeTruthy();
      expect(screen.getByText('Slot #2')).toBeTruthy();
      expect(screen.getByText(WALLET_2)).toBeTruthy();
    });
  });

  it('transitions from 1 approval (awaiting second) to 2 approvals (RTO_APPROVER read-only, RTO_ADMIN execute -> CONFIRMED)', async () => {
    const meSpy = vi.spyOn(ApiService, 'getGatewayMe').mockResolvedValue(makeAuth('RTO_APPROVER', 1, WALLET_1));
    vi.spyOn(ApiService, 'getGovernanceReadiness').mockResolvedValue(makeReadiness());
    vi.spyOn(ApiService, 'getGovernanceProof').mockResolvedValue({ exists: false, verification_id: VER_ID });
    vi.spyOn(ApiService, 'getGovernanceAudit').mockResolvedValue({ items: [], total: 0, page: 1, page_size: 25 });

    // Start at 0/2 -> Slot 1 approves -> 1/2 -> externally reaches 2/2 (Approver cannot execute) -> Admin Execute -> CONFIRMED
    const getProposalsSpy = vi
      .spyOn(ApiService, 'getGovernanceProposals')
      .mockResolvedValueOnce({ items: [makeProposalLog({ approval_count: 0 })], total: 1, page: 1, page_size: 20 })
      .mockResolvedValueOnce({ items: [makeProposalLog({ approval_count: 1, blockchain_status: 'AWAITING_APPROVALS' })], total: 1, page: 1, page_size: 20 })
      .mockResolvedValueOnce({ items: [makeProposalLog({ approval_count: 2, blockchain_status: 'READY_FOR_EXECUTION' })], total: 1, page: 1, page_size: 20 })
      .mockResolvedValueOnce({ items: [makeProposalLog({ approval_count: 2, blockchain_status: 'READY_FOR_EXECUTION' })], total: 1, page: 1, page_size: 20 })
      .mockResolvedValue({ items: [makeProposalLog({ approval_count: 2, blockchain_status: 'CONFIRMED', blockchain_confirmed: true, blockchain_tx_hash: '0x' + '99'.repeat(32), blockchain_block_number: 42 })], total: 1, page: 1, page_size: 20 });

    const readyDetail = makeDetail(
      { approval_count: 2, blockchain_status: 'READY_FOR_EXECUTION' },
      {
        approval_count: 2,
        state: 'READY_FOR_EXECUTION',
        approvers_by_slot: {
          '1': { address: WALLET_1, approved: true },
          '2': { address: WALLET_2, approved: true },
          '3': { address: WALLET_3, approved: false },
        },
      }
    );

    vi.spyOn(ApiService, 'getGovernanceProposalDetail')
      .mockResolvedValueOnce(makeDetail({ approval_count: 0 }))
      .mockResolvedValueOnce(
        makeDetail(
          { approval_count: 1, blockchain_status: 'AWAITING_APPROVALS' },
          {
            approval_count: 1,
            approvers_by_slot: {
              '1': { address: WALLET_1, approved: true },
              '2': { address: WALLET_2, approved: false },
              '3': { address: WALLET_3, approved: false },
            },
          }
        )
      )
      .mockResolvedValueOnce(readyDetail)
      .mockResolvedValueOnce(readyDetail)
      .mockResolvedValue(
        makeDetail(
          {
            approval_count: 2,
            blockchain_status: 'CONFIRMED',
            blockchain_confirmed: true,
            blockchain_tx_hash: '0x' + '99'.repeat(32),
            blockchain_block_number: 42,
          },
          { approval_count: 2, state: 'EXECUTED', executed: true }
        )
      );

    const approveSpy = vi.spyOn(ApiService, 'approveGovernanceProposal').mockResolvedValueOnce({
      proposal_id: PROP_ID,
      verification_id: VER_ID,
      approver_slot: 1,
      wallet_address: WALLET_1,
      approval_count: 1,
      required_approvals: 2,
      blockchain_status: 'AWAITING_APPROVALS',
      transaction_confirmed: false,
      message: 'Approval recorded',
    });

    const executeSpy = vi.spyOn(ApiService, 'executeGovernanceProposal').mockResolvedValueOnce({
      proposal_id: PROP_ID,
      verification_id: VER_ID,
      blockchain_status: 'CONFIRMED',
      transaction_hash: '0x' + '99'.repeat(32),
      block_number: 42,
      contract_address: REGISTRY_ADDR,
      transaction_confirmed: true,
      approval_count: 2,
      required_approvals: 2,
      message: 'Confirmed on-chain',
    });

    const { unmount } = render(
      <AppProvider>
        <MemoryRouter initialEntries={['/approver']}>
          <ApproverDashboardPage />
        </MemoryRouter>
      </AppProvider>
    );

    await waitFor(() => expect(screen.getByRole('button', { name: /Review & Approve Proposal \(Slot #1\)/i })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Review & Approve Proposal \(Slot #1\)/i }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Confirm Approval \(Slot #1\)/i })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Confirm Approval \(Slot #1\)/i }));

    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/1 of 2 required approvals recorded — awaiting a second distinct approver slot/i)).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Execute Approved Proposal/i })).toBeNull();
    });
    expect(getProposalsSpy).toHaveBeenCalled();

    // Refresh simulates slot 2 arriving -> Approver must NEVER see Execute button even at 2/2 ready
    fireEvent.click(screen.getAllByRole('button', { name: /^Refresh$/i })[1]);
    await waitFor(() => {
      expect(screen.getAllByText(/READY_FOR_EXECUTION/i).length).toBeGreaterThan(0);
    });
    expect(screen.queryByRole('button', { name: /Execute Approved Proposal/i })).toBeNull();
    unmount();

    // RTO_ADMIN retains exclusive execution control on /admin/governance
    meSpy.mockResolvedValue(makeAuth('RTO_ADMIN'));
    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/admin/governance']}>
          <AdminGovernancePage />
        </MemoryRouter>
      </AppProvider>
    );

    await waitFor(() => expect(screen.getByRole('button', { name: /Execute Approved Proposal/i })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Execute Approved Proposal/i }));

    await waitFor(() => {
      expect(executeSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/Block #42/i)).toBeTruthy();
    });
  });

  it('handles duplicate approval (409), wrong-slot error (403), expired proposal, pending tx, and disabled bridge cleanly', async () => {
    vi.spyOn(ApiService, 'getGatewayMe').mockResolvedValue(makeAuth('RTO_APPROVER', 1, WALLET_1));
    vi.spyOn(ApiService, 'getGovernanceReadiness').mockResolvedValue(makeReadiness());
    vi.spyOn(ApiService, 'getGovernanceProposals').mockResolvedValue({
      items: [makeProposalLog({ approval_count: 0 })],
      total: 1,
      page: 1,
      page_size: 20,
    });
    vi.spyOn(ApiService, 'getGovernanceProposalDetail').mockResolvedValue(makeDetail({ approval_count: 0 }));
    vi.spyOn(ApiService, 'getGovernanceProof').mockResolvedValue({ exists: false, verification_id: VER_ID });
    vi.spyOn(ApiService, 'getGovernanceAudit').mockResolvedValue({ items: [], total: 0, page: 1, page_size: 25 });
    vi.spyOn(ApiService, 'approveGovernanceProposal')
      .mockRejectedValueOnce(new ApiError(409, 'Approver slot 1 has already approved this proposal.'))
      .mockRejectedValueOnce(new ApiError(403, 'Session approver slot binding mismatch.'));

    const { unmount } = render(
      <AppProvider>
        <MemoryRouter initialEntries={['/approver']}>
          <ApproverDashboardPage />
        </MemoryRouter>
      </AppProvider>
    );

    await waitFor(() => expect(screen.getByRole('button', { name: /Review & Approve Proposal/i })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Review & Approve Proposal/i }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Confirm Approval/i })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Confirm Approval/i }));
    await waitFor(() => expect(screen.getByText(/Approver slot 1 has already approved/i)).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: /Confirm Approval/i }));
    await waitFor(() => expect(screen.getByText(/Session approver slot binding mismatch/i)).toBeTruthy());
    unmount();

    // Expired & pending states + disabled PERSON4_ENABLED=false banner
    vi.spyOn(ApiService, 'getGovernanceReadiness').mockResolvedValue(
      makeReadiness({
        person4_enabled: false,
        ready: false,
        reason: 'Person 4 blockchain integration is disabled (PERSON4_ENABLED=false).',
        registry_address: null,
        governance_address: null,
      })
    );
    vi.spyOn(ApiService, 'getGovernanceProposalDetail').mockResolvedValue(
      makeDetail({ blockchain_status: 'TRANSACTION_SUBMITTED', approval_count: 2 }, { expired: true, state: 'EXPIRED' })
    );

    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/approver']}>
          <ApproverDashboardPage />
        </MemoryRouter>
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Blockchain Integration Currently Disabled \(PERSON4_ENABLED=false\)/i)).toBeTruthy();
      expect(screen.getByText(/Proposal has expired/i)).toBeTruthy();
      expect(screen.getByText(/Pending Confirmation/i)).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: /Confirm Approval/i })).toBeNull();
  });

  it('displays all Person 4 blockchain status badges and preserves manual verification without calling governance endpoints', async () => {
    for (const st of ['NOT_SUBMITTED', 'PROPOSAL_PENDING', 'AWAITING_APPROVALS', 'READY_FOR_EXECUTION', 'TRANSACTION_SUBMITTED', 'CONFIRMED', 'FAILED']) {
      const { unmount } = render(<StatusBadge status={st} />);
      expect(screen.getByText(st)).toBeTruthy();
      unmount();
    }

    vi.spyOn(ApiService, 'getGatewayMe').mockResolvedValue(makeAuth('VERIFIER'));
    const verifyVehicleSpy = vi.spyOn(ApiService, 'verifyVehicle').mockResolvedValue({
      id: 'v-1',
      plateNumber: 'KA 03 •••• 1234',
      status: 'VALID',
      classification: 'VALID_VEHICLE',
      verification_status: 'VALID',
      message: 'Valid registration',
      timestamp: '2026-11-27T08:40:00Z',
      method: 'MANUAL',
      blockchainStatus: 'PENDING',
    } as any);
    const approveSpy = vi.spyOn(ApiService, 'approveGovernanceProposal');
    const executeSpy = vi.spyOn(ApiService, 'executeGovernanceProposal');

    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/verifier/manual']}>
          <ManualVerificationPage />
        </MemoryRouter>
      </AppProvider>
    );

    const input = await screen.findByPlaceholderText(/KA03AB1234/i);
    fireEvent.change(input, { target: { value: 'KA03AB1234' } });
    fireEvent.click(screen.getByRole('button', { name: /Execute Cryptographic Verification/i }));

    await waitFor(() => expect(verifyVehicleSpy).toHaveBeenCalledWith('KA03AB1234', 'manual'));
    expect(approveSpy).not.toHaveBeenCalled();
    expect(executeSpy).not.toHaveBeenCalled();
  });
});
