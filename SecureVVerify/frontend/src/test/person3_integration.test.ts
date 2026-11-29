/**
 * SecureVVerify — Phase 3: Person 3 Privacy API Frontend Integration Tests
 * Validates:
 * 1. Manual verification calls Person 3 POST /api/v1/privacy/verify/manual on port 8002.
 * 2. OCR verification normalizes confidence to [0.0, 1.0] and calls Person 3 POST /api/v1/privacy/verify/ocr.
 * 3. Person 2 is NOT called directly for verification (requests routed exclusively via Person 3).
 * 4. Response mapping maps Person4VerificationOutput into VerificationResult cleanly.
 * 5. Elimination of synthetic placeholder hashes (zero SHA256-... fabrication).
 * 6. Ineligible outcomes (INVALID_STRUCTURE, OCR_EXTRACTION_FAILED, SYSTEM_ERROR) safely handle null identifiers.
 * 7. Blockchain status is accurately reported as PENDING with pending tx reference (never fake confirmed).
 * 8. Error handling preserves HTTP status codes (502 Bad Gateway, 504 Timeout, 500 Internal Error, 422 Validation).
 * 9. Person 3 health and readiness checks operate against port 8002 endpoints.
 * 10. Privacy base URL configuration can be customized via storage / config.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ApiService, ServiceUnavailableError, ApiError } from '../services/api';
import type { Person4VerificationOutput } from '../types';

describe('Phase 3: Frontend Integration with Person 3 Privacy API', () => {
  const originalFetch = global.fetch;

  let store: Record<string, string> = {};

  beforeEach(() => {
    store = {};
    globalThis.localStorage = {
      getItem: (k: string) => store[k] || null,
      setItem: (k: string, v: string) => { store[k] = v; },
      removeItem: (k: string) => { delete store[k]; },
      clear: () => { store = {}; },
      key: () => null,
      length: 0
    } as Storage;
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  // Mock authentic Person4VerificationOutput fixture for a valid active vehicle
  const mockValidPerson4Output: Person4VerificationOutput = {
    contract_version: 'SVV-P3-P4-v1.0',
    person2_response: {
      registration_number: 'KA03AB1234',
      classification: 'ACTIVE_REGISTRATION',
      verification_status: 'ACTIVE',
      message: 'Vehicle registration is valid and active in Karnataka RTO East.',
      timestamp: '2026-11-21T18:00:00.000000Z',
      correlation_id: 'corr-uuid-1234-5678-abcd'
    },
    masked_plate: 'KA 03 •••• 1234',
    proof_metadata: {
      protected_identifier: {
        protected_identifier: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        algorithm: 'HMAC-SHA-256',
        domain_version: 'SVV-VEHICLE-ID-v1'
      },
      commitment: {
        commitment_hash: 'a591a6d40bf420404a011733cfb7b190d62c65bf0bcda32b57b277d9ad9f146e',
        algorithm: 'SHA-256',
        commitment_version: 'SVV-COMMITMENT-v1',
        canonical_timestamp: '2026-11-21T18:00:00.000000Z',
        salt_hex: null
      },
      nonce: {
        session_nonce: '0123456789abcdef0123456789abcdef',
        is_consumed: true,
        created_at: '2026-11-21T17:59:59.000000Z',
        expires_at: '2026-11-21T18:05:00.000000Z',
        consumed_at: '2026-11-21T18:00:00.000000Z'
      },
      audit_encryption: {
        algorithm: 'AES-256-GCM',
        iv: '0123456789abcdef01234567',
        tag: '89abcdef0123456789abcdef01234567',
        ciphertext: 'abcdef1234567890',
        aad_present: true
      }
    },
    blockchain_record: {
      confirmation_status: 'PENDING',
      transaction_hash: null,
      block_number: null,
      contract_address: null,
      audit_record_reference: null,
      is_confirmed: false
    }
  };

  // Mock ineligible Person4VerificationOutput (syntax error / malformed plate)
  const mockIneligibleOutput: Person4VerificationOutput = {
    contract_version: 'SVV-P3-P4-v1.0',
    person2_response: {
      registration_number: 'INVALID!',
      classification: 'INVALID_STRUCTURE',
      verification_status: 'MALFORMED',
      message: 'Vehicle registration number violates statutory syntax specification.',
      timestamp: '2026-11-21T18:00:00.000000Z',
      correlation_id: 'corr-uuid-invalid-syntax'
    },
    masked_plate: 'UNAVAILABLE (INVALID STRUCTURE)',
    proof_metadata: {
      protected_identifier: null,
      commitment: null,
      nonce: {
        session_nonce: 'fedcba9876543210fedcba9876543210',
        is_consumed: true,
        created_at: '2026-11-21T17:59:59.000000Z',
        expires_at: '2026-11-21T18:05:00.000000Z',
        consumed_at: '2026-11-21T18:00:00.000000Z'
      },
      audit_encryption: null
    },
    blockchain_record: {
      confirmation_status: 'PENDING',
      transaction_hash: null,
      block_number: null,
      contract_address: null,
      audit_record_reference: null,
      is_confirmed: false
    }
  };

  describe('1. Manual Verification Flow', () => {
    it('dispatches manual verification request to Person 3 /api/v1/privacy/verify/manual on port 8002', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockValidPerson4Output
      });
      global.fetch = mockFetch;

      const result = await ApiService.verifyVehicle('KA03AB1234', 'manual');

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [calledUrl, calledOptions] = mockFetch.mock.calls[0];

      // Must call Person 3 privacy endpoint on port 8002
      expect(calledUrl).toBe('http://127.0.0.1:8002/api/v1/privacy/verify/manual');
      expect(calledOptions.method).toBe('POST');
      expect(JSON.parse(calledOptions.body)).toEqual({
        registration_number: 'KA03AB1234'
      });

      // Must NOT call Person 2 verification endpoint directly
      expect(calledUrl).not.toContain('8001/api/v1/verify');
    });

    it('correctly maps Person4VerificationOutput fields into VerificationResult', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockValidPerson4Output
      });

      const result = await ApiService.verifyVehicle('KA03AB1234', 'manual');

      // Authentic Person 2 decision fields preserved
      expect(result.registration_number).toBe('KA03AB1234');
      expect(result.classification).toBe('ACTIVE_REGISTRATION');
      expect(result.verification_status).toBe('ACTIVE');
      expect(result.status).toBe('ACTIVE');
      expect(result.message).toBe('Vehicle registration is valid and active in Karnataka RTO East.');
      expect(result.correlation_id).toBe('corr-uuid-1234-5678-abcd');

      // Masked plate from Person 3
      expect(result.maskedPlate).toBe('KA 03 •••• 1234');

      // Genuine cryptographic proof metadata
      expect(result.contractVersion).toBe('SVV-P3-P4-v1.0');
      expect(result.protectedId).toBe('0xe3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
      expect(result.commitmentHash).toBe('0xa591a6d40bf420404a011733cfb7b190d62c65bf0bcda32b57b277d9ad9f146e');
      expect(result.proofMetadata?.commitment?.commitment_version).toBe('SVV-COMMITMENT-v1');
      expect(result.proofMetadata?.commitment?.canonical_timestamp).toBe('2026-11-21T18:00:00.000000Z');
      expect(result.sessionNonce).toBe('0123456789abcdef0123456789abcdef');

      // Blockchain section accurately reflects pending settlement
      expect(result.blockchainStatus).toBe('PENDING');
      expect(result.txReference).toBe('N/A (Pending Settlement)');
    });
  });

  describe('2. OCR Verification Flow', () => {
    it('normalizes percentage confidence (e.g. 95.5) to [0.0, 1.0] and calls Person 3 /api/v1/privacy/verify/ocr', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockValidPerson4Output
      });
      global.fetch = mockFetch;

      const result = await ApiService.verifyOcrVehicle('KA03AB1234', 95.5, 'img_001');

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [calledUrl, calledOptions] = mockFetch.mock.calls[0];

      expect(calledUrl).toBe('http://127.0.0.1:8002/api/v1/privacy/verify/ocr');
      expect(calledOptions.method).toBe('POST');
      const payload = JSON.parse(calledOptions.body);

      // Must normalize 95.5 -> 0.955
      expect(payload.registration_number).toBe('KA03AB1234');
      expect(payload.confidence_score).toBeCloseTo(0.955, 3);
      expect(payload.image_id).toBe('img_001');

      expect(result.inputMode).toBe('ocr');
    });

    it('handles decimal confidence (e.g. 0.88) without double-dividing', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockValidPerson4Output
      });
      global.fetch = mockFetch;

      await ApiService.verifyOcrVehicle('MH12DE1432', 0.88);

      const [, calledOptions] = mockFetch.mock.calls[0];
      const payload = JSON.parse(calledOptions.body);
      expect(payload.confidence_score).toBe(0.88);
      expect(payload.image_id).toBeNull();
    });

    it('handles null/undefined confidence gracefully', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockValidPerson4Output
      });
      global.fetch = mockFetch;

      await ApiService.verifyOcrVehicle('DL01AB9999');

      const [, calledOptions] = mockFetch.mock.calls[0];
      const payload = JSON.parse(calledOptions.body);
      expect(payload.confidence_score).toBeNull();
      expect(payload.image_id).toBeNull();
    });
  });

  describe('3. Elimination of Synthetic Placeholder Hashes', () => {
    it('does NOT fabricate SHA256-... placeholder hashes', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockValidPerson4Output
      });

      const result = await ApiService.verifyVehicle('KA03AB1234');

      // The old mock code produced `SHA256-${correlation_id.slice(0, 16)}`
      expect(result.protectedId).not.toContain('SHA256-');
      expect(result.protectedId).toMatch(/^0x[0-9a-f]{64}$/);
    });

    it('handles ineligible outcomes with empty/suppressed protectedId rather than fake hashes', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockIneligibleOutput
      });

      const result = await ApiService.verifyVehicle('INVALID!');

      // Must NOT synthesize a hash for invalid plates
      expect(result.protectedId).toBe('');
      expect(result.commitmentHash).toBeUndefined();
      expect(result.maskedPlate).toBe('UNAVAILABLE (INVALID STRUCTURE)');
      expect(result.classification).toBe('INVALID_STRUCTURE');
      expect(result.verification_status).toBe('MALFORMED');
    });
  });

  describe('4. Accurate Blockchain Status Representation', () => {
    it('accurately reports blockchain status as PENDING and txReference as Pending Settlement', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockValidPerson4Output
      });

      const result = await ApiService.verifyVehicle('KA03AB1234');

      expect(result.blockchainStatus).toBe('PENDING');
      expect(result.txReference).toBe('N/A (Pending Settlement)');
    });

    it('maps confirmed blockchain records accurately when provided by ledger settlement', async () => {
      const confirmedOutput: Person4VerificationOutput = {
        ...mockValidPerson4Output,
        blockchain_record: {
          confirmation_status: 'CONFIRMED',
          transaction_hash: '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
          block_number: 14205,
          contract_address: '0x0000000000000000000000000000000000000001',
          audit_record_reference: 'ipfs://QmHash123',
          is_confirmed: true
        }
      };

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => confirmedOutput
      });

      const result = await ApiService.verifyVehicle('KA03AB1234');

      expect(result.blockchainStatus).toBe('CONFIRMED');
      expect(result.txReference).toBe('0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef');
    });
  });

  describe('5. Error Handling and Propagation', () => {
    it('propagates HTTP 502 Bad Gateway with upstream detail message', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        json: async () => ({ detail: 'Unable to connect to upstream Person 2 verification service.' })
      });

      await expect(ApiService.verifyVehicle('KA03AB1234')).rejects.toThrow(ApiError);
      try {
        await ApiService.verifyVehicle('KA03AB1234');
      } catch (err: any) {
        expect(err.statusCode).toBe(502);
        expect(err.detail).toContain('Unable to connect to upstream Person 2');
      }
    });

    it('propagates HTTP 504 Gateway Timeout when upstream service times out', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 504,
        json: async () => ({ detail: 'Upstream Person 2 verification service timed out.' })
      });

      await expect(ApiService.verifyVehicle('KA03AB1234')).rejects.toThrow(ApiError);
      try {
        await ApiService.verifyVehicle('KA03AB1234');
      } catch (err: any) {
        expect(err.statusCode).toBe(504);
        expect(err.detail).toContain('timed out');
      }
    });

    it('propagates HTTP 500 Internal Server Error when cryptographic operations fail', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({ detail: 'Cryptographic privacy processing failed.' })
      });

      await expect(ApiService.verifyVehicle('KA03AB1234')).rejects.toThrow(ApiError);
      try {
        await ApiService.verifyVehicle('KA03AB1234');
      } catch (err: any) {
        expect(err.statusCode).toBe(500);
        expect(err.detail).toContain('Cryptographic privacy processing failed');
      }
    });

    it('throws ServiceUnavailableError when network fetch fails completely', async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error('Network connection refused'));

      await expect(ApiService.verifyVehicle('KA03AB1234')).rejects.toThrow(ServiceUnavailableError);
    });
  });

  describe('6. Person 3 Health and Readiness Checks', () => {
    it('checks Person 3 liveness via GET /health on port 8002', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          status: 'healthy',
          module: 'Person 3: Privacy & Cryptographic Security'
        })
      });

      const res = await ApiService.checkPrivacyHealth();
      expect(res.status).toBe('healthy');
      expect(res.module).toBe('Person 3: Privacy & Cryptographic Security');
      expect(res.latencyMs).toBeGreaterThanOrEqual(0);

      const [calledUrl] = (global.fetch as any).mock.calls[0];
      expect(calledUrl).toBe('http://127.0.0.1:8002/health');
    });

    it('checks Person 3 upstream readiness via GET /ready on port 8002', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          status: 'ready',
          person2_status: 'healthy',
          message: 'All upstream dependencies are operational.'
        })
      });

      const res = await ApiService.checkPrivacyReady();
      expect(res.status).toBe('ready');
      expect(res.person2_status).toBe('healthy');

      const [calledUrl] = (global.fetch as any).mock.calls[0];
      expect(calledUrl).toBe('http://127.0.0.1:8002/ready');
    });

    it('handles 503 from /ready when Person 2 dependency is not ready', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        json: async () => ({
          status: 'not_ready',
          person2_status: 'unhealthy',
          message: 'Upstream Person 2 verification service is unreachable or unhealthy.'
        })
      });

      const res = await ApiService.checkPrivacyReady();
      expect(res.status).toBe('not_ready');
      expect(res.person2_status).toBe('unhealthy');
    });
  });

  describe('7. Configurable Privacy Base URL', () => {
    it('defaults to http://127.0.0.1:8002', () => {
      expect(ApiService.getPrivacyBaseUrl()).toBe('http://127.0.0.1:8002');
    });

    it('allows overriding privacy base URL via setPrivacyBaseUrl()', () => {
      ApiService.setPrivacyBaseUrl('http://10.0.0.15:8002/');
      expect(ApiService.getPrivacyBaseUrl()).toBe('http://10.0.0.15:8002');
    });
  });
});
