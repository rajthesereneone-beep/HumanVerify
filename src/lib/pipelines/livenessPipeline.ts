import type {
  ChallengeKind,
  LivenessChallenge,
  LivenessResult,
  SignalMetric,
  VerificationVerdict,
} from '../../types/verification';
import { getLivePlainVerdict } from '../verdictCopy';

/**
 * Pluggable On-Device Liveness Pipeline
 * -------------------------------------
 * Runs 100% locally in the browser using real-time Canvas 2D face localization,
 * motion-gated bilateral eye-blink state tracking, horizontal head-yaw tracking
 * (feature centroid + 1D eye-band cross-correlation), Web Audio RMS/VAD, and
 * Web Speech API digit normalization.
 */

export function generateRandomDigits(length = 6): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += Math.floor(Math.random() * 10).toString();
  }
  return out;
}

export function generateChallenge(preferredKind?: ChallengeKind): LivenessChallenge {
  const kinds: ChallengeKind[] = ['head-turn', 'blink-twice', 'read-digits'];
  const kind = preferredKind ?? kinds[Math.floor(Math.random() * kinds.length)];
  const id = `chg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  switch (kind) {
    case 'head-turn':
      return {
        id,
        kind,
        instruction: 'Turn head left or right, then return',
        detail:
          'Look straight at the camera for a moment, slowly turn your head ~20° left or right, then turn back to center.',
        durationSec: 6,
      };
    case 'blink-twice':
      return {
        id,
        kind,
        instruction: 'Blink twice naturally',
        detail:
          'Keep your head steady facing the camera and perform two clear, natural eye blinks.',
        durationSec: 6,
      };
    case 'read-digits': {
      const digits = generateRandomDigits(6);
      return {
        id,
        kind,
        instruction: `Read aloud the displayed digits: ${digits}`,
        detail: 'Speak clearly at normal conversational pace into your microphone.',
        targetDigits: digits,
        durationSec: 7,
      };
    }
  }
}

const SPOKEN_DIGIT_WORDS: Record<string, string> = {
  zero: '0',
  oh: '0',
  o: '0',
  owe: '0',
  naught: '0',
  nought: '0',
  one: '1',
  won: '1',
  two: '2',
  too: '2',
  to: '2',
  three: '3',
  four: '4',
  for: '4',
  fore: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  ate: '8',
  nine: '9',
  niner: '9',
};

const SPOKEN_TEENS_WORDS: Record<string, string> = {
  ten: '10',
  eleven: '11',
  twelve: '12',
  thirteen: '13',
  fourteen: '14',
  fifteen: '15',
  sixteen: '16',
  seventeen: '17',
  eighteen: '18',
  nineteen: '19',
};

const SPOKEN_TENS_WORDS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fourty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const SPOKEN_UNIT_VALUES: Record<string, number> = {
  one: 1,
  won: 1,
  two: 2,
  too: 2,
  to: 2,
  three: 3,
  four: 4,
  for: 4,
  fore: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  ate: 8,
  nine: 9,
  niner: 9,
};

interface SpokenTranscriptTokens {
  cleanedDigits: string;
  digitTokenCount: number;
  nonDigitWordCount: number;
}

function isNumberStartToken(token: string | undefined): boolean {
  if (!token) return false;
  return (
    /^\d+$/.test(token) ||
    SPOKEN_DIGIT_WORDS[token] !== undefined ||
    SPOKEN_TEENS_WORDS[token] !== undefined ||
    SPOKEN_TENS_WORDS[token] !== undefined ||
    token === 'double' ||
    token === 'triple'
  );
}

function resolveSingleDigit(token: string | undefined): string | null {
  if (!token) return null;
  if (/^\d$/.test(token)) return token;
  return SPOKEN_DIGIT_WORDS[token] ?? null;
}

function tokenizeSpokenTranscript(transcript: string): SpokenTranscriptTokens {
  const tokens = transcript
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  let cleanedDigits = '';
  let digitTokenCount = 0;
  let nonDigitWordCount = 0;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];

    // Handle "double four" -> "44", "triple zero" -> "000"
    if (token === 'double' || token === 'triple') {
      const repeated = resolveSingleDigit(tokens[i + 1]);
      if (repeated !== null) {
        const count = token === 'double' ? 2 : 3;
        cleanedDigits += repeated.repeat(count);
        digitTokenCount += count;
        i += 1;
        continue;
      }
    }

    // Handle "<1-9> hundred [and] [<1-99>]" -> 3-digit group (e.g. "four hundred and eighty two" -> "482")
    const hundredsDigit = resolveSingleDigit(token);
    if (hundredsDigit !== null && hundredsDigit !== '0' && tokens[i + 1] === 'hundred') {
      let total = Number(hundredsDigit) * 100;
      let j = i + 2;
      if (tokens[j] === 'and' && isNumberStartToken(tokens[j + 1])) {
        j += 1;
      }
      const rem = tokens[j];
      if (rem && SPOKEN_TENS_WORDS[rem] !== undefined) {
        const nextUnit = SPOKEN_UNIT_VALUES[tokens[j + 1]] ?? (/^[1-9]$/.test(tokens[j + 1] ?? '') ? Number(tokens[j + 1]) : undefined);
        if (nextUnit !== undefined) {
          total += SPOKEN_TENS_WORDS[rem] + nextUnit;
          j += 2;
        } else {
          total += SPOKEN_TENS_WORDS[rem];
          j += 1;
        }
      } else if (rem && SPOKEN_TEENS_WORDS[rem]) {
        total += Number(SPOKEN_TEENS_WORDS[rem]);
        j += 1;
      } else if (rem && SPOKEN_UNIT_VALUES[rem] !== undefined) {
        total += SPOKEN_UNIT_VALUES[rem];
        j += 1;
      } else if (rem && /^\d{1,2}$/.test(rem)) {
        const remVal = Number(rem);
        if (remVal >= 1 && remVal <= 99) {
          total += remVal;
          j += 1;
        }
      }
      cleanedDigits += String(total);
      digitTokenCount += 3;
      i = j - 1;
      continue;
    }

    // Ignore connector "and" when joining spoken number chunks
    if (token === 'and' && digitTokenCount > 0 && isNumberStartToken(tokens[i + 1])) {
      continue;
    }

    if (/^\d+$/.test(token)) {
      cleanedDigits += token;
      digitTokenCount += token.length;
    } else if (SPOKEN_TENS_WORDS[token] !== undefined) {
      const next = tokens[i + 1];
      const unitVal =
        (next ? SPOKEN_UNIT_VALUES[next] : undefined) ??
        (next && /^[1-9]$/.test(next) ? Number(next) : undefined);
      if (unitVal !== undefined) {
        cleanedDigits += String(SPOKEN_TENS_WORDS[token] + unitVal);
        digitTokenCount += 2;
        i++;
      } else {
        cleanedDigits += String(SPOKEN_TENS_WORDS[token]);
        digitTokenCount += 2;
      }
    } else if (SPOKEN_TEENS_WORDS[token]) {
      cleanedDigits += SPOKEN_TEENS_WORDS[token];
      digitTokenCount += 2;
    } else if (SPOKEN_DIGIT_WORDS[token]) {
      cleanedDigits += SPOKEN_DIGIT_WORDS[token];
      digitTokenCount += 1;
    } else {
      nonDigitWordCount += 1;
    }
  }

  return { cleanedDigits, digitTokenCount, nonDigitWordCount };
}

function longestCommonSubsequenceLength(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0 || n === 0) return 0;

  const dp = new Array<number>(n + 1).fill(0);
  for (let i = 1; i <= m; i++) {
    let prev = 0;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev + 1;
      } else {
        dp[j] = Math.max(dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

export interface SpokenDigitEvaluation {
  cleanedDigits: string;
  matched: boolean;
  partialMatch: boolean;
  ratio: number;
  nonDigitWordCount: number;
  digitTokenCount: number;
}

function scoreTokenizedDigits(
  tokens: SpokenTranscriptTokens,
  targetDigits: string
): SpokenDigitEvaluation {
  const { cleanedDigits, digitTokenCount, nonDigitWordCount } = tokens;

  if (!targetDigits || !cleanedDigits) {
    return {
      cleanedDigits,
      matched: false,
      partialMatch: false,
      ratio: 0,
      nonDigitWordCount,
      digitTokenCount,
    };
  }

  const exactMatch = cleanedDigits.includes(targetDigits);
  const lcs = exactMatch
    ? targetDigits.length
    : longestCommonSubsequenceLength(cleanedDigits, targetDigits);
  const denom = exactMatch
    ? targetDigits.length
    : Math.max(targetDigits.length, cleanedDigits.length);
  const ratio = denom > 0 ? lcs / denom : 0;

  const allowedNonDigitWords = digitTokenCount >= 6 ? 3 : 2;
  const wordsDominate = nonDigitWordCount > digitTokenCount;
  const matched =
    !wordsDominate &&
    (exactMatch || (ratio >= 0.8 && nonDigitWordCount <= allowedNonDigitWords));
  const partialMatch =
    !matched &&
    !wordsDominate &&
    ratio >= 0.65 &&
    nonDigitWordCount <= allowedNonDigitWords;

  return {
    cleanedDigits,
    matched,
    partialMatch,
    ratio,
    nonDigitWordCount,
    digitTokenCount,
  };
}

/**
 * Compares spoken transcript against target digits using ordered sequence matching
 * and rejects utterances dominated by non-digit words.
 */
export function evaluateSpokenDigits(
  transcript: string,
  targetDigits: string
): SpokenDigitEvaluation {
  const primary = scoreTokenizedDigits(tokenizeSpokenTranscript(transcript), targetDigits);

  // Web Speech API often splits spoken compound numbers like "eighty two" into "80 2".
  // Check a collapsed tens+unit variant and keep it only if it improves target alignment.
  const collapsedTranscript = transcript.replace(
    /\b(20|30|40|50|60|70|80|90)\s+([1-9])\b/g,
    (_, tens, unit) => String(Number(tens) + Number(unit))
  );
  if (collapsedTranscript !== transcript) {
    const collapsedEval = scoreTokenizedDigits(
      tokenizeSpokenTranscript(collapsedTranscript),
      targetDigits
    );
    if (
      (collapsedEval.matched && !primary.matched) ||
      collapsedEval.ratio > primary.ratio
    ) {
      return collapsedEval;
    }
  }

  return primary;
}

/**
 * Picks the best SpeechRecognition alternative for digit challenges while
 * preserving the recognizer's top hypothesis when digit scores are tied.
 */
export function selectBestDigitTranscript(
  alternatives: readonly string[],
  targetDigits: string
): string {
  const cleanedAlts = alternatives.map((a) => a.trim()).filter(Boolean);
  if (cleanedAlts.length === 0) return '';
  if (!targetDigits || cleanedAlts.length === 1) return cleanedAlts[0];

  let bestAlt = cleanedAlts[0];
  let bestScore = -Infinity;

  for (let i = 0; i < cleanedAlts.length; i++) {
    const alt = cleanedAlts[i];
    const ev = evaluateSpokenDigits(alt, targetDigits);
    const score =
      (ev.matched ? 1000 : 0) +
      (ev.partialMatch ? 200 : 0) +
      ev.ratio * 100 +
      Math.min(12, ev.digitTokenCount) * 2 -
      ev.nonDigitWordCount * 3 -
      i * 0.01;
    if (score > bestScore) {
      bestScore = score;
      bestAlt = alt;
    }
  }

  return bestAlt;
}

export function extractSpokenDigits(transcript: string): string {
  return tokenizeSpokenTranscript(transcript).cleanedDigits;
}

export interface VoiceFrameTelemetry {
  bars: number[]; // 24 spectrum bars (8..100)
  level: number; // calibrated voice level (0..1)
  levelPct: number; // 0..100
  isSpeaking: boolean;
  vadActiveFrames: number;
  audioRmsPeak: number;
  speechBurstCount: number;
}

/**
 * Adaptive Web Audio Voice Activity & Speech-Band Detector.
 * Combines DC-removed time-domain RMS with speech-band (80 Hz – 3.8 kHz) and
 * fricative-band (3.8 – 7.5 kHz) spectral energy against an adaptive ambient noise floor.
 */
export class VoiceActivityDetector {
  private noiseFloor = 0.025;
  private baselineFrames = 0;
  private lastActiveTs = 0;
  private lastBurstTs = 0;
  private wasRawActive = false;
  private vadActiveFrames = 0;
  private audioRmsPeak = 0;
  private speechBurstCount = 0;

  resetSession(): void {
    this.lastActiveTs = 0;
    this.lastBurstTs = 0;
    this.wasRawActive = false;
    this.vadActiveFrames = 0;
    this.audioRmsPeak = 0;
    this.speechBurstCount = 0;
  }

  resetAll(): void {
    this.noiseFloor = 0.025;
    this.baselineFrames = 0;
    this.resetSession();
  }

  processFrame(
    timeDomain: ArrayLike<number>,
    freqBins: ArrayLike<number>,
    sampleRate: number,
    fftSize: number,
    timestampMs = Date.now(),
    isCapturing = true
  ): VoiceFrameTelemetry {
    // 1. DC-removed time-domain waveform RMS
    let calibratedRms = 0;
    if (timeDomain.length > 0) {
      let mean = 0;
      for (let i = 0; i < timeDomain.length; i++) {
        mean += timeDomain[i];
      }
      mean /= timeDomain.length;

      let sumSq = 0;
      for (let i = 0; i < timeDomain.length; i++) {
        const centered = timeDomain[i] - mean;
        sumSq += centered * centered;
      }
      const rawRms = Math.sqrt(sumSq / timeDomain.length);
      calibratedRms = clamp(Math.pow(rawRms * 5.2, 0.72), 0, 1);
    }

    // 2. Speech-band spectral energy (80 Hz - 7500 Hz) & 24-bar log-spaced visualizer
    const numBins = freqBins.length;
    const binHz = sampleRate / Math.max(1, fftSize);
    let lowSum = 0;
    let lowCnt = 0;
    let speechSqSum = 0;
    let speechCnt = 0;
    const topSpeechBins = [0, 0, 0, 0, 0, 0];
    let fricSum = 0;
    let fricCnt = 0;

    for (let k = 0; k < numBins; k++) {
      const hz = k * binHz;
      const mag = (freqBins[k] ?? 0) / 255;
      if (hz < 80) {
        lowSum += mag;
        lowCnt++;
      } else if (hz <= 3800) {
        speechSqSum += mag * mag;
        speechCnt++;
        if (mag > topSpeechBins[0]) {
          topSpeechBins[0] = mag;
          topSpeechBins.sort((a, b) => a - b);
        }
      } else if (hz <= 7500) {
        fricSum += mag;
        fricCnt++;
      }
    }

    const lowEnergy = lowCnt > 0 ? lowSum / lowCnt : 0;
    const speechRms = speechCnt > 0 ? Math.sqrt(speechSqSum / speechCnt) : 0;
    const speechPeakAvg =
      topSpeechBins.reduce((acc, v) => acc + v, 0) / topSpeechBins.length;
    const speechBandEnergy = speechRms * 0.55 + speechPeakAvg * 0.45;
    const fricEnergy = fricCnt > 0 ? fricSum / fricCnt : 0;
    const speechLevel = clamp(speechBandEnergy * 0.82 + fricEnergy * 0.18, 0, 1);

    const voiceSpectralRatio =
      (speechBandEnergy + fricEnergy) /
      (lowEnergy + speechBandEnergy + fricEnergy + 0.01);

    const bars: number[] = [];
    const minFreq = 80;
    const maxFreq = Math.min(7500, sampleRate * 0.45);
    const freqRatio = Math.max(2, maxFreq / minFreq);
    for (let b = 0; b < 24; b++) {
      const f0 = minFreq * Math.pow(freqRatio, b / 24);
      const f1 = minFreq * Math.pow(freqRatio, (b + 1) / 24);
      const startBin = clamp(Math.floor(f0 / binHz), 0, Math.max(0, numBins - 1));
      const endBin = clamp(Math.ceil(f1 / binHz), startBin, Math.max(0, numBins - 1));
      let peak = 0;
      let sum = 0;
      let cnt = 0;
      for (let k = startBin; k <= endBin; k++) {
        const mag = (freqBins[k] ?? 0) / 255;
        if (mag > peak) peak = mag;
        sum += mag;
        cnt++;
      }
      const bandVal = cnt > 0 ? (sum / cnt) * 0.5 + peak * 0.5 : 0;
      bars.push(clamp(Math.round(Math.max(8, bandVal * 118)), 8, 100));
    }

    const combinedLevel = clamp(calibratedRms * 0.62 + speechLevel * 0.38, 0, 1);

    // 3. Adaptive ambient noise floor & hangover-smoothed VAD
    if (this.baselineFrames < 8) {
      this.noiseFloor = clamp(
        this.baselineFrames === 0
          ? combinedLevel
          : this.noiseFloor * 0.75 + combinedLevel * 0.25,
        0.005,
        0.16
      );
      this.baselineFrames += 1;
    }

    const snrThreshold = Math.max(0.055, this.noiseFloor * 1.65 + 0.028);
    const spectralVoiceLike = speechLevel >= 0.045 && voiceSpectralRatio >= 0.38;
    const rawActive =
      (combinedLevel >= snrThreshold ||
        (calibratedRms >= 0.09 && speechLevel >= 0.06)) &&
      spectralVoiceLike;

    if (!rawActive && combinedLevel < this.noiseFloor * 1.5) {
      this.noiseFloor = clamp(this.noiseFloor * 0.96 + combinedLevel * 0.04, 0.005, 0.16);
    }

    if (rawActive) {
      this.lastActiveTs = timestampMs;
    }
    const isSpeaking =
      rawActive || (this.lastActiveTs > 0 && timestampMs - this.lastActiveTs <= 170);

    if (isCapturing) {
      if (combinedLevel > this.audioRmsPeak) {
        this.audioRmsPeak = combinedLevel;
      }
      if (isSpeaking) {
        this.vadActiveFrames += 1;
      }
      if (rawActive && !this.wasRawActive && timestampMs - this.lastBurstTs >= 130) {
        this.speechBurstCount += 1;
        this.lastBurstTs = timestampMs;
      }
      this.wasRawActive = rawActive;
    } else {
      this.wasRawActive = false;
    }

    return {
      bars,
      level: combinedLevel,
      levelPct: Math.round(combinedLevel * 100),
      isSpeaking,
      vadActiveFrames: this.vadActiveFrames,
      audioRmsPeak: this.audioRmsPeak,
      speechBurstCount: this.speechBurstCount,
    };
  }
}

export function createVoiceActivityDetector(): VoiceActivityDetector {
  return new VoiceActivityDetector();
}

export interface FaceBoxNorm {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

export interface ExternalFaceTelemetry {
  detected: boolean;
  yawDeg?: number;
  pitchDeg?: number;
  rollDeg?: number;
  faceBox?: FaceBoxNorm;
  poseSource?: 'mediapipe-matrix' | 'mediapipe-landmarks' | 'pixel-cv';
}

export interface FrameTelemetry {
  motionScore: number; // 0-100
  centerFacePresence: number; // 0-100
  blinkImpulse: boolean;
  blinkCount: number;
  headYawDeg: number; // signed: negative = left, positive = right
  peakHeadYawDeg: number; // max abs yaw observed in session
  returnedToCenter: boolean;
  faceBox: FaceBoxNorm;
  poseSource: 'mediapipe-matrix' | 'mediapipe-landmarks' | 'pixel-cv';
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

/**
 * Extracts 3D head Euler angles (degrees) from MediaPipe FaceLandmarker's
 * 4x4 `facialTransformationMatrixes` data array.
 * Handles column-major (MediaPipe default) and row-major layouts safely.
 */
export function extractHeadPoseFromMatrix(
  matrixData: ArrayLike<number> | null | undefined
): { yawDeg: number; pitchDeg: number; rollDeg: number } | null {
  if (!matrixData || matrixData.length < 16) return null;

  // Detect layout via translation elements: column-major puts tx,ty,tz at [12,13,14]
  const colMajorTransMag =
    Math.abs(matrixData[12]) + Math.abs(matrixData[13]) + Math.abs(matrixData[14]);
  const rowMajorTransMag =
    Math.abs(matrixData[3]) + Math.abs(matrixData[7]) + Math.abs(matrixData[11]);
  const isRowMajor = rowMajorTransMag > 0.5 && colMajorTransMag < 0.05;

  // Extract face forward (+Z) vector in camera space and face +X/+Y axes
  const r00 = matrixData[0];
  const r10 = isRowMajor ? matrixData[4] : matrixData[1];
  const r02 = isRowMajor ? matrixData[2] : matrixData[8];
  const r12 = isRowMajor ? matrixData[6] : matrixData[9];
  const r22 = isRowMajor ? matrixData[10] : matrixData[10];

  if (!Number.isFinite(r02) || !Number.isFinite(r12) || !Number.isFinite(r22)) {
    return null;
  }

  const fwdNorm = Math.hypot(r02, r12, r22);
  if (fwdNorm < 1e-4) return null;

  const nx = r02 / fwdNorm;
  const ny = r12 / fwdNorm;
  const nz = r22 / fwdNorm;

  // Horizontal yaw of the nose vector in the camera XZ plane (invariant to roll & pitch)
  const yawDeg = (Math.atan2(nx, Math.max(1e-4, nz)) * 180) / Math.PI;
  const pitchDeg = (Math.asin(clamp(-ny, -1, 1)) * 180) / Math.PI;
  const rollDeg = (Math.atan2(r10, r00) * 180) / Math.PI;

  return {
    yawDeg: clamp(yawDeg, -75, 75),
    pitchDeg: clamp(pitchDeg, -60, 60),
    rollDeg: clamp(rollDeg, -75, 75),
  };
}

/**
 * Fallback 3D pose + tight face bounding box directly from MediaPipe's 478 landmarks.
 */
export function extractHeadPoseFromLandmarks(
  landmarks: ArrayLike<{ x: number; y: number; z?: number }> | null | undefined
): { yawDeg: number; faceBox: FaceBoxNorm } | null {
  if (!landmarks || landmarks.length < 455) return null;

  let minX = 1;
  let maxX = 0;
  let minY = 1;
  let maxY = 0;

  for (let i = 0; i < landmarks.length; i++) {
    const pt = landmarks[i];
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  const rawW = Math.max(0.05, maxX - minX);
  const rawH = Math.max(0.08, maxY - minY);
  // Pad slightly above eyebrows for forehead and tiny side/chin margin
  const padX = rawW * 0.08;
  const padTop = rawH * 0.16;
  const padBottom = rawH * 0.05;

  const bx = clamp(minX - padX, 0.02, 0.85);
  const by = clamp(minY - padTop, 0.02, 0.85);
  const bw = clamp(rawW + padX * 2, 0.12, 0.92 - bx);
  const bh = clamp(rawH + padTop + padBottom, 0.16, 0.94 - by);

  // Landmarks: 1 = nose tip, 234 = viewer-left cheek, 454 = viewer-right cheek
  const nose = landmarks[1];
  const leftCheek = landmarks[234];
  const rightCheek = landmarks[454];

  const dx = rightCheek.x - leftCheek.x;
  const dz = (rightCheek.z ?? 0) - (leftCheek.z ?? 0);
  const cheekMidX = (leftCheek.x + rightCheek.x) * 0.5;
  const halfCheekSpan = Math.max(0.02, Math.abs(dx) * 0.5);

  // Combine 3D cheek depth tilt and 2D nose-tip projection offset
  // Note: smaller/negative z is closer to camera, so turning left makes rightCheek.z < leftCheek.z (dz < 0)
  const yawFromDepth = (Math.atan2(dz, Math.max(0.02, Math.abs(dx))) * 180) / Math.PI;
  const noseProjRatio = clamp((nose.x - cheekMidX) / halfCheekSpan, -1, 1);
  const yawFromNoseProj = (Math.asin(clamp(noseProjRatio * 0.88, -0.96, 0.96)) * 180) / Math.PI;

  const yawDeg = clamp(yawFromDepth * 0.6 + yawFromNoseProj * 0.4, -70, 70);

  return {
    yawDeg,
    faceBox: { x: bx, y: by, w: bw, h: bh },
  };
}

interface ImageDataLike {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
}

/**
 * Stateful computer-vision tracker for a liveness session.
 * Uses MediaPipe 3D head pose when supplied, with an intra-face symmetry/silhouette
 * pixel-CV fallback. Separates head-yaw rotation from eye-blink impulses.
 */
export class LivenessVisionTracker {
  private prevGray: Uint8Array | null = null;
  private prevStrip: Float32Array | null = null;

  // Smoothed face box in pixel coords
  private cx = 0;
  private cy = 0;
  private faceW = 0;
  private faceH = 0;
  private initializedBox = false;

  // Session baselines for pixel fallback & yaw tracking
  private baselineFrames = 0;
  private baselineSymOffset = 0;
  private accumCorrPx = 0;
  private smoothedYawDeg = 0;
  private prevSmoothedYawDeg = 0;
  private peakHeadYawDeg = 0;
  private leftPeakYawDeg = 0;
  private rightPeakYawDeg = 0;
  private yawTurnFrames = 0;
  private returnedToCenter = false;

  // Motion-gated bilateral blink state machine
  private openEyeBaseline = 0;
  private blinkPhase: 'open' | 'blinking' = 'open';
  private blinkStartTs = 0;
  private blinkPeakDelta = 0;
  private blinkPeakDip = 0;
  private lastBlinkTs = 0;
  private sessionBlinkCount = 0;

  /** Resets session challenge accumulators while keeping smooth face box lock. */
  resetSession(): void {
    this.baselineFrames = 0;
    this.baselineSymOffset = 0;
    this.accumCorrPx = 0;
    this.prevSmoothedYawDeg = 0;
    this.peakHeadYawDeg = 0;
    this.leftPeakYawDeg = 0;
    this.rightPeakYawDeg = 0;
    this.yawTurnFrames = 0;
    this.returnedToCenter = false;

    this.openEyeBaseline = 0;
    this.blinkPhase = 'open';
    this.blinkStartTs = 0;
    this.blinkPeakDelta = 0;
    this.blinkPeakDip = 0;
    this.lastBlinkTs = 0;
    this.sessionBlinkCount = 0;
  }

  /** Full reset when camera disconnects. */
  resetAll(): void {
    this.prevGray = null;
    this.prevStrip = null;
    this.initializedBox = false;
    this.smoothedYawDeg = 0;
    this.resetSession();
  }

  processFrame(
    imageData: ImageDataLike,
    timestampMs = Date.now(),
    isCapturing = true,
    externalFace?: ExternalFaceTelemetry
  ): FrameTelemetry {
    const { width, height, data } = imageData;
    const totalPixels = width * height;
    const currGray = new Uint8Array(totalPixels);
    const skinMask = new Uint8Array(totalPixels);

    // 1. Grayscale + broad lighting-tolerant YCbCr skin likelihood
    for (let i = 0; i < totalPixels; i++) {
      const rgbaIdx = i * 4;
      const r = data[rgbaIdx];
      const g = data[rgbaIdx + 1];
      const b = data[rgbaIdx + 2];
      const gray = (r * 77 + g * 150 + b * 29) >> 8;
      currGray[i] = gray;

      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      if (gray > 28 && cb >= 70 && cb <= 136 && cr >= 127 && cr <= 182 && r >= b * 0.85) {
        skinMask[i] = 1;
      }
    }

    const hasExternalPose = Boolean(
      externalFace?.detected && externalFace.yawDeg !== undefined && Number.isFinite(externalFace.yawDeg)
    );
    const externalMissing = externalFace !== undefined && !externalFace.detected;

    // 2. Locate face bounding box (use MediaPipe box when provided, else spatial skin+edge projection)
    if (hasExternalPose && externalFace?.faceBox) {
      const fb = externalFace.faceBox;
      const rawCx = (fb.x + fb.w * 0.5) * width;
      const rawCy = (fb.y + fb.h * 0.5) * height;
      const rawW = clamp(fb.w * width, width * 0.14, width * 0.9);
      const rawH = clamp(fb.h * height, height * 0.18, height * 0.92);

      if (!this.initializedBox) {
        this.cx = rawCx;
        this.cy = rawCy;
        this.faceW = rawW;
        this.faceH = rawH;
        this.initializedBox = true;
      } else {
        const alpha = 0.55;
        this.cx = this.cx * (1 - alpha) + rawCx * alpha;
        this.cy = this.cy * (1 - alpha) + rawCy * alpha;
        this.faceW = this.faceW * (1 - alpha) + rawW * alpha;
        this.faceH = this.faceH * (1 - alpha) + rawH * alpha;
      }
    } else {
      const scanMinX = Math.floor(width * 0.08);
      const scanMaxX = Math.floor(width * 0.92);
      const scanMinY = Math.floor(height * 0.06);
      const scanMaxY = Math.floor(height * 0.94);

      let sumW = 0;
      let sumX = 0;
      let sumY = 0;
      let sumXX = 0;
      let sumYY = 0;

      for (let y = scanMinY; y < scanMaxY; y++) {
        const ny = (y / height - 0.48) * 2;
        const wy = Math.max(0.15, 1 - ny * ny * 0.65);
        for (let x = scanMinX; x < scanMaxX; x++) {
          const idx = y * width + x;
          const nx = (x / width - 0.5) * 2;
          const wx = Math.max(0.15, 1 - nx * nx * 0.7);
          const gx = Math.abs(currGray[idx] - currGray[idx - 1]);
          const gy = Math.abs(currGray[idx] - currGray[idx - width]);
          const edge = Math.min(24, gx + gy);
          const w = (skinMask[idx] ? 2.4 : 0.12) * wx * wy + edge * 0.055 * wx * wy;

          sumW += w;
          sumX += x * w;
          sumY += y * w;
          sumXX += x * x * w;
          sumYY += y * y * w;
        }
      }

      const rawCx = sumW > 0 ? sumX / sumW : width * 0.5;
      const rawCy = sumW > 0 ? sumY / sumW : height * 0.48;
      const varX = sumW > 0 ? Math.max(25, sumXX / sumW - rawCx * rawCx) : (width * 0.12) ** 2;
      const varY = sumW > 0 ? Math.max(36, sumYY / sumW - rawCy * rawCy) : (height * 0.16) ** 2;

      const rawW = clamp(Math.sqrt(varX) * 2.85, width * 0.28, width * 0.54);
      const rawH = clamp(Math.sqrt(varY) * 3.05, height * 0.38, height * 0.72);

      if (!this.initializedBox) {
        this.cx = rawCx;
        this.cy = rawCy;
        this.faceW = rawW;
        this.faceH = rawH;
        this.initializedBox = true;
      } else {
        const alpha = 0.28;
        this.cx = this.cx * (1 - alpha) + rawCx * alpha;
        this.cy = this.cy * (1 - alpha) + rawCy * alpha;
        this.faceW = this.faceW * (1 - alpha) + rawW * alpha;
        this.faceH = this.faceH * (1 - alpha) + rawH * alpha;
      }
    }

    const fMinX = clamp(Math.round(this.cx - this.faceW * 0.5), 1, width - 3);
    const fMaxX = clamp(Math.round(this.cx + this.faceW * 0.5), fMinX + 2, width - 2);
    const fMinY = clamp(Math.round(this.cy - this.faceH * 0.5), 1, height - 3);
    const fMaxY = clamp(Math.round(this.cy + this.faceH * 0.5), fMinY + 2, height - 2);

    // 3. Measure face presence and frame motion
    let facePixels = 0;
    let faceContrastSum = 0;
    let faceSkinCount = 0;
    let faceMotionSum = 0;

    for (let y = fMinY; y <= fMaxY; y++) {
      for (let x = fMinX; x <= fMaxX; x++) {
        const idx = y * width + x;
        facePixels++;
        if (skinMask[idx]) faceSkinCount++;
        const gx = Math.abs(currGray[idx] - currGray[idx - 1]);
        const gy = Math.abs(currGray[idx] - currGray[idx - width]);
        faceContrastSum += gx + gy;
        if (this.prevGray) {
          faceMotionSum += Math.abs(currGray[idx] - this.prevGray[idx]);
        }
      }
    }

    const avgFaceContrast = faceContrastSum / Math.max(1, facePixels);
    const skinFraction = faceSkinCount / Math.max(1, facePixels);
    const avgMotion = this.prevGray ? faceMotionSum / Math.max(1, facePixels) : 0;

    let centerFacePresence = clamp(
      Math.round(avgFaceContrast * 4.2 + skinFraction * 42 + 18),
      12,
      99
    );
    if (hasExternalPose) {
      centerFacePresence = clamp(Math.round(Math.max(centerFacePresence, 82 + Math.min(16, avgFaceContrast * 1.4))), 78, 99);
    } else if (externalMissing) {
      centerFacePresence = Math.min(centerFacePresence, 28);
    }
    const motionScore = clamp(Math.round(avgMotion * 5.0), 0, 100);

    // 4. Head-Turn (yaw) estimation: MediaPipe 3D pose primary, intra-face symmetry fallback
    let stepDx = 0;
    let poseSource: FrameTelemetry['poseSource'] = 'pixel-cv';

    if (hasExternalPose && externalFace?.yawDeg !== undefined) {
      poseSource = externalFace.poseSource ?? 'mediapipe-matrix';
      const rawYawDeg = clamp(externalFace.yawDeg, -65, 65);
      this.prevSmoothedYawDeg = this.smoothedYawDeg;
      this.smoothedYawDeg = this.smoothedYawDeg * 0.35 + rawYawDeg * 0.65;
    } else if (externalMissing) {
      // Face temporarily lost; gently relax yaw toward 0 instead of inventing random angles
      this.prevSmoothedYawDeg = this.smoothedYawDeg;
      this.smoothedYawDeg = this.smoothedYawDeg * 0.85;
    } else {
      // Pure-JS fallback: measure intra-face silhouette midpoint vs local-contrast feature axis
      const bandMinY = clamp(Math.round(this.cy - this.faceH * 0.2), 1, height - 2);
      const bandMaxY = clamp(Math.round(this.cy + this.faceH * 0.16), bandMinY + 2, height - 2);
      const bandMinX = clamp(Math.round(this.cx - this.faceW * 0.54), 1, width - 2);
      const bandMaxX = clamp(Math.round(this.cx + this.faceW * 0.54), bandMinX + 4, width - 2);

      // Estimate true visible skin silhouette bounds in the eye-cheek band
      const colSkin = new Float32Array(width);
      for (let x = bandMinX; x <= bandMaxX; x++) {
        let sCount = 0;
        let total = 0;
        for (let y = bandMinY; y <= bandMaxY; y++) {
          if (skinMask[y * width + x]) sCount++;
          total++;
        }
        colSkin[x] = sCount / Math.max(1, total);
      }

      const centerCol = clamp(Math.round(this.cx), bandMinX, bandMaxX);
      let silLeft = bandMinX;
      for (let x = centerCol; x >= bandMinX; x--) {
        if (colSkin[x] < 0.2) {
          silLeft = x + 1;
          break;
        }
      }
      let silRight = bandMaxX;
      for (let x = centerCol; x <= bandMaxX; x++) {
        if (colSkin[x] < 0.2) {
          silRight = x - 1;
          break;
        }
      }
      const visFaceW = Math.max(this.faceW * 0.55, silRight - silLeft);
      const faceMidX = silRight - silLeft >= this.faceW * 0.4 ? (silLeft + silRight) * 0.5 : this.cx;

      // Local-contrast horizontal profile (side-lighting invariant high-pass)
      const featProfile = new Float32Array(width);
      const innerMinX = clamp(Math.round(faceMidX - visFaceW * 0.36), 2, width - 3);
      const innerMaxX = clamp(Math.round(faceMidX + visFaceW * 0.36), innerMinX + 4, width - 3);
      const strip = new Float32Array(width);
      const stripRows = Math.max(1, bandMaxY - bandMinY + 1);

      let featWSum = 0;
      let featXSum = 0;
      for (let x = innerMinX; x <= innerMaxX; x++) {
        let colGraySum = 0;
        let colEdgeSum = 0;
        for (let y = bandMinY; y <= bandMaxY; y++) {
          const idx = y * width + x;
          colGraySum += currGray[idx];
          const gx = Math.abs(currGray[idx + 1] - currGray[idx - 1]);
          const gy = Math.abs(currGray[idx + width] - currGray[idx - width]);
          colEdgeSum += gx + gy;
        }
        strip[x] = colGraySum / stripRows;
        const colFeat = colEdgeSum / stripRows;
        featProfile[x] = colFeat;
        featWSum += colFeat;
        featXSum += x * colFeat;
      }

      // Fill edges of strip for correlation search
      for (let x = 0; x < innerMinX; x++) strip[x] = strip[innerMinX];
      for (let x = innerMaxX + 1; x < width; x++) strip[x] = strip[innerMaxX];

      // Find symmetry axis of edge profile inside inner face
      let bestSymX = faceMidX;
      let bestSymErr = Infinity;
      const halfTest = Math.max(4, Math.floor(visFaceW * 0.2));
      const symStart = Math.max(innerMinX + halfTest, Math.round(faceMidX - visFaceW * 0.22));
      const symEnd = Math.min(innerMaxX - halfTest, Math.round(faceMidX + visFaceW * 0.22));
      for (let sx = symStart; sx <= symEnd; sx++) {
        let err = 0;
        for (let d = 1; d <= halfTest; d++) {
          err += Math.abs(featProfile[sx - d] - featProfile[sx + d]);
        }
        if (err < bestSymErr) {
          bestSymErr = err;
          bestSymX = sx;
        }
      }

      const innerFeatCx = featWSum > 0 ? featXSum / featWSum : faceMidX;
      const symOffset =
        ((innerFeatCx - faceMidX) * 0.55 + (bestSymX - faceMidX) * 0.45) / Math.max(12, visFaceW * 0.5);

      // Sub-pixel 1D inner-face strip tracking for blink steady-gate & smooth motion assist
      if (this.prevStrip) {
        const sMin = clamp(innerMinX + 4, 5, width - 6);
        const sMax = clamp(innerMaxX - 4, sMin + 4, width - 6);
        let bestDx = 0;
        let bestSad = Infinity;
        const sads: number[] = [];
        for (let dx = -4; dx <= 4; dx++) {
          let sad = 0;
          let cnt = 0;
          for (let x = sMin; x <= sMax; x++) {
            sad += Math.abs(strip[x + dx] - this.prevStrip[x]);
            cnt++;
          }
          const meanSad = sad / Math.max(1, cnt);
          sads.push(meanSad);
          if (meanSad < bestSad) {
            bestSad = meanSad;
            bestDx = dx;
          }
        }
        const bestIdx = bestDx + 4;
        if (bestIdx > 0 && bestIdx < sads.length - 1) {
          const denom = 2 * (sads[bestIdx - 1] - 2 * sads[bestIdx] + sads[bestIdx + 1]);
          if (denom > 1e-3) {
            stepDx = bestDx + (sads[bestIdx - 1] - sads[bestIdx + 1]) / denom;
          } else {
            stepDx = bestDx;
          }
        } else {
          stepDx = bestDx;
        }
      }
      this.prevStrip = strip;

      if (this.baselineFrames < 5) {
        const n = this.baselineFrames;
        this.baselineSymOffset = clamp((this.baselineSymOffset * n + symOffset) / (n + 1), -0.14, 0.14);
        this.baselineFrames++;
      } else {
        const relOffset = clamp(symOffset - this.baselineSymOffset, -0.9, 0.9);
        const yawFromSym = (Math.asin(clamp(relOffset * 1.15, -0.94, 0.94)) * 180) / Math.PI;
        this.accumCorrPx = clamp(this.accumCorrPx * 0.985 + stepDx * 0.5, -visFaceW * 0.3, visFaceW * 0.3);
        const yawFromCorr = (this.accumCorrPx / Math.max(14, visFaceW)) * 80;
        const rawYawDeg = clamp(yawFromSym * 0.8 + yawFromCorr * 0.2, -55, 55);

        this.prevSmoothedYawDeg = this.smoothedYawDeg;
        this.smoothedYawDeg = this.smoothedYawDeg * 0.45 + rawYawDeg * 0.55;
      }
    }

    if (isCapturing && !externalMissing) {
      const absYaw = Math.abs(this.smoothedYawDeg);
      if (absYaw > this.peakHeadYawDeg) {
        this.peakHeadYawDeg = absYaw;
      }
      if (this.smoothedYawDeg < 0 && absYaw > this.leftPeakYawDeg) {
        this.leftPeakYawDeg = absYaw;
      }
      if (this.smoothedYawDeg > 0 && absYaw > this.rightPeakYawDeg) {
        this.rightPeakYawDeg = absYaw;
      }
      if (absYaw >= 9) {
        this.yawTurnFrames++;
      }
      if (this.peakHeadYawDeg >= 12 && absYaw <= 8) {
        this.returnedToCenter = true;
      }
    }

    // 5. Bilateral Motion-Gated Eye Blink State Machine
    let blinkImpulse = false;
    if (this.prevGray && centerFacePresence >= 35) {
      const eyeY0 = clamp(Math.round(this.cy - this.faceH * 0.2), 1, height - 3);
      const eyeY1 = clamp(Math.round(this.cy - this.faceH * 0.02), eyeY0 + 2, height - 2);
      const leftX0 = clamp(Math.round(this.cx - this.faceW * 0.28), 1, width - 3);
      const leftX1 = clamp(Math.round(this.cx - this.faceW * 0.05), leftX0 + 2, width - 2);
      const rightX0 = clamp(Math.round(this.cx + this.faceW * 0.05), 1, width - 3);
      const rightX1 = clamp(Math.round(this.cx + this.faceW * 0.28), rightX0 + 2, width - 2);

      // Reference mouth/jaw-contour region below eyes (has strong edges that move during head turns, stays calm during blinks)
      const refX0 = clamp(Math.round(this.cx - this.faceW * 0.34), 1, width - 3);
      const refX1 = clamp(Math.round(this.cx + this.faceW * 0.34), refX0 + 2, width - 2);
      const refY0 = clamp(Math.round(this.cy + this.faceH * 0.14), 1, height - 3);
      const refY1 = clamp(Math.round(this.cy + this.faceH * 0.36), refY0 + 2, height - 2);

      const measureRoi = (x0: number, x1: number, y0: number, y1: number) => {
        let diffSum = 0;
        let vertGradSum = 0;
        let cnt = 0;
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const idx = y * width + x;
            diffSum += Math.abs(currGray[idx] - this.prevGray![idx]);
            vertGradSum += Math.abs(currGray[idx] - currGray[idx - width]);
            cnt++;
          }
        }
        return {
          delta: diffSum / Math.max(1, cnt),
          vertEnergy: vertGradSum / Math.max(1, cnt),
        };
      };

      const leftStats = measureRoi(leftX0, leftX1, eyeY0, eyeY1);
      const rightStats = measureRoi(rightX0, rightX1, eyeY0, eyeY1);
      const refStats = measureRoi(refX0, refX1, refY0, refY1);

      const bilateralDelta =
        Math.min(leftStats.delta, rightStats.delta) * 0.55 +
        ((leftStats.delta + rightStats.delta) * 0.5) * 0.45;
      const eyeVertEnergy = (leftStats.vertEnergy + rightStats.vertEnergy) * 0.5;
      const eyeToRefRatio = bilateralDelta / (refStats.delta + 1.15);

      if (this.openEyeBaseline === 0) {
        this.openEyeBaseline = eyeVertEnergy;
      }

      const opennessDip =
        this.openEyeBaseline > 0.5
          ? (this.openEyeBaseline - eyeVertEnergy) / this.openEyeBaseline
          : 0;

      const yawVelocity = Math.abs(this.smoothedYawDeg - this.prevSmoothedYawDeg);

      // Only update open-eye baseline when eyes & head are calm
      if (
        this.blinkPhase === 'open' &&
        refStats.delta < 3.0 &&
        bilateralDelta < 2.4 &&
        yawVelocity < 0.8 &&
        Math.abs(stepDx) < 0.75
      ) {
        this.openEyeBaseline = this.openEyeBaseline * 0.9 + eyeVertEnergy * 0.1;
      }

      const headSteady = refStats.delta < 3.8 && Math.abs(stepDx) < 0.85 && yawVelocity < 1.1;
      const refractoryElapsed = timestampMs - this.lastBlinkTs > 360;

      if (this.blinkPhase === 'open') {
        const strongEyeImpulse =
          eyeToRefRatio >= 1.65 &&
          bilateralDelta >= 1.7 &&
          Math.min(leftStats.delta, rightStats.delta) >= 1.2;
        const strongContrastDip = opennessDip >= 0.12 && bilateralDelta >= 1.35;

        if (headSteady && refractoryElapsed && (strongEyeImpulse || strongContrastDip)) {
          this.blinkPhase = 'blinking';
          this.blinkStartTs = timestampMs;
          this.blinkPeakDelta = bilateralDelta;
          this.blinkPeakDip = opennessDip;
        }
      } else {
        // Currently inside a candidate blink pulse
        if (bilateralDelta > this.blinkPeakDelta) this.blinkPeakDelta = bilateralDelta;
        if (opennessDip > this.blinkPeakDip) this.blinkPeakDip = opennessDip;

        const elapsed = timestampMs - this.blinkStartTs;

        if (refStats.delta >= 5.0 || yawVelocity >= 1.5 || Math.abs(stepDx) >= 1) {
          // Head movement invalidated the candidate blink
          this.blinkPhase = 'open';
        } else if (
          elapsed >= 60 &&
          elapsed <= 700 &&
          (bilateralDelta < this.blinkPeakDelta * 0.65 ||
            (this.blinkPeakDip >= 0.08 && opennessDip < this.blinkPeakDip * 0.5) ||
            (this.blinkPeakDip >= 0.08 && eyeVertEnergy >= this.openEyeBaseline * 0.93))
        ) {
          this.blinkPhase = 'open';
          this.lastBlinkTs = timestampMs;
          blinkImpulse = true;
          if (isCapturing) {
            this.sessionBlinkCount += 1;
          }
        } else if (elapsed > 720) {
          // Too slow to be an eye blink (lighting shift or looking down)
          this.blinkPhase = 'open';
        }
      }
    }

    this.prevGray = currGray;

    return {
      motionScore,
      centerFacePresence,
      blinkImpulse,
      blinkCount: this.sessionBlinkCount,
      headYawDeg: Number(this.smoothedYawDeg.toFixed(1)),
      peakHeadYawDeg: Number(this.peakHeadYawDeg.toFixed(1)),
      returnedToCenter: this.returnedToCenter,
      faceBox: {
        x: clamp((this.cx - this.faceW * 0.5) / width, 0.02, 0.85),
        y: clamp((this.cy - this.faceH * 0.5) / height, 0.02, 0.85),
        w: clamp(this.faceW / width, 0.14, 0.9),
        h: clamp(this.faceH / height, 0.18, 0.92),
      },
      poseSource,
    };
  }

  getYawTurnFrames(): number {
    return this.yawTurnFrames;
  }
}

export function createLivenessVisionTracker(): LivenessVisionTracker {
  return new LivenessVisionTracker();
}

export interface EvaluateSessionInput {
  challenge: LivenessChallenge;
  processingMode: 'on-device-live' | 'simulated-demo';
  simulationOutcome?: 'pass' | 'review' | 'spoof';
  avgFacePresence: number;
  peakMotion: number;
  avgMotion: number;
  blinkCount: number;
  headYawPeakDeg?: number;
  yawTurnFrames?: number;
  returnedToCenter?: boolean;
  audioRmsPeak: number;
  vadActiveFrames: number;
  speechBurstCount?: number;
  transcriptObserved: string | null;
  speechRecognitionAvailable?: boolean;
}

function verdictFromScore(score: number): VerificationVerdict {
  if (score >= 78) return 'PASS';
  if (score >= 54) return 'NEEDS_REVIEW';
  return 'FAIL';
}

export function evaluateLivenessSession(input: EvaluateSessionInput): LivenessResult {
  const { challenge, processingMode, simulationOutcome } = input;

  if (processingMode === 'simulated-demo') {
    const preset = simulationOutcome ?? 'pass';
    const isPass = preset === 'pass';
    const isReview = preset === 'review';

    const visualScore = isPass ? 94 : isReview ? 70 : 28;
    const motionScore = isPass ? 92 : isReview ? 60 : 22;
    const voiceScore =
      challenge.kind === 'read-digits'
        ? isPass
          ? 93
          : isReview
          ? 64
          : 26
        : isPass
        ? 89
        : isReview
        ? 72
        : 40;

    const confidence =
      challenge.kind === 'read-digits'
        ? Math.round(visualScore * 0.34 + motionScore * 0.28 + voiceScore * 0.38)
        : Math.round(visualScore * 0.45 + motionScore * 0.45 + voiceScore * 0.1);
    const verdict = verdictFromScore(confidence);

    const simBlinks = isPass ? 2 : isReview ? 1 : 0;
    const simYawPeak = isPass ? 21.5 : isReview ? 7.2 : 1.4;
    const digitsMatched =
      challenge.kind === 'read-digits' ? (isPass ? true : false) : null;

    const plainVerdict = getLivePlainVerdict({
      verdict,
      confidence,
      challengeKind: challenge.kind,
      blinkCount: simBlinks,
      headYawPeakDeg: simYawPeak,
      isSimulatedSpoof: preset === 'spoof',
      digitsMatched,
    });

    const signals: SignalMetric[] = [
      {
        key: 'visualLiveness',
        label: 'Visual Liveness',
        score: visualScore,
        status: verdictFromScore(visualScore),
        summary: isPass
          ? 'Natural facial depth, skin texture, and steady face tracking verified.'
          : isReview
          ? 'Moderate image softening; face tracking confidence was borderline.'
          : 'Flat screen-like image plane consistent with a photo or deepfake replay.',
      },
      {
        key: 'motionConsistency',
        label: 'Challenge Motion Check',
        score: motionScore,
        status: verdictFromScore(motionScore),
        summary: isPass
          ? `Challenge "${challenge.instruction}" completed with natural movement.`
          : isReview
          ? 'Movement was weaker than expected; repeat the challenge clearly.'
          : 'Static or unnatural looping sequence failed the live movement test.',
      },
      {
        key: 'voiceSpeechMatch',
        label:
          challenge.kind === 'read-digits'
            ? 'Voice / Speech Match'
            : 'Ambient Audio Check (Optional)',
        score: voiceScore,
        status: verdictFromScore(voiceScore),
        summary:
          challenge.kind === 'read-digits'
            ? isPass
              ? `Spoken digits matched target "${challenge.targetDigits}" naturally.`
              : isReview
              ? 'Partial digit match under background noise.'
              : 'Synthetic voice tone or wrong digits detected.'
            : isPass
            ? 'Natural microphone room sound detected.'
            : 'Audio lacked natural live room sound.',
      },
    ];

    return {
      verdict,
      confidence,
      challenge,
      completedAt: new Date().toISOString(),
      processingMode,
      signals,
      telemetry: {
        faceDetectedRatio: isPass ? 0.98 : isReview ? 0.81 : 0.44,
        blinkEventsDetected: simBlinks,
        headMotionDelta: simYawPeak,
        audioRmsPeak: isPass ? 0.34 : isReview ? 0.14 : 0.03,
        speechDigitsMatched: digitsMatched,
        transcriptObserved:
          challenge.kind === 'read-digits'
            ? isPass
              ? challenge.targetDigits ?? null
              : isReview
              ? `${(challenge.targetDigits ?? '482915').slice(0, 4)}??`
              : '000000'
            : null,
      },
      notes: plainVerdict.headline,
      plainVerdict,
    };
  }

  // Live hardware-backed evaluation using real tracked telemetry
  const headYawPeakDeg = input.headYawPeakDeg ?? input.peakMotion * 0.32;
  const yawTurnFrames = input.yawTurnFrames ?? 0;
  const hasReturned = Boolean(input.returnedToCenter);

  const visualScore = clamp(
    Math.round(
      input.avgFacePresence * 0.88 +
        (input.blinkCount > 0 ? 10 : 0) +
        (headYawPeakDeg >= 10 ? 6 : 0)
    ),
    18,
    98
  );

  let motionScore = 50;
  if (challenge.kind === 'head-turn') {
    // Score driven strictly by genuine horizontal head yaw & sustained turn posture
    if (headYawPeakDeg >= 11 && (yawTurnFrames >= 2 || hasReturned)) {
      motionScore = clamp(
        Math.round(78 + Math.min(14, (headYawPeakDeg - 11) * 1.1) + (hasReturned ? 6 : 0)),
        78,
        98
      );
    } else if (headYawPeakDeg >= 5.5) {
      motionScore = clamp(Math.round(52 + (headYawPeakDeg - 5.5) * 3.8), 52, 74);
    } else {
      motionScore = clamp(Math.round(20 + headYawPeakDeg * 4.5), 18, 44);
    }
  } else if (challenge.kind === 'blink-twice') {
    // Score driven strictly by motion-gated bilateral blinks detected
    if (input.blinkCount >= 2) {
      motionScore = clamp(Math.round(88 + Math.min(8, (input.blinkCount - 2) * 3)), 88, 97);
    } else if (input.blinkCount === 1) {
      motionScore = 62;
    } else {
      motionScore = clamp(Math.round(22 + Math.min(18, input.avgMotion * 0.5)), 20, 42);
    }
  } else {
    motionScore = clamp(
      Math.round(62 + Math.min(20, input.avgMotion * 0.7) + (input.blinkCount > 0 ? 12 : 4)),
      45,
      96
    );
  }

  let digitsMatched: boolean | null = null;
  let partialDigitMatch = false;
  let digitMatchRatio = 0;
  const rawTranscript = (input.transcriptObserved ?? '').trim();
  const hasTranscript = rawTranscript.length > 0;
  let voiceScore = clamp(
    Math.round(72 + Math.min(18, input.audioRmsPeak * 60 + input.vadActiveFrames * 1.5)),
    68,
    95
  );

  if (challenge.kind === 'read-digits' && challenge.targetDigits) {
    const burstCount = input.speechBurstCount ?? 0;
    if (hasTranscript) {
      const digitEval = evaluateSpokenDigits(rawTranscript, challenge.targetDigits);
      digitMatchRatio = digitEval.ratio;
      if (digitEval.matched) {
        digitsMatched = true;
        const hasLiveVoiceEnergy = input.vadActiveFrames > 2 || burstCount >= 2;
        voiceScore = clamp(
          Math.round(digitEval.ratio * 78 + (hasLiveVoiceEnergy ? 20 : 6)),
          78,
          98
        );
      } else if (digitEval.partialMatch) {
        digitsMatched = false;
        partialDigitMatch = true;
        voiceScore = clamp(Math.round(48 + digitEval.ratio * 24), 56, 70);
      } else {
        digitsMatched = false;
        voiceScore = clamp(Math.round(18 + digitEval.ratio * 32), 18, 42);
      }
    } else if (
      (!input.speechRecognitionAvailable &&
        input.vadActiveFrames >= 4 &&
        input.audioRmsPeak >= 0.06) ||
      (input.vadActiveFrames >= 8 && input.audioRmsPeak >= 0.1 && burstCount >= 2)
    ) {
      // Fall back to VAD when speech recognition is unavailable or produced no transcript despite clear multi-burst speech
      digitsMatched = null;
      voiceScore = clamp(
        Math.round(64 + input.audioRmsPeak * 65 + Math.min(10, burstCount * 2)),
        64,
        88
      );
    } else {
      digitsMatched = false;
      voiceScore = 30;
    }
  }

  // Weight challenge-relevant signals properly so silent users aren't penalized on visual tests
  let confidence =
    challenge.kind === 'read-digits'
      ? Math.round(visualScore * 0.3 + motionScore * 0.25 + voiceScore * 0.45)
      : Math.round(visualScore * 0.42 + motionScore * 0.5 + voiceScore * 0.08);

  // Enforce hard challenge gates so failing the requested action cannot accidentally PASS
  if (challenge.kind === 'blink-twice' && input.blinkCount === 0) {
    confidence = Math.min(confidence, 44);
  } else if (challenge.kind === 'blink-twice' && input.blinkCount === 1) {
    confidence = Math.min(confidence, 71);
  }

  if (challenge.kind === 'head-turn' && headYawPeakDeg < 5.5) {
    confidence = Math.min(confidence, 45);
  } else if (challenge.kind === 'head-turn' && headYawPeakDeg < 11) {
    confidence = Math.min(confidence, 72);
  }

  if (challenge.kind === 'read-digits' && digitsMatched === false) {
    confidence = Math.min(confidence, partialDigitMatch ? 68 : 52);
  }

  const verdict = verdictFromScore(confidence);
  const plainVerdict = getLivePlainVerdict({
    verdict,
    confidence,
    challengeKind: challenge.kind,
    blinkCount: input.blinkCount,
    headYawPeakDeg,
    digitsMatched,
  });

  const signals: SignalMetric[] = [
    {
      key: 'visualLiveness',
      label: 'Visual Liveness',
      score: visualScore,
      status: verdictFromScore(visualScore),
      summary:
        visualScore >= 75
          ? 'Real-time face tracking and natural facial texture remained steady.'
          : 'Face was dim, off-center, or lacked natural visual detail.',
    },
    {
      key: 'motionConsistency',
      label:
        challenge.kind === 'blink-twice'
          ? 'Blink Detection'
          : challenge.kind === 'head-turn'
          ? 'Head-Turn Tracking'
          : 'Motion Consistency',
      score: motionScore,
      status: verdictFromScore(motionScore),
      summary:
        challenge.kind === 'blink-twice'
          ? input.blinkCount >= 2
            ? `Detected ${input.blinkCount} clear eye blinks during the check.`
            : input.blinkCount === 1
            ? 'Detected 1 blink — 2 clear blinks are needed.'
            : 'No natural eye blinks were detected during the check.'
          : challenge.kind === 'head-turn'
          ? headYawPeakDeg >= 11
            ? `Detected a ${Math.round(headYawPeakDeg)}° horizontal head turn${hasReturned ? ' and return to center' : ''}.`
            : `Only ${Math.round(headYawPeakDeg)}° horizontal head turn detected (need a clearer left/right turn).`
          : `Natural facial motion (${Math.round(input.avgMotion)}% average movement) observed.`,
    },
    {
      key: 'voiceSpeechMatch',
      label:
        challenge.kind === 'read-digits'
          ? 'Voice / Speech Match'
          : 'Ambient Audio Check (Optional)',
      score: voiceScore,
      status: verdictFromScore(voiceScore),
      summary:
        challenge.kind === 'read-digits'
          ? digitsMatched === true
            ? `Spoken numbers matched target ${challenge.targetDigits}.`
            : partialDigitMatch
            ? `Partial digit match (${Math.round(digitMatchRatio * 100)}% sequence match) — speak all 6 digits clearly.`
            : digitsMatched === null
            ? 'Live voice energy detected (browser speech transcript unavailable).'
            : hasTranscript
            ? `Spoken speech ("${rawTranscript}") did not match target ${challenge.targetDigits}.`
            : 'Spoken numbers did not match or microphone audio was too quiet.'
          : input.vadActiveFrames > 0
          ? 'Live microphone room sound detected.'
          : 'Quiet room / microphone silent (not required for visual blink or head-turn tests).',
    },
  ];

  return {
    verdict,
    confidence,
    challenge,
    completedAt: new Date().toISOString(),
    processingMode,
    signals,
    telemetry: {
      faceDetectedRatio: Number(Math.min(1, input.avgFacePresence / 92).toFixed(2)),
      blinkEventsDetected: input.blinkCount,
      headMotionDelta: Number(headYawPeakDeg.toFixed(1)),
      audioRmsPeak: Number(input.audioRmsPeak.toFixed(2)),
      speechDigitsMatched: digitsMatched,
      transcriptObserved: input.transcriptObserved,
    },
    notes: plainVerdict.headline,
    plainVerdict,
  };
}
