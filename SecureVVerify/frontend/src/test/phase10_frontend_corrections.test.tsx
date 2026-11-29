import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppProvider } from '../context/AppContext';
import { VerificationHistoryPage } from '../pages/verifier/VerificationHistoryPage';
import { ApproverDashboardPage } from '../pages/approver/ApproverDashboardPage';
import { AdminGovernancePage } from '../pages/admin/AdminGovernancePage';
import { AdminAuditViewerPage } from '../pages/admin/AdminAuditViewerPage';
import { ApiService } from '../services/api';
import { formatMaskedIdentifier, sanitizeHistoryVerificationResult } from '../utils/formatters';
import type {
  GatewayAuthResponse,
  GatewayGovernanceProposalDetailResponse,
  GatewayGovernanceReadiness,
  GatewayVerificationLog,
  VerificationResult,
} from '../types';

const WALLET_1 = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';
const WALLET_2 = '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC';
const WALLET_3 = '0x90F79bf6EB2c4f870365E785982E1f101E93b906';
const REGISTRY_ADDR = '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512';
const GOV_ADDR = '0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0';
const PROP_ID = '0x' + 'aa'.repeat(32);
const VER_ID = '0x' + 'bb'.repeat(32);
const COMM_HASH = '0x' + 'cc'.repeat(32);

function makeAuth(role: 'RTO_ADMIN' | 'RTO_APPROVER' | 'VERIFIER', slot: number | null = null, wallet: string | null = null): GatewayAuthResponse {
  return {
    authenticated: true,
    user: {
      id: role === 'RTO_ADMIN' ? 'u-admin-1' : 'u-approver-1',
      email: role === 'RTO_ADMIN' ? 'admin@rto.gov.in' : 'approver1@rto.gov.in',
      full_name: role,
      role,
      status: 'ACTIVE',
      created_at: '2026-11-27T08:00:00Z',
      approver_slot: slot,
      wallet_address: wallet,
    },
    session: {
      jti: 'jti-phase10',
      issued_at: '2026-11-27T08:00:00Z',
      expires_at: '2099-01-01T00:00:00Z',
      absolute_expires_at: '2099-01-01T08:00:00Z',
    },
    csrf_token: 'csrf-phase10',
  };
}

function makeReadiness(): GatewayGovernanceReadiness {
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
  };
}

function makeProposalLog(overrides: Partial<GatewayVerificationLog> = {}): GatewayVerificationLog {
  return {
    id: 'log-phase10-1',
    correlation_id: 'corr-phase10-1',
    actor_email: 'verifier@example.com',
    masked_plate: 'DL 01 •••• HH18',
    verification_type: 'MANUAL',
    classification: 'VALID_VEHICLE',
    verification_status: 'VALID',
    processing_status: 'COMPLETED',
    http_status: 200,
    message: 'Active vehicle registration verified.',
    encrypted_audit_status: 'AES-256-GCM_PROTECTED',
    hmac_protected_id: 'a'.repeat(64),
    sha256_commitment: COMM_HASH,
    session_nonce: 'nonce-phase10',
    verification_id: VER_ID,
    proposal_id: PROP_ID,
    operation_hash: '0x' + 'dd'.repeat(32),
    blockchain_status: 'READY_FOR_EXECUTION',
    blockchain_confirmed: false,
    blockchain_tx_hash: '0x' + '11'.repeat(32),
    blockchain_block_number: 10,
    blockchain_contract_address: REGISTRY_ADDR,
    approval_count: 2,
    required_approvals: 2,
    verified_at: '2026-11-27T10:00:00Z',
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
      approval_count: rec.approval_count ?? 2,
      required_approvals: 2,
      state: 'READY_FOR_EXECUTION',
      executed: false,
      executed_at: 0,
      executed_by: '0x0000000000000000000000000000000000000000',
      expired: false,
      cancelled: false,
      created_at: 1732694400,
      expires_at: 1732780800,
      approvers_by_slot: {
        '1': { address: WALLET_1, approved: true },
        '2': { address: WALLET_2, approved: true },
        '3': { address: WALLET_3, approved: false },
      },
      registry_address: REGISTRY_ADDR,
      governance_address: GOV_ADDR,
      ...onChainOverrides,
    },
    on_chain_error: null,
    audit_events: [],
  };
}

describe('Phase 10 — Targeted Frontend Corrections', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    ApiService.setGatewaySessionState(true, 'csrf-phase10');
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

  afterEach(() => {
    cleanup();
    ApiService.setGatewaySessionState(false, null);
  });

  describe('Test A — Verifier History Privacy', () => {
    it('masks local browser-session and Gateway history entries in rows, search, and Inspect modal without exposing raw registration numbers', async () => {
      const legacyLocalEntry: VerificationResult = {
        id: 'local-corr-raw-1',
        correlation_id: 'local-corr-raw-1',
        timestamp: '2026-11-27T12:00:00Z',
        status: 'NOT_FOUND',
        statusCode: 200,
        protectedId: '0x' + '1'.repeat(64),
        maskedPlate: 'KA01AB9999', // Unmasked legacy local fallback
        registration_number: 'KA01AB9999',
        inputNumberMasked: 'KA01AB9999',
        txReference: 'N/A (Pending Settlement)',
        outcome: 'UNREGISTERED_VEHICLE',
        authoritativeSource: 'State Transport Authority (Vehicle Registry Database)',
        isOfficialGovernmentSource: true,
        verificationMessage: 'No record found.',
        traceableReference: 'local-corr-raw-1',
        inputMode: 'manual',
        blockchainStatus: 'NOT_SUBMITTED',
      };

      const invalidInputEntry: VerificationResult = {
        ...legacyLocalEntry,
        id: 'local-corr-invalid-2',
        correlation_id: 'local-corr-invalid-2',
        maskedPlate: 'INVALID123',
        registration_number: 'INVALID123',
        inputNumberMasked: 'INVALID123',
      };

      localStorage.setItem(
        'securevverify_verification_history',
        JSON.stringify([legacyLocalEntry, invalidInputEntry])
      );

      vi.spyOn(ApiService, 'hasGatewaySession').mockReturnValue(true);
      vi.spyOn(ApiService, 'getMyVerificationHistory').mockResolvedValue({
        items: [
          makeProposalLog({
            correlation_id: 'gw-corr-3',
            masked_plate: 'DL 01 •••• HH18',
            hmac_protected_id: '2'.repeat(64),
          }),
        ],
        total: 1,
        limit: 50,
        offset: 0,
      });

      const { container } = render(<VerificationHistoryPage />);

      await waitFor(() => {
        expect(screen.getByText('DL 01 •••• HH18')).toBeTruthy();
      });

      expect(screen.getByText(formatMaskedIdentifier('KA01AB9999'))).toBeTruthy();
      expect(screen.getByText(formatMaskedIdentifier('INVALID123'))).toBeTruthy();

      // Raw strings must not appear anywhere in the rendered page DOM or attributes
      expect(container.innerHTML).not.toContain('KA01AB9999');
      expect(container.innerHTML).not.toContain('INVALID123');

      // Open Inspect modal on the first local entry and confirm raw plate still never appears
      const inspectButtons = screen.getAllByRole('button', { name: /Inspect/i });
      fireEvent.click(inspectButtons[0]);

      await waitFor(() => {
        expect(screen.getByText('Verification Record Details')).toBeTruthy();
      });
      expect(document.body.innerHTML).not.toContain('KA01AB9999');
      expect(document.body.innerHTML).not.toContain('INVALID123');

      // Search filtering by masked plate continues working
      fireEvent.click(screen.getByRole('button', { name: /Close modal/i }));
      const searchInput = screen.getByPlaceholderText(/Search by vehicle plate or commitment hash/i);
      fireEvent.change(searchInput, { target: { value: 'DL 01' } });
      expect(screen.getByText('DL 01 •••• HH18')).toBeTruthy();
      expect(screen.queryByText(formatMaskedIdentifier('KA01AB9999'))).toBeNull();
    });

    it('sanitizes newly persisted history entries without breaking format helper edge cases', () => {
      expect(formatMaskedIdentifier('DL 01 •••• HH18')).toBe('DL 01 •••• HH18');
      expect(formatMaskedIdentifier('DL •••• 38')).toBe('DL •••• 38');
      expect(formatMaskedIdentifier('AB12')).toBe('AB••••');

      const sanitized = sanitizeHistoryVerificationResult({
        maskedPlate: 'MH12CD5678',
        registration_number: 'MH12CD5678',
        inputNumberMasked: 'MH12CD5678',
      });
      expect(sanitized.maskedPlate).toBe('MH 12 •••• 5678');
      expect(sanitized.registration_number).toBe('MH 12 •••• 5678');
    });
  });

  describe('Test B — Approver Execution Authorization UI', () => {
    it('never renders Execute Approved Proposal for RTO_APPROVER at 2/2 READY_FOR_EXECUTION while preserving RTO_ADMIN execution', async () => {
      const meSpy = vi.spyOn(ApiService, 'getGatewayMe').mockResolvedValue(makeAuth('RTO_APPROVER', 1, WALLET_1));
      vi.spyOn(ApiService, 'getGovernanceReadiness').mockResolvedValue(makeReadiness());
      vi.spyOn(ApiService, 'getGovernanceProposals').mockResolvedValue({
        items: [makeProposalLog({ approval_count: 2, blockchain_status: 'READY_FOR_EXECUTION' })],
        total: 1,
        page: 1,
        page_size: 20,
      });
      vi.spyOn(ApiService, 'getGovernanceProposalDetail').mockResolvedValue(makeDetail());
      vi.spyOn(ApiService, 'getGovernanceProof').mockResolvedValue({ exists: false, verification_id: VER_ID });
      vi.spyOn(ApiService, 'getGovernanceAudit').mockResolvedValue({ items: [], total: 0, page: 1, page_size: 25 });

      const { unmount } = render(
        <AppProvider>
          <MemoryRouter initialEntries={['/approver']}>
            <ApproverDashboardPage />
          </MemoryRouter>
        </AppProvider>
      );

      await waitFor(() => {
        expect(screen.getAllByText(/READY_FOR_EXECUTION/i).length).toBeGreaterThan(0);
        expect(screen.getByText(/awaiting a distinct approver or execution/i)).toBeTruthy();
      });
      expect(screen.queryByRole('button', { name: /Execute Approved Proposal/i })).toBeNull();

      unmount();

      meSpy.mockResolvedValue(makeAuth('RTO_ADMIN'));
      render(
        <AppProvider>
          <MemoryRouter initialEntries={['/admin/governance']}>
            <AdminGovernancePage />
          </MemoryRouter>
        </AppProvider>
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Execute Approved Proposal \(2-of-3 Ready\)/i })).toBeTruthy();
      });
    });
  });

  describe('Test C — Responsive Approval History', () => {
    it('renders responsive mobile stacked cards alongside desktop table preserving all history fields', async () => {
      vi.spyOn(ApiService, 'getGatewayMe').mockResolvedValue(makeAuth('RTO_APPROVER', 1, WALLET_1));
      vi.spyOn(ApiService, 'getGovernanceReadiness').mockResolvedValue(makeReadiness());
      vi.spyOn(ApiService, 'getGovernanceProposals').mockResolvedValue({
        items: [makeProposalLog()],
        total: 1,
        page: 1,
        page_size: 20,
      });
      vi.spyOn(ApiService, 'getGovernanceProposalDetail').mockResolvedValue(makeDetail());
      vi.spyOn(ApiService, 'getGovernanceProof').mockResolvedValue({ exists: false, verification_id: VER_ID });
      vi.spyOn(ApiService, 'getGovernanceAudit').mockResolvedValue({
        items: [
          {
            id: 'ev-42',
            verification_id: VER_ID,
            proposal_id: PROP_ID,
            correlation_id: 'corr-phase10-1',
            actor_email: 'approver1@rto.gov.in',
            actor_role: 'RTO_APPROVER',
            approver_slot: 1,
            wallet_address: WALLET_1,
            action: 'PROPOSAL_APPROVED',
            blockchain_status: 'AWAITING_APPROVALS',
            transaction_hash: '0x' + 'ab'.repeat(32),
            block_number: 9,
            details: 'Approved by approver1@rto.gov.in (Slot #1) with verified wallet binding.',
            created_at: '2026-11-27T10:15:00Z',
          },
        ],
        total: 1,
        page: 1,
        page_size: 25,
      });

      const { container } = render(
        <AppProvider>
          <MemoryRouter initialEntries={['/approver']}>
            <ApproverDashboardPage />
          </MemoryRouter>
        </AppProvider>
      );

      const historyTabBtn = await screen.findByRole('button', { name: /Approval History/i });
      fireEvent.click(historyTabBtn);

      await waitFor(() => {
        expect(screen.getByText('Your Slot Approval & Execution History')).toBeTruthy();
      });

      expect(screen.getAllByText('PROPOSAL_APPROVED').length).toBeGreaterThanOrEqual(2);
      expect(screen.getAllByText(/0xaaaaaaaa\.\.\.aaaaaa/i).length).toBeGreaterThanOrEqual(2);
      expect(screen.getAllByText(/0xabababab\.\.\.ababab/i).length).toBeGreaterThanOrEqual(2);
      expect(screen.getAllByText('9').length).toBeGreaterThanOrEqual(2);
      expect(screen.getAllByText(/Approved by approver1@rto\.gov\.in/i).length).toBeGreaterThanOrEqual(2);

      // Mobile stacked wrapper uses md:hidden & min-w-0, desktop table stays hidden md:block
      expect(container.querySelector('.md\\:hidden')).toBeTruthy();
      expect(container.querySelector('.hidden.md\\:block')).toBeTruthy();
      expect(container.querySelector('.md\\:hidden')?.closest('.admin-surface-card')?.className).toContain('overflow-hidden');
    });
  });

  describe('Test D — Admin Audit Subtitle', () => {
    it('displays neutral accurate subtitle without outdated Person 4 integration PENDING wording', async () => {
      vi.spyOn(ApiService, 'getAdminAuditTrail').mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        page_size: 15,
      });

      render(
        <MemoryRouter initialEntries={['/admin/audit']}>
          <AdminAuditViewerPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Cryptographic Audit Trail')).toBeTruthy();
      });

      expect(screen.queryByText(/remains PENDING until Person 4 integration/i)).toBeNull();
      expect(
        screen.getByText(/Privacy-preserving audit evidence generated by (?:Person 3|Privacy & Cryptographic Security) alongside current verification and blockchain settlement status/i)
      ).toBeTruthy();
    });
  });
});
