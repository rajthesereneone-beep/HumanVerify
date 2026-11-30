import type { VerificationLogEntry } from '../types/verification';

const LOG_STORAGE_KEY = 'humanverify_attempt_logs_v1';
const THEME_STORAGE_KEY = 'humanverify_theme_v1';

export function loadVerificationLogs(): VerificationLogEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveVerificationLogs(entries: VerificationLogEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(entries.slice(0, 200)));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function appendVerificationLog(entry: VerificationLogEntry): VerificationLogEntry[] {
  const existing = loadVerificationLogs();
  const next = [entry, ...existing];
  saveVerificationLogs(next);
  return next;
}

export function clearVerificationLogs(): VerificationLogEntry[] {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(LOG_STORAGE_KEY);
  }
  return [];
}

export function getSampleVerificationLogs(): VerificationLogEntry[] {
  const now = Date.now();
  return [
    {
      id: 'sample-live-1',
      timestamp: new Date(now - 1000 * 60 * 14).toISOString(),
      mode: 'Live Challenge',
      targetName: 'Read aloud the displayed digits: 482915',
      confidence: 94,
      verdict: 'PASS',
      keyNotes: 'This is real and not morphed — natural blinks, steady face tracking, and 6/6 spoken digits verified.',
      isSample: true,
      details: {
        processingMode: 'On-device WebRTC + Web Audio VAD',
        signals: [
          { label: 'Visual Liveness', score: 96, summary: 'Consistent skin micro-texture & ambient specular reflections' },
          { label: 'Motion Consistency', score: 92, summary: '2 natural blinks and smooth micro-saccades detected' },
          { label: 'Voice / Speech Match', score: 94, summary: 'Live VAD active; digits 482915 matched spoken cadence' },
        ],
      },
    },
    {
      id: 'sample-video-1',
      timestamp: new Date(now - 1000 * 60 * 48).toISOString(),
      mode: 'Video Upload',
      targetName: 'caller_checkin_clip.mp4',
      confidence: 58,
      verdict: 'NEEDS_REVIEW',
      keyNotes: 'This video might be AI-generated or altered — movement around the jaw looked slightly unnatural.',
      isSample: true,
      details: {
        processingMode: 'On-device Frame Sampling Pipeline',
        signals: [
          { label: 'Frame Temporal Stability', score: 61, summary: 'Minor boundary shimmer between 1.2s and 2.4s' },
          { label: 'Blink & Head-Pose Cadence', score: 54, summary: 'Reduced involuntary micro-motion across 5 sampled frames' },
          { label: 'Audio Track Integrity', score: 72, summary: 'Single-channel 44.1 kHz stream; moderate background noise' },
        ],
        flags: [
          {
            severity: 'warning',
            code: 'TEMPORAL_BOUNDARY_JITTER',
            label: 'Temporal boundary jitter',
            detail: 'Pixel variance around mid-frame contour suggests re-encoding or face-swap blending.',
          },
        ],
      },
    },
    {
      id: 'sample-photo-1',
      timestamp: new Date(now - 1000 * 60 * 125).toISOString(),
      mode: 'Photo Upload',
      targetName: 'kyc_selfie_edited.png',
      confidence: 31,
      verdict: 'FAIL',
      keyNotes: 'This is 100% AI-generated or morphed — original camera data is missing and skin texture looks synthetic.',
      isSample: true,
      details: {
        processingMode: 'On-device Canvas + EXIF Parser',
        signals: [
          { label: 'Metadata & EXIF Provenance', score: 22, summary: 'PNG export lacks camera sensor EXIF tags' },
          { label: 'Noise & Artifact Consistency', score: 34, summary: 'Over-smoothed high-frequency band in facial region' },
          { label: 'Face Geometry & Lighting', score: 38, summary: 'Asymmetric specular highlights detected' },
        ],
        flags: [
          {
            severity: 'critical',
            code: 'NO_CAMERA_EXIF',
            label: 'Camera EXIF absent',
            detail: 'File header indicates raster export or screenshot rather than direct camera capture.',
          },
          {
            severity: 'warning',
            code: 'SMOOTHING_ANOMALY',
            label: 'Frequency smoothing cue',
            detail: 'Uniform noise floor deviates from natural CMOS sensor grain.',
          },
        ],
      },
    },
    {
      id: 'sample-voice-1',
      timestamp: new Date(now - 1000 * 60 * 240).toISOString(),
      mode: 'Voice Check',
      targetName: 'voice_confirm_739104.wav',
      confidence: 91,
      verdict: 'PASS',
      keyNotes: 'This voice is real and not AI-generated — natural breathing pauses and steady voice tone were detected.',
      isSample: true,
      details: {
        processingMode: 'Web Audio API Spectral & VAD Analyzer',
        signals: [
          { label: 'Voice Activity & Cadence', score: 93, summary: 'Natural syllabic pauses and breath intake detected' },
          { label: 'Spectral Naturalness', score: 89, summary: 'Healthy harmonic-to-noise ratio without vocoder artifacts' },
          { label: 'Noise Floor Consistency', score: 91, summary: 'Steady room tone across silence intervals' },
        ],
      },
    },
  ];
}

export function loadThemePreference(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (stored === 'dark' || stored === 'light') return stored;
  return 'light';
}

export function saveThemePreference(theme: 'light' | 'dark'): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(THEME_STORAGE_KEY, theme);
}
