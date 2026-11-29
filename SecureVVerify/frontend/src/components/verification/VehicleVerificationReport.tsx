import React from 'react';
import type { VerificationResult } from '../../types';

interface VehicleVerificationReportProps {
  result: VerificationResult;
}

export const VehicleVerificationReport: React.FC<VehicleVerificationReportProps> = ({ result }) => {
  const status = (result.verification_status || result.status || 'UNKNOWN').toUpperCase();
  const classification = result.classification || '';
  const isOcr = result.inputMode === 'ocr';

  // Determine formal status styling and description
  const getFormalStatusVerdict = () => {
    if (['ACTIVE', 'VALID', 'CONFIRMED', 'VERIFIED'].includes(status)) {
      return {
        label: 'VALID / ACTIVE',
        resultHeader: 'REGISTRATION STATUS: VALID & ACTIVE',
        databaseMatch: 'MATCH CONFIRMED — Record active and verified in state vehicle registry',
        borderColor: '#16A34A', // Green
        bgColor: '#F0FDF4',
        textColor: '#166534',
        explanation: result.message || result.verificationMessage || 'Vehicle registration is active and officially confirmed in the authoritative registry.'
      };
    } else if (['REVOKED'].includes(status) || classification === 'REVOKED_REGISTRATION') {
      return {
        label: 'REVOKED',
        resultHeader: 'REGISTRATION STATUS: FORMALLY REVOKED',
        databaseMatch: 'MATCH CONFIRMED (REVOKED) — Vehicle record found with enforcement revocation order',
        borderColor: '#D97706', // Amber
        bgColor: '#FFFBEB',
        textColor: '#92400E',
        explanation: result.message || result.verificationMessage || 'Vehicle registration has been revoked by transport enforcement order. Operation on public roadways is prohibited.'
      };
    } else if (['EXPIRED', 'INVALID', 'FAILED', 'REJECTED'].includes(status) || classification === 'INVALID_REGISTRATION') {
      return {
        label: 'EXPIRED / INVALID',
        resultHeader: 'REGISTRATION STATUS: EXPIRED / INVALID',
        databaseMatch: 'MATCH CONFIRMED (EXPIRED) — Vehicle record found with expired or invalid status',
        borderColor: '#DC2626', // Red
        bgColor: '#FEF2F2',
        textColor: '#991B1B',
        explanation: result.message || result.verificationMessage || 'Vehicle registration or certificate of fitness has expired according to official records.'
      };
    } else if (['UNREGISTERED', 'NOT_FOUND', 'VERIFIED_NOT_FOUND', 'UNKNOWN'].includes(status) || classification === 'UNREGISTERED_VEHICLE') {
      return {
        label: 'NOT FOUND / UNREGISTERED',
        resultHeader: 'REGISTRATION STATUS: UNREGISTERED / NOT FOUND',
        databaseMatch: 'NO RECORD FOUND — Registration number does not exist in authoritative registry',
        borderColor: '#DC2626', // Red
        bgColor: '#FEF2F2',
        textColor: '#991B1B',
        explanation: result.message || result.verificationMessage || 'No matching record exists for this registration number in the state vehicle database.'
      };
    } else if (['MALFORMED', 'INVALID_FORMAT', 'INVALID_STRUCTURE'].includes(status) || classification === 'INVALID_STRUCTURE' || classification === 'OCR_EXTRACTION_FAILED') {
      return {
        label: 'MALFORMED SYNTAX',
        resultHeader: 'REGISTRATION STATUS: MALFORMED / INVALID SYNTAX',
        databaseMatch: 'SYNTAX REJECTED — Number structure does not comply with standardized Indian vehicle registration rules',
        borderColor: '#DC2626', // Red
        bgColor: '#FEF2F2',
        textColor: '#991B1B',
        explanation: result.message || result.verificationMessage || 'The input registration identifier does not conform to standardized national format specifications.'
      };
    } else {
      return {
        label: 'DATABASE ERROR',
        resultHeader: 'REGISTRATION STATUS: DATABASE / SERVICE ERROR',
        databaseMatch: 'QUERY FAILED — Authoritative vehicle registry database is unreachable or returned an error',
        borderColor: '#DC2626', // Red
        bgColor: '#FEF2F2',
        textColor: '#991B1B',
        explanation: result.message || result.verificationMessage || 'Unable to complete verification due to authoritative database connectivity failure.'
      };
    }
  };

  const verdict = getFormalStatusVerdict();

  // Extraction of genuine returned vehicle details (Strict: Omit empty/undefined fields)
  const rawResult = result as unknown as Record<string, unknown>;
  const details = result.permittedDetails || {};
  const anyVehicle = rawResult.vehicle as Record<string, unknown> | undefined;

  const registrationNumber: string = String(result.maskedPlate || result.registration_number || '');
  const make: string = String(details.makeModel?.split(' ')[0] || rawResult.brand || anyVehicle?.brand || '');
  const model: string = String(details.makeModel?.split(' ').slice(1).join(' ') || rawResult.model || anyVehicle?.sub_type || '');
  const vehicleClass: string = String(details.vehicleClass || rawResult.vehicleClass || rawResult.category || anyVehicle?.category || '');
  const fuelType: string = String(details.fuelType || rawResult.fuelType || rawResult.fuel_type || anyVehicle?.fuel_type || '');
  const color: string = String(details.color || rawResult.color || anyVehicle?.color || '');
  const registrationDate: string = String(details.registrationDate || rawResult.registration_date || anyVehicle?.registration_date || '');
  const issuingRto: string = String(details.issuingRto || rawResult.issuingRto || rawResult.rto_office || anyVehicle?.rto_office || '');
  const fitnessExpiry: string = String(details.fitnessExpiry || rawResult.fitness_expiry || rawResult.expiry_date || '');
  const engineCc: string = (rawResult.engine_cc || anyVehicle?.engine_cc) ? String(rawResult.engine_cc || anyVehicle?.engine_cc) : '';
  const emissionNorm: string = (rawResult.emission_norm || anyVehicle?.emission_norm) ? String(rawResult.emission_norm || anyVehicle?.emission_norm) : '';

  // Build clean list of actually present vehicle fields
  const vehicleFields: Array<{ label: string; value: string }> = [];
  if (registrationNumber) vehicleFields.push({ label: 'Registration Number', value: String(registrationNumber) });
  if (make) vehicleFields.push({ label: 'Manufacturer / Make', value: String(make) });
  if (model) vehicleFields.push({ label: 'Model', value: String(model) });
  if (vehicleClass) vehicleFields.push({ label: 'Vehicle Class', value: String(vehicleClass) });
  if (fuelType) vehicleFields.push({ label: 'Fuel Type', value: String(fuelType) });
  if (color) vehicleFields.push({ label: 'Colour', value: String(color) });
  if (registrationDate) vehicleFields.push({ label: 'Registration Date', value: String(registrationDate) });
  if (issuingRto) vehicleFields.push({ label: 'Registering RTO', value: String(issuingRto) });
  if (fitnessExpiry) vehicleFields.push({ label: 'Fitness / Validity Expiry', value: String(fitnessExpiry) });
  if (engineCc) vehicleFields.push({ label: 'Engine Capacity', value: `${engineCc} cc` });
  if (emissionNorm) vehicleFields.push({ label: 'Emission Norm', value: String(emissionNorm) });

  // OCR details (Strict: Only show when OCR was used and data exists)
  const ocrText: string = String(result.ocrDetails?.extractedText || rawResult.ocr_extracted_text || (isOcr ? registrationNumber : '') || '');
  const rawOcrConf = result.ocrDetails?.confidence ?? (rawResult.ocr_confidence as number | undefined);
  const ocrConf: string = rawOcrConf !== undefined
    ? `${(Number(rawOcrConf) * (Number(rawOcrConf) <= 1 ? 100 : 1)).toFixed(1)}%`
    : '';

  const rawDetectConf = result.ocrDetails?.plates?.[0]?.detection_confidence ?? (rawResult.detection_confidence as number | undefined);
  const detectConf: string = rawDetectConf !== undefined
    ? `${(Number(rawDetectConf) * (Number(rawDetectConf) <= 1 ? 100 : 1)).toFixed(1)}%`
    : '';

  const reportId = result.correlation_id || result.id || '';
  const timestampStr = result.timestamp ? new Date(result.timestamp).toUTCString() : new Date().toUTCString();

  return (
    <div
      id="formal-verification-report"
      className="formal-report-document bg-white text-gray-900 mx-auto"
      style={{
        fontFamily: '"Times New Roman", Times, Georgia, serif',
        color: '#111827',
        backgroundColor: '#FFFFFF',
        maxWidth: '210mm',
        minHeight: '297mm',
        padding: '16mm 20mm',
        boxSizing: 'border-box',
        lineHeight: 1.45,
        fontSize: '11pt'
      }}
    >
      {/* 1. DOCUMENT HEADER / FORMAL LETTERHEAD */}
      <div style={{ textAlign: 'center', borderBottom: '2px solid #C4B5FD', paddingBottom: '10px', marginBottom: '14px' }}>
        <p style={{ margin: '0 0 4px 0', fontSize: '9pt', letterSpacing: '1.5px', textTransform: 'uppercase', color: '#4C1D95', fontWeight: 'bold' }}>
          State Transport Authority • Department of Motor Vehicles
        </p>
        <h1 style={{ margin: '0', fontSize: '18pt', fontWeight: 'bold', color: '#2E1065', letterSpacing: '0.5px' }}>
          VEHICLE REGISTRATION VERIFICATION REPORT
        </h1>
        <p style={{ margin: '4px 0 0 0', fontSize: '11pt', fontStyle: 'italic', color: '#581C87' }}>
          SecureVVerify — Official Verification Record
        </p>
        <p style={{ margin: '2px 0 0 0', fontSize: '8.5pt', color: '#6B7280' }}>
          Confidential Administrative Verification Record • Issued for Statutory Regulatory Compliance
        </p>
      </div>

      {/* 2. REPORT INFORMATION SECTION */}
      <div style={{ marginBottom: '12px' }}>
        <div
          style={{
            backgroundColor: '#F5EEFD',
            borderLeft: '4px solid #6D28D9',
            borderTop: '1px solid #E9D5FF',
            borderRight: '1px solid #E9D5FF',
            borderBottom: '1px solid #E9D5FF',
            padding: '4px 8px',
            marginBottom: '6px'
          }}
        >
          <span style={{ fontSize: '11pt', fontWeight: 'bold', color: '#3B0764', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            1. Report Information
          </span>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10pt' }}>
          <tbody>
            <tr style={{ borderBottom: '1px solid #EDE9FE' }}>
              <td style={{ width: '25%', padding: '4px 6px', fontWeight: 'bold', color: '#4B5563' }}>Report Reference ID:</td>
              <td style={{ width: '35%', padding: '4px 6px', fontFamily: '"Courier New", Courier, monospace', fontSize: '9.5pt' }}>
                {reportId || 'SVV-GEN-' + Math.abs(registrationNumber.split('').reduce((a, b) => ((a << 5) - a) + b.charCodeAt(0), 0))}
              </td>
              <td style={{ width: '20%', padding: '4px 6px', fontWeight: 'bold', color: '#4B5563' }}>Issuance Date/Time:</td>
              <td style={{ width: '20%', padding: '4px 6px' }}>{timestampStr}</td>
            </tr>
            <tr style={{ borderBottom: '1px solid #EDE9FE' }}>
              <td style={{ padding: '4px 6px', fontWeight: 'bold', color: '#4B5563' }}>Verification Method:</td>
              <td style={{ padding: '4px 6px' }}>
                {isOcr ? 'Optical Character Recognition (ANPR / OCR)' : 'Manual Registry Entry'}
              </td>
              <td style={{ padding: '4px 6px', fontWeight: 'bold', color: '#4B5563' }}>Issuing Authority:</td>
              <td style={{ padding: '4px 6px' }}>State Transport Registry</td>
            </tr>
            <tr style={{ borderBottom: '1px solid #EDE9FE' }}>
              <td style={{ padding: '4px 6px', fontWeight: 'bold', color: '#4B5563' }}>Registry Database Node:</td>
              <td style={{ padding: '4px 6px' }}>Authoritative Supabase State Ledger</td>
              <td style={{ padding: '4px 6px', fontWeight: 'bold', color: '#4B5563' }}>Formal Result:</td>
              <td style={{ padding: '4px 6px', fontWeight: 'bold', color: verdict.textColor }}>
                {verdict.label}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* 3. FINAL RESULT VERDICT (PROMINENT FORMAL BOX) */}
      <div
        style={{
          border: `2px solid ${verdict.borderColor}`,
          backgroundColor: verdict.bgColor,
          borderRadius: '4px',
          padding: '8px 12px',
          marginBottom: '14px'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
          <span style={{ fontSize: '12pt', fontWeight: 'bold', color: verdict.textColor, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            {verdict.resultHeader}
          </span>
          <span
            style={{
              fontSize: '10pt',
              fontWeight: 'bold',
              border: `1px solid ${verdict.borderColor}`,
              padding: '1px 8px',
              backgroundColor: '#FFFFFF',
              color: verdict.textColor,
              borderRadius: '2px'
            }}
          >
            {verdict.label}
          </span>
        </div>
        <p style={{ margin: '0', fontSize: '10.5pt', color: '#1F2937', lineHeight: 1.35 }}>
          {verdict.explanation}
        </p>
      </div>

      {/* 4. VEHICLE DETAILS SECTION */}
      <div style={{ marginBottom: '12px' }}>
        <div
          style={{
            backgroundColor: '#F5EEFD',
            borderLeft: '4px solid #6D28D9',
            borderTop: '1px solid #E9D5FF',
            borderRight: '1px solid #E9D5FF',
            borderBottom: '1px solid #E9D5FF',
            padding: '4px 8px',
            marginBottom: '6px'
          }}
        >
          <span style={{ fontSize: '11pt', fontWeight: 'bold', color: '#3B0764', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            2. Authoritative Vehicle Details
          </span>
        </div>

        {vehicleFields.length > 0 ? (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10pt' }}>
            <tbody>
              {Array.from({ length: Math.ceil(vehicleFields.length / 2) }).map((_, rowIndex) => {
                const f1 = vehicleFields[rowIndex * 2];
                const f2 = vehicleFields[rowIndex * 2 + 1];
                return (
                  <tr key={rowIndex} style={{ borderBottom: '1px solid #EDE9FE' }}>
                    <td style={{ width: '22%', padding: '4px 6px', fontWeight: 'bold', color: '#4B5563' }}>
                      {f1.label}:
                    </td>
                    <td style={{ width: '28%', padding: '4px 6px', color: '#111827', fontWeight: f1.label === 'Registration Number' ? 'bold' : 'normal' }}>
                      {f1.value}
                    </td>
                    <td style={{ width: '22%', padding: '4px 6px', fontWeight: 'bold', color: '#4B5563' }}>
                      {f2 ? `${f2.label}:` : ''}
                    </td>
                    <td style={{ width: '28%', padding: '4px 6px', color: '#111827' }}>
                      {f2 ? f2.value : ''}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div style={{ padding: '8px 12px', border: '1px solid #EDE9FE', fontSize: '9.5pt', color: '#6B7280', fontStyle: 'italic', backgroundColor: '#FAFAFA' }}>
            No vehicle specification attributes were returned by the vehicle registry for this record.
          </div>
        )}
      </div>

      {/* 5. REGISTRATION VERIFICATION AUDIT */}
      <div style={{ marginBottom: '12px' }}>
        <div
          style={{
            backgroundColor: '#F5EEFD',
            borderLeft: '4px solid #6D28D9',
            borderTop: '1px solid #E9D5FF',
            borderRight: '1px solid #E9D5FF',
            borderBottom: '1px solid #E9D5FF',
            padding: '4px 8px',
            marginBottom: '6px'
          }}
        >
          <span style={{ fontSize: '11pt', fontWeight: 'bold', color: '#3B0764', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            3. Registration Verification Audit
          </span>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10pt' }}>
          <tbody>
            <tr style={{ borderBottom: '1px solid #EDE9FE' }}>
              <td style={{ width: '30%', padding: '4px 6px', fontWeight: 'bold', color: '#4B5563' }}>Database Match Finding:</td>
              <td style={{ width: '70%', padding: '4px 6px', fontWeight: 'bold', color: '#111827' }}>
                {verdict.databaseMatch}
              </td>
            </tr>
            <tr style={{ borderBottom: '1px solid #EDE9FE' }}>
              <td style={{ padding: '4px 6px', fontWeight: 'bold', color: '#4B5563' }}>Official Registry Status:</td>
              <td style={{ padding: '4px 6px', fontWeight: 'bold', color: verdict.textColor }}>
                {status} {classification ? `(${classification})` : ''}
              </td>
            </tr>
            {fitnessExpiry && (
              <tr style={{ borderBottom: '1px solid #EDE9FE' }}>
                <td style={{ padding: '4px 6px', fontWeight: 'bold', color: '#4B5563' }}>Validity / Expiry Date:</td>
                <td style={{ padding: '4px 6px' }}>{fitnessExpiry}</td>
              </tr>
            )}
            {result.protectedId && (
              <tr style={{ borderBottom: '1px solid #EDE9FE' }}>
                <td style={{ padding: '4px 6px', fontWeight: 'bold', color: '#4B5563' }}>Privacy Commitment Hash:</td>
                <td style={{ padding: '4px 6px', fontFamily: '"Courier New", Courier, monospace', fontSize: '9pt', color: '#374151' }}>
                  {result.protectedId}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* 6. VERIFICATION DETAILS (ONLY RELEVANT FIELDS) */}
      <div style={{ marginBottom: '14px' }}>
        <div
          style={{
            backgroundColor: '#F5EEFD',
            borderLeft: '4px solid #6D28D9',
            borderTop: '1px solid #E9D5FF',
            borderRight: '1px solid #E9D5FF',
            borderBottom: '1px solid #E9D5FF',
            padding: '4px 8px',
            marginBottom: '6px'
          }}
        >
          <span style={{ fontSize: '11pt', fontWeight: 'bold', color: '#3B0764', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            4. Verification Execution Details
          </span>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10pt' }}>
          <tbody>
            <tr style={{ borderBottom: '1px solid #EDE9FE' }}>
              <td style={{ width: '30%', padding: '4px 6px', fontWeight: 'bold', color: '#4B5563' }}>Execution Mode:</td>
              <td style={{ width: '70%', padding: '4px 6px' }}>
                {isOcr ? 'Automated Optical Character Recognition (ANPR / OCR)' : 'Manual Keyboard Entry'}
              </td>
            </tr>
            <tr style={{ borderBottom: '1px solid #EDE9FE' }}>
              <td style={{ padding: '4px 6px', fontWeight: 'bold', color: '#4B5563' }}>Execution Timestamp:</td>
              <td style={{ padding: '4px 6px' }}>{timestampStr}</td>
            </tr>

            {/* Strict: Only display OCR-related fields when OCR was actually used */}
            {isOcr && ocrText && (
              <tr style={{ borderBottom: '1px solid #EDE9FE' }}>
                <td style={{ padding: '4px 6px', fontWeight: 'bold', color: '#4B5563' }}>OCR Extracted Number:</td>
                <td style={{ padding: '4px 6px', fontWeight: 'bold', fontFamily: '"Courier New", Courier, monospace' }}>
                  {ocrText}
                </td>
              </tr>
            )}
            {isOcr && ocrConf && (
              <tr style={{ borderBottom: '1px solid #EDE9FE' }}>
                <td style={{ padding: '4px 6px', fontWeight: 'bold', color: '#4B5563' }}>OCR Recognition Confidence:</td>
                <td style={{ padding: '4px 6px' }}>{ocrConf}</td>
              </tr>
            )}
            {isOcr && detectConf && (
              <tr style={{ borderBottom: '1px solid #EDE9FE' }}>
                <td style={{ padding: '4px 6px', fontWeight: 'bold', color: '#4B5563' }}>Plate Detection Confidence:</td>
                <td style={{ padding: '4px 6px' }}>{detectConf}</td>
              </tr>
            )}

            {result.correlation_id && (
              <tr style={{ borderBottom: '1px solid #EDE9FE' }}>
                <td style={{ padding: '4px 6px', fontWeight: 'bold', color: '#4B5563' }}>Session Correlation ID:</td>
                <td style={{ padding: '4px 6px', fontFamily: '"Courier New", Courier, monospace', fontSize: '9pt', color: '#4B5563' }}>
                  {result.correlation_id}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* 7. FORMAL STATEMENT & SIGN-OFF FOOTER */}
      <div
        style={{
          borderTop: '2px solid #C4B5FD',
          paddingTop: '10px',
          marginTop: 'auto',
          fontSize: '9pt',
          color: '#4B5563',
          lineHeight: 1.35
        }}
      >
        <p style={{ margin: '0 0 6px 0', fontWeight: 'bold', color: '#374151' }}>
          STATUTORY DECLARATION:
        </p>
        <p style={{ margin: '0 0 8px 0', fontStyle: 'italic' }}>
          This report reflects the vehicle information returned by the connected vehicle registry at the time of verification.
        </p>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '8.5pt', color: '#6B7280', paddingTop: '4px', borderTop: '1px solid #EDE9FE' }}>
          <span>SecureVVerify Verification Framework • Autonomous Transport Registry Node</span>
          <span>Page 1 of 1</span>
        </div>
      </div>
    </div>
  );
};
