import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Camera, CameraOff, RefreshCw, Check, Upload } from 'lucide-react';
import { Button } from '../common/Button';

interface CameraCaptureProps {
  onCaptureConfirmed: (blob: Blob, previewUrl: string) => void;
  onFallbackToUpload: () => void;
  disabled?: boolean;
}

export const CameraCapture: React.FC<CameraCaptureProps> = ({
  onCaptureConfirmed,
  onFallbackToUpload,
  disabled = false
}) => {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorStatus, setErrorStatus] = useState<string | null>(null);
  const [capturedDataUrl, setCapturedDataUrl] = useState<string | null>(null);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);

  const stopStream = useCallback(() => {
    if (activeStreamRef.current) {
      activeStreamRef.current.getTracks().forEach(track => {
        track.stop();
      });
      activeStreamRef.current = null;
    }
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
      setStream(null);
    }
    setIsStreaming(false);
  }, [stream]);

  const startCamera = useCallback(async () => {
    setErrorStatus(null);
    setCapturedDataUrl(null);
    setCapturedBlob(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorStatus('Camera API is not supported in this browser environment. Please use image upload.');
      return;
    }

    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      activeStreamRef.current = mediaStream;
      setStream(mediaStream);
      setIsStreaming(true);

      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }
    } catch (err: unknown) {
      const error = err as Error;
      if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
        setErrorStatus('Camera permission was denied. Please allow camera access in your browser settings or switch to image upload.');
      } else if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
        setErrorStatus('No video capture hardware detected on this device. Please use image upload.');
      } else {
        setErrorStatus(`Unable to access camera: ${error.message}. Please use file upload instead.`);
      }
    }
  }, []);

  useEffect(() => {
    startCamera();
    return () => {
      stopStream();
    };
  }, [startCamera, stopStream]);

  const takeSnapshot = () => {
    if (!videoRef.current || !canvasRef.current) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setCapturedDataUrl(dataUrl);

    canvas.toBlob(
      blob => {
        if (blob) {
          setCapturedBlob(blob);
        }
      },
      'image/jpeg',
      0.9
    );

    // Stop live stream once snapshot is taken to conserve battery/resources
    stopStream();
  };

  const retake = () => {
    setCapturedDataUrl(null);
    setCapturedBlob(null);
    startCamera();
  };

  const confirmCapture = () => {
    if (capturedBlob && capturedDataUrl) {
      onCaptureConfirmed(capturedBlob, capturedDataUrl);
    }
  };

  return (
    <div className="bg-[#DCEEFF]/30 rounded-3xl border border-[#FFF1A8] p-5 sm:p-6 shadow-xs">
      <canvas ref={canvasRef} className="hidden" />

      {errorStatus ? (
        <div className="text-center py-8 px-4">
          <div className="w-14 h-14 rounded-2xl bg-[#FCECE8] border border-[#F8B4B4] text-[#9B1C1C] flex items-center justify-center mx-auto mb-3 shadow-2xs">
            <CameraOff className="w-7 h-7" />
          </div>
          <h4 className="text-lg font-serif font-bold text-[#243044]">
            Camera Unavailable
          </h4>
          <p className="text-xs text-[#526174] max-w-md mx-auto mt-1 mb-5 leading-relaxed">
            {errorStatus}
          </p>
          <div className="flex items-center justify-center gap-3">
            <Button variant="outline" size="sm" onClick={startCamera}>
              Retry Camera
            </Button>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Upload className="w-4 h-4" />}
              onClick={onFallbackToUpload}
            >
              Switch to Image Upload
            </Button>
          </div>
        </div>
      ) : capturedDataUrl ? (
        <div>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs uppercase tracking-wider font-bold text-[#243044] bg-[#FFF1A8] px-3 py-1 rounded-full border border-[#E8DFC1]">
              Snapshot Captured
            </span>
            <span className="text-xs text-[#526174]">Review before verification</span>
          </div>

          <div className="relative rounded-2xl overflow-hidden bg-black max-h-72 flex items-center justify-center border border-[#FFF1A8]">
            <img
              src={capturedDataUrl}
              alt="Captured vehicle number plate"
              className="max-h-72 w-auto object-contain"
            />
          </div>

          <div className="mt-4 flex items-center justify-end gap-3">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
              onClick={retake}
              disabled={disabled}
            >
              Retake
            </Button>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Check className="w-3.5 h-3.5" />}
              onClick={confirmCapture}
              disabled={disabled}
            >
              Use This Photo
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs uppercase tracking-wider font-bold text-[#243044] bg-[#FFF1A8] px-3 py-1 rounded-full border border-[#E8DFC1] flex items-center gap-1.5">
              <Camera className="w-4 h-4 text-[#243044]" />
              Live Camera Feed
            </span>
            <span className="text-xs text-[#526174]">Align plate in frame</span>
          </div>

          <div className="relative rounded-2xl overflow-hidden bg-stone-900 aspect-video max-h-72 flex items-center justify-center border border-[#FFF1A8]/80 shadow-inner">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
            {/* Viewfinder overlay */}
            <div className="absolute inset-8 sm:inset-12 border-2 border-dashed border-[#FFE58A] rounded-2xl pointer-events-none flex items-center justify-center">
              <span className="bg-[#243044]/80 text-[#FFF9E5] text-[11px] px-3 py-1 rounded-full font-bold backdrop-blur-xs border border-[#FFE58A]/40">
                Center Number Plate Here
              </span>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between">
            <p className="text-[11px] text-[#526174]">
              Browser camera access requires HTTPS or localhost permission.
            </p>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Camera className="w-4 h-4" />}
              onClick={takeSnapshot}
              disabled={!isStreaming || disabled}
            >
              Capture Frame
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
