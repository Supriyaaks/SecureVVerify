import React, { useState, useRef } from 'react';
import {
  Upload,
  Camera,
  Keyboard,
  Search,
  AlertCircle,
  RotateCcw,
  XCircle,
  CheckCircle2,
  RefreshCw
} from 'lucide-react';
import { Button } from '../../components/common/Button';
import { UploadDropzone } from '../../components/verification/UploadDropzone';
import { CameraCapture } from '../../components/verification/CameraCapture';
import { ManualRegistrationInput } from '../../components/verification/ManualRegistrationInput';
import { VerificationTimeline } from '../../components/verification/VerificationTimeline';
import { ScenarioSelector } from '../../components/verification/ScenarioSelector';
import { VerificationResultCard } from '../../components/verification/VerificationResultCard';
import { ApiService, ServiceUnavailableError } from '../../services/api';
import type { VerificationResult } from '../../types';
import { useApp } from '../../context/AppContext';
import type { SampleScenario } from '../../data/mockData';
import { normalizePlateNumber } from '../../utils/formatters';

type InputTab = 'upload' | 'camera' | 'manual';

export const VerifyPage: React.FC = () => {
  const { apiConfig, showToast } = useApp();

  const [activeTab, setActiveTab] = useState<InputTab>('upload');

  // Input states
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [manualPlateNumber, setManualPlateNumber] = useState<string>('');

  // Processing state
  const [isProcessing, setIsProcessing] = useState(false);
  const [isExtractingOcr, setIsExtractingOcr] = useState(false);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [verificationResult, setVerificationResult] = useState<VerificationResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);

  const runOcrOnSelectedImage = async (fileOrBlob: File | Blob) => {
    setIsExtractingOcr(true);
    try {
      const res = await ApiService.extractNumberFromImage(fileOrBlob);
      const raw = res.normalizedPlate || res.extractedText;
      const recognized = normalizePlateNumber(raw);
      setManualPlateNumber(recognized);
    } catch (err: unknown) {
      console.warn('Initial OCR background extraction failed:', err);
    } finally {
      setIsExtractingOcr(false);
    }
  };

  // Handle Evaluator Scenario Preset Selection
  const handleSelectScenario = (scenario: SampleScenario) => {
    setActiveTab('manual');
    setManualPlateNumber(scenario.plateNumber);
    clearImagePreview();
    setCapturedBlob(null);
    setErrorMessage(null);
    setVerificationResult(null);

    showToast({
      type: 'info',
      title: `Scenario Loaded: ${scenario.name}`,
      message: `Target plate: ${scenario.plateNumber}. Click "Verify Registration" to inspect.`
    });
  };

  const clearImagePreview = () => {
    if (imagePreviewUrl && imagePreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setImagePreviewUrl(null);
    setSelectedFile(null);
  };

  const handleImageSelected = (file: File, previewUrl: string) => {
    clearImagePreview();
    setSelectedFile(file);
    setImagePreviewUrl(previewUrl);
    setManualPlateNumber('');
    setErrorMessage(null);
    setVerificationResult(null);
    runOcrOnSelectedImage(file);
  };

  const handleClearImage = () => {
    clearImagePreview();
    setVerificationResult(null);
    setManualPlateNumber('');
  };

  const handleCameraConfirmed = (blob: Blob, previewUrl: string) => {
    clearImagePreview();
    setCapturedBlob(blob);
    setImagePreviewUrl(previewUrl);
    setManualPlateNumber('');
    setErrorMessage(null);
    setVerificationResult(null);
    runOcrOnSelectedImage(blob);
    showToast({
      type: 'success',
      title: 'Snapshot Confirmed',
      message: 'Photo ready for ANPR verification pipeline.'
    });
  };

  const handleResetAll = () => {
    if (isProcessing && abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    clearImagePreview();
    setCapturedBlob(null);
    setManualPlateNumber('');
    setVerificationResult(null);
    setErrorMessage(null);
    setIsProcessing(false);
    setCurrentStepIndex(0);
  };

  const handleCancelVerification = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setIsProcessing(false);
    setCurrentStepIndex(0);
    showToast({
      type: 'info',
      title: 'Verification Cancelled',
      message: 'The ongoing verification request was stopped.'
    });
  };

  const handleVerify = async () => {
    if (isExtractingOcr) return;

    setErrorMessage(null);
    setVerificationResult(null);

    let plateToVerify = normalizePlateNumber(manualPlateNumber);

    // Check if input is provided for selected tab
    if (activeTab === 'manual') {
      if (!plateToVerify) {
        setErrorMessage('Please enter a vehicle registration number before verifying.');
        return;
      }
    } else if (activeTab === 'upload') {
      if (!selectedFile && !imagePreviewUrl) {
        setErrorMessage('Please upload a number-plate image or switch to manual entry.');
        return;
      }
    } else if (activeTab === 'camera') {
      if (!capturedBlob && !imagePreviewUrl) {
        setErrorMessage('Please capture a photo using your camera or switch to image upload.');
        return;
      }
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsProcessing(true);
    setCurrentStepIndex(0); // Step 0: Input Received

    try {
      // Step 1: Optical Isolation & Recognition
      if (activeTab === 'upload' || activeTab === 'camera') {
        setCurrentStepIndex(1); // Step 1: Number recognition (OCR)
        if (!plateToVerify) {
          const fileOrBlob = selectedFile || capturedBlob;
          if (!fileOrBlob) {
            setErrorMessage('No image available for OCR extraction.');
            setIsProcessing(false);
            return;
          }
          const ocrRes = await ApiService.extractNumberFromImage(
            fileOrBlob,
            undefined,
            controller.signal
          );
          const raw = ocrRes.normalizedPlate || ocrRes.extractedText;
          plateToVerify = normalizePlateNumber(raw);
          setManualPlateNumber(plateToVerify);
        }
      } else {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(resolve, 250);
          controller.signal.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(new Error('Aborted'));
          });
        });
        setCurrentStepIndex(1);
      }

      // Step 2: Multi-Category Format Validation
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 300);
        controller.signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new Error('Aborted'));
        });
      });
      setCurrentStepIndex(2);

      // Step 3: Privacy Protection (Salted commitment hashing)
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 350);
        controller.signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new Error('Aborted'));
        });
      });
      setCurrentStepIndex(3);

      // Step 4: Querying Authorized Ledger
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 400);
        controller.signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new Error('Aborted'));
        });
      });
      setCurrentStepIndex(4);

      // Call API Service
      const result = await ApiService.verifyVehicle(
        plateToVerify,
        {
          inputMode: activeTab === 'upload' ? 'image' : activeTab,
          rawInput: plateToVerify
        },
        controller.signal
      );

      // Step 5: Result Prepared
      setCurrentStepIndex(5);
      await new Promise(r => setTimeout(r, 150));

      setVerificationResult(result);

      showToast({
        type:
          result.category === 'VALID'
            ? 'success'
            : result.category === 'REVOKED' || result.category === 'SUSPICIOUS'
            ? 'warning'
            : 'info',
        title: `Verification Complete: ${result.title}`,
        message: result.summary
      });

    } catch (err: unknown) {
      const error = err as Error;
      if (error.message === 'Aborted') {
        return;
      }
      if (err instanceof ServiceUnavailableError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage(error.message || 'An unexpected error occurred during verification.');
      }
      showToast({
        type: 'error',
        title: 'Verification Failed',
        message: error.message
      });
    } finally {
      setIsProcessing(false);
      abortControllerRef.current = null;
    }
  };

  return (
    <div className="space-y-8 max-w-4xl mx-auto py-2">
      {/* Page Title & Subtitle */}
      <div>
        <h1 className="text-3xl sm:text-4xl font-serif font-bold text-[#243044]">
          Verify Vehicle Plate
        </h1>
        <p className="text-xs sm:text-sm text-[#526174] mt-1 max-w-2xl">
          Submit an image, capture via webcam, or input registration characters to run zero-knowledge verification against the blockchain registry.
        </p>
      </div>

      {/* Evaluator Scenario Quick Selector */}
      <ScenarioSelector
        onSelectScenario={handleSelectScenario}
        disabled={isProcessing}
      />

      {/* Input Method Tabs */}
      <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-6 sm:p-8 shadow-xs space-y-6">
        <div className="flex items-center justify-between border-b border-[#E8DFC1] pb-4 flex-wrap gap-2">
          <div
            role="tablist"
            aria-label="Verification input methods"
            className="flex items-center gap-1.5 p-1.5 bg-[#FFF9E5] rounded-2xl border border-[#E8DFC1]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'upload'}
              onClick={() => {
                setActiveTab('upload');
                setErrorMessage(null);
              }}
              disabled={isProcessing}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                activeTab === 'upload'
                  ? 'bg-[#FFE58A] text-[#243044] shadow-xs'
                  : 'text-[#526174] hover:text-[#243044]'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Image</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'camera'}
              onClick={() => {
                setActiveTab('camera');
                setErrorMessage(null);
              }}
              disabled={isProcessing}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                activeTab === 'camera'
                  ? 'bg-[#FFE58A] text-[#243044] shadow-xs'
                  : 'text-[#526174] hover:text-[#243044]'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Live Camera</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'manual'}
              onClick={() => {
                setActiveTab('manual');
                setErrorMessage(null);
              }}
              disabled={isProcessing}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                activeTab === 'manual'
                  ? 'bg-[#FFE58A] text-[#243044] shadow-xs'
                  : 'text-[#526174] hover:text-[#243044]'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" />
              <span>Manual Entry</span>
            </button>
          </div>

          {(selectedFile || imagePreviewUrl || manualPlateNumber || verificationResult) && (
            <button
              type="button"
              onClick={handleResetAll}
              disabled={isProcessing}
              className="text-xs text-[#526174] hover:text-[#243044] flex items-center gap-1.5 font-medium transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>

        {/* Tab 1: Upload Image */}
        {activeTab === 'upload' && (
          <div className="space-y-4">
            <UploadDropzone
              onImageSelected={handleImageSelected}
              selectedPreviewUrl={imagePreviewUrl}
              onClear={handleClearImage}
              disabled={isProcessing}
            />
            {imagePreviewUrl && (
              <div className="p-4 rounded-2xl bg-[#FFF9E5] border border-[#E8DFC1] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#243044] uppercase tracking-wider flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#2E7D32]" />
                    Recognized Vehicle Registration
                  </span>
                  {isExtractingOcr && (
                    <span className="text-xs text-[#526174] flex items-center gap-1.5 animate-pulse">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      Scanning Plate...
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={manualPlateNumber}
                    onChange={(e) => setManualPlateNumber(normalizePlateNumber(e.target.value))}
                    placeholder={isExtractingOcr ? 'Scanning image...' : 'Plate number (edit if needed)'}
                    disabled={isProcessing || isExtractingOcr}
                    className="w-full px-4 py-2.5 rounded-xl border border-[#E8DFC1] bg-white text-sm font-mono font-bold tracking-wider text-[#243044] focus:outline-none focus:ring-2 focus:ring-[#FFE58A]"
                  />
                  {!isExtractingOcr && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const target = selectedFile || capturedBlob;
                        if (target) runOcrOnSelectedImage(target);
                      }}
                      disabled={isProcessing || isExtractingOcr}
                      className="shrink-0 text-xs"
                    >
                      Re-scan Image
                    </Button>
                  )}
                </div>

                <p className="text-[11px] text-[#526174]">
                  Inspect and confirm the recognized characters above before verifying against the authoritative ledger. You can edit any character if the image was blurry or skewed.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Camera Capture */}
        {activeTab === 'camera' && (
          <div className="space-y-4">
            <CameraCapture
              onCaptureConfirmed={handleCameraConfirmed}
              onFallbackToUpload={() => setActiveTab('upload')}
              disabled={isProcessing || isExtractingOcr}
            />
            {imagePreviewUrl && (
              <div className="p-4 rounded-2xl bg-[#FFF9E5] border border-[#E8DFC1] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#243044] uppercase tracking-wider flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#2E7D32]" />
                    Recognized Vehicle Registration
                  </span>
                  {isExtractingOcr && (
                    <span className="text-xs text-[#526174] flex items-center gap-1.5 animate-pulse">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      Scanning Snapshot...
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={manualPlateNumber}
                    onChange={(e) => setManualPlateNumber(normalizePlateNumber(e.target.value))}
                    placeholder={isExtractingOcr ? 'Scanning photo...' : 'Plate number (edit if needed)'}
                    disabled={isProcessing || isExtractingOcr}
                    className="w-full px-4 py-2.5 rounded-xl border border-[#E8DFC1] bg-white text-sm font-mono font-bold tracking-wider text-[#243044] focus:outline-none focus:ring-2 focus:ring-[#FFE58A]"
                  />
                  {!isExtractingOcr && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const target = selectedFile || capturedBlob;
                        if (target) runOcrOnSelectedImage(target);
                      }}
                      disabled={isProcessing || isExtractingOcr}
                      className="shrink-0 text-xs"
                    >
                      Re-scan Snapshot
                    </Button>
                  )}
                </div>

                <p className="text-[11px] text-[#526174]">
                  Inspect and confirm the recognized characters above before verifying against the authoritative ledger. You can edit any character if the photo was blurry or skewed.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Manual Number Entry */}
        {activeTab === 'manual' && (
          <ManualRegistrationInput
            value={manualPlateNumber}
            onChange={setManualPlateNumber}
            onClear={() => setManualPlateNumber('')}
            disabled={isProcessing || isExtractingOcr}
          />
        )}

        {/* Error Notification Banner */}
        {errorMessage && (
          <div
            role="alert"
            className="p-4 rounded-2xl bg-[#FBF0EC] border border-[#F4C6AD] text-xs text-[#C05638] flex items-start gap-3"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="flex-1">
              <span className="font-semibold block mb-0.5">Verification Error</span>
              <p className="leading-relaxed">{errorMessage}</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleVerify}
              className="shrink-0 text-xs"
            >
              Retry
            </Button>
          </div>
        )}

        {/* Verify Action Button & Status Bar */}
        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-xs text-[#526174]">
            {apiConfig.isDemoMode ? (
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FFE58A] border border-[#E8D450]" />
                Simulated response mode active (Deterministic test dataset)
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-[#243044]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FFF1A8] border border-[#E8DFC1]" />
                Connected to backend at {apiConfig.baseUrl}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {isProcessing && (
              <Button
                variant="outline"
                size="md"
                leftIcon={<XCircle className="w-4 h-4 text-[#C05638]" />}
                onClick={handleCancelVerification}
              >
                Cancel
              </Button>
            )}

            <Button
              variant="primary"
              size="lg"
              isLoading={isProcessing || isExtractingOcr}
              disabled={isProcessing || isExtractingOcr}
              leftIcon={<Search className="w-4 h-4" />}
              onClick={handleVerify}
              className="w-full sm:w-auto"
            >
              {isExtractingOcr
                ? 'Scanning Plate...'
                : isProcessing
                ? currentStepIndex === 1
                  ? 'Scanning Plate...'
                  : 'Verifying Ledger...'
                : 'Verify Registration'}
            </Button>
          </div>
        </div>
      </div>

      {/* Processing Timeline Animation */}
      {isProcessing && (
        <VerificationTimeline
          currentStepIndex={currentStepIndex}
          isDemoSimulation={apiConfig.isDemoMode}
        />
      )}

      {/* Verification Result Section */}
      {verificationResult && !isProcessing && (
        <div id="verification-result-anchor" aria-live="polite" className="scroll-mt-6">
          <VerificationResultCard
            result={verificationResult}
            onVerifyAnother={handleResetAll}
          />
        </div>
      )}
    </div>
  );
};
