/**
 * Central API Service Layer for SecureVVerify
 * ZERO HARDCODED DATA — Connects exclusively to authentic FastAPI endpoints.
 * Never silently substitutes mock data.
 */

import type {
  VerificationResult,
  VerificationReport,
  Person4VerificationOutput,
  OcrResult,
  AnprResponse,
  RegistrationRecord,
  PendingApproval,
  AuditEvent,
  SystemStatus,
  OfficerAccount,
  AuthUser,
  ApiConfig,
  Person2VehicleCreate,
  Person2VehicleUpdate,
  Person2VehicleResponse,
  Person2VehicleDetail,
  Person2HistoryResponse,
  GatewayAuthResponse,
  GatewayUserProfile,
  GatewayVerificationLog,
  GatewayAdminOverview,
  GatewayAnalyticsResponse,
  GatewayAuditTrailItem,
  GatewayGovernanceReadiness,
  GatewayGovernanceProposalListResponse,
  GatewayGovernanceProposalDetailResponse,
  GatewayGovernanceApproveResponse,
  GatewayGovernanceExecuteResponse,
  GatewayGovernanceProofResponse,
  GatewayGovernanceAuditItem
} from '../types';
import { APP_CONFIG } from '../config/appConfig';
import { formatMaskedIdentifier, sanitizeHistoryVerificationResult } from '../utils/formatters';

export class ServiceUnavailableError extends Error {
  endpoint: string;
  constructor(message: string, endpoint: string = '') {
    super(message);
    this.name = 'ServiceUnavailableError';
    this.endpoint = endpoint;
  }
}

export class ApiError extends Error {
  statusCode: number;
  detail: string;
  constructor(statusCode: number, detail: string) {
    super(`API Error ${statusCode}: ${detail}`);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.detail = detail;
  }
}

const STORAGE_KEY_TOKEN = 'securevverify_auth_token';
const STORAGE_KEY_USER = 'securevverify_auth_user';
const STORAGE_KEY_BASE_URL = 'securevverify_api_base_url';
const STORAGE_KEY_ANPR_BASE_URL = 'securevverify_anpr_base_url';
const STORAGE_KEY_PRIVACY_BASE_URL = 'securevverify_privacy_base_url';

let _gatewayCsrfToken: string | null = null;
let _gatewaySessionActive = false;

function _generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function _readCookieValue(name: string): string | null {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

export const ApiService = {
  getGatewayBaseUrl(): string {
    return (APP_CONFIG.api as any).gatewayBaseUrl || '/api/v1/gateway';
  },

  setGatewaySessionState(active: boolean, csrfToken: string | null = null): void {
    _gatewaySessionActive = active;
    _gatewayCsrfToken = csrfToken;
  },

  hasGatewaySession(): boolean {
    return _gatewaySessionActive;
  },

  getGatewayCsrfToken(): string | null {
    return _gatewayCsrfToken || _readCookieValue('svv_csrf_token');
  },
  getBaseUrl(): string {
    return localStorage.getItem(STORAGE_KEY_BASE_URL) || APP_CONFIG.api.baseUrl;
  },

  setBaseUrl(url: string): void {
    localStorage.setItem(STORAGE_KEY_BASE_URL, url.replace(/\/+$/, ''));
  },

  getAnprBaseUrl(): string {
    return localStorage.getItem(STORAGE_KEY_ANPR_BASE_URL) || (APP_CONFIG.api as any).anprBaseUrl || 'http://127.0.0.1:8000';
  },

  setAnprBaseUrl(url: string): void {
    localStorage.setItem(STORAGE_KEY_ANPR_BASE_URL, url.replace(/\/+$/, ''));
  },

  getPrivacyBaseUrl(): string {
    return localStorage.getItem(STORAGE_KEY_PRIVACY_BASE_URL) || (APP_CONFIG.api as any).privacyBaseUrl || 'http://127.0.0.1:8002';
  },

  setPrivacyBaseUrl(url: string): void {
    localStorage.setItem(STORAGE_KEY_PRIVACY_BASE_URL, url.replace(/\/+$/, ''));
  },

  getConfig(): ApiConfig {
    return {
      baseUrl: this.getBaseUrl(),
      requestTimeoutMs: APP_CONFIG.api.requestTimeoutMs
    };
  },

  getSavedAuth(): AuthUser | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_USER);
      if (!raw) return null;
      const user = JSON.parse(raw) as AuthUser;
      if (user.expiresAt && Date.now() > user.expiresAt) {
        this.clearAuth();
        return null;
      }
      return user;
    } catch {
      return null;
    }
  },

  saveAuth(user: AuthUser): void {
    localStorage.setItem(STORAGE_KEY_TOKEN, user.accessToken);
    localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(user));
  },

  clearAuth(): void {
    localStorage.removeItem(STORAGE_KEY_TOKEN);
    localStorage.removeItem(STORAGE_KEY_USER);
  },

  getAccessToken(): string | null {
    const user = this.getSavedAuth();
    return user ? user.accessToken : localStorage.getItem(STORAGE_KEY_TOKEN);
  },

  async _fetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
    const baseUrl = this.getBaseUrl();
    const url = `${baseUrl}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;
    const token = this.getAccessToken();

    const headers: Record<string, string> = {
      ...(options.headers as Record<string, string> || {})
    };

    if (token && !headers['Authorization']) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), APP_CONFIG.api.requestTimeoutMs);

    try {
      const response = await fetch(url, {
        ...options,
        headers,
        signal: options.signal || controller.signal
      });
      clearTimeout(timeout);
      return response;
    } catch (err: unknown) {
      clearTimeout(timeout);
      const isAbort = (err as Error)?.name === 'AbortError';
      const msg = isAbort
        ? `Request to ${endpoint} timed out after ${APP_CONFIG.api.requestTimeoutMs / 1000}s.`
        : `Backend service is unreachable at ${baseUrl}. Ensure backend server is running.`;
      throw new ServiceUnavailableError(msg, endpoint);
    }
  },

  async _fetchGateway(endpoint: string, options: RequestInit = {}): Promise<Response> {
    const baseUrl = this.getGatewayBaseUrl();
    const url = `${baseUrl}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;
    const headers: Record<string, string> = {
      ...(options.headers as Record<string, string> || {})
    };
    const method = (options.method || 'GET').toUpperCase();
    if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
      const csrf = this.getGatewayCsrfToken();
      if (csrf && !headers['X-CSRF-Token']) {
        headers['X-CSRF-Token'] = csrf;
      }
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), APP_CONFIG.api.requestTimeoutMs);
    try {
      const response = await fetch(url, {
        ...options,
        headers,
        credentials: 'include',
        signal: options.signal || controller.signal
      });
      clearTimeout(timeout);
      return response;
    } catch (err: unknown) {
      clearTimeout(timeout);
      const isAbort = (err as Error)?.name === 'AbortError';
      const msg = isAbort
        ? `Gateway request to ${endpoint} timed out after ${APP_CONFIG.api.requestTimeoutMs / 1000}s.`
        : `Auth & Audit Gateway is unreachable at ${baseUrl}. Ensure Gateway server is running on port 8003.`;
      throw new ServiceUnavailableError(msg, endpoint);
    }
  },

  async _fetchPrivacy(endpoint: string, options: RequestInit = {}): Promise<Response> {
    const baseUrl = this.getPrivacyBaseUrl();
    const url = `${baseUrl}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;
    const token = this.getAccessToken();

    const headers: Record<string, string> = {
      ...(options.headers as Record<string, string> || {})
    };

    if (token && !headers['Authorization']) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), APP_CONFIG.api.requestTimeoutMs);

    try {
      const response = await fetch(url, {
        ...options,
        headers,
        signal: options.signal || controller.signal
      });
      clearTimeout(timeout);
      return response;
    } catch (err: unknown) {
      clearTimeout(timeout);
      const isAbort = (err as Error)?.name === 'AbortError';
      const msg = isAbort
        ? `Request to Privacy Service ${endpoint} timed out after ${APP_CONFIG.api.requestTimeoutMs / 1000}s.`
        : `Privacy service is unreachable at ${baseUrl}. Ensure Privacy & Cryptographic Security API server is running on port 8002.`;
      throw new ServiceUnavailableError(msg, endpoint);
    }
  },

  // -------------------------------------------------------------
  // Health & Connectivity
  // -------------------------------------------------------------
  async checkHealth(): Promise<{ status: string; module: string; latencyMs: number }> {
    const start = performance.now();
    const baseUrl = this.getBaseUrl().replace(/\/api\/v1\/?$/, '');
    const url = `${baseUrl}/health`;
    try {
      let res = await fetch(url, { method: 'GET' });
      if (res.status === 404) {
        // Fallback to base root endpoint if /health is not routed
        res = await fetch(`${baseUrl}/`, { method: 'GET' });
      }
      const elapsed = Math.round(performance.now() - start);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const status = data.status || (data.message && data.message.includes('running') ? 'healthy' : 'healthy');
      return { ...data, status, module: data.module || 'Vehicle Verification', latencyMs: elapsed };
    } catch (err: unknown) {
      throw new ServiceUnavailableError(`Health check failed: ${(err as Error).message}`, '/health');
    }
  },

  async checkPrivacyHealth(): Promise<{ status: string; module?: string; latencyMs: number }> {
    const start = performance.now();
    const baseUrl = this.getPrivacyBaseUrl();
    const url = `${baseUrl}/health`;
    try {
      const res = await fetch(url, { method: 'GET' });
      const elapsed = Math.round(performance.now() - start);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return { ...data, latencyMs: elapsed };
    } catch (err: unknown) {
      throw new ServiceUnavailableError(`Privacy Health check failed: ${(err as Error).message}`, '/health');
    }
  },

  async checkPrivacyReady(): Promise<{ status: string; person2_status?: string; message?: string }> {
    const baseUrl = this.getPrivacyBaseUrl();
    const url = `${baseUrl}/ready`;
    try {
      const res = await fetch(url, { method: 'GET' });
      if (!res.ok) {
        if (res.status === 503) {
          const errData = await res.json().catch(() => ({ status: 'not_ready' }));
          return errData;
        }
        throw new Error(`HTTP ${res.status}`);
      }
      return await res.json();
    } catch (err: unknown) {
      throw new ServiceUnavailableError(`Privacy Readiness check failed: ${(err as Error).message}`, '/ready');
    }
  },

  async checkAnprHealth(): Promise<{ status: string; latencyMs: number }> {
    const start = performance.now();
    const baseUrl = this.getAnprBaseUrl();
    const url = `${baseUrl}/health`;
    try {
      const res = await fetch(url, { method: 'GET' });
      const elapsed = Math.round(performance.now() - start);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return { ...data, latencyMs: elapsed };
    } catch (err: unknown) {
      throw new ServiceUnavailableError(`ANPR Health check failed: ${(err as Error).message}`, '/health');
    }
  },

  async checkAnprReady(): Promise<{ status: string }> {
    const baseUrl = this.getAnprBaseUrl();
    const url = `${baseUrl}/ready`;
    try {
      const res = await fetch(url, { method: 'GET' });
      if (!res.ok) {
        if (res.status === 503) {
          return { status: 'not_ready' };
        }
        throw new Error(`HTTP ${res.status}`);
      }
      return await res.json();
    } catch (err: unknown) {
      throw new ServiceUnavailableError(`ANPR Readiness check failed: ${(err as Error).message}`, '/ready');
    }
  },

  // -------------------------------------------------------------
  // Authentication & Officer Profile
  // -------------------------------------------------------------
  async login(username: string, password: string): Promise<AuthUser> {
    const res = await this._fetch('/auth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Invalid credentials' }));
      throw new ApiError(res.status, err.detail || 'Authentication failed');
    }

    const data = await res.json();
    const expiresAt = Date.now() + (data.expires_in || 3600) * 1000;
    const authUser: AuthUser = {
      username: data.username,
      role: data.role,
      accessToken: data.access_token,
      tokenType: data.token_type || 'bearer',
      expiresAt
    };
    this.saveAuth(authUser);
    return authUser;
  },

  async getMe(): Promise<{ username: string; role: string; authenticated: boolean }> {
    const res = await this._fetch('/auth/me');
    if (!res.ok) {
      throw new ApiError(res.status, 'Session invalid or expired');
    }
    return res.json();
  },

  async getNonce(requestReference: string): Promise<string> {
    const res = await this._fetch('/auth/nonce', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ request_reference: requestReference })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to issue nonce' }));
      throw new ApiError(res.status, err.detail || 'Nonce request failed');
    }
    const data = await res.json();
    return data.nonce;
  },

  // -------------------------------------------------------------
  // Person 1 ANPR / OCR API Integration
  // -------------------------------------------------------------
  async recognizePlate(imageFile: File | Blob, signal?: AbortSignal): Promise<AnprResponse> {
    const anprBaseUrl = this.getAnprBaseUrl();
    const url = `${anprBaseUrl}/anpr/recognize`;

    const formData = new FormData();
    const filename = (imageFile instanceof File) ? imageFile.name : 'plate_image.jpg';
    // Exact multipart field name 'file'
    formData.append('file', imageFile, filename);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), APP_CONFIG.api.requestTimeoutMs);

    if (signal) {
      if (signal.aborted) {
        controller.abort();
      } else {
        signal.addEventListener('abort', () => controller.abort());
      }
    }

    try {
      // Send without manual Content-Type header so browser generates boundary correctly
      const res = await fetch(url, {
        method: 'POST',
        body: formData,
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!res.ok) {
        if (res.status === 413) {
          throw new ApiError(413, 'Image file exceeds maximum allowable upload size (10MB limit).');
        }
        if (res.status === 503) {
          throw new ApiError(503, 'ANPR Pipeline is not ready yet. Please wait for model initialization.');
        }
        const err = await res.json().catch(() => ({ detail: `ANPR recognition failed with status ${res.status}` }));
        throw new ApiError(res.status, err.detail || `ANPR recognition failed (HTTP ${res.status})`);
      }

      const data: AnprResponse = await res.json();
      return data;
    } catch (err: unknown) {
      clearTimeout(timeout);
      if (err instanceof ApiError) throw err;
      const isAbort = (err as Error)?.name === 'AbortError';
      const msg = isAbort
        ? 'ANPR recognition request timed out or was cancelled.'
        : `ANPR backend is unreachable at ${anprBaseUrl}. Ensure OCR Service API server is running on port 8000.`;
      throw new ServiceUnavailableError(msg, '/anpr/recognize');
    }
  },

  async extractPlateFromImage(imageFile: File | Blob, signal?: AbortSignal): Promise<OcrResult> {
    const anprRes = await this.recognizePlate(imageFile, signal);
    const topPlate = anprRes.plates && anprRes.plates.length > 0 ? anprRes.plates[0] : null;

    let boundingBox: { x: number; y: number; width: number; height: number } | undefined;
    if (topPlate && topPlate.bounding_box && topPlate.bounding_box.length >= 4) {
      const [x1, y1, x2, y2] = topPlate.bounding_box;
      boundingBox = {
        x: x1,
        y: y1,
        width: Math.max(0, x2 - x1),
        height: Math.max(0, y2 - y1)
      };
    }

    const extractedText = topPlate ? topPlate.plate_text : '';
    const normalizedPlate = extractedText.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const confidence = topPlate
      ? (topPlate.ocr_confidence > 1 ? topPlate.ocr_confidence : Math.round(topPlate.ocr_confidence * 1000) / 10)
      : 0;

    return {
      extractedText,
      normalizedPlate,
      confidence,
      isBlurryOrLowQuality: confidence < 50,
      boundingBox,
      anprResponse: anprRes,
      plates: anprRes.plates
    };
  },

  async extractNumberFromImage(imageFile: File | Blob, _options?: unknown, signal?: AbortSignal): Promise<OcrResult> {
    return this.extractPlateFromImage(imageFile, signal);
  },

  // -------------------------------------------------------------
  // Verification Service (Person 3 Privacy API Integration)
  // Calls Person 3 on port 8002, which internally coordinates Person 2 & cryptographic proofs
  // -------------------------------------------------------------
  mapPerson4OutputToResult(data: Person4VerificationOutput, inputMode: 'ocr' | 'manual'): VerificationResult {
    const p2 = data.person2_response;
    const proofs = data.proof_metadata;
    const chain = data.blockchain_record;

    // Extract authentic protected identifier; zero synthetic placeholder generation
    let protectedId = '';
    if (proofs?.protected_identifier?.protected_identifier) {
      const rawId = proofs.protected_identifier.protected_identifier;
      protectedId = rawId.startsWith('0x') ? rawId : `0x${rawId}`;
    }

    const commitmentHash = proofs?.commitment?.commitment_hash
      ? (proofs.commitment.commitment_hash.startsWith('0x') ? proofs.commitment.commitment_hash : `0x${proofs.commitment.commitment_hash}`)
      : undefined;

    const sessionNonce = proofs?.nonce?.session_nonce || undefined;

    // Accurate blockchain status: default PENDING; transaction hash 'N/A (Pending Settlement)' if unconfirmed
    const blockchainStatus = chain?.confirmation_status || 'PENDING';
    const txReference = chain?.transaction_hash || 'N/A (Pending Settlement)';
    const safeMaskedPlate = data.masked_plate || formatMaskedIdentifier(p2.registration_number);

    const result: VerificationResult = {
      id: p2.correlation_id,
      timestamp: p2.timestamp,
      status: p2.verification_status,
      statusCode: 200,
      protectedId,
      maskedPlate: safeMaskedPlate,
      txReference,
      outcome: p2.classification,
      authoritativeSource: 'State Transport Authority (Vehicle Registry Database)',
      isOfficialGovernmentSource: true,
      verificationMessage: p2.message,
      traceableReference: p2.correlation_id,
      inputMode,
      databaseStatus: p2.verification_status,
      blockchainStatus,

      // Person 3 Cryptographic Output integration
      contractVersion: data.contract_version,
      proofMetadata: proofs,
      blockchainRecord: chain,
      commitmentHash,
      sessionNonce,

      // Person 2 VerificationReport contract fields
      registration_number: p2.registration_number,
      classification: p2.classification,
      verification_status: p2.verification_status,
      message: p2.message,
      correlation_id: p2.correlation_id,

      // Backwards compatibility aliases
      category: p2.verification_status as any,
      title: p2.classification,
      summary: p2.message,
      inputNumberMasked: safeMaskedPlate,
      protectedHash: commitmentHash,
      nonce: sessionNonce,
    };

    return result;
  },

  async verifyVehicle(plateNumber: string, inputMode: 'ocr' | 'manual' = 'manual'): Promise<VerificationResult> {
    const useGateway = this.hasGatewaySession();
    const res = useGateway
      ? await this._fetchGateway('/verify/manual', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Idempotency-Key': _generateIdempotencyKey()
          },
          body: JSON.stringify({ registration_number: plateNumber })
        })
      : await this._fetchPrivacy('/api/v1/privacy/verify/manual', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ registration_number: plateNumber })
        });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `Privacy verification failed with HTTP ${res.status}` }));
      let detailMsg = err.detail || 'Vehicle verification failed';
      if (Array.isArray(detailMsg)) {
        detailMsg = detailMsg.map((e: any) => e.msg || JSON.stringify(e)).join(', ');
      } else if (typeof detailMsg === 'object') {
        detailMsg = JSON.stringify(detailMsg);
      }
      throw new ApiError(res.status, detailMsg);
    }

    const data: Person4VerificationOutput = await res.json();
    const result = this.mapPerson4OutputToResult(data, inputMode);

    // Save query locally to verification history table in browser session
    this.saveVerificationToHistory(result);
    return result;
  },

  async verifyOcrVehicle(
    registrationNumber: string,
    confidenceScore?: number,
    imageId?: string
  ): Promise<VerificationResult> {
    // Normalize confidence score to 0.0 - 1.0 range expected by Person 3 OCRVerificationRequest
    let normalizedConfidence: number | null = null;
    if (confidenceScore !== undefined && confidenceScore !== null) {
      normalizedConfidence = confidenceScore > 1.0 ? confidenceScore / 100 : confidenceScore;
      normalizedConfidence = Math.max(0.0, Math.min(1.0, normalizedConfidence));
    }

    const useGateway = this.hasGatewaySession();
    const bodyPayload = {
      registration_number: registrationNumber,
      confidence_score: normalizedConfidence,
      image_id: imageId ?? null
    };
    const res = useGateway
      ? await this._fetchGateway('/verify/ocr', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Idempotency-Key': _generateIdempotencyKey()
          },
          body: JSON.stringify(bodyPayload)
        })
      : await this._fetchPrivacy('/api/v1/privacy/verify/ocr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bodyPayload)
        });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `OCR privacy verification failed with HTTP ${res.status}` }));
      let detailMsg = err.detail || 'OCR verification failed';
      if (Array.isArray(detailMsg)) {
        detailMsg = detailMsg.map((e: any) => e.msg || JSON.stringify(e)).join(', ');
      } else if (typeof detailMsg === 'object') {
        detailMsg = JSON.stringify(detailMsg);
      }
      throw new ApiError(res.status, detailMsg);
    }

    const data: Person4VerificationOutput = await res.json();
    const result = this.mapPerson4OutputToResult(data, 'ocr');

    this.saveVerificationToHistory(result);
    return result;
  },

  saveVerificationToHistory(item: VerificationResult): void {
    try {
      const KEY = 'securevverify_verification_history';
      const raw = localStorage.getItem(KEY);
      const list: VerificationResult[] = raw ? JSON.parse(raw) : [];
      list.unshift(sanitizeHistoryVerificationResult(item));
      // Keep recent 50 verifications
      localStorage.setItem(KEY, JSON.stringify(list.slice(0, 50)));
    } catch {
      // Ignore quota errors
    }
  },

  getVerificationHistory(): VerificationResult[] {
    try {
      const KEY = 'securevverify_verification_history';
      const raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  },

  clearVerificationHistory(): void {
    localStorage.removeItem('securevverify_verification_history');
  },

  // -------------------------------------------------------------
  // Vehicle Registrations (Vehicle Administrator)
  // -------------------------------------------------------------
  async getRegistrations(skip: number = 0, limit: number = 100, statusFilter?: string): Promise<RegistrationRecord[]> {
    let query = `/registrations?skip=${skip}&limit=${limit}`;
    if (statusFilter && statusFilter !== 'ALL') {
      query += `&status_filter=${encodeURIComponent(statusFilter)}`;
    }
    const res = await this._fetch(query);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new ApiError(res.status, err.detail || 'Failed to list registrations');
    }
    const data = await res.json();
    return Array.isArray(data) ? data : ((data as any)?.value || []);
  },

  async getRegistration(identifier: string): Promise<RegistrationRecord> {
    const res = await this._fetch(`/registrations/${encodeURIComponent(identifier)}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new ApiError(res.status, err.detail || 'Registration record not found');
    }
    return res.json();
  },

  async createRegistration(data: {
    registration_number: string;
    vehicle_class: string;
    fuel_type: string;
    issuing_rto: string;
    registration_date: string;
    fitness_expiry: string;
    owner_category: string;
    status: string;
    registration_reference?: string;
  }): Promise<RegistrationRecord> {
    let nonce: string | undefined;
    try {
      const norm = data.registration_number.replace(/[^A-Z0-9]/gi, '').toUpperCase();
      nonce = await this.getNonce(`REG-${norm}`);
    } catch {
      // Optional replay protection
    }

    const res = await this._fetch('/registrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, nonce })
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new ApiError(res.status, err.detail || 'Registration creation failed');
    }
    return res.json();
  },

  async revokeRegistration(identifier: string, justification: string): Promise<PendingApproval> {
    let nonce: string | undefined;
    try {
      nonce = await this.getNonce(`PROP-${identifier}`);
    } catch {
      // Replay token
    }

    const res = await this._fetch(`/registrations/${encodeURIComponent(identifier)}/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ justification, nonce })
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new ApiError(res.status, err.detail || 'Revocation proposal failed');
    }
    return res.json();
  },

  async syncBlockchain(identifier: string): Promise<RegistrationRecord> {
    const res = await this._fetch(`/registrations/${encodeURIComponent(identifier)}/sync-blockchain`, {
      method: 'POST'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new ApiError(res.status, err.detail || 'Blockchain sync failed');
    }
    return res.json();
  },

  // -------------------------------------------------------------
  // Governance & 2-of-3 Multi-Approvals (Management Dashboard)
  // -------------------------------------------------------------
  async getApprovals(): Promise<PendingApproval[]> {
    const res = await this._fetch('/approvals');
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new ApiError(res.status, err.detail || 'Failed to list approvals');
    }
    const data = await res.json();
    return Array.isArray(data) ? data : ((data as any)?.value || []);
  },

  async proposeStatusChange(data: {
    registrationNumber: string;
    actionType: string;
    proposedStatus: string;
    justification: string;
  }): Promise<PendingApproval> {
    const norm = data.registrationNumber.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const nonce = await this.getNonce(`PROP-REG-${norm}`);

    const res = await this._fetch('/approvals/propose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, nonce })
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new ApiError(res.status, err.detail || 'Proposal creation failed');
    }
    return res.json();
  },

  async castApprovalVote(proposalId: string, decision: 'APPROVE' | 'REJECT'): Promise<PendingApproval> {
    const cleanId = proposalId.replace(/^APP-/, '');
    const user = this.getSavedAuth();
    const actorId = user?.username || 'admin';
    const nonce = await this.getNonce(`VOTE-APP-${cleanId}-${actorId}`);

    const res = await this._fetch(`/approvals/${cleanId}/vote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, nonce })
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new ApiError(res.status, err.detail || 'Vote submission failed');
    }
    return res.json();
  },

  // -------------------------------------------------------------
  // Audit Trail
  // -------------------------------------------------------------
  async getAuditLogs(skip: number = 0, limit: number = 100): Promise<AuditEvent[]> {
    const res = await this._fetch(`/audit/logs?skip=${skip}&limit=${limit}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new ApiError(res.status, err.detail || 'Failed to fetch audit logs');
    }
    const data = await res.json();
    return Array.isArray(data) ? data : ((data as any)?.value || []);
  },

  // -------------------------------------------------------------
  // System Telemetry & Officers
  // -------------------------------------------------------------
  async getSystemStatus(): Promise<SystemStatus> {
    const res = await this._fetch('/system/status');
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new ApiError(res.status, err.detail || 'System status unavailable');
    }
    return res.json();
  },

  async getOfficers(): Promise<OfficerAccount[]> {
    const res = await this._fetch('/system/officers');
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new ApiError(res.status, err.detail || 'Officer directory unavailable');
    }
    const data = await res.json();
    return Array.isArray(data) ? data : ((data as any)?.value || []);
  },

  // -------------------------------------------------------------
  // Person 2 Feature 6: Registration Management
  // Authenticated strictly with X-Admin-Token header
  // -------------------------------------------------------------
  async adminRegisterVehicle(
    adminToken: string,
    data: Person2VehicleCreate
  ): Promise<Person2VehicleResponse> {
    const cleanToken = adminToken.trim();
    if (!cleanToken) {
      throw new ApiError(403, 'Admin token is required for registration.');
    }

    const res = await this._fetch('/management/vehicles', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': cleanToken
      },
      body: JSON.stringify(data)
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new ApiError(res.status, err.detail || 'Vehicle registration failed.');
    }
    return res.json();
  },

  async adminListVehicles(
    adminToken: string,
    search?: string,
    statusFilter?: string
  ): Promise<Person2VehicleDetail[]> {
    const cleanToken = adminToken.trim();
    if (!cleanToken) {
      throw new ApiError(403, 'Admin token is required to view vehicle records.');
    }

    const params = new URLSearchParams();
    if (search && search.trim()) params.append('search', search.trim());
    if (statusFilter && statusFilter !== 'ALL') params.append('status', statusFilter);

    const queryString = params.toString() ? `?${params.toString()}` : '';
    const res = await this._fetch(`/management/vehicles${queryString}`, {
      headers: {
        'X-Admin-Token': cleanToken
      }
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new ApiError(res.status, err.detail || 'Failed to list vehicle records.');
    }
    return res.json();
  },

  async adminGetVehicle(
    adminToken: string,
    identifier: string
  ): Promise<Person2VehicleDetail> {
    const cleanToken = adminToken.trim();
    if (!cleanToken) {
      throw new ApiError(403, 'Admin token is required to inspect vehicle record.');
    }

    const res = await this._fetch(`/management/vehicles/${encodeURIComponent(identifier.trim())}`, {
      headers: {
        'X-Admin-Token': cleanToken
      }
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new ApiError(res.status, err.detail || 'Vehicle record not found.');
    }
    return res.json();
  },

  async adminUpdateVehicle(
    adminToken: string,
    vehicleId: string,
    updates: Person2VehicleUpdate
  ): Promise<Person2VehicleResponse> {
    const cleanToken = adminToken.trim();
    if (!cleanToken) {
      throw new ApiError(403, 'Admin token is required to update vehicle status.');
    }

    const res = await this._fetch(`/management/vehicles/${encodeURIComponent(vehicleId.trim())}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': cleanToken
      },
      body: JSON.stringify(updates)
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new ApiError(res.status, err.detail || 'Failed to update vehicle record.');
    }
    return res.json();
  },

  async adminGetVehicleHistory(
    adminToken: string,
    vehicleId: string
  ): Promise<Person2HistoryResponse[]> {
    const cleanToken = adminToken.trim();
    if (!cleanToken) {
      throw new ApiError(403, 'Admin token is required to view audit trail.');
    }

    const res = await this._fetch(`/management/vehicles/${encodeURIComponent(vehicleId.trim())}/history`, {
      headers: {
        'X-Admin-Token': cleanToken
      }
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new ApiError(res.status, err.detail || 'Failed to retrieve vehicle audit history.');
    }
    return res.json();
  },

  // -------------------------------------------------------------
  // Gateway Auth, Session & Audit API (HttpOnly Cookie + CSRF)
  // -------------------------------------------------------------
  async checkGatewayHealth(): Promise<{ status: string; module: string }> {
    const res = await this._fetchGateway('/health', { method: 'GET' });
    if (!res.ok) throw new ApiError(res.status, 'Gateway health check failed');
    return res.json();
  },

  async checkGatewayReady(): Promise<{
    status: string;
    database: string;
    upstreams: Record<string, string>;
    admin_proxy_configured: boolean;
  }> {
    const res = await this._fetchGateway('/ready', { method: 'GET' });
    const data = await res.json().catch(() => ({
      status: 'not_ready',
      database: 'UNAVAILABLE',
      upstreams: {},
      admin_proxy_configured: false
    }));
    return data;
  },

  async registerVerifier(payload: {
    full_name: string;
    email: string;
    password: string;
    confirm_password: string;
  }): Promise<GatewayUserProfile> {
    const res = await this._fetchGateway('/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Registration failed' }));
      const detail = Array.isArray(err.detail)
        ? err.detail.map((e: any) => e.msg || JSON.stringify(e)).join(', ')
        : (err.detail || 'Registration failed');
      throw new ApiError(res.status, detail);
    }
    return res.json();
  },

  async loginGateway(
    email: string,
    password: string,
    portalRole: 'VERIFIER' | 'RTO_ADMIN' | 'RTO_APPROVER'
  ): Promise<GatewayAuthResponse> {
    const res = await this._fetchGateway('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, portal_role: portalRole })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Authentication failed' }));
      throw new ApiError(res.status, err.detail || 'Authentication failed');
    }
    const data: GatewayAuthResponse = await res.json();
    this.setGatewaySessionState(true, data.csrf_token);
    return data;
  },

  async getGatewayMe(): Promise<GatewayAuthResponse> {
    const res = await this._fetchGateway('/auth/me', { method: 'GET' });
    if (!res.ok) {
      this.setGatewaySessionState(false, null);
      throw new ApiError(res.status, 'Session invalid or expired');
    }
    const data: GatewayAuthResponse = await res.json();
    this.setGatewaySessionState(true, data.csrf_token);
    return data;
  },

  async refreshGatewaySession(): Promise<GatewayAuthResponse> {
    const res = await this._fetchGateway('/auth/refresh', { method: 'POST' });
    if (!res.ok) {
      this.setGatewaySessionState(false, null);
      throw new ApiError(res.status, 'Session renewal failed');
    }
    const data: GatewayAuthResponse = await res.json();
    this.setGatewaySessionState(true, data.csrf_token);
    return data;
  },

  async logoutGateway(): Promise<void> {
    try {
      await this._fetchGateway('/auth/logout', { method: 'POST' });
    } finally {
      this.setGatewaySessionState(false, null);
      this.clearAuth();
    }
  },

  async changeGatewayPassword(payload: {
    current_password: string;
    new_password: string;
    confirm_password: string;
  }): Promise<{ updated: boolean }> {
    const res = await this._fetchGateway('/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Password change failed' }));
      throw new ApiError(res.status, err.detail || 'Password change failed');
    }
    return res.json();
  },

  async recordOcrFailure(payload: {
    stage: 'NO_PLATE_DETECTED' | 'PERSON1_ERROR';
    http_status?: number;
    message?: string;
  }): Promise<void> {
    if (!this.hasGatewaySession()) return;
    try {
      await this._fetchGateway('/verify/ocr-failure', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Idempotency-Key': _generateIdempotencyKey()
        },
        body: JSON.stringify(payload)
      });
    } catch {
      // Non-fatal telemetry logging failure should not obscure OCR error message to user
    }
  },

  async getMyVerificationHistory(skip = 0, limit = 50): Promise<{ items: GatewayVerificationLog[]; total: number }> {
    const res = await this._fetchGateway(`/verifications/my-history?skip=${skip}&limit=${limit}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to load verification history' }));
      throw new ApiError(res.status, err.detail || 'Failed to load verification history');
    }
    return res.json();
  },

  // -------------------------------------------------------------
  // RTO Admin Dashboard, Registry Proxy, Analytics & User Mgmt
  // (Zero X-Admin-Token in browser; injected server-side by Gateway)
  // -------------------------------------------------------------
  async getAdminOverview(): Promise<GatewayAdminOverview> {
    const res = await this._fetchGateway('/admin/overview');
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to load dashboard overview' }));
      throw new ApiError(res.status, err.detail || 'Failed to load dashboard overview');
    }
    return res.json();
  },

  async getAdminRegistryStats(): Promise<GatewayAdminOverview['registry_stats']> {
    const res = await this._fetchGateway('/admin/registry/stats');
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to load vehicle registry statistics' }));
      throw new ApiError(res.status, err.detail || 'Failed to load vehicle registry statistics');
    }
    return res.json();
  },

  async getAdminVerifications(params: {
    search?: string;
    classification?: string;
    verification_type?: string;
    processing_status?: string;
    start_date?: string;
    end_date?: string;
    sort_order?: 'asc' | 'desc';
    page?: number;
    page_size?: number;
  } = {}): Promise<{ items: GatewayVerificationLog[]; total: number; page: number; page_size: number }> {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== '' && v !== 'ALL') {
        qs.set(k, String(v));
      }
    });
    const res = await this._fetchGateway(`/admin/verifications${qs.toString() ? `?${qs}` : ''}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to load verifications' }));
      throw new ApiError(res.status, err.detail || 'Failed to load verifications');
    }
    return res.json();
  },

  async getAdminAnalytics(params: {
    granularity?: 'daily' | 'weekly' | 'monthly';
    start_date?: string;
    end_date?: string;
  } = {}): Promise<GatewayAnalyticsResponse> {
    const qs = new URLSearchParams();
    if (params.granularity) qs.set('granularity', params.granularity);
    if (params.start_date) qs.set('start_date', params.start_date);
    if (params.end_date) qs.set('end_date', params.end_date);
    const res = await this._fetchGateway(`/admin/analytics${qs.toString() ? `?${qs}` : ''}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to load analytics' }));
      throw new ApiError(res.status, err.detail || 'Failed to load analytics');
    }
    return res.json();
  },

  async getAdminAuditTrail(params: {
    search?: string;
    classification?: string;
    blockchain_status?: string;
    start_date?: string;
    end_date?: string;
    page?: number;
    page_size?: number;
  } = {}): Promise<{ items: GatewayAuditTrailItem[]; total: number; page: number; page_size: number }> {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== '' && v !== 'ALL') {
        qs.set(k, String(v));
      }
    });
    const res = await this._fetchGateway(`/admin/audit-trail${qs.toString() ? `?${qs}` : ''}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to load audit trail' }));
      throw new ApiError(res.status, err.detail || 'Failed to load audit trail');
    }
    return res.json();
  },

  async exportAdminReportJson(params: {
    report_type: string;
    start_date?: string;
    end_date?: string;
  }): Promise<{ report_type: string; empty: boolean; generated_at?: string; headers: string[]; records: any[]; message?: string }> {
    const qs = new URLSearchParams({ report_type: params.report_type, format: 'json' });
    if (params.start_date) qs.set('start_date', params.start_date);
    if (params.end_date) qs.set('end_date', params.end_date);
    const res = await this._fetchGateway(`/admin/reports/export?${qs}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to generate report' }));
      throw new ApiError(res.status, err.detail || 'Failed to generate report');
    }
    return res.json();
  },

  async downloadAdminReportCsv(params: {
    report_type: string;
    start_date?: string;
    end_date?: string;
  }): Promise<Blob> {
    const qs = new URLSearchParams({ report_type: params.report_type, format: 'csv' });
    if (params.start_date) qs.set('start_date', params.start_date);
    if (params.end_date) qs.set('end_date', params.end_date);
    const res = await this._fetchGateway(`/admin/reports/export?${qs}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'No records available to export' }));
      throw new ApiError(res.status, err.detail || 'CSV export failed');
    }
    return res.blob();
  },

  async gatewayListVehicles(
    search?: string,
    statusFilter?: string,
    page: number = 1,
    pageSize: number = 50
  ): Promise<{
    items: Person2VehicleDetail[];
    total: number;
    count: number;
    page: number;
    page_size: number;
    total_pages: number;
    has_next: boolean;
    has_prev: boolean;
    is_capped_at_50: boolean;
    is_partial: boolean;
  }> {
    const qs = new URLSearchParams({
      page: String(page),
      page_size: String(pageSize),
    });
    if (search && search.trim()) qs.set('search', search.trim());
    if (statusFilter && statusFilter !== 'ALL') qs.set('status', statusFilter);
    const res = await this._fetchGateway(`/admin/vehicles?${qs.toString()}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to list vehicles' }));
      throw new ApiError(res.status, err.detail || 'Failed to list vehicles');
    }
    return res.json();
  },

  async gatewayCreateVehicle(data: Person2VehicleCreate): Promise<Person2VehicleResponse> {
    const res = await this._fetchGateway('/admin/vehicles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Vehicle registration failed' }));
      throw new ApiError(res.status, err.detail || 'Vehicle registration failed');
    }
    return res.json();
  },

  async gatewayUpdateVehicle(vehicleId: string, updates: Person2VehicleUpdate): Promise<Person2VehicleResponse> {
    const res = await this._fetchGateway(`/admin/vehicles/${encodeURIComponent(vehicleId.trim())}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Vehicle update failed' }));
      throw new ApiError(res.status, err.detail || 'Vehicle update failed');
    }
    return res.json();
  },

  async gatewayGetVehicleHistory(vehicleId: string): Promise<Person2HistoryResponse[]> {
    const res = await this._fetchGateway(`/admin/vehicles/${encodeURIComponent(vehicleId.trim())}/history`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to fetch vehicle history' }));
      throw new ApiError(res.status, err.detail || 'Failed to fetch vehicle history');
    }
    return res.json();
  },

  async adminListUsers(params: { search?: string; role?: string; status?: string } = {}): Promise<GatewayUserProfile[]> {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.role && params.role !== 'ALL') qs.set('role', params.role);
    if (params.status && params.status !== 'ALL') qs.set('status', params.status);
    const res = await this._fetchGateway(`/admin/users${qs.toString() ? `?${qs}` : ''}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to load users' }));
      throw new ApiError(res.status, err.detail || 'Failed to load users');
    }
    return res.json();
  },

  async adminUpdateUserStatus(userId: string, statusValue: 'ACTIVE' | 'DISABLED'): Promise<GatewayUserProfile> {
    const res = await this._fetchGateway(`/admin/users/${encodeURIComponent(userId)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: statusValue })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to update user status' }));
      throw new ApiError(res.status, err.detail || 'Failed to update user status');
    }
    return res.json();
  },

  // -------------------------------------------------------------
  // Person 4 Blockchain Governance API (RTO_ADMIN & RTO_APPROVER)
  // -------------------------------------------------------------
  async getGovernanceReadiness(): Promise<GatewayGovernanceReadiness> {
    const res = await this._fetchGateway('/governance/readiness', { method: 'GET' });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to load governance readiness' }));
      throw new ApiError(res.status, err.detail || 'Failed to load governance readiness');
    }
    return res.json();
  },

  async getGovernanceProposals(params: {
    blockchain_status?: string;
    page?: number;
    page_size?: number;
  } = {}): Promise<GatewayGovernanceProposalListResponse> {
    const qs = new URLSearchParams();
    if (params.blockchain_status && params.blockchain_status !== 'ALL') {
      qs.set('blockchain_status', params.blockchain_status);
    }
    if (params.page) qs.set('page', String(params.page));
    if (params.page_size) qs.set('page_size', String(params.page_size));
    const res = await this._fetchGateway(`/governance/proposals${qs.toString() ? `?${qs}` : ''}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to load governance proposals' }));
      throw new ApiError(res.status, err.detail || 'Failed to load governance proposals');
    }
    return res.json();
  },

  async getGovernanceProposalDetail(proposalId: string): Promise<GatewayGovernanceProposalDetailResponse> {
    const res = await this._fetchGateway(`/governance/proposals/${encodeURIComponent(proposalId.trim())}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to load proposal details' }));
      throw new ApiError(res.status, err.detail || 'Failed to load proposal details');
    }
    return res.json();
  },

  async approveGovernanceProposal(
    proposalId: string,
    note?: string
  ): Promise<GatewayGovernanceApproveResponse> {
    const body = note && note.trim() ? JSON.stringify({ note: note.trim() }) : undefined;
    const res = await this._fetchGateway(
      `/governance/proposals/${encodeURIComponent(proposalId.trim())}/approve`,
      {
        method: 'POST',
        ...(body ? { headers: { 'Content-Type': 'application/json' }, body } : {}),
      }
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Proposal approval failed' }));
      throw new ApiError(res.status, err.detail || 'Proposal approval failed');
    }
    return res.json();
  },

  async executeGovernanceProposal(
    proposalId: string,
    note?: string
  ): Promise<GatewayGovernanceExecuteResponse> {
    const body = note && note.trim() ? JSON.stringify({ note: note.trim() }) : undefined;
    const res = await this._fetchGateway(
      `/governance/proposals/${encodeURIComponent(proposalId.trim())}/execute`,
      {
        method: 'POST',
        ...(body ? { headers: { 'Content-Type': 'application/json' }, body } : {}),
      }
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Proposal execution failed' }));
      throw new ApiError(res.status, err.detail || 'Proposal execution failed');
    }
    return res.json();
  },

  async getGovernanceProof(
    verificationId: string,
    commitment?: string
  ): Promise<GatewayGovernanceProofResponse> {
    const qs = new URLSearchParams();
    if (commitment && commitment.trim()) qs.set('commitment', commitment.trim());
    const res = await this._fetchGateway(
      `/governance/proofs/${encodeURIComponent(verificationId.trim())}${qs.toString() ? `?${qs}` : ''}`
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to inspect on-chain proof' }));
      throw new ApiError(res.status, err.detail || 'Failed to inspect on-chain proof');
    }
    return res.json();
  },

  async getGovernanceAudit(params: {
    proposal_id?: string;
    page?: number;
    page_size?: number;
  } = {}): Promise<{ items: GatewayGovernanceAuditItem[]; total: number; page: number; page_size: number }> {
    const qs = new URLSearchParams();
    if (params.proposal_id) qs.set('proposal_id', params.proposal_id);
    if (params.page) qs.set('page', String(params.page));
    if (params.page_size) qs.set('page_size', String(params.page_size));
    const res = await this._fetchGateway(`/governance/audit${qs.toString() ? `?${qs}` : ''}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to load governance audit log' }));
      throw new ApiError(res.status, err.detail || 'Failed to load governance audit log');
    }
    return res.json();
  }
};
