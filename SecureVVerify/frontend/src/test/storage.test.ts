import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { StorageService } from '../services/storage';
import type { RegistrationRecord } from '../types';

function makeActiveRegistrationFixture(
  overrides: Partial<RegistrationRecord> = {}
): RegistrationRecord {
  return {
    id: 'REG-FIXTURE-001',
    registrationNumber: 'KA03AB1234',
    status: 'ACTIVE',
    vehicleClass: 'LMV',
    fuelType: 'Petrol',
    issuingRto: 'KA-03 Indiranagar, Bengaluru',
    registrationDate: '2024-01-15',
    fitnessExpiry: '2039-01-14',
    ownerCategory: 'INDIVIDUAL',
    lastUpdated: '2026-11-26T10:00:00.000Z',
    ...overrides
  };
}

describe('StorageService & Multisig Threshold Consensus', () => {
  beforeEach(() => {
    StorageService.resetToDefaults();
  });

  afterEach(() => {
    StorageService.resetToDefaults();
  });

  it('should initialize empty without hardcoded demo registrations and reset cleanly', () => {
    expect(StorageService.getRegistrations()).toEqual([]);
    expect(StorageService.getVerifications()).toEqual([]);
    expect(StorageService.getApprovals()).toEqual([]);
    expect(StorageService.getAuditLogs()).toEqual([]);

    const fixture = makeActiveRegistrationFixture();
    StorageService.saveRegistration(fixture);
    expect(StorageService.getRegistrations()).toHaveLength(1);
    expect(StorageService.getRegistrations()[0].registrationNumber).toBe('KA03AB1234');

    StorageService.resetToDefaults();
    expect(StorageService.getRegistrations()).toEqual([]);
    expect(StorageService.getAuditLogs()).toEqual([]);
  });

  it('should save a new registration and log an audit event', () => {
    const newRecord = makeActiveRegistrationFixture({
      id: 'REG-TEST-001',
      registrationNumber: 'DL01XY9999',
      fuelType: 'Electric',
      issuingRto: 'DL-01 Mall Road, Delhi',
      registrationDate: '2026-01-10',
      fitnessExpiry: '2041-01-09'
    });

    StorageService.saveRegistration(newRecord);

    const records = StorageService.getRegistrations();
    const found = records.find(r => r.registrationNumber === 'DL01XY9999');
    expect(found).toBeDefined();
    expect(found?.status).toBe('ACTIVE');

    const logs = StorageService.getAuditLogs();
    const regEvent = logs.find(l => l.referenceId === 'REG-TEST-001');
    expect(regEvent).toBeDefined();
    expect(regEvent?.eventType).toBe('REGISTRATION_CREATED');
  });

  it('should enforce 2-of-3 multisig when proposing revocation', () => {
    const target = makeActiveRegistrationFixture({
      id: 'REG-MS-001',
      registrationNumber: 'KA03MS1001'
    });
    StorageService.saveRegistration(target);

    // Attempting to revoke should NOT update status immediately; it should create a pending approval
    const result = StorageService.updateRegistrationStatus(
      target.id,
      'REVOKED',
      'Failed emissions test and vehicle inspection.'
    );

    expect(result.requiresApproval).toBe(true);
    expect(result.approvalId).toBeDefined();

    // Verify record is NOT revoked yet
    const refreshedTarget = StorageService.getRegistrations().find(r => r.id === target.id);
    expect(refreshedTarget?.status).toBe('ACTIVE');

    // Verify pending approval exists with 1/2 automatic proposer vote
    const approvals = StorageService.getApprovals();
    const approval = approvals.find(a => a.id === result.approvalId);
    expect(approval).toBeDefined();
    expect(approval?.status).toBe('PENDING');
    expect(approval?.requiredApprovals).toBe(2);
    expect(approval?.currentApprovals.length).toBe(1);

    const reqLog = StorageService.getAuditLogs().find(l => l.referenceId === result.approvalId);
    expect(reqLog?.eventType).toBe('REVOCATION_REQUESTED');
  });

  it('should commit state change when 2nd distinct officer approves', () => {
    const target = makeActiveRegistrationFixture({
      id: 'REG-MS-002',
      registrationNumber: 'DL01MS2002'
    });
    StorageService.saveRegistration(target);

    const result = StorageService.updateRegistrationStatus(
      target.id,
      'REVOKED',
      'Police impound order.'
    );

    // Vote 2 from a second authorized officer
    const voteRes = StorageService.castApprovalVote(
      result.approvalId!,
      'OFFICER-002',
      'APPROVE'
    );

    expect(voteRes.executed).toBe(true);
    expect(voteRes.approval.status).toBe('APPROVED');
    expect(voteRes.approval.currentApprovals.length).toBe(2);

    // Ledger record MUST now be committed to REVOKED
    const updatedTarget = StorageService.getRegistrations().find(r => r.id === target.id);
    expect(updatedTarget?.status).toBe('REVOKED');

    const completedLog = StorageService.getAuditLogs().find(
      l => l.referenceId === result.approvalId && l.eventType === 'ADMIN_ACTION_COMPLETED'
    );
    expect(completedLog).toBeDefined();
  });
});
