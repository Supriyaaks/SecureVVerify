import React, { useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { StorageService } from '../../services/storage';
import type { VerificationResult } from '../../types';
import { VerificationResultCard } from '../../components/verification/VerificationResultCard';
import { EmptyState } from '../../components/common/EmptyState';
import { Button } from '../../components/common/Button';
import { ArrowLeft } from 'lucide-react';

export const ResultPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const result: VerificationResult | null = useMemo(() => {
    const list = StorageService.getVerifications();
    if (id) {
      const found = list.find(v => v.id.toLowerCase() === id.toLowerCase());
      return found || null;
    }
    return list.length > 0 ? list[0] : null;
  }, [id]);

  if (!result) {
    return (
      <div className="max-w-2xl mx-auto py-12">
        <EmptyState
          title="Verification Record Not Found"
          description={
            id
              ? `No verification result exists matching reference "${id}". You can verify a new vehicle registration anytime.`
              : 'No verification record selected. Run a verification query to inspect results.'
          }
          icon="question"
          actionLabel="Verify a Vehicle Now"
          onAction={() => navigate('/verify')}
        />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 py-2">
      <div className="flex items-center justify-between">
        <Button
          variant="outline"
          size="sm"
          leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}
          onClick={() => navigate('/history')}
        >
          Back to History
        </Button>

        <span className="text-xs text-[#526174]">
          Viewing Reference: <strong className="font-mono text-[#243044]">{result.id}</strong>
        </span>
      </div>

      <VerificationResultCard
        result={result}
        onVerifyAnother={() => navigate('/verify')}
      />
    </div>
  );
};
