/**
 * ZERO HARDCODED DATA COMPLIANCE MODULE
 * All mock data has been removed in compliance with project rules.
 * Records are dynamically retrieved from the backend API, SQLite database, or EVM smart contracts.
 */

import type {
  RegistrationRecord,
  VerificationResult,
  PendingApproval,
  AuditEvent,
  VerificationCategory
} from '../types';

export interface SampleScenario {
  id: string;
  name: string;
  plateNumber: string;
  category: VerificationCategory;
  description: string;
  imageFilename?: string;
  formatType?: string;
}

export const SAMPLE_SCENARIOS: SampleScenario[] = [];
export const INITIAL_REGISTRATIONS: RegistrationRecord[] = [];
export const INITIAL_VERIFICATIONS: VerificationResult[] = [];
export const INITIAL_APPROVALS: PendingApproval[] = [];
export const INITIAL_AUDIT_EVENTS: AuditEvent[] = [];
export const INITIAL_AUDIT_LOGS: AuditEvent[] = [];
