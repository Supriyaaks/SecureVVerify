/**
 * Central Configuration for SecureVVerify
 * Project: Blockchain-Based Detection of Invalid Vehicle Numbers While Preserving Privacy
 * Tagline: Trust. Verify. Protect.
 */

export interface PlateCategoryRule {
  key: 'STANDARD' | 'BH_SERIES' | 'DIPLOMATIC' | 'DEFENSE' | 'TEMPORARY';
  name: string;
  regex: RegExp;
  hint: string;
  example: string;
}

export const APP_CONFIG = {
  brandName: 'SecureVVerify',
  tagline: 'Trust. Verify. Protect.',
  subtagline: 'Blockchain-Based Detection of Invalid Vehicle Numbers While Preserving Privacy',
  version: '1.0.0',
  api: {
    baseUrl: (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_API_BASE_URL) || 'http://127.0.0.1:8001/api/v1',
    anprBaseUrl: (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_ANPR_API_URL) || 'http://127.0.0.1:8000',
    privacyBaseUrl: (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_PRIVACY_API_URL) || 'http://127.0.0.1:8002',
    gatewayBaseUrl: (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_GATEWAY_API_URL) || '/api/v1/gateway',
    requestTimeoutMs: 45000,
  },
  defaultApiConfig: {
    baseUrl: (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_API_BASE_URL) || 'http://127.0.0.1:8001/api/v1',
    anprBaseUrl: (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_ANPR_API_URL) || 'http://127.0.0.1:8000',
    privacyBaseUrl: (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_PRIVACY_API_URL) || 'http://127.0.0.1:8002',
    gatewayBaseUrl: (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_GATEWAY_API_URL) || '/api/v1/gateway',
    requestTimeoutMs: 45000,
  },
  demoOfficer: {
    id: 'admin',
    name: 'RTO Chief Administrator',
    designation: 'Senior Inspector',
    jurisdiction: 'KA-03 RTO Bangalore East',
    badgeNumber: 'RTO-ADMIN-01'
  },
  multiApprovalPolicy: {
    requiredApprovals: 2,
    totalApprovers: 3,
    description: '2-of-3 threshold consensus required for sensitive status changes (e.g. Revocation, Suspension).'
  },
  // Multi-Category Indian Registration Format Specifications
  plateCategoryRules: [
    {
      key: 'STANDARD',
      name: 'Standard State / UT Registration',
      regex: /^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/,
      hint: '2 State letters + 1-2 RTO digits + 0-3 series letters + 4 digits',
      example: 'KA03AB1234'
    },
    {
      key: 'BH_SERIES',
      name: 'Bharat Series (BH Series)',
      regex: /^[0-9]{2}BH[0-9]{4}[A-Z]{1,2}$/,
      hint: 'Year (2 digits) + BH + 4 digits + 1-2 letters',
      example: '22BH1234AA'
    },
    {
      key: 'DIPLOMATIC',
      name: 'Diplomatic / Consular Corps',
      regex: /^[0-9]{1,3}(CD|CC|UN)[0-9]{1,4}$/,
      hint: 'Country/Mission code + CD/CC/UN + vehicle sequence',
      example: '77CD1234'
    },
    {
      key: 'TEMPORARY',
      name: 'Temporary / Commercial Trade Certificate',
      regex: /^[A-Z]{2}[0-9]{1,2}(TR|TC)[0-9]{4}$/,
      hint: 'State code + RTO + TR/TC + 4 digits',
      example: 'KA03TR1234'
    },
    {
      key: 'DEFENSE',
      name: 'Defense / Armed Forces Vehicle',
      regex: /^[0-9]{2}[A-Z][0-9]{6}[A-Z]$/,
      hint: 'Procurement year + base letter + 6 digits + classification letter',
      example: '21D123456B'
    }
  ] as PlateCategoryRule[]
};
