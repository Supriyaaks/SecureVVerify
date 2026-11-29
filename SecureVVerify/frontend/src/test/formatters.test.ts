import { describe, it, expect } from 'vitest';
import {
  validatePlateFormat,
  normalizePlateNumber,
  prettyFormatPlate,
  maskPlateForPrivacy,
  generatePrivacyHash,
  formatDate
} from '../utils/formatters';

describe('Formatters & Plate Syntax Validation', () => {
  describe('normalizePlateNumber', () => {
    it('should strip spaces, hyphens, and convert lowercase to uppercase', () => {
      expect(normalizePlateNumber('ka-01-ab-1234')).toBe('KA01AB1234');
      expect(normalizePlateNumber('  DL  3C  AQ 4920 ')).toBe('DL3CAQ4920');
      expect(normalizePlateNumber('22 bh 1234 aa')).toBe('22BH1234AA');
    });
  });

  describe('validatePlateFormat', () => {
    it('should successfully validate standard state vehicle plates', () => {
      const res = validatePlateFormat('KA01AB1234');
      expect(res.isValid).toBe(true);
      expect(res.categoryKey).toBe('STANDARD');
    });

    it('should successfully validate Delhi 3-letter/series plates', () => {
      const res = validatePlateFormat('DL3CAQ4920');
      expect(res.isValid).toBe(true);
      expect(res.categoryKey).toBe('STANDARD');
    });

    it('should successfully validate Bharat Series (BH) registrations', () => {
      const res = validatePlateFormat('22BH1234AA');
      expect(res.isValid).toBe(true);
      expect(res.categoryKey).toBe('BH_SERIES');
    });

    it('should successfully validate Diplomatic Corp plates (CD/CC)', () => {
      const res = validatePlateFormat('77CD1234');
      expect(res.isValid).toBe(true);
      expect(res.categoryKey).toBe('DIPLOMATIC');
    });

    it('should reject invalid syntax', () => {
      const res1 = validatePlateFormat('1234ABCD');
      expect(res1.isValid).toBe(false);
      expect(res1.errorMessage).toBeDefined();

      const res2 = validatePlateFormat('KA99');
      expect(res2.isValid).toBe(false);

      const res3 = validatePlateFormat('');
      expect(res3.isValid).toBe(false);
    });
  });

  describe('prettyFormatPlate', () => {
    it('should format standard plates with clean spacing', () => {
      expect(prettyFormatPlate('KA01AB1234')).toBe('KA 01 AB 1234');
      expect(prettyFormatPlate('MH12DE1433')).toBe('MH 12 DE 1433');
    });

    it('should format Bharat Series plates with standard spacing', () => {
      expect(prettyFormatPlate('22BH1234AA')).toBe('22 BH 1234 AA');
    });

    it('should format Diplomatic plates with spacing', () => {
      expect(prettyFormatPlate('77CD1234')).toBe('77 CD 1234');
    });
  });

  describe('Privacy Preserving Formatting', () => {
    it('should mask plate characters while retaining jurisdiction code for screening', () => {
      const masked = maskPlateForPrivacy('KA01AB1234');
      expect(masked).toContain('KA 01');
      expect(masked).toContain('••••');
    });

    it('should generate a 64-character deterministic SHA-256 style commitment hash', async () => {
      const hash1 = await generatePrivacyHash('KA01AB1234', 'test-salt-1');
      const hash2 = await generatePrivacyHash('KA01AB1234', 'test-salt-1');
      const hash3 = await generatePrivacyHash('KA01AB1234', 'different-salt');

      expect(hash1.startsWith('0x')).toBe(true);
      expect(hash1).toBe(hash2);
      expect(hash1).not.toBe(hash3);
    });
  });

  describe('formatDate', () => {
    it('should format ISO date strings into readable human format', () => {
      const formatted = formatDate('2026-03-15');
      expect(formatted).toContain('2026');
      expect(formatted).toContain('Mar');
    });
  });
});
