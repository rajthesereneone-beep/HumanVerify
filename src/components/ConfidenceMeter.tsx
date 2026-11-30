import React from 'react';
import type { VerificationVerdict } from '../types/verification';

interface ConfidenceMeterProps {
  score: number;
  verdict?: VerificationVerdict;
  label?: string;
  compact?: boolean;
}

export const ConfidenceMeter: React.FC<ConfidenceMeterProps> = ({
  score,
  verdict,
  label,
  compact = false,
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const inferredVerdict: VerificationVerdict =
    verdict ?? (clamped >= 78 ? 'PASS' : clamped >= 54 ? 'NEEDS_REVIEW' : 'FAIL');

  const barColor =
    inferredVerdict === 'PASS'
      ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
      : inferredVerdict === 'NEEDS_REVIEW'
      ? 'bg-gradient-to-r from-amber-500 to-orange-400'
      : 'bg-gradient-to-r from-rose-500 to-red-500';

  const scoreTextColor =
    inferredVerdict === 'PASS'
      ? 'text-emerald-700'
      : inferredVerdict === 'NEEDS_REVIEW'
      ? 'text-amber-700'
      : 'text-rose-700';

  return (
    <div className="w-full">
      {label && (
        <div className="mb-1.5 flex items-center justify-between gap-2 text-[13px]">
          <span className="font-medium text-ink">{label}</span>
          <span className={`font-mono text-[12px] font-semibold tabular-nums ${scoreTextColor}`}>
            {clamped}%
          </span>
        </div>
      )}
      <div
        className={`w-full overflow-hidden rounded-full border border-indigo-100 bg-slate-100 ${
          compact ? 'h-2' : 'h-2.5'
        }`}
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ease-out ${barColor}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
};

interface ConfidenceRingProps {
  score: number;
  verdict?: VerificationVerdict;
  size?: number;
}

export const ConfidenceRing: React.FC<ConfidenceRingProps> = ({
  score,
  verdict,
  size = 68,
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const inferredVerdict: VerificationVerdict =
    verdict ?? (clamped >= 78 ? 'PASS' : clamped >= 54 ? 'NEEDS_REVIEW' : 'FAIL');

  const strokeWidth = 5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    inferredVerdict === 'PASS'
      ? 'var(--emerald)'
      : inferredVerdict === 'NEEDS_REVIEW'
      ? 'var(--amber)'
      : 'var(--crimson)';

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--hairline)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{
            transition: 'stroke-dashoffset 400ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        />
      </svg>
      <span className="absolute font-mono text-[15px] font-semibold tracking-tight tabular-nums text-ink">
        {clamped}%
      </span>
    </div>
  );
};
