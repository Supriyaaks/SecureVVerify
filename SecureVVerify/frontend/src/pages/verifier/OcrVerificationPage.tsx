import React, { useState, useRef } from 'react';
import {
  Upload,
  Camera,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  FileImage,
  Eye,
  ShieldCheck,
  RotateCcw,
  Sparkles
} from 'lucide-react';
import { ApiService, ApiError, ServiceUnavailableError } from '../../services/api';
import { useApp } from '../../context/AppContext';
import type { AnprResponse, VerificationResult } from '../../types';
import { VerificationResultCard } from '../../components/verification/VerificationResultCard';

export const OcrVerificationPage: React.FC = () => {
  const { isPerson1Online, isPerson2Online, checkBackendHealth } = useApp();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [anprResponse, setAnprResponse] = useState<AnprResponse | null>(null);
  const [verificationResult, setVerificationResult] = useState<VerificationResult | null>(null);
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [noPlateMessage, setNoPlateMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File) => {
    const ext = '.' + file.name.split('.').pop()?.toLowerCase();
    if (!['.jpg', '.jpeg', '.png'].includes(ext)) {
      setError('Unsupported file type. Please upload a standard JPG or PNG image.');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError('Image file exceeds the 10MB maximum size limit (HTTP 413).');
      return;
    }

    setError(null);
    setNoPlateMessage(null);
    setSelectedFile(file);
    setAnprResponse(null);

    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
  };

  const processOcr = async () => {
    if (!selectedFile || ocrLoading || verifying) return;

    setOcrLoading(true);
    setVerifying(false);
    setError(null);
    setVerificationError(null);
    setNoPlateMessage(null);
    setAnprResponse(null);
    setVerificationResult(null);

    let ocrRes: AnprResponse | null = null;
    try {
      // Connect to Person 1 FastAPI endpoint: POST /anpr/recognize
      ocrRes = await ApiService.recognizePlate(selectedFile);
      setAnprResponse(ocrRes);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        ApiService.recordOcrFailure({
          stage: 'PERSON1_ERROR',
          http_status: err.statusCode,
          message: `ANPR service returned HTTP ${err.statusCode}`
        });
        if (err.statusCode === 413) {
          setError('File too large (HTTP 413): The uploaded image exceeds the 10MB limit.');
        } else if (err.statusCode === 503) {
          setError('Backend Not Ready (HTTP 503): ANPR pipeline is initializing. Please wait and retry.');
        } else if (err.statusCode === 400) {
          setError(`Invalid Image (HTTP 400): ${err.detail}`);
        } else {
          setError(`API Error (${err.statusCode}): ${err.detail}`);
        }
      } else if (err instanceof ServiceUnavailableError) {
        ApiService.recordOcrFailure({
          stage: 'PERSON1_ERROR',
          http_status: 503,
          message: 'ANPR service unreachable'
        });
        setError(`Backend Unavailable: Could not connect to ANPR API (${ApiService.getAnprBaseUrl()}). Ensure OCR Service FastAPI server is running.`);
      } else {
        ApiService.recordOcrFailure({
          stage: 'PERSON1_ERROR',
          http_status: 500,
          message: 'ANPR image processing failed'
        });
        setError((err as Error).message || 'Failed to process image with ANPR.');
      }
      setOcrLoading(false);
      return;
    } finally {
      setOcrLoading(false);
    }

    // Explicitly handle no plate detected and unreadable plate
    if (!ocrRes || !ocrRes.plates || ocrRes.plates.length === 0) {
      ApiService.recordOcrFailure({
        stage: 'NO_PLATE_DETECTED',
        http_status: 200,
        message: 'No license plate detected in uploaded image.'
      });
      setNoPlateMessage('No license plate detected in this image.');
      return;
    }

    const topPlate = ocrRes.plates[0];
    const plateText = (topPlate.plate_text || '').trim();

    if (!plateText) {
      ApiService.recordOcrFailure({
        stage: 'NO_PLATE_DETECTED',
        http_status: 200,
        message: 'License plate detected but no registration text could be recognized.'
      });
      setNoPlateMessage('License plate was detected, but no registration text could be recognized.');
      return;
    }

    // Connect extracted registration number to Vehicle Verification endpoint
    setVerifying(true);
    try {
      const verifyRes = await ApiService.verifyOcrVehicle(
        plateText,
        topPlate.ocr_confidence,
        undefined
      );
      // Populate actual OCR pipeline details into verification result for formal report
      verifyRes.ocrDetails = {
        extractedText: plateText,
        normalizedPlate: plateText,
        confidence: topPlate.ocr_confidence,
        isBlurryOrLowQuality: false,
        plates: ocrRes.plates
      };
      setVerificationResult(verifyRes);
    } catch (vErr: unknown) {
      if (vErr instanceof ServiceUnavailableError) {
        setVerificationError(`Privacy Verification backend service is unreachable at ${ApiService.getPrivacyBaseUrl()}. Ensure Person 3 Privacy FastAPI server is running.`);
      } else if (vErr instanceof ApiError) {
        setVerificationError(`Vehicle Verification validation error (${vErr.statusCode}): ${vErr.detail}`);
      } else {
        setVerificationError((vErr as Error).message || 'Failed to verify vehicle registration with Vehicle Verification backend.');
      }
    } finally {
      setVerifying(false);
    }
  };

  const loadSampleAsset = async (filename: string) => {
    try {
      const response = await fetch(`/${filename}`);
      if (!response.ok) throw new Error('Sample asset not found in public folder');
      const blob = await response.blob();
      const file = new File([blob], filename, { type: blob.type || 'image/png' });
      handleFile(file);
    } catch (err) {
      setError(`Could not load test asset: ${(err as Error).message}`);
    }
  };

  const resetAll = () => {
    setSelectedFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setAnprResponse(null);
    setVerificationResult(null);
    setVerificationError(null);
    setNoPlateMessage(null);
    setError(null);
    setVerifying(false);
  };

  return (
    <div className="space-y-6 text-left max-w-5xl mx-auto pb-10">
      <div className="no-print space-y-6">
        {/* Title */}
        <div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FFF9E5] border border-[#E8DFC1] text-[#B18A24] text-[11px] font-semibold mb-2">
          <Sparkles className="w-3 h-3" />
          <span>Automated ANPR Pipeline</span>
        </div>
        <h1 className="text-2xl font-bold text-[var(--text-main)] flex items-center gap-2.5">
          <Camera className="w-7 h-7 text-[#B18A24]" />
          <span>ANPR / OCR Vehicle Image Verification</span>
        </h1>
        <p className="text-xs text-[var(--text-muted)] mt-1">
          Upload a vehicle license plate image to perform automated optical character recognition via the ANPR & Number Plate Recognition pipeline.
        </p>
      </div>

      {/* Service Health Telemetry Banner */}
      {isPerson1Online === false ? (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 dark:text-rose-400 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <div>
              <span className="font-semibold">OCR Service Unavailable:</span>
              <span className="ml-1 opacity-90">Could not connect to ANPR API (http://127.0.0.1:8000). Ensure OCR Service FastAPI server is running.</span>
            </div>
          </div>
          <button
            onClick={() => checkBackendHealth()}
            className="px-3 py-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-500 dark:text-rose-300 rounded-lg font-semibold text-[11px] transition-colors shrink-0 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Retry Connection</span>
          </button>
        </div>
      ) : isPerson1Online === true ? (
        <div className="p-3 px-4 rounded-xl bg-[#FFF9E5] border border-[#E8DFC1] text-[#B18A24] text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
            <span className="font-semibold">OCR Service Pipeline Connected & Ready (Port 8000)</span>
          </div>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">YOLOv8 + EasyOCR Active</span>
        </div>
      ) : null}

      {/* Upload & Preview Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upload Dropzone */}
        <div className="space-y-4">
          <div
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            className={`card-elegant p-8 border-2 border-dashed text-center flex flex-col items-center justify-center min-h-[260px] transition-all cursor-pointer ${
              dragActive
                ? 'border-blue-500 bg-blue-500/10'
                : 'border-[var(--border-subtle)] hover:border-[#B18A24]/50 hover:bg-[var(--bg-app)]'
            }`}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png"
              className="hidden"
              onChange={e => {
                if (e.target.files && e.target.files[0]) {
                  handleFile(e.target.files[0]);
                }
              }}
            />

            <div className="w-14 h-14 rounded-2xl w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600/20 to-indigo-600/20 border border-blue-500/30 text-[#B18A24] flex items-center justify-center mb-3 shadow-[0_0_20px_rgba(37,99,235,0.15)]">
              <Upload className="w-7 h-7 text-[#B18A24]" />
            </div>

            <h3 className="text-sm font-semibold text-[var(--text-main)]">
              Drag & drop vehicle plate image here
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              or click to browse from device (JPG, PNG)
            </p>

            <span className="mt-4 text-[10px] font-mono text-[#B18A24] bg-blue-500/10 px-3 py-1 rounded-full border border-blue-500/30">
              Automated ANPR/OCR Pipeline (YOLOv8 + EasyOCR)
            </span>
          </div>

          {/* Test Assets Quick Selection */}
          <div className="p-3 bg-[var(--bg-app)] rounded-xl border border-[var(--border-subtle)] flex items-center justify-between">
            <span className="text-xs text-[var(--text-muted)] font-medium">Quick Test Assets:</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => loadSampleAsset('sample_plate.png')}
                className="px-2.5 py-1 text-[11px] rounded-lg bg-[var(--bg-card)] hover:bg-blue-500/10 text-[#B18A24] border border-[var(--border-subtle)] font-mono transition-colors cursor-pointer"
              >
                sample_plate.png
              </button>
              <button
                type="button"
                onClick={() => loadSampleAsset('synthetic_car.png')}
                className="px-2.5 py-1 text-[11px] rounded-lg bg-[var(--bg-card)] hover:bg-blue-500/10 text-[#B18A24] border border-[var(--border-subtle)] font-mono transition-colors cursor-pointer"
              >
                synthetic_car.png
              </button>
            </div>
          </div>
        </div>

        {/* Image Preview & Action Panel */}
        <div className="card-elegant p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Image Preview
              </h3>
              {selectedFile && (
                <button
                  onClick={resetAll}
                  className="text-xs text-[var(--text-muted)] hover:text-rose-400 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Clear</span>
                </button>
              )}
            </div>

            <div className="bg-[var(--bg-app)] rounded-xl border border-[var(--border-subtle)] min-h-[190px] flex items-center justify-center p-3 overflow-hidden">
              {previewUrl ? (
                <div className="relative w-full max-h-[200px] flex items-center justify-center">
                  <img
                    src={previewUrl}
                    alt="Vehicle Plate Preview"
                    className="max-h-[190px] max-w-full object-contain rounded-lg shadow-sm"
                  />
                </div>
              ) : (
                <div className="text-center text-[var(--text-muted)] text-xs">
                  <FileImage className="w-8 h-8 mx-auto mb-2 opacity-40 text-[#B18A24]" />
                  <span>No image selected for inspection</span>
                </div>
              )}
            </div>

            {selectedFile && (
              <p className="text-[11px] font-mono text-[var(--text-muted)] mt-2 truncate">
                Selected: {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
              </p>
            )}
          </div>

          <div className="mt-4">
            <button
              onClick={processOcr}
              disabled={!selectedFile || ocrLoading}
              className="w-full py-3 px-4 rounded-xl gradient-btn-primary hover:opacity-95 disabled:opacity-40 text-white text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:cursor-not-allowed"
            >
              {ocrLoading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Running ANPR / OCR Pipeline...</span>
                </>
              ) : (
                <>
                  <Eye className="w-4 h-4" />
                  <span>Recognize Vehicle Plate</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 dark:text-rose-400 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* No Plate Detected State */}
      {noPlateMessage && (
        <div className="card-elegant p-6 border-amber-500/30 bg-amber-500/5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-[var(--text-main)]">No License Plate Detected</h3>
              <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">{noPlateMessage}</p>
              {anprResponse && (
                <div className="flex items-center gap-4 mt-3 text-[11px] font-mono text-[var(--text-muted)]">
                  <span>Status: <strong className="text-[var(--text-main)]">{anprResponse.status}</strong></span>
                  <span>Processing Time: <strong className="text-[var(--text-main)]">{anprResponse.processing_time}s</strong></span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      </div>

      {/* ANPR Results Output */}
      {anprResponse && anprResponse.plates && anprResponse.plates.length > 0 && (
        <div className="space-y-4">
          <div className="card-elegant p-6 no-print">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 border-b border-[var(--border-subtle)] pb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-main)] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#B18A24]" />
                <span>Detected License Plate{anprResponse.plates.length > 1 ? `s (${anprResponse.plates.length})` : ''}</span>
              </h3>
              <div className="flex items-center gap-3 text-[11px] font-mono text-[var(--text-muted)]">
                <span>Status: <strong className="text-[#B18A24]">{anprResponse.status}</strong></span>
                <span>Time: <strong className="text-[#B18A24]">{anprResponse.processing_time}s</strong></span>
              </div>
            </div>

            <div className="space-y-4">
              {anprResponse.plates.map((plate, idx) => (
                <div key={plate.plate_index ?? idx} className="bg-[var(--bg-app)] rounded-xl border border-[var(--border-subtle)] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono text-[var(--text-muted)] font-semibold">
                      Plate #{plate.plate_index + 1}
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-blue-500/10 text-[#B18A24] border border-blue-500/30 font-bold">
                      OCR DETECTED
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
                    <div className="bg-[var(--bg-card)] p-3 rounded-xl border border-[var(--border-subtle)]">
                      <span className="text-[10px] text-[var(--text-muted)] block uppercase font-sans">Extracted Text</span>
                      <span className="text-base font-bold text-[#B18A24] mt-0.5 block truncate tracking-wider">
                        {plate.plate_text || '(Empty text)'}
                      </span>
                    </div>

                    <div className="bg-[var(--bg-card)] p-3 rounded-xl border border-[var(--border-subtle)]">
                      <span className="text-[10px] text-[var(--text-muted)] block uppercase font-sans">Detection Confidence</span>
                      <span className="text-sm font-bold text-[#B18A24] mt-1 block">
                        {(plate.detection_confidence * 100).toFixed(1)}%
                      </span>
                    </div>

                    <div className="bg-[var(--bg-card)] p-3 rounded-xl border border-[var(--border-subtle)]">
                      <span className="text-[10px] text-[var(--text-muted)] block uppercase font-sans">OCR Confidence</span>
                      <span className="text-sm font-bold text-[#B18A24] mt-1 block">
                        {(plate.ocr_confidence * 100).toFixed(1)}%
                      </span>
                    </div>

                    <div className="bg-[var(--bg-card)] p-3 rounded-xl border border-[var(--border-subtle)]">
                      <span className="text-[10px] text-[var(--text-muted)] block uppercase font-sans">Bounding Box [x1, y1, x2, y2]</span>
                      <span className="text-[11px] font-bold text-[var(--text-secondary)] mt-1 block truncate">
                        {plate.bounding_box ? `[${plate.bounding_box.join(', ')}]` : 'N/A'}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Note about validation boundary */}
            <div className="mt-4 p-3 bg-blue-500/10 border border-blue-500/30 rounded-xl text-[#B18A24] text-xs flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#B18A24] shrink-0" />
              <span>
                ANPR / OCR Extraction complete. Vehicle registration status (VALID / INVALID) is verified independently by Vehicle Verification authority.
              </span>
            </div>

            {/* Vehicle Verification Result Section */}
            {verifying && (
              <div className="mt-4 p-4 rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] flex items-center justify-center gap-2.5 text-xs text-[var(--text-main)] font-medium">
                <RefreshCw className="w-4 h-4 animate-spin text-[#B18A24]" />
                <span>Verifying extracted registration number with Vehicle Verification database...</span>
              </div>
            )}

            {verificationError && (
              <div className="mt-4 p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 dark:text-rose-400 text-xs flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                <span>Validation Backend: {verificationError}</span>
              </div>
            )}

            {verificationResult && (
              <div className="mt-6">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-3 flex items-center gap-2 no-print">
                  <ShieldCheck className="w-4 h-4 text-[#B18A24]" />
                  <span>Authoritative Verification Result (Vehicle Registry Database)</span>
                </h3>
                <VerificationResultCard
                  result={verificationResult}
                  onVerifyAnother={resetAll}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
