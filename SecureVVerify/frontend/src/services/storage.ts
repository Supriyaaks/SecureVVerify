/**
 * Storage Service for VeraPlate
 * Provides localStorage persistence with fallback to memory
 * Allows demo actions (adding vehicle, voting on approvals, verifications) to persist across page reloads
 */

import {
  RegistrationRecord,
  VerificationResult,
  PendingApproval,
  AuditEvent,
  ApiConfig
} from '../types';
import {
  INITIAL_REGISTRATIONS,
  INITIAL_VERIFICATIONS,
  INITIAL_APPROVALS,
  INITIAL_AUDIT_LOGS
} from '../data/mockData';
import { APP_CONFIG } from '../config/appConfig';

const KEYS = {
  REGISTRATIONS: 'veraplate_registrations_v1',
  VERIFICATIONS: 'veraplate_verifications_v1',
  APPROVALS: 'veraplate_approvals_v1',
  AUDIT: 'veraplate_audit_v1',
  CONFIG: 'veraplate_config_v1'
};

function safeGetItem<T>(key: string, defaultValue: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return defaultValue;
    return JSON.parse(raw) as T;
  } catch (e) {
    console.warn(`Failed to read ${key} from storage`, e);
    return defaultValue;
  }
}

function safeSetItem<T>(key: string, value: T): void {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch (e) {
    console.warn(`Failed to write ${key} to storage`, e);
  }
}

function safeRemoveItem(key: string): void {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.removeItem === 'function') {
      localStorage.removeItem(key);
    }
  } catch (e) {
    console.warn(`Failed to remove ${key} from storage`, e);
  }
}

export const StorageService = {
  // Registrations
  getRegistrations(): RegistrationRecord[] {
    return safeGetItem<RegistrationRecord[]>(KEYS.REGISTRATIONS, INITIAL_REGISTRATIONS);
  },

  saveRegistration(newRecord: RegistrationRecord): void {
    const records = this.getRegistrations();
    // Prepend new record
    const updated = [newRecord, ...records];
    safeSetItem(KEYS.REGISTRATIONS, updated);

    // Also write to audit log
    this.logAuditEvent({
      id: `AUD-${Date.now().toString().slice(-5)}`,
      timestamp: new Date().toISOString(),
      eventType: 'REGISTRATION_CREATED',
      actorRole: 'RTO_ADMIN',
      actorId: APP_CONFIG.demoOfficer.badgeNumber,
      referenceId: newRecord.id,
      summary: `Registered new record for ${newRecord.registrationNumber} (${newRecord.vehicleClass}, ${newRecord.issuingRto})`,
      operationStatus: 'SUCCESS',
      blockId: `BLK-${Math.floor(149000 + Math.random() * 1000)}`
    });
  },

  updateRegistrationStatus(
    id: string,
    newStatus: RegistrationRecord['status'],
    reason: string
  ): { updatedRecord?: RegistrationRecord; requiresApproval: boolean; approvalId?: string } {
    const records = this.getRegistrations();
    const record = records.find(r => r.id === id);
    if (!record) return { requiresApproval: false };

    // Sensitive status changes (REVOKED or SUSPENDED) require 2-of-3 multi-approval!
    if (newStatus === 'REVOKED' || newStatus === 'SUSPENDED') {
      const approvalId = `APPR-${Date.now().toString().slice(-4)}`;
      const newApproval: PendingApproval = {
        id: approvalId,
        actionType: newStatus === 'REVOKED' ? 'STATUS_REVOCATION' : 'STATUS_SUSPENSION',
        registrationNumber: record.registrationNumber,
        proposedBy: `${APP_CONFIG.demoOfficer.name} (${APP_CONFIG.demoOfficer.badgeNumber})`,
        proposerRole: APP_CONFIG.demoOfficer.designation,
        proposedAt: new Date().toISOString(),
        currentStatus: record.status,
        proposedStatus: newStatus,
        justification: reason || 'Administrative compliance audit.',
        requiredApprovals: APP_CONFIG.multiApprovalPolicy.requiredApprovals,
        totalApprovers: APP_CONFIG.multiApprovalPolicy.totalApprovers,
        currentApprovals: [APP_CONFIG.demoOfficer.id], // Proposer automatically casts 1st approval
        rejections: [],
        status: 'PENDING'
      };

      this.saveApproval(newApproval);

      this.logAuditEvent({
        id: `AUD-${Date.now().toString().slice(-5)}`,
        timestamp: new Date().toISOString(),
        eventType: 'REVOCATION_REQUESTED',
        actorRole: 'RTO_ADMIN',
        actorId: APP_CONFIG.demoOfficer.badgeNumber,
        referenceId: approvalId,
        summary: `Initiated multi-approval request for status change of ${record.registrationNumber} to ${newStatus} (1/2 Approvals)`,
        operationStatus: 'SUCCESS',
        blockId: `BLK-${Math.floor(149000 + Math.random() * 1000)}`
      });

      return { requiresApproval: true, approvalId };
    }

    // Direct update for standard adjustments
    const updatedRecord: RegistrationRecord = {
      ...record,
      status: newStatus,
      lastUpdated: new Date().toISOString(),
      flagReason: reason || record.flagReason
    };

    const updated = records.map(r => (r.id === id ? updatedRecord : r));
    safeSetItem(KEYS.REGISTRATIONS, updated);

    this.logAuditEvent({
      id: `AUD-${Date.now().toString().slice(-5)}`,
      timestamp: new Date().toISOString(),
      eventType: 'REGISTRATION_STATUS_CHANGED',
      actorRole: 'RTO_ADMIN',
      actorId: APP_CONFIG.demoOfficer.badgeNumber,
      referenceId: record.id,
      summary: `Updated registration ${record.registrationNumber} status to ${newStatus}. Reason: ${reason}`,
      operationStatus: 'SUCCESS',
      blockId: `BLK-${Math.floor(149000 + Math.random() * 1000)}`
    });

    return { updatedRecord, requiresApproval: false };
  },

  // Verifications History
  getVerifications(): VerificationResult[] {
    return safeGetItem<VerificationResult[]>(KEYS.VERIFICATIONS, INITIAL_VERIFICATIONS);
  },

  saveVerification(result: VerificationResult): void {
    const list = this.getVerifications();
    const updated = [result, ...list];
    safeSetItem(KEYS.VERIFICATIONS, updated);

    // Audit log
    this.logAuditEvent({
      id: `AUD-${Date.now().toString().slice(-5)}`,
      timestamp: new Date().toISOString(),
      eventType: 'VERIFICATION_REQUESTED',
      actorRole: 'PUBLIC_VERIFIER',
      actorId: 'CLIENT-SESSION',
      referenceId: result.id,
      summary: `Verified plate query (Category: ${result.category})`,
      operationStatus: result.category === 'VALID' ? 'SUCCESS' : result.category === 'REVOKED' || result.category === 'SUSPICIOUS' ? 'WARNING' : 'FAILED',
      blockId: result.blockReference?.transactionHash ? `TX-${result.blockReference.transactionHash.slice(0, 8)}` : undefined
    });
  },

  // Multi-Approval Requests
  getApprovals(): PendingApproval[] {
    return safeGetItem<PendingApproval[]>(KEYS.APPROVALS, INITIAL_APPROVALS);
  },

  saveApproval(approval: PendingApproval): void {
    const list = this.getApprovals();
    safeSetItem(KEYS.APPROVALS, [approval, ...list]);
  },

  castApprovalVote(
    approvalId: string,
    officerId: string,
    decision: 'APPROVE' | 'REJECT'
  ): { approval: PendingApproval; executed: boolean } {
    const list = this.getApprovals();
    const item = list.find(a => a.id === approvalId);
    if (!item) throw new Error('Approval request not found');

    if (decision === 'REJECT') {
      const updatedItem: PendingApproval = {
        ...item,
        status: 'REJECTED',
        rejections: Array.from(new Set([...item.rejections, officerId]))
      };
      safeSetItem(KEYS.APPROVALS, list.map(a => (a.id === approvalId ? updatedItem : a)));

      this.logAuditEvent({
        id: `AUD-${Date.now().toString().slice(-5)}`,
        timestamp: new Date().toISOString(),
        eventType: 'APPROVAL_REJECTED',
        actorRole: 'RTO_ADMIN',
        actorId: officerId,
        referenceId: approvalId,
        summary: `Voted REJECT on approval request for ${item.registrationNumber}`,
        operationStatus: 'WARNING'
      });

      return { approval: updatedItem, executed: false };
    }

    // Decision is APPROVE
    const updatedApprovers = Array.from(new Set([...item.currentApprovals, officerId]));
    const isThresholdReached = updatedApprovers.length >= item.requiredApprovals;

    const updatedItem: PendingApproval = {
      ...item,
      currentApprovals: updatedApprovers,
      status: isThresholdReached ? 'APPROVED' : 'PENDING'
    };

    safeSetItem(KEYS.APPROVALS, list.map(a => (a.id === approvalId ? updatedItem : a)));

    this.logAuditEvent({
      id: `AUD-${Date.now().toString().slice(-5)}`,
      timestamp: new Date().toISOString(),
      eventType: isThresholdReached ? 'ADMIN_ACTION_COMPLETED' : 'APPROVAL_SUBMITTED',
      actorRole: 'RTO_ADMIN',
      actorId: officerId,
      referenceId: approvalId,
      summary: isThresholdReached
        ? `Consensus threshold met (${updatedApprovers.length}/${item.requiredApprovals}). Applied ${item.proposedStatus} to ${item.registrationNumber}!`
        : `Officer ${officerId} submitted YES vote for ${item.registrationNumber} (${updatedApprovers.length}/${item.requiredApprovals})`,
      operationStatus: 'SUCCESS',
      blockId: `BLK-${Math.floor(149000 + Math.random() * 1000)}`
    });

    // If threshold reached, apply state change to registration!
    if (isThresholdReached) {
      const registrations = this.getRegistrations();
      const reg = registrations.find(r => r.registrationNumber === item.registrationNumber);
      if (reg) {
        reg.status = item.proposedStatus;
        reg.lastUpdated = new Date().toISOString();
        safeSetItem(KEYS.REGISTRATIONS, registrations);
      }
    }

    return { approval: updatedItem, executed: isThresholdReached };
  },

  // Audit Logs
  getAuditLogs(): AuditEvent[] {
    return safeGetItem<AuditEvent[]>(KEYS.AUDIT, INITIAL_AUDIT_LOGS);
  },

  logAuditEvent(event: AuditEvent): void {
    const logs = this.getAuditLogs();
    safeSetItem(KEYS.AUDIT, [event, ...logs]);
  },

  // API Configuration
  getApiConfig(): ApiConfig {
    const config = safeGetItem<ApiConfig>(KEYS.CONFIG, APP_CONFIG.defaultApiConfig);
    // Automatically heal outdated localStorage values that were saved with restrictive timeouts (e.g. 8000ms or 15000ms)
    if (!config.requestTimeoutMs || config.requestTimeoutMs < APP_CONFIG.defaultApiConfig.requestTimeoutMs) {
      config.requestTimeoutMs = APP_CONFIG.defaultApiConfig.requestTimeoutMs;
    }
    if (!config.baseUrl) {
      config.baseUrl = APP_CONFIG.defaultApiConfig.baseUrl;
    }
    return config;
  },

  saveApiConfig(config: ApiConfig): void {
    safeSetItem(KEYS.CONFIG, config);
  },

  // Reset to factory mock data
  resetAll(): void {
    safeRemoveItem(KEYS.REGISTRATIONS);
    safeRemoveItem(KEYS.VERIFICATIONS);
    safeRemoveItem(KEYS.APPROVALS);
    safeRemoveItem(KEYS.AUDIT);
    safeRemoveItem(KEYS.CONFIG);
  },

  resetToDefaults(): void {
    this.resetAll();
  }
};
