/**
 * Formatting and Multi-Category Validation Utilities for VeraPlate
 */

import { APP_CONFIG } from '../config/appConfig';
import type { RegistrationStatus, VerificationCategory } from '../types';

export interface ValidationResult {
  isValid: boolean;
  normalized: string;
  categoryKey?: 'STANDARD' | 'BH_SERIES' | 'DIPLOMATIC' | 'DEFENSE' | 'TEMPORARY';
  categoryName?: string;
  errorMessage?: string;
  formatHint?: string;
}

/**
 * Clean and normalize a vehicle registration number input
 * Removes spaces, dashes, periods, and converts to uppercase
 */
export function normalizePlateNumber(input: string): string {
  if (!input) return '';
  return input.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

/**
 * Validate format according to multi-category Indian vehicle registration rules:
 * - Standard State/UT series (e.g., KA03AB1234, DL01C1234)
 * - Bharat Series (e.g., 22BH1234AA)
 * - Diplomatic Corps (e.g., 77CD1234, 01UN1234)
 * - Temporary / Commercial Trade (e.g., KA03TR1234)
 * - Defense / Armed Forces (e.g., 21D123456B)
 */
export function validatePlateFormat(input: string): ValidationResult {
  const normalized = normalizePlateNumber(input);

  if (!normalized) {
    return {
      isValid: false,
      normalized: '',
      errorMessage: 'Please enter a vehicle registration number.'
    };
  }

  if (normalized.length < 5 || normalized.length > 12) {
    return {
      isValid: false,
      normalized,
      errorMessage: `Registration number must be 6-11 characters (Received ${normalized.length} characters).`
    };
  }

  // Evaluate against configurable category rules
  for (const rule of APP_CONFIG.plateCategoryRules) {
    if (rule.regex.test(normalized)) {
      return {
        isValid: true,
        normalized,
        categoryKey: rule.key,
        categoryName: rule.name,
        formatHint: rule.hint
      };
    }
  }

  return {
    isValid: false,
    normalized,
    errorMessage: 'Syntax does not match standard state (e.g. KA03AB1234), BH series (e.g. 22BH1234AA), or diplomatic format.'
  };
}

/**
 * Pretty format a plate number with spaces for readability
 */
export function prettyFormatPlate(normalized: string): string {
  if (!normalized) return '';
  const clean = normalizePlateNumber(normalized);

  // 1. Bharat Series (YY BH #### XX)
  const bhMatch = clean.match(/^(\d{2})(BH)(\d{4})([A-Z]{1,2})$/);
  if (bhMatch) {
    return `${bhMatch[1]} ${bhMatch[2]} ${bhMatch[3]} ${bhMatch[4]}`;
  }

  // 2. Diplomatic (## CD ####)
  const dipMatch = clean.match(/^(\d{1,3})(CD|CC|UN)(\d{1,4})$/);
  if (dipMatch) {
    return `${dipMatch[1]} ${dipMatch[2]} ${dipMatch[3]}`;
  }

  // 3. Temporary (KA 03 TR 1234)
  const tempMatch = clean.match(/^([A-Z]{2})(\d{1,2})(TR|TC)(\d{4})$/);
  if (tempMatch) {
    return `${tempMatch[1]} ${tempMatch[2]} ${tempMatch[3]} ${tempMatch[4]}`;
  }

  // 4. Standard State Format (KA 03 AB 1234 or DL 1 C 1234)
  const stdMatch = clean.match(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{4})$/);
  if (stdMatch) {
    return [stdMatch[1], stdMatch[2], stdMatch[3], stdMatch[4]].filter(Boolean).join(' ');
  }

  return clean;
}

/**
 * Privacy-preserving masking of registration number
 * Keeps regional/category prefix context but masks unique identifier sequences
 * e.g., "KA 03 •••• 1234" or "22 BH •••• AA"
 */
export function maskPlateForPrivacy(normalized: string): string {
  if (!normalized || normalized.length < 5) return normalized;
  const clean = normalizePlateNumber(normalized);

  // Bharat Series
  const bhMatch = clean.match(/^(\d{2})(BH)(\d{4})([A-Z]{1,2})$/);
  if (bhMatch) {
    return `${bhMatch[1]} ${bhMatch[2]} •••• ${bhMatch[4]}`;
  }

  // Diplomatic
  const dipMatch = clean.match(/^(\d{1,3})(CD|CC|UN)(\d{1,4})$/);
  if (dipMatch) {
    return `${dipMatch[1]} ${dipMatch[2]} ••••`;
  }

  // Standard State Format
  const stdMatch = clean.match(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{4})$/);
  if (stdMatch) {
    return `${stdMatch[1]} ${stdMatch[2]} •••• ${stdMatch[4]}`;
  }

  return `${clean.slice(0, 4)}••••${clean.slice(-2)}`;
}

/**
 * Ensures any vehicle identifier string is rendered in masked form.
 * Preserves already-masked values (containing '•' or '*') and masks raw plates or short inputs.
 */
export function formatMaskedIdentifier(value?: string | null): string {
  const raw = (value || '').trim();
  if (!raw) return '••••••••';
  if (raw.includes('•') || raw.includes('*')) return raw;

  const clean = normalizePlateNumber(raw);
  if (!clean) return '••••••••';
  if (clean.length < 5) {
    return `${clean.slice(0, Math.min(2, clean.length))}••••`;
  }
  return maskPlateForPrivacy(clean);
}

/**
 * Normalizes a VerificationResult object for Verifier History rendering/storage
 * so raw registration numbers are never displayed in rows, details, or reports.
 */
export function sanitizeHistoryVerificationResult<
  T extends {
    maskedPlate?: string;
    inputNumberMasked?: string;
    registration_number?: string;
  }
>(item: T): T {
  const candidates = [item.maskedPlate, item.inputNumberMasked, item.registration_number];
  const alreadyMasked = candidates.find(
    (val): val is string => typeof val === 'string' && (val.includes('•') || val.includes('*'))
  );
  const masked = alreadyMasked ? alreadyMasked.trim() : formatMaskedIdentifier(candidates.find(Boolean));

  return {
    ...item,
    maskedPlate: masked,
    inputNumberMasked: masked,
    registration_number: masked,
  };
}

/**
 * Generate a deterministic salted cryptographic hash simulation for demonstration.
 * In production, the backend/consensus nodes verify verifiable commitments.
 */
export async function generatePrivacyHash(plate: string, nonce: string): Promise<string> {
  const message = `${plate.toUpperCase()}:${nonce}:VERAPLATE_SALT_2026`;
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoder = new TextEncoder();
      const data = encoder.encode(message);
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return '0x' + hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Handled below
  }

  // Fallback simple hash for headless/Node environments
  let hash = 0;
  for (let i = 0; i < message.length; i++) {
    hash = (hash << 5) - hash + message.charCodeAt(i);
    hash |= 0;
  }
  return `0x${Math.abs(hash).toString(16).padStart(16, '0')}e91b44c207a`;
}

/**
 * Format relative or full dates cleanly
 */
export function formatDate(isoString: string): string {
  if (!isoString) return '—';
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return isoString;
    return date.toLocaleDateString('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  } catch {
    return isoString;
  }
}

export function formatDateTime(isoString: string): string {
  if (!isoString) return '—';
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return isoString;
    return date.toLocaleString('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  } catch {
    return isoString;
  }
}

/**
 * Styling helpers for verification categories in Pinterest Pastel Palette
 */
export function getCategoryBadgeStyles(category: VerificationCategory): {
  bg: string;
  text: string;
  border: string;
  label: string;
} {
  switch (category) {
    case 'VALID':
      return {
        bg: 'bg-[#E3F2E6]',
        text: 'text-[#25603A]',
        border: 'border-[#A3D3AD]',
        label: 'VERIFIED'
      };
    case 'VERIFIED_MATCH':
      return {
        bg: 'bg-[#E3F2E6]',
        text: 'text-[#25603A]',
        border: 'border-[#A3D3AD]',
        label: 'MATCHED'
      };
    case 'VERIFIED_NOT_FOUND':
    case 'UNREGISTERED':
      return {
        bg: 'bg-[#FFF9DF]',
        text: 'text-[#40372F]',
        border: 'border-[#E9D8C7]',
        label: 'UNMATCHED'
      };
    case 'REVOKED':
      return {
        bg: 'bg-[#FCECE8]',
        text: 'text-[#9B1C1C]',
        border: 'border-[#F8B4B4]',
        label: 'REVOKED'
      };
    case 'SUSPICIOUS':
      return {
        bg: 'bg-[#FFF9DF]',
        text: 'text-[#713F12]',
        border: 'border-[#F5E56B]',
        label: 'SUSPENDED'
      };
    case 'SOURCE_UNAVAILABLE':
      return {
        bg: 'bg-[#DCEEFF]',
        text: 'text-[#1E429F]',
        border: 'border-[#B9DDF5]',
        label: 'SOURCE UNAVAILABLE'
      };
    case 'INVALID_FORMAT':
      return {
        bg: 'bg-[#FDF0EB]',
        text: 'text-[#C66247]',
        border: 'border-[#F4C6AD]',
        label: 'INVALID FORMAT'
      };
    case 'INCONCLUSIVE':
      return {
        bg: 'bg-[#FFF9DF]',
        text: 'text-[#713F12]',
        border: 'border-[#F5E56B]',
        label: 'INCONCLUSIVE'
      };
    case 'OCR_ERROR':
      return {
        bg: 'bg-[#DCEEFF]',
        text: 'text-[#40372F]',
        border: 'border-[#B9DDF5]',
        label: 'OCR ERROR'
      };
    default:
      return {
        bg: 'bg-[#F5F5F5]',
        text: 'text-[#82766B]',
        border: 'border-[#D1D1D1]',
        label: 'UNKNOWN'
      };
  }
}

/**
 * Styling helpers for administrative registration statuses in Pinterest Pastel Palette
 */
export function getStatusBadgeStyles(status: RegistrationStatus): {
  bg: string;
  text: string;
  border: string;
  label: string;
} {
  switch (status) {
    case 'ACTIVE':
      return {
        bg: 'bg-[#E3F2E6]',
        text: 'text-[#25603A]',
        border: 'border-[#A3D3AD]',
        label: 'Active'
      };
    case 'PENDING':
      return {
        bg: 'bg-[#DCEEFF]',
        text: 'text-[#40372F]',
        border: 'border-[#B9DDF5]',
        label: 'Pending Approval'
      };
    case 'SUSPENDED':
      return {
        bg: 'bg-[#FDF0EB]',
        text: 'text-[#8C3A27]',
        border: 'border-[#F4C6AD]',
        label: 'Suspended'
      };
    case 'REVOKED':
      return {
        bg: 'bg-[#FCECE8]',
        text: 'text-[#9B1C1C]',
        border: 'border-[#F8B4B4]',
        label: 'Revoked'
      };
    case 'NEEDS_REVIEW':
      return {
        bg: 'bg-[#FFF9DF]',
        text: 'text-[#713F12]',
        border: 'border-[#F5E56B]',
        label: 'Under Audit'
      };
    default:
      return {
        bg: 'bg-[#F5F5F5]',
        text: 'text-[#82766B]',
        border: 'border-[#D1D1D1]',
        label: 'Unknown Status'
      };
  }
}
