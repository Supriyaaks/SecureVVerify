import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { VehicleVerificationReport } from '../components/verification/VehicleVerificationReport';
import { VerificationResultCard } from '../components/verification/VerificationResultCard';
import type { VerificationResult } from '../types';

describe('PART B, C & F: Formal Vehicle Verification Report & Print Isolation', () => {
  afterEach(() => {
    cleanup();
  });
  // Case 1: Valid Registered Vehicle
  it('Case 1: Renders formal report for VALID registered vehicle with green status and correct fields', () => {
    const validVehicleResult: VerificationResult = {
      id: 'REP-DL01HH18-VALID',
      timestamp: '2026-11-10T14:30:00Z',
      status: 'ACTIVE',
      statusCode: 200,
      protectedId: 'SHA256-a1b2c3d4e5f60718',
      maskedPlate: 'DL01HH18',
      registration_number: 'DL01HH18',
      verification_status: 'VALID',
      classification: 'VALID_VEHICLE',
      message: 'The vehicle registration is active and valid.',
      correlation_id: 'corr-dl01hh18-999',
      txReference: 'N/A',
      outcome: 'VALID_VEHICLE',
      authoritativeSource: 'State Transport Authority (Vehicle Registry Database)',
      isOfficialGovernmentSource: true,
      verificationMessage: 'The vehicle registration is active and valid.',
      traceableReference: 'corr-dl01hh18-999',
      inputMode: 'manual',
      permittedDetails: {
        vehicleClass: 'MOTOR CAR (LMV)',
        fuelType: 'PETROL',
        issuingRto: 'DELHI NORTH (DL-01)',
        registrationDate: '2018-05-12',
        fitnessExpiry: '2033-05-11',
        makeModel: 'MARUTI SWIFT',
        color: 'WHITE'
      }
    };

    const { container } = render(<VehicleVerificationReport result={validVehicleResult} />);

    // Confirm Times New Roman is used throughout
    const reportElem = container.querySelector('#formal-verification-report');
    expect(reportElem).toBeTruthy();
    expect(reportElem?.getAttribute('style')).toContain('Times New Roman');

    // Confirm Document Title & Subtitle
    expect(screen.getByText('VEHICLE REGISTRATION VERIFICATION REPORT')).toBeTruthy();
    expect(screen.getByText('SecureVVerify — Official Verification Record')).toBeTruthy();

    // Confirm Green Status Verdict
    expect(screen.getByText('REGISTRATION STATUS: VALID & ACTIVE')).toBeTruthy();
    expect(screen.getAllByText('VALID / ACTIVE').length).toBeGreaterThan(0);

    // Confirm Actual Vehicle Fields returned
    expect(screen.getAllByText('DL01HH18').length).toBeGreaterThan(0);
    expect(screen.getByText('MARUTI')).toBeTruthy();
    expect(screen.getByText('SWIFT')).toBeTruthy();
    expect(screen.getByText('MOTOR CAR (LMV)')).toBeTruthy();
    expect(screen.getByText('PETROL')).toBeTruthy();
    expect(screen.getByText('DELHI NORTH (DL-01)')).toBeTruthy();
    expect(screen.getByText('2018-05-12')).toBeTruthy();
    expect(screen.getAllByText('2033-05-11').length).toBeGreaterThan(0);

    // Confirm Statutory Declaration in Footer
    expect(screen.getByText('This report reflects the vehicle information returned by the connected vehicle registry at the time of verification.')).toBeTruthy();
    expect(screen.getByText('Page 1 of 1')).toBeTruthy();

    // Confirm NO OCR fields for manual entry
    expect(screen.queryByText('OCR Recognition Confidence:')).toBeNull();
    expect(screen.queryByText('Plate Detection Confidence:')).toBeNull();
  });

  // Case 2: Revoked Vehicle
  it('Case 2: Renders formal report for REVOKED vehicle with amber status styling', () => {
    const revokedResult: VerificationResult = {
      id: 'REP-PB22XS9653-REVOKED',
      timestamp: '2026-11-10T14:35:00Z',
      status: 'REVOKED',
      statusCode: 200,
      protectedId: 'SHA256-b2c3d4e5f6071829',
      maskedPlate: 'PB22XS9653',
      registration_number: 'PB22XS9653',
      verification_status: 'REVOKED',
      classification: 'REVOKED_REGISTRATION',
      message: 'The vehicle registration has been revoked.',
      correlation_id: 'corr-pb22xs9653-777',
      txReference: 'N/A',
      outcome: 'REVOKED_REGISTRATION',
      authoritativeSource: 'State Transport Authority (Vehicle Registry Database)',
      isOfficialGovernmentSource: true,
      verificationMessage: 'The vehicle registration has been revoked.',
      traceableReference: 'corr-pb22xs9653-777',
      inputMode: 'manual'
    };

    render(<VehicleVerificationReport result={revokedResult} />);

    // Confirm Amber Verdict Styling
    expect(screen.getByText('REGISTRATION STATUS: FORMALLY REVOKED')).toBeTruthy();
    expect(screen.getAllByText('REVOKED').length).toBeGreaterThan(0);
    expect(screen.getByText('MATCH CONFIRMED (REVOKED) — Vehicle record found with enforcement revocation order')).toBeTruthy();
    expect(screen.getAllByText('PB22XS9653').length).toBeGreaterThan(0);

    // Confirm unavailable vehicle fields are cleanly omitted (not displaying empty or invented fields)
    expect(screen.queryByText('Manufacturer / Make:')).toBeNull();
    expect(screen.queryByText('Fuel Type:')).toBeNull();
  });

  // Case 3: Expired / Invalid Vehicle
  it('Case 3: Renders formal report for EXPIRED vehicle with red status styling', () => {
    const expiredResult: VerificationResult = {
      id: 'REP-KA45RD1849-EXPIRED',
      timestamp: '2026-11-10T14:40:00Z',
      status: 'EXPIRED',
      statusCode: 200,
      protectedId: 'SHA256-c3d4e5f60718293a',
      maskedPlate: 'KA45RD1849',
      registration_number: 'KA45RD1849',
      verification_status: 'INVALID',
      classification: 'INVALID_REGISTRATION',
      message: 'The vehicle registration has expired.',
      correlation_id: 'corr-ka45rd1849-444',
      txReference: 'N/A',
      outcome: 'INVALID_REGISTRATION',
      authoritativeSource: 'State Transport Authority (Vehicle Registry Database)',
      isOfficialGovernmentSource: true,
      verificationMessage: 'The vehicle registration has expired.',
      traceableReference: 'corr-ka45rd1849-444',
      inputMode: 'manual',
      permittedDetails: {
        fitnessExpiry: '2023-01-15',
        vehicleClass: 'COMMERCIAL GOODS (HMV)'
      }
    };

    render(<VehicleVerificationReport result={expiredResult} />);

    // Confirm Red Verdict Styling for Expired / Invalid
    expect(screen.getByText('REGISTRATION STATUS: EXPIRED / INVALID')).toBeTruthy();
    expect(screen.getByText('MATCH CONFIRMED (EXPIRED) — Vehicle record found with expired or invalid status')).toBeTruthy();
    expect(screen.getAllByText('2023-01-15').length).toBeGreaterThan(0);
    expect(screen.getByText('COMMERCIAL GOODS (HMV)')).toBeTruthy();

    // Confirm absent fields are cleanly omitted (not showing empty or invented data)
    expect(screen.queryByText('Fuel Type:')).toBeNull();
    expect(screen.queryByText('Manufacturer / Make:')).toBeNull();
  });

  // Case 4: Unregistered / Not Found Vehicle
  it('Case 4: Renders formal report for UNREGISTERED vehicle with red status styling and omitted fields', () => {
    const unregisteredResult: VerificationResult = {
      id: 'REP-KA01AB9999-NOTFOUND',
      timestamp: '2026-11-10T14:45:00Z',
      status: 'NOT_FOUND',
      statusCode: 200,
      protectedId: 'SHA256-d4e5f60718293a4b',
      maskedPlate: 'KA01AB9999',
      registration_number: 'KA01AB9999',
      verification_status: 'NOT_FOUND',
      classification: 'UNREGISTERED_VEHICLE',
      message: 'No record found for this registration number.',
      correlation_id: 'corr-ka01ab9999-111',
      txReference: 'N/A',
      outcome: 'UNREGISTERED_VEHICLE',
      authoritativeSource: 'State Transport Authority (Vehicle Registry Database)',
      isOfficialGovernmentSource: true,
      verificationMessage: 'No record found for this registration number.',
      traceableReference: 'corr-ka01ab9999-111',
      inputMode: 'manual'
    };

    render(<VehicleVerificationReport result={unregisteredResult} />);

    expect(screen.getByText('REGISTRATION STATUS: UNREGISTERED / NOT FOUND')).toBeTruthy();
    expect(screen.getAllByText('NOT FOUND / UNREGISTERED').length).toBeGreaterThan(0);
    expect(screen.getByText('NO RECORD FOUND — Registration number does not exist in authoritative registry')).toBeTruthy();
    expect(screen.getByText('No record found for this registration number.')).toBeTruthy();

    // Confirm no empty fields or fake specifications are invented
    expect(screen.queryByText('Manufacturer / Make:')).toBeNull();
    expect(screen.queryByText('Fuel Type:')).toBeNull();
  });

  // Case 5: OCR-based Verification
  it('Case 5: Renders formal report for OCR-based verification showing actual OCR and Detection confidence', () => {
    const ocrResult: VerificationResult = {
      id: 'REP-OCR-DL01HH18',
      timestamp: '2026-11-10T14:50:00Z',
      status: 'ACTIVE',
      statusCode: 200,
      protectedId: 'SHA256-e5f60718293a4b5c',
      maskedPlate: 'DL01HH18',
      registration_number: 'DL01HH18',
      verification_status: 'VALID',
      classification: 'VALID_VEHICLE',
      message: 'The vehicle registration is active and valid.',
      correlation_id: 'corr-ocr-888',
      txReference: 'N/A',
      outcome: 'VALID_VEHICLE',
      authoritativeSource: 'State Transport Authority (Vehicle Registry Database)',
      isOfficialGovernmentSource: true,
      verificationMessage: 'The vehicle registration is active and valid.',
      traceableReference: 'corr-ocr-888',
      inputMode: 'ocr',
      ocrDetails: {
        extractedText: 'DL01HH18',
        normalizedPlate: 'DL01HH18',
        confidence: 0.964,
        isBlurryOrLowQuality: false,
        plates: [
          {
            plate_index: 0,
            plate_text: 'DL01HH18',
            detection_confidence: 0.982,
            ocr_confidence: 0.964,
            bounding_box: [120, 240, 480, 310]
          }
        ]
      }
    };

    render(<VehicleVerificationReport result={ocrResult} />);

    // Verify OCR fields are present
    expect(screen.getAllByText('Optical Character Recognition (ANPR / OCR)').length).toBeGreaterThan(0);
    expect(screen.getByText('OCR Extracted Number:')).toBeTruthy();
    expect(screen.getByText('OCR Recognition Confidence:')).toBeTruthy();
    expect(screen.getByText('96.4%')).toBeTruthy();
    expect(screen.getByText('Plate Detection Confidence:')).toBeTruthy();
    expect(screen.getByText('98.2%')).toBeTruthy();
  });

  // Case 6: Print Isolation in VerificationResultCard
  it('Case 6: Confirms VerificationResultCard isolates formal report for print with no-print on card and print-only on report', () => {
    const sampleResult: VerificationResult = {
      id: 'REP-SAMPLE-01',
      timestamp: '2026-11-10T14:55:00Z',
      status: 'ACTIVE',
      statusCode: 200,
      protectedId: 'SHA256-sample-hash',
      maskedPlate: 'KA03AB1234',
      registration_number: 'KA03AB1234',
      verification_status: 'VALID',
      classification: 'VALID_VEHICLE',
      message: 'Vehicle registration active.',
      correlation_id: 'corr-sample-1',
      txReference: 'N/A',
      outcome: 'VALID_VEHICLE',
      authoritativeSource: 'State Transport Authority',
      isOfficialGovernmentSource: true,
      verificationMessage: 'Vehicle registration active.',
      traceableReference: 'corr-sample-1',
      inputMode: 'manual'
    };

    const { container } = render(<VerificationResultCard result={sampleResult} />);

    // On-screen dashboard card is marked with no-print
    const noPrintCard = container.querySelector('.card-elegant.no-print');
    expect(noPrintCard).toBeTruthy();

    // Dedicated formal report is in print-only container
    const printOnlyContainer = container.querySelector('.print-only');
    expect(printOnlyContainer).toBeTruthy();

    // Inside print-only container is the dedicated VehicleVerificationReport
    const formalReport = printOnlyContainer?.querySelector('#formal-verification-report');
    expect(formalReport).toBeTruthy();
  });
});
