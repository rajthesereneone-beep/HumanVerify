export type WorkspaceTab = 'live' | 'inspector' | 'logs';

export type VerificationMode =
  | 'Live Challenge'
  | 'Photo Upload'
  | 'Video Upload'
  | 'Voice Check';

export type VerificationVerdict = 'PASS' | 'NEEDS_REVIEW' | 'FAIL';

export type ChallengeKind = 'head-turn' | 'blink-twice' | 'read-digits';

export interface LivenessChallenge {
  id: string;
  kind: ChallengeKind;
  instruction: string;
  detail: string;
  targetDigits?: string;
  durationSec: number;
}

export interface SignalMetric {
  key: 'visualLiveness' | 'motionConsistency' | 'voiceSpeechMatch';
  label: string;
  score: number; // 0-100
  status: VerificationVerdict;
  summary: string;
}

export interface PlainVerdictCopy {
  headline: string;
  detail: string;
  guidance: string;
}

export interface LivenessResult {
  verdict: VerificationVerdict;
  confidence: number; // 0-100
  challenge: LivenessChallenge;
  completedAt: string;
  processingMode: 'on-device-live' | 'simulated-demo';
  signals: SignalMetric[];
  telemetry: {
    faceDetectedRatio: number;
    blinkEventsDetected: number;
    headMotionDelta: number;
    audioRmsPeak: number;
    speechDigitsMatched: boolean | null;
    transcriptObserved: string | null;
  };
  notes: string;
  plainVerdict: PlainVerdictCopy;
}

export type MediaKind = 'photo' | 'video' | 'audio';

export interface AnomalyFlag {
  severity: 'info' | 'warning' | 'critical';
  code: string;
  label: string;
  detail: string;
}

export interface MediaMetadataItem {
  label: string;
  value: string;
}

export interface MediaInspectionResult {
  id: string;
  mediaKind: MediaKind;
  mode: Exclude<VerificationMode, 'Live Challenge'>;
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  verdict: VerificationVerdict;
  confidence: number; // 0-100
  analyzedAt: string;
  durationMs: number;
  metadata: MediaMetadataItem[];
  signals: {
    label: string;
    score: number;
    detail: string;
  }[];
  flags: AnomalyFlag[];
  previewUrl?: string;
  extractedFrames?: { timestampSec: number; dataUrl: string; motionScore: number }[];
  waveformPeaks?: number[];
  spokenPromptTarget?: string;
  spokenMatchConfidence?: number;
  summaryNote: string;
  plainVerdict: PlainVerdictCopy;
}

export interface VerificationLogEntry {
  id: string;
  timestamp: string;
  mode: VerificationMode;
  targetName: string; // Challenge prompt or File Name
  confidence: number;
  verdict: VerificationVerdict;
  keyNotes: string;
  isSample?: boolean;
  details: {
    signals: { label: string; score: number; summary?: string }[];
    flags?: AnomalyFlag[];
    metadata?: MediaMetadataItem[];
    processingMode?: string;
  };
}
