/**
 * Core Type Definitions for SecureVVerify
 * Blockchain-Based Detection of Invalid Vehicle Numbers While Preserving Privacy
 */

export type UserRole = 'VERIFIER' | 'RTO_ADMIN' | 'RTO_APPROVER' | 'APPROVER' | 'SUPER_ADMIN' | 'PUBLIC';

export interface AuthUser {
  id?: string;
  username: string;
  email?: string;
  role: UserRole;
  accessToken: string;
  tokenType: string;
  expiresAt: number;
  name?: string;
  department?: string;
  status?: string;
  createdAt?: string;
  approverSlot?: number | null;
  walletAddress?: string | null;
}

export interface GatewayUserProfile {
  id: string;
  full_name: string;
  email: string;
  role: 'VERIFIER' | 'RTO_ADMIN' | 'RTO_APPROVER';
  status: 'ACTIVE' | 'DISABLED' | string;
  created_at: string;
  approver_slot?: number | null;
  wallet_address?: string | null;
}

export interface GatewaySessionInfo {
  jti: string;
  issued_at: string;
  expires_at: string;
  absolute_expires_at: string;
}

export interface GatewayAuthResponse {
  user: GatewayUserProfile;
  session: GatewaySessionInfo;
  csrf_token: string;
}

export interface GatewayVerificationLog {
  id: string;
  correlation_id: string;
  actor_email?: string | null;
  masked_plate: string;
  verification_type: 'OCR' | 'MANUAL' | string;
  classification: string;
  verification_status: string;
  processing_status: 'COMPLETED' | 'FAILED' | string;
  failure_source?: string | null;
  http_status: number;
  message: string;
  ocr_confidence?: number | null;
  hmac_protected_id?: string | null;
  sha256_commitment?: string | null;
  session_nonce?: string | null;
  nonce_consumed?: boolean | null;
  encrypted_audit_status: string;
  verification_id?: string | null;
  proposal_id?: string | null;
  operation_hash?: string | null;
  approval_count?: number;
  required_approvals?: number;
  blockchain_status: string;
  blockchain_tx_hash?: string | null;
  blockchain_block_number?: number | null;
  blockchain_contract_address?: string | null;
  blockchain_error_code?: string | null;
  blockchain_confirmed: boolean;
  source_timestamp?: string | null;
  verified_at: string;
}

export interface GatewayAdminOverview {
  registry_stats: {
    available: boolean;
    reason?: string;
    total_registered: number | null;
    minimum_observed?: number;
    is_partial: boolean;
    other_status_count?: number;
    reconciled?: boolean;
    note?: string;
    valid_vehicles: { count: number; is_capped_at_50: boolean; is_partial: boolean } | null;
    invalid_expired_vehicles: { count: number; is_capped_at_50: boolean; is_partial: boolean } | null;
    revoked_vehicles: { count: number; is_capped_at_50: boolean; is_partial: boolean } | null;
    pending_verifications: {
      count: number | null;
      status: string;
      reason: string;
    };
  };
  verification_stats: {
    total_attempts: number;
    valid_vehicles: number;
    invalid_expired_vehicles: number;
    revoked_vehicles: number;
    unregistered_vehicles: number;
    invalid_structure: number;
    ocr_extraction_failed: number;
    system_errors: number;
    database_unavailable: number;
    unknown_status: number;
    ocr_attempts: number;
    manual_attempts: number;
  };
}

export type GatewayRegistryStats = GatewayAdminOverview['registry_stats'];

export interface GatewayPaginatedVehiclesResponse {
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
}

export interface GatewayAnalyticsResponse {
  granularity: 'daily' | 'weekly' | 'monthly';
  totals: GatewayAdminOverview['verification_stats'];
  trend_series: Array<{
    period: string;
    total: number;
    valid: number;
    invalid_expired: number;
    revoked: number;
    unregistered: number;
    system_errors: number;
    ocr: number;
    manual: number;
  }>;
  outcome_percentages: Record<string, number>;
  ocr_vs_manual: { ocr: number; manual: number };
}

export interface GatewayAuditTrailItem {
  id: string;
  verification_reference: string;
  masked_plate: string;
  verification_type: string;
  classification: string;
  hmac_protected_id?: string | null;
  sha256_commitment?: string | null;
  session_nonce?: string | null;
  nonce_consumed?: boolean | null;
  encrypted_audit_status: string;
  verified_at: string;
  verification_id?: string | null;
  proposal_id?: string | null;
  approval_count?: number;
  required_approvals?: number;
  blockchain_status: string;
  blockchain_tx_hash?: string | null;
  blockchain_block_number?: number | null;
  blockchain_confirmed: boolean;
}

export type VerificationCategory =
  | 'VALID'
  | 'INVALID_FORMAT'
  | 'UNREGISTERED'
  | 'REVOKED'
  | 'SUSPICIOUS'
  | 'OCR_ERROR'
  | 'VERIFIED_MATCH'
  | 'VERIFIED_NOT_FOUND'
  | 'INCONCLUSIVE'
  | 'SOURCE_UNAVAILABLE';

export type RegistrationStatus =
  | 'ACTIVE'
  | 'PENDING'
  | 'SUSPENDED'
  | 'REVOKED'
  | 'NEEDS_REVIEW'
  | string;

export type VehicleClass =
  | 'LMV'
  | 'MCWG'
  | 'MCWOG'
  | 'HMV'
  | 'EV_LMV'
  | 'COMMERCIAL'
  | string;

export type FuelType = 'Petrol' | 'Diesel' | 'Electric' | 'CNG' | 'Hybrid' | string;

export interface VehiclePermittedDetails {
  vehicleClass?: string;
  fuelType?: string;
  issuingRto?: string;
  registrationDate?: string;
  fitnessExpiry?: string;
  makeModel?: string;
  color?: string;
}

export type VehicleMetadata = VehiclePermittedDetails;

export interface VerificationReport {
  registration_number: string;
  classification: string;
  verification_status: string;
  message: string;
  timestamp: string;
  correlation_id: string;
}

export interface ProtectedVehicleIdentifier {
  protected_identifier: string;
  algorithm: string;
  domain_version: string;
}

export interface SaltedCommitmentMetadata {
  commitment_hash: string;
  algorithm: string;
  commitment_version: string;
  canonical_timestamp: string;
  salt_hex?: string | null;
}

export interface NonceMetadata {
  session_nonce: string;
  is_consumed: boolean;
  created_at: string;
  expires_at: string;
  consumed_at?: string | null;
}

export interface AuditEncryptionMetadata {
  algorithm: string;
  iv: string;
  tag: string;
  ciphertext: string;
  aad_present: boolean;
}

export interface CryptographicProofMetadata {
  protected_identifier?: ProtectedVehicleIdentifier | null;
  commitment?: SaltedCommitmentMetadata | null;
  nonce?: NonceMetadata | null;
  audit_encryption?: AuditEncryptionMetadata | null;
}

export interface Person4BlockchainRecord {
  confirmation_status: string;
  transaction_hash?: string | null;
  block_number?: number | null;
  contract_address?: string | null;
  audit_record_reference?: string | null;
  is_confirmed: boolean;
}

export interface Person4VerificationOutput {
  contract_version: string;
  person2_response: VerificationReport;
  masked_plate: string;
  proof_metadata: CryptographicProofMetadata;
  blockchain_record: Person4BlockchainRecord;
}

export interface VerificationResult {
  id?: string;
  timestamp: string;
  status: string;
  statusCode: number;
  protectedId: string;
  maskedPlate: string;
  txReference: string;
  outcome: string;
  authoritativeSource: string;
  isOfficialGovernmentSource: boolean;
  verificationMessage: string;
  traceableReference: string;
  formatCategory?: string;
  permittedDetails?: VehiclePermittedDetails;
  databaseStatus?: string;
  blockchainStatus?: string;
  ocrDetails?: OcrResult;
  inputMode?: 'ocr' | 'manual';

  // Person 3 Cryptographic Output integration
  contractVersion?: string;
  proofMetadata?: CryptographicProofMetadata;
  blockchainRecord?: Person4BlockchainRecord;
  commitmentHash?: string;
  sessionNonce?: string;

  // Person 2 VerificationReport contract fields
  registration_number?: string;
  classification?: string;
  verification_status?: string;
  message?: string;
  correlation_id?: string;

  // Backwards compatibility aliases
  category?: VerificationCategory;
  title?: string;
  summary?: string;
  inputNumberMasked?: string;
  protectedHash?: string;
  nonce?: string;
  recommendation?: string;
  isDemoSimulation?: boolean;
  blockReference?: {
    blockNumber: number;
    transactionHash: string;
    consensusState: string;
    timestamp: string;
  };
}

export interface AnprPlateResult {
  plate_index: number;
  plate_text: string;
  detection_confidence: number;
  ocr_confidence: number;
  bounding_box: number[];
}

export interface AnprResponse {
  status: string;
  message: string;
  processing_time: number;
  plates: AnprPlateResult[];
}

export interface OcrResult {
  extractedText: string;
  normalizedPlate: string;
  confidence: number;
  isBlurryOrLowQuality: boolean;
  boundingBox?: { x: number; y: number; width: number; height: number };
  anprResponse?: AnprResponse;
  plates?: AnprPlateResult[];
}

export interface RegistrationRecord {
  id: string; // e.g. "REG-KA03AB1234"
  registrationNumber: string;
  normalizedRegistrationNumber?: string;
  protectedIdentifier?: string;
  status: RegistrationStatus;
  vehicleClass: VehicleClass;
  fuelType: FuelType;
  issuingRto?: string;
  registrationDate?: string;
  fitnessExpiry?: string;
  ownerCategory?: string;
  onChainRegistered?: boolean;
  blockchainStatus?: string;
  txHash?: string;
  lastUpdated?: string;
  isFlaggedForReview?: boolean;
  flagReason?: string;
}

export interface PendingApproval {
  id: string; // APP-1
  actionType: string;
  registrationNumber: string;
  proposedBy: string;
  proposerRole: string;
  proposedAt: string;
  currentStatus: string;
  proposedStatus: string;
  justification: string;
  requiredApprovals: number;
  totalApprovers: number;
  currentApprovals: string[];
  rejections: string[];
  status: 'PENDING' | 'EXECUTED' | 'REJECTED' | 'APPROVED' | string;
  onChainProposalId?: number;
  isExecuted?: boolean;
  txHash?: string;
}

export interface AuditEvent {
  id: string | number;
  eventType: string;
  requestReference?: string;
  actorRole: string;
  actorId?: string;
  status: string;
  details?: string;
  timestamp: string;

  // Backwards compatibility aliases
  referenceId?: string;
  summary?: string;
  operationStatus?: string;
  blockId?: string | number;
}

export interface SystemStatus {
  status: string;
  api: {
    name: string;
    version: string;
    environment: string;
    status: string;
  };
  database: {
    status: string;
    type: string;
    connected: boolean;
    counts: {
      registrations: number;
      governanceProposals: number;
      auditLogs: number;
    };
  };
  ocr: {
    status: string;
    engine: string;
    supportedCategories: string[];
    normalization: string;
  };
  blockchain: {
    status: string;
    connected: boolean;
    rpcUrl: string;
    chainId?: number | null;
    networkName: string;
    latestBlock?: number | null;
    contracts: Record<string, {
      name: string;
      address: string;
      deployed: boolean;
      standard: string;
    }>;
  };
  cryptography: {
    commitmentAlgorithm: string;
    saltProtection: string;
    nonceReplayProtection: string;
    queryUnlinkability: string;
    multisigConsensus: string;
  };
}

export interface OfficerAccount {
  username: string;
  name: string;
  role: string;
  department: string;
  active: boolean;
}

export interface ApiConfig {
  baseUrl: string;
  requestTimeoutMs: number;
}

// ==========================================
// PERSON 2 FEATURE 6: REGISTRATION MANAGEMENT
// ==========================================

export interface Person2VehicleCreate {
  registration_number: string;
  registration_date?: string | null;
  reg_year?: number | null;
  state?: string | null;
  rto_office?: string | null;
  category?: string | null;
  sub_type?: string | null;
  brand?: string | null;
  fuel_type?: string | null;
  emission_norm?: string | null;
  engine_cc?: number | null;
  seating_capacity?: number | null;
  vehicle_age?: number | null;
  status?: string;
  reason?: string | null;
}

export interface Person2VehicleUpdate {
  status?: string | null;
  brand?: string | null;
  fuel_type?: string | null;
  emission_norm?: string | null;
  engine_cc?: number | null;
  seating_capacity?: number | null;
  vehicle_age?: number | null;
  reason?: string | null;
}

export interface Person2VehicleResponse {
  id: string;
  registration_number: string;
  status: string;
  brand?: string | null;
}

export interface Person2VehicleDetail {
  id: string;
  registration_number: string;
  status: string;
  registration_date?: string | null;
  reg_year?: number | null;
  state?: string | null;
  rto_office?: string | null;
  category?: string | null;
  sub_type?: string | null;
  brand?: string | null;
  fuel_type?: string | null;
  emission_norm?: string | null;
  engine_cc?: number | null;
  seating_capacity?: number | null;
  vehicle_age?: number | null;
}

export interface Person2HistoryResponse {
  id: string;
  action: string;
  changed_field?: string | null;
  old_value?: string | null;
  new_value?: string | null;
  changed_at?: string | null;
  changed_by: string;
  reason?: string | null;
}

// =============================================================
// Person 4 Governance API Contracts (Gateway /governance/*)
// =============================================================

export interface GatewayGovernanceReadiness {
  person4_enabled: boolean;
  ready: boolean;
  reason?: string | null;
  required_approvals: number;
  registry_address?: string | null;
  governance_address?: string | null;
  chain_approvers?: string[];
  provisioned_slots?: Record<string, { email: string; wallet_address: string }>;
}

export interface GatewayGovernanceProposalListResponse {
  items: GatewayVerificationLog[];
  total: number;
  page: number;
  page_size: number;
}

export interface BridgeOnChainProposalDetails {
  proposal_id: string;
  operation_hash: string;
  operation_type: string;
  verification_id: string;
  commitment_hash: string;
  reason_code: number;
  proposer: string;
  created_at: number;
  expires_at: number;
  approval_count: number;
  required_approvals: number;
  state: string;
  executed: boolean;
  executed_at: number;
  executed_by: string;
  cancelled: boolean;
  expired: boolean;
  approvers_by_slot: Record<string, { address: string; approved: boolean }>;
  registry_address?: string | null;
  governance_address?: string | null;
}

export interface GatewayGovernanceAuditItem {
  id: string;
  proposal_id?: string | null;
  verification_id?: string | null;
  correlation_id?: string | null;
  action: string;
  actor_user_id?: string | null;
  actor_email?: string | null;
  actor_role: string;
  approver_slot?: number | null;
  wallet_address?: string | null;
  transaction_hash?: string | null;
  block_number?: number | null;
  blockchain_status?: string | null;
  details: string;
  created_at: string;
}

export interface GatewayGovernanceProposalDetailResponse {
  proposal_id: string;
  record: GatewayVerificationLog | null;
  on_chain: BridgeOnChainProposalDetails | null;
  on_chain_error?: string | null;
  audit_events: GatewayGovernanceAuditItem[];
}

export interface GatewayGovernanceApproveResponse {
  proposal_id: string;
  verification_id?: string | null;
  approver_slot: number;
  wallet_address: string;
  approval_count: number;
  required_approvals: number;
  blockchain_status: string;
  transaction_hash?: string | null;
  block_number?: number | null;
  transaction_confirmed: boolean;
  message: string;
}

export interface GatewayGovernanceExecuteResponse {
  proposal_id: string;
  verification_id?: string | null;
  blockchain_status: string;
  transaction_hash?: string | null;
  block_number?: number | null;
  contract_address?: string | null;
  transaction_confirmed: boolean;
  approval_count: number;
  required_approvals: number;
  message: string;
}

export interface GatewayGovernanceProofResponse {
  exists: boolean;
  verification_id: string;
  commitment_hash?: string | null;
  submitted_by?: string | null;
  registered_at?: number | null;
  revoked?: boolean;
  revoked_at?: number | null;
  revoked_by?: string | null;
  revocation_reason_code?: number | null;
  commitment_check?: {
    verificationId: string;
    commitmentHash: string;
    matches: boolean;
    revoked: boolean;
    isValid: boolean;
  } | null;
  registry_address?: string | null;
}
