import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ApiService, ApiError, ServiceUnavailableError } from '../services/api';
import type { Person4VerificationOutput } from '../types';

function mockJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function makePerson4Payload(
  overrides: Partial<{
    registration_number: string;
    masked_plate: string;
    classification: Person4VerificationOutput['person2_response']['classification'];
    verification_status: Person4VerificationOutput['person2_response']['verification_status'];
    message: string;
    correlation_id: string;
  }> = {}
): Person4VerificationOutput {
  const reg = overrides.registration_number ?? 'DL01HH18';
  const masked = overrides.masked_plate ?? 'DL 01 •••• HH18';
  const classification = overrides.classification ?? 'VALID_VEHICLE';
  const verificationStatus = overrides.verification_status ?? 'VALID';
  const message = overrides.message ?? 'The vehicle registration is active and valid.';
  const correlationId = overrides.correlation_id ?? 'corr-test-1001';

  return {
    contract_version: 'person4-v1',
    masked_plate: masked,
    person2_response: {
      registration_number: reg,
      classification,
      verification_status: verificationStatus,
      message,
      timestamp: '2026-11-27T05:00:00.000Z',
      correlation_id: correlationId
    },
    proof_metadata: {
      protected_identifier: {
        protected_identifier: 'a'.repeat(64),
        hmac_algorithm: 'HMAC-SHA256',
        masked_plate: masked
      },
      commitment: {
        commitment_hash: 'b'.repeat(64),
        salt_hex: 'c'.repeat(32),
        algorithm: 'SHA-256'
      },
      nonce: {
        session_nonce: 'd'.repeat(32),
        issued_at: '2026-11-27T05:00:00.000Z',
        expires_at: '2026-11-27T05:05:00.000Z',
        single_use: true
      },
      encrypted_audit_payload: {
        ciphertext_b64: 'ZW5jcnlwdGVk',
        iv_b64: 'aXZ0ZXN0',
        algorithm: 'AES-256-GCM'
      }
    },
    blockchain_record: {
      confirmation_status: 'PENDING',
      transaction_hash: null
    }
  };
}

describe('ApiService Live Gateway, Privacy, ANPR & Admin Integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    ApiService.setGatewaySessionState(false, null);
    ApiService.clearAuth();
    ApiService.clearVerificationHistory();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    ApiService.setGatewaySessionState(false, null);
    ApiService.clearAuth();
    ApiService.clearVerificationHistory();
  });

  describe('Gateway Authentication & Session Lifecycle', () => {
    it('logs in via Gateway, stores CSRF session state, refreshes /auth/me, and clears state on logout', async () => {
      const authPayload = {
        user: {
          id: 'u-admin-1',
          full_name: 'RTO Administrator',
          email: 'admin@rto.gov.in',
          role: 'RTO_ADMIN' as const,
          status: 'ACTIVE' as const,
          created_at: '2026-11-26T10:00:00Z'
        },
        session: {
          jti: 'sess-1',
          issued_at: '2026-11-27T05:00:00Z',
          expires_at: '2026-11-27T06:00:00Z',
          absolute_expires_at: '2026-11-27T13:00:00Z'
        },
        csrf_token: 'csrf-tok-abc'
      };

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(mockJsonResponse(authPayload, 200))
        .mockResolvedValueOnce(mockJsonResponse({ ...authPayload, csrf_token: 'csrf-tok-refreshed' }, 200))
        .mockResolvedValueOnce(mockJsonResponse({ logged_out: true }, 200));
      vi.stubGlobal('fetch', fetchMock);

      const loginRes = await ApiService.loginGateway('admin@rto.gov.in', 'test-pass', 'RTO_ADMIN');
      expect(loginRes.user.role).toBe('RTO_ADMIN');
      expect(ApiService.hasGatewaySession()).toBe(true);
      expect(ApiService.getGatewayCsrfToken()).toBe('csrf-tok-abc');

      const [loginUrl, loginOpts] = fetchMock.mock.calls[0];
      expect(loginUrl).toBe('/api/v1/gateway/auth/login');
      expect(loginOpts.method).toBe('POST');
      expect(loginOpts.credentials).toBe('include');
      expect(JSON.parse(loginOpts.body)).toEqual({
        email: 'admin@rto.gov.in',
        password: 'test-pass',
        portal_role: 'RTO_ADMIN'
      });

      const meRes = await ApiService.getGatewayMe();
      expect(meRes.csrf_token).toBe('csrf-tok-refreshed');
      expect(ApiService.getGatewayCsrfToken()).toBe('csrf-tok-refreshed');

      await ApiService.logoutGateway();
      expect(ApiService.hasGatewaySession()).toBe(false);
      expect(ApiService.getGatewayCsrfToken()).toBeNull();
      const [logoutUrl, logoutOpts] = fetchMock.mock.calls[2];
      expect(logoutUrl).toBe('/api/v1/gateway/auth/logout');
      expect(logoutOpts.headers['X-CSRF-Token']).toBe('csrf-tok-refreshed');
    });

    it('surfaces FastAPI Pydantic validation details from registerVerifier and invalidates session on 401 getGatewayMe', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          mockJsonResponse({ detail: [{ msg: 'Password must contain at least 8 characters' }] }, 422)
        )
        .mockResolvedValueOnce(mockJsonResponse({ detail: 'Session expired' }, 401));
      vi.stubGlobal('fetch', fetchMock);

      await expect(
        ApiService.registerVerifier({
          full_name: 'Test Verifier',
          email: 'v@example.com',
          password: 'short',
          confirm_password: 'short'
        })
      ).rejects.toThrow(/Password must contain at least 8 characters/);

      ApiService.setGatewaySessionState(true, 'stale-csrf');
      await expect(ApiService.getGatewayMe()).rejects.toMatchObject({
        statusCode: 401
      });
      expect(ApiService.hasGatewaySession()).toBe(false);
    });
  });

  describe('Manual & OCR Vehicle Verification Routing and Response Mapping', () => {
    it('routes manual verification through Gateway when authenticated, sending CSRF and idempotency headers', async () => {
      ApiService.setGatewaySessionState(true, 'csrf-verify-1');
      const payload = makePerson4Payload({
        registration_number: 'DL01HH18',
        masked_plate: 'DL 01 •••• HH18',
        classification: 'VALID_VEHICLE',
        verification_status: 'VALID'
      });
      const fetchMock = vi.fn().mockResolvedValueOnce(mockJsonResponse(payload, 200));
      vi.stubGlobal('fetch', fetchMock);

      const res = await ApiService.verifyVehicle('DL01HH18', 'manual');

      const [url, opts] = fetchMock.mock.calls[0];
      expect(url).toBe('/api/v1/gateway/verify/manual');
      expect(opts.method).toBe('POST');
      expect(opts.credentials).toBe('include');
      expect(opts.headers['X-CSRF-Token']).toBe('csrf-verify-1');
      expect(opts.headers['X-Idempotency-Key']).toBeTruthy();
      expect(JSON.parse(opts.body)).toEqual({ registration_number: 'DL01HH18' });

      expect(res.classification).toBe('VALID_VEHICLE');
      expect(res.status).toBe('VALID');
      expect(res.maskedPlate).toBe('DL 01 •••• HH18');
      expect(res.protectedId).toBe(`0x${'a'.repeat(64)}`);
      expect(res.commitmentHash).toBe(`0x${'b'.repeat(64)}`);
      expect(res.blockchainStatus).toBe('PENDING');
      expect(res.txReference).toBe('N/A (Pending Settlement)');
      expect(ApiService.getVerificationHistory()).toHaveLength(1);
    });

    it('preserves Person 2 classification taxonomy (REVOKED, INVALID_STRUCTURE, UNREGISTERED) via Person 3 fallback when no Gateway session exists', async () => {
      const revokedPayload = makePerson4Payload({
        registration_number: 'DL01D8035',
        masked_plate: 'DL 01 •••• 8035',
        classification: 'REVOKED_REGISTRATION',
        verification_status: 'INVALID',
        message: 'Vehicle registration has been revoked.'
      });
      const unregPayload = makePerson4Payload({
        registration_number: 'KA99ZZ9999',
        masked_plate: 'KA 99 •••• 9999',
        classification: 'UNREGISTERED_VEHICLE',
        verification_status: 'NOT_FOUND',
        message: 'No record found for this registration number.'
      });

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(mockJsonResponse(revokedPayload, 200))
        .mockResolvedValueOnce(mockJsonResponse(unregPayload, 200));
      vi.stubGlobal('fetch', fetchMock);

      const revokedRes = await ApiService.verifyVehicle('DL01D8035', 'manual');
      expect(fetchMock.mock.calls[0][0]).toBe('http://127.0.0.1:8002/api/v1/privacy/verify/manual');
      expect(revokedRes.classification).toBe('REVOKED_REGISTRATION');
      expect(revokedRes.status).toBe('INVALID');

      const unregRes = await ApiService.verifyVehicle('KA99ZZ9999', 'manual');
      expect(unregRes.classification).toBe('UNREGISTERED_VEHICLE');
      expect(unregRes.status).toBe('NOT_FOUND');
      expect(unregRes.verificationMessage).toContain('No record found');
    });

    it('normalizes OCR confidence to 0.0-1.0 in verifyOcrVehicle and surfaces ApiError on server errors', async () => {
      ApiService.setGatewaySessionState(true, 'csrf-ocr-1');
      const ocrPayload = makePerson4Payload({
        registration_number: 'KA44L6865',
        masked_plate: 'KA 44 •••• 6865',
        classification: 'UNREGISTERED_VEHICLE',
        verification_status: 'NOT_FOUND'
      });

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(mockJsonResponse(ocrPayload, 200))
        .mockResolvedValueOnce(mockJsonResponse({ detail: 'Invalid registration structure' }, 422));
      vi.stubGlobal('fetch', fetchMock);

      const okRes = await ApiService.verifyOcrVehicle('KA44L6865', 87.5, 'img-42');
      const [ocrUrl, ocrOpts] = fetchMock.mock.calls[0];
      expect(ocrUrl).toBe('/api/v1/gateway/verify/ocr');
      expect(ocrOpts.headers['X-Idempotency-Key']).toBeTruthy();
      expect(JSON.parse(ocrOpts.body)).toEqual({
        registration_number: 'KA44L6865',
        confidence_score: 0.875,
        image_id: 'img-42'
      });
      expect(okRes.inputMode).toBe('ocr');

      await expect(ApiService.verifyOcrVehicle('BAD', 50)).rejects.toThrow(ApiError);
    });

    it('extracts plate and bounding box via Person 1 /anpr/recognize multipart upload and rejects 413/503 cleanly', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          mockJsonResponse(
            {
              status: 'success',
              message: '1 plate recognized',
              processing_time: 1.24,
              plates: [
                {
                  plate_text: 'ka-44 l 6865',
                  raw_ocr: 'KA44L6865',
                  detection_confidence: 0.91,
                  ocr_confidence: 0.94,
                  bounding_box: [10, 20, 210, 80]
                }
              ]
            },
            200
          )
        )
        .mockResolvedValueOnce(mockJsonResponse({ detail: 'Too large' }, 413));
      vi.stubGlobal('fetch', fetchMock);

      const blob = new Blob(['fake-image'], { type: 'image/jpeg' });
      const ocr = await ApiService.extractPlateFromImage(blob);

      const [anprUrl, anprOpts] = fetchMock.mock.calls[0];
      expect(anprUrl).toBe('http://127.0.0.1:8000/anpr/recognize');
      expect(anprOpts.method).toBe('POST');
      expect(anprOpts.body).toBeInstanceOf(FormData);
      expect((anprOpts.body as FormData).get('file')).toBeTruthy();
      expect(ocr.normalizedPlate).toBe('KA44L6865');
      expect(ocr.confidence).toBe(94);
      expect(ocr.isBlurryOrLowQuality).toBe(false);
      expect(ocr.boundingBox).toEqual({ x: 10, y: 20, width: 200, height: 60 });

      await expect(ApiService.extractPlateFromImage(blob)).rejects.toMatchObject({
        statusCode: 413
      });
    });
  });

  describe('Gateway History, Admin Registry, Analytics & Audit Endpoints', () => {
    it('queries personal history and records non-fatal OCR failures when authenticated', async () => {
      ApiService.setGatewaySessionState(true, 'csrf-hist-1');
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(mockJsonResponse({ ok: true }, 200))
        .mockResolvedValueOnce(mockJsonResponse({ items: [], total: 0 }, 200));
      vi.stubGlobal('fetch', fetchMock);

      await ApiService.recordOcrFailure({
        stage: 'NO_PLATE_DETECTED',
        http_status: 200,
        message: 'No plate found'
      });
      expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/gateway/verify/ocr-failure');

      const history = await ApiService.getMyVerificationHistory(10, 25);
      expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/gateway/verifications/my-history?skip=10&limit=25');
      expect(history).toEqual({ items: [], total: 0 });
    });

    it('loads admin overview, registry stats, and filtered vehicle lists with proper query params', async () => {
      const overviewResp = {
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
          pending_verifications: { count: null, status: 'UNAVAILABLE' as const, reason: 'None' }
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
          manual_attempts: 12
        }
      };

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(mockJsonResponse(overviewResp, 200))
        .mockResolvedValueOnce(
          mockJsonResponse(
            {
              items: [],
              total: 182,
              count: 50,
              page: 2,
              page_size: 50,
              total_pages: 4,
              has_next: true,
              has_prev: true,
              is_capped_at_50: false,
              is_partial: false
            },
            200
          )
        );
      vi.stubGlobal('fetch', fetchMock);

      const ov = await ApiService.getAdminOverview();
      expect(ov.registry_stats.total_registered).toBe(3702);
      expect(ov.verification_stats.ocr_extraction_failed).toBe(1);

      const listRes = await ApiService.gatewayListVehicles('DL01', 'REVOKED', 2, 50);
      expect(fetchMock.mock.calls[1][0]).toBe(
        '/api/v1/gateway/admin/vehicles?page=2&page_size=50&search=DL01&status=REVOKED'
      );
      expect(listRes.total).toBe(182);
    });

    it('fetches analytics, CSV report Blob, and audit trail metadata', async () => {
      const csvText = 'metric,count\ntotal_attempts,22\n';
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          mockJsonResponse(
            {
              granularity: 'daily',
              trend_series: [],
              ocr_vs_manual: { ocr: 10, manual: 12 },
              outcome_percentages: { VALID_VEHICLE: 45.45 },
              totals: {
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
                manual_attempts: 12
              }
            },
            200
          )
        )
        .mockResolvedValueOnce(
          new Response(csvText, { status: 200, headers: { 'Content-Type': 'text/csv' } })
        )
        .mockResolvedValueOnce(
          mockJsonResponse(
            {
              items: [
                {
                  id: 'aud-1',
                  verification_reference: 'corr-1',
                  masked_plate: 'DL 01 •••• HH18',
                  verification_type: 'OCR',
                  classification: 'VALID_VEHICLE',
                  hmac_protected_id: 'a'.repeat(64),
                  sha256_commitment: 'b'.repeat(64),
                  session_nonce: 'c'.repeat(32),
                  nonce_consumed: true,
                  encrypted_audit_status: 'AES-256-GCM_PROTECTED',
                  verified_at: '2026-11-27T05:00:00Z',
                  blockchain_status: 'PENDING',
                  blockchain_confirmed: false
                }
              ],
              total: 1,
              page: 1,
              page_size: 15
            },
            200
          )
        );
      vi.stubGlobal('fetch', fetchMock);

      const analytics = await ApiService.getAdminAnalytics({ granularity: 'daily' });
      expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/gateway/admin/analytics?granularity=daily');
      expect(analytics.totals.total_attempts).toBe(22);

      const csvBlob = await ApiService.downloadAdminReportCsv({ report_type: 'verification_summary' });
      expect(fetchMock.mock.calls[1][0]).toBe(
        '/api/v1/gateway/admin/reports/export?report_type=verification_summary&format=csv'
      );
      expect(csvBlob).toBeInstanceOf(Blob);

      const audit = await ApiService.getAdminAuditTrail({ classification: 'VALID_VEHICLE', page: 1 });
      expect(fetchMock.mock.calls[2][0]).toBe(
        '/api/v1/gateway/admin/audit-trail?classification=VALID_VEHICLE&page=1'
      );
      expect(audit.items[0].nonce_consumed).toBe(true);
      expect(audit.items[0].blockchain_confirmed).toBe(false);
    });
  });

  describe('Live Error Propagation & Service Health Checks', () => {
    it('throws ServiceUnavailableError on network failure without silent demo fallback and handles readiness checks', async () => {
      const fetchMock = vi
        .fn()
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockResolvedValueOnce(mockJsonResponse({ status: 'not_ready' }, 503))
        .mockRejectedValueOnce(new TypeError('Connection refused'));
      vi.stubGlobal('fetch', fetchMock);

      await expect(ApiService.verifyVehicle('DL01HH18', 'manual')).rejects.toThrow(
        ServiceUnavailableError
      );

      const notReady = await ApiService.checkAnprReady();
      expect(notReady).toEqual({ status: 'not_ready' });

      await expect(ApiService.checkHealth()).rejects.toThrow(ServiceUnavailableError);
    });
  });
});
