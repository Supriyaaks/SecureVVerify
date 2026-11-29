import { ApiError, ServiceUnavailableError } from '../../services/api';
import type { GatewayVerificationLog } from '../../types';

export type ProposalBucket = 'ALL' | 'PENDING' | 'APPROVED' | 'EXECUTED' | 'FAILED_EXPIRED';

export function categorizeProposalStatus(row: GatewayVerificationLog): Exclude<ProposalBucket, 'ALL'> {
  const s = (row.blockchain_status || '').toUpperCase();
  if (row.blockchain_confirmed || s === 'CONFIRMED') {
    return 'EXECUTED';
  }
  if (['FAILED', 'EXPIRED', 'CANCELLED', 'REJECTED', 'ON_CHAIN_FAILED'].includes(s)) {
    return 'FAILED_EXPIRED';
  }
  if (['AWAITING_APPROVALS', 'READY_FOR_EXECUTION', 'TRANSACTION_SUBMITTED'].includes(s)) {
    return 'APPROVED';
  }
  return 'PENDING';
}

export function formatEpochSeconds(epochSeconds?: number | null): string {
  if (!epochSeconds || epochSeconds <= 0) return 'Not available';
  return new Date(epochSeconds * 1000).toLocaleString();
}

export function formatGovernanceApiError(err: unknown, fallback: string): string {
  if (err instanceof ServiceUnavailableError) {
    return 'Gateway or Blockchain Governance bridge is currently unreachable. Please retry when services are online.';
  }
  if (err instanceof ApiError) {
    if (err.statusCode === 401) {
      return 'Your session has expired or is invalid. Please sign in again to continue.';
    }
    if (err.statusCode === 403) {
      return err.detail || 'Access denied: your authenticated role or approver slot is not authorized for this action.';
    }
    if (err.statusCode === 409) {
      return err.detail || 'Governance conflict: verify 2-of-3 alignment, duplicate approval, or proposal expiry.';
    }
    if (err.statusCode === 502 || err.statusCode === 503 || err.statusCode === 504) {
      return err.detail || 'Blockchain Governance bridge is unavailable or timed out.';
    }
    return err.detail || fallback;
  }
  return (err as Error)?.message || fallback;
}

export function shortHex(val?: string | null, head = 10, tail = 8): string {
  if (!val) return '—';
  if (val.length <= head + tail + 3) return val;
  return `${val.slice(0, head)}...${val.slice(-tail)}`;
}
