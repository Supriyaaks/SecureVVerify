import React, { useState, useRef } from 'react';
import { UploadCloud, X, RefreshCw, AlertCircle, FileCheck } from 'lucide-react';
import { Button } from '../common/Button';

interface UploadDropzoneProps {
  onImageSelected: (file: File, previewUrl: string) => void;
  selectedPreviewUrl: string | null;
  onClear: () => void;
  disabled?: boolean;
}

const MAX_FILE_SIZE_MB = 5;
const ACCEPTED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ACCEPTED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

export const UploadDropzone: React.FC<UploadDropzoneProps> = ({
  onImageSelected,
  selectedPreviewUrl,
  onClear,
  disabled = false
}) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File) => {
    setErrorMessage(null);

    // Extension and MIME verification
    const fileName = file.name.toLowerCase();
    const hasValidExtension = ACCEPTED_EXTENSIONS.some(ext => fileName.endsWith(ext));
    const hasValidMime = ACCEPTED_MIME_TYPES.includes(file.type);

    if (!hasValidExtension || (!hasValidMime && file.type !== '')) {
      setErrorMessage('Unsupported file format. Please upload a standard JPG, PNG, or WebP image.');
      return;
    }

    if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
      setErrorMessage(`Image size exceeds the ${MAX_FILE_SIZE_MB}MB safety limit.`);
      return;
    }

    if (selectedPreviewUrl && selectedPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(selectedPreviewUrl);
    }

    const previewUrl = URL.createObjectURL(file);
    onImageSelected(file, previewUrl);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (disabled) return;

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFile(e.target.files[0]);
    }
  };

  const handleRemove = () => {
    if (selectedPreviewUrl && selectedPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(selectedPreviewUrl);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    onClear();
  };

  return (
    <div className="w-full">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleChange}
        disabled={disabled}
        className="hidden"
        id="plate-file-input"
        aria-label="Upload vehicle number-plate image file"
      />

      {selectedPreviewUrl ? (
        <div className="bg-white rounded-3xl border border-[#E8DFC1] p-5 sm:p-6 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs uppercase tracking-wider font-bold text-[#243044] bg-[#DCEEFF] px-3 py-1 rounded-full border border-[#FFF1A8] flex items-center gap-1.5">
              <FileCheck className="w-4 h-4 text-[#243044]" />
              Plate Image Loaded
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                onClick={() => fileInputRef.current?.click()}
                disabled={disabled}
                aria-label="Replace uploaded plate image"
              >
                Replace
              </Button>
              <Button
                variant="danger"
                size="sm"
                leftIcon={<X className="w-3.5 h-3.5" />}
                onClick={handleRemove}
                disabled={disabled}
                aria-label="Remove uploaded plate image"
              >
                Remove
              </Button>
            </div>
          </div>

          <div className="relative rounded-2xl overflow-hidden bg-[#FFF9E5]/50 border border-[#E8DFC1] max-h-72 flex items-center justify-center p-2">
            <img
              src={selectedPreviewUrl}
              alt="Vehicle number plate upload preview"
              className="max-h-72 w-auto object-contain mx-auto rounded-xl"
            />
          </div>
          <p className="text-[11px] text-[#526174] mt-3 text-center">
            Optical Character Recognition (OCR) will parse the plate characters upon submission.
          </p>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          onKeyDown={e => {
            if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={e => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          onClick={() => !disabled && fileInputRef.current?.click()}
          aria-label="Click or drag and drop to upload number plate image"
          className={`border-2 border-dashed rounded-3xl p-8 sm:p-12 text-center cursor-pointer transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#FFE58A] focus:ring-offset-2 ${
            isDragOver
              ? 'border-[#FFF1A8] bg-[#DCEEFF]/60 scale-[1.01]'
              : 'border-[#D7BFA8] bg-[#FFF9E5]/30 hover:bg-[#FFF9E5]/60 hover:border-[#D7BFA8]'
          } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          <div className="w-16 h-16 rounded-3xl bg-[#FFE58A] border border-[#E8D450] text-[#243044] flex items-center justify-center mx-auto mb-4 shadow-xs">
            <UploadCloud className="w-8 h-8" />
          </div>

          <h4 className="text-lg font-serif font-bold text-[#243044]">
            Drag & drop number-plate photo
          </h4>
          <p className="text-xs text-[#526174] mt-1 mb-5 max-w-sm mx-auto">
            Supports JPG, PNG, or WebP up to 5MB. Ensure clear illumination and readable characters.
          </p>

          <Button variant="primary" size="sm" type="button" disabled={disabled}>
            Browse Files
          </Button>

          {errorMessage && (
            <div
              role="alert"
              className="mt-4 p-3 bg-[#FCECE8] border border-[#F8B4B4] text-[#9B1C1C] rounded-2xl text-xs flex items-center justify-center gap-2 max-w-md mx-auto"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
