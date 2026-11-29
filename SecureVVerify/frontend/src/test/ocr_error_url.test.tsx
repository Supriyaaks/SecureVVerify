import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppProvider } from '../context/AppContext';
import { OcrVerificationPage } from '../pages/verifier/OcrVerificationPage';
import { ApiService, ServiceUnavailableError } from '../services/api';

describe('Phase 5.1: OcrVerificationPage Privacy Service Error URL', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    let store: Record<string, string> = {};
    globalThis.localStorage = {
      getItem: (k: string) => store[k] || null,
      setItem: (k: string, v: string) => { store[k] = v; },
      removeItem: (k: string) => { delete store[k]; },
      clear: () => { store = {}; },
      key: () => null,
      length: 0,
    } as Storage;
  });

  it('displays Person 3 privacy service URL (port 8002) when verifyOcrVehicle throws ServiceUnavailableError', async () => {
    vi.spyOn(ApiService, 'recognizePlate').mockResolvedValue({
      status: 'success',
      message: 'Detected 1 plate',
      processing_time: 1.2,
      plates: [
        {
          plate_index: 0,
          plate_text: 'KA03AB1234',
          detection_confidence: 0.99,
          ocr_confidence: 0.96,
          bounding_box: [10, 10, 100, 40],
        },
      ],
    });

    vi.spyOn(ApiService, 'verifyOcrVehicle').mockRejectedValue(
      new ServiceUnavailableError('Privacy service unreachable', '/api/v1/privacy/verify/ocr')
    );

    const { container } = render(
      <MemoryRouter>
        <AppProvider>
          <OcrVerificationPage />
        </AppProvider>
      </MemoryRouter>
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).not.toBeNull();
    const testFile = new File(['dummy'], 'plate.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [testFile] } });

    const submitBtn = screen.getByRole('button', { name: /recognize vehicle plate/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/http:\/\/127\.0\.0\.1:8002/i)).toBeTruthy();
    });
    expect(screen.queryByText(/http:\/\/127\.0\.0\.1:8001/i)).toBeNull();
  });
});
