import React from 'react';
import { CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import type { VerificationVerdict } from '../types/verification';

interface StatusBadgeProps {
  verdict: VerificationVerdict;
  size?: 'sm' | 'md';
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ verdict, size = 'sm' }) => {
  const styles: Record<VerificationVerdict, string> = {
    PASS: 'bg-emerald-soft text-emerald-deep border-emerald-border',
    NEEDS_REVIEW: 'bg-amber-soft text-amber-deep border-amber-border',
    FAIL: 'bg-crimson-soft text-crimson-deep border-crimson-border',
  };

  const labels: Record<VerificationVerdict, string> = {
    PASS: 'VERIFIED · HUMAN',
    NEEDS_REVIEW: 'NEEDS REVIEW',
    FAIL: 'SPOOF / AI RISK',
  };

  const Icon =
    verdict === 'PASS' ? CheckCircle2 : verdict === 'NEEDS_REVIEW' ? AlertTriangle : XCircle;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border font-mono font-medium uppercase tracking-tight ${
        size === 'md' ? 'px-2.5 py-1 text-[11.5px]' : 'px-2 py-0.5 text-[10.5px]'
      } ${styles[verdict]}`}
    >
      <Icon className={size === 'md' ? 'h-3.5 w-3.5' : 'h-3 w-3'} />
      {labels[verdict]}
    </span>
  );
};
