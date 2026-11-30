import type { AnomalyFlag } from '../../types/verification';
import type { AudioForensicEvaluation, AudioForensicMetrics } from './audioForensics';

export interface VideoContainerInfo {
  format: string;
  aiGeneratorTag: string | null;
  programmaticEncoderTag: string | null;
  cameraProvenanceHint: string | null;
  hasContainerAudioStream: boolean;
  isBrowserMediaRecorder: boolean;
}

export interface VideoFrameAnalysis {
  timestampSec: number;
  motionScore: number;
  laplacianEnergy: number;
  flatRegionNoise: number;
  faceDetected: boolean;
  yawDeg: number | null;
  eyeBlinkAvg: number | null;
  browActivity: number | null;
  jawOpen: number | null;
  innerFaceSharpness: number | null;
  outerBgSharpness: number | null;
  faceAspectRatio: number | null;
}

export interface VideoForensicEvaluation {
  provenanceTextureScore: number;
  temporalMotionScore: number;
  audioIntegrityScore: number;
  confidence: number;
  flags: AnomalyFlag[];
  hasAiTag: boolean;
  lowMotion: boolean;
  hasFrozenUpperFace: boolean;
  hasFaceSeamAnomaly: boolean;
  hasAiAudioInVideo: boolean;
  avgMotion: number;
  avgLaplacian: number;
  avgFlatNoise: number;
}

function hasBoundaryToken(text: string, token: string): boolean {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
  return re.test(text);
}

const AI_VIDEO_TAGS: { pattern: string; label: string; exactBoundary?: boolean }[] = [
  { pattern: 'sora', label: 'OpenAI Sora', exactBoundary: true },
  { pattern: 'openai', label: 'OpenAI' },
  { pattern: 'runway', label: 'Runway', exactBoundary: true },
  { pattern: 'gen-2', label: 'Runway Gen-2', exactBoundary: true },
  { pattern: 'gen-3', label: 'Runway Gen-3', exactBoundary: true },
  { pattern: 'kling', label: 'Kling AI', exactBoundary: true },
  { pattern: 'luma', label: 'Luma Dream Machine', exactBoundary: true },
  { pattern: 'dream machine', label: 'Luma Dream Machine' },
  { pattern: 'pika', label: 'Pika Labs', exactBoundary: true },
  { pattern: 'heygen', label: 'HeyGen' },
  { pattern: 'synthesia', label: 'Synthesia' },
  { pattern: 'd-id', label: 'D-ID', exactBoundary: true },
  { pattern: 'hailuo', label: 'Hailuo AI' },
  { pattern: 'minimax', label: 'MiniMax' },
  { pattern: 'veo', label: 'Google Veo', exactBoundary: true },
  { pattern: 'deepmind', label: 'Google DeepMind' },
  { pattern: 'midjourney', label: 'Midjourney' },
  { pattern: 'hunyuan', label: 'HunyuanVideo' },
  { pattern: 'wan2', label: 'Wan2', exactBoundary: true },
  { pattern: 'seedance', label: 'Seedance' },
  { pattern: 'comfyui', label: 'ComfyUI' },
  { pattern: 'cogvideo', label: 'CogVideo' },
  { pattern: 'mochi', label: 'Mochi Video', exactBoundary: true },
  { pattern: 'animatediff', label: 'AnimateDiff' },
  { pattern: 'deepfacelab', label: 'DeepFaceLab' },
  { pattern: 'faceswap', label: 'FaceSwap' },
  { pattern: 'liveportrait', label: 'LivePortrait' },
  { pattern: 'wav2lip', label: 'Wav2Lip' },
  { pattern: 'sadtalker', label: 'SadTalker' },
  { pattern: 'hedra', label: 'Hedra', exactBoundary: true },
  { pattern: 'krea', label: 'Krea AI', exactBoundary: true },
  { pattern: 'c2pa.ai_generated', label: 'C2PA AI Generated' },
  { pattern: 'trainedalgorithmicmedia', label: 'C2PA Trained Algorithmic Media' },
];

const CAMERA_PROVENANCE_TAGS: { pattern: string; label: string }[] = [
  { pattern: 'com.apple.quicktime', label: 'Apple QuickTime Camera' },
  { pattern: 'iphone', label: 'Apple iPhone' },
  { pattern: 'ipad', label: 'Apple iPad' },
  { pattern: 'samsung', label: 'Samsung Camera' },
  { pattern: 'pixel', label: 'Google Pixel' },
  { pattern: 'gopro', label: 'GoPro' },
  { pattern: 'dji', label: 'DJI Camera' },
  { pattern: 'sony', label: 'Sony Camera' },
  { pattern: 'canon', label: 'Canon Camera' },
  { pattern: 'nikon', label: 'Nikon Camera' },
  { pattern: 'android', label: 'Android Camera' },
];

const PROGRAMMATIC_VIDEO_MUXERS: { pattern: string; label: string }[] = [
  { pattern: 'lavf', label: 'FFmpeg Lavf' },
  { pattern: 'libavformat', label: 'FFmpeg libavformat' },
  { pattern: 'moviepy', label: 'MoviePy' },
  { pattern: 'opencv', label: 'OpenCV' },
  { pattern: 'imageio', label: 'imageio' },
  { pattern: 'handbrake', label: 'HandBrake' },
];

const DIFFUSION_CANONICAL_DIMS = new Set([
  '512x512',
  '768x768',
  '1024x1024',
  '768x512',
  '512x768',
  '1024x576',
  '576x1024',
  '848x480',
  '480x848',
  '832x480',
  '480x832',
  '720x480',
  '1280x768',
  '768x1280',
]);

export function inspectVideoContainer(
  buffer: ArrayBuffer,
  mimeType: string,
  fileName: string
): VideoContainerInfo {
  const bytes = new Uint8Array(buffer);
  const scanHead = Math.min(bytes.length, 131072);
  const headSlice = bytes.slice(0, scanHead);
  const tailStart = bytes.length > scanHead ? Math.max(scanHead, bytes.length - 65536) : bytes.length;
  const tailSlice = tailStart < bytes.length ? bytes.slice(tailStart) : new Uint8Array(0);

  const decoder = new TextDecoder('latin1');
  const headAscii = decoder.decode(headSlice);
  const tailAscii = decoder.decode(tailSlice);
  const searchable = `${headAscii}\n${tailAscii}`.replace(/\u0000/g, '').toLowerCase();

  let format = mimeType || 'video/unknown';
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    format = 'WebM / Matroska';
  } else if (headAscii.slice(4, 8) === 'ftyp') {
    const brand = headAscii.slice(8, 12).trim();
    format = brand === 'qt' ? 'MOV (QuickTime)' : `MP4 (${brand || 'ISO BMFF'})`;
  } else if (/\.mov$/i.test(fileName)) {
    format = 'MOV (QuickTime)';
  } else if (/\.mp4$/i.test(fileName)) {
    format = 'MP4';
  }

  const aiMatch = AI_VIDEO_TAGS.find((t) =>
    t.exactBoundary ? hasBoundaryToken(searchable, t.pattern) : searchable.includes(t.pattern)
  );
  const camMatch = CAMERA_PROVENANCE_TAGS.find((t) => searchable.includes(t.pattern));
  const progMatch = PROGRAMMATIC_VIDEO_MUXERS.find((t) => searchable.includes(t.pattern));

  const isBrowserMediaRecorder =
    format.startsWith('WebM') && (searchable.includes('chrome') || searchable.includes('firefox') || searchable.includes('matroska'));

  const hasContainerAudioStream =
    searchable.includes('soun') ||
    searchable.includes('mp4a') ||
    searchable.includes('a_opus') ||
    searchable.includes('a_vorbis') ||
    searchable.includes('a_aac') ||
    searchable.includes('a_pcm') ||
    searchable.includes('opushead') ||
    searchable.includes('vorbis') ||
    searchable.includes('ac-3') ||
    searchable.includes('ec-3');

  return {
    format,
    aiGeneratorTag: aiMatch?.label ?? null,
    programmaticEncoderTag: progMatch?.label ?? null,
    cameraProvenanceHint: camMatch?.label ?? null,
    hasContainerAudioStream,
    isBrowserMediaRecorder,
  };
}

export function analyzeVideoFramePixels(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  prevGray: Uint8Array | null,
  faceBox?: { x: number; y: number; w: number; h: number } | null
): {
  gray: Uint8Array;
  motionScore: number;
  laplacianEnergy: number;
  flatRegionNoise: number;
  innerFaceSharpness: number | null;
  outerBgSharpness: number | null;
} {
  const total = width * height;
  const gray = new Uint8Array(total);
  let diffSum = 0;

  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const g = (rgba[idx] * 77 + rgba[idx + 1] * 150 + rgba[idx + 2] * 29) >> 8;
    gray[i] = g;
    if (prevGray) diffSum += Math.abs(g - prevGray[i]);
  }

  const motionScore = prevGray ? Math.min(100, Math.round((diffSum / Math.max(1, total)) * 3.8)) : 16;

  let lapSum = 0;
  let lapCount = 0;
  let flatNoiseSum = 0;
  let flatCount = 0;

  let innerLapSum = 0;
  let innerCount = 0;
  let outerLapSum = 0;
  let outerCount = 0;

  const fx0 = faceBox ? Math.floor((faceBox.x + faceBox.w * 0.18) * width) : -1;
  const fx1 = faceBox ? Math.ceil((faceBox.x + faceBox.w * 0.82) * width) : -1;
  const fy0 = faceBox ? Math.floor((faceBox.y + faceBox.h * 0.18) * height) : -1;
  const fy1 = faceBox ? Math.ceil((faceBox.y + faceBox.h * 0.82) * height) : -1;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      const c = gray[p];
      const lap = Math.abs(4 * c - gray[p - 1] - gray[p + 1] - gray[p - width] - gray[p + width]);
      lapSum += lap;
      lapCount++;

      const grad = Math.abs(gray[p + 1] - gray[p - 1]) + Math.abs(gray[p + width] - gray[p - width]);
      if (grad < 12) {
        flatNoiseSum += lap;
        flatCount++;
      }

      if (faceBox) {
        if (x >= fx0 && x <= fx1 && y >= fy0 && y <= fy1) {
          innerLapSum += lap;
          innerCount++;
        } else {
          outerLapSum += lap;
          outerCount++;
        }
      }
    }
  }

  return {
    gray,
    motionScore,
    laplacianEnergy: lapCount > 0 ? lapSum / lapCount : 0,
    flatRegionNoise: flatCount > 120 ? flatNoiseSum / flatCount : lapCount > 0 ? lapSum / lapCount : 0,
    innerFaceSharpness: innerCount > 40 ? innerLapSum / innerCount : null,
    outerBgSharpness: outerCount > 80 ? outerLapSum / outerCount : null,
  };
}

function rangeOf(values: number[]): number {
  if (values.length < 2) return 0;
  let min = values[0];
  let max = values[0];
  for (let i = 1; i < values.length; i++) {
    if (values[i] < min) min = values[i];
    if (values[i] > max) max = values[i];
  }
  return max - min;
}

export function evaluateVideoForensics(input: {
  width: number;
  height: number;
  durationSec: number;
  container: VideoContainerInfo;
  frames: VideoFrameAnalysis[];
  hasAudioTrack: boolean;
  audioEvaluation: AudioForensicEvaluation | null;
  audioMetrics: AudioForensicMetrics | null;
}): VideoForensicEvaluation {
  const { width, height, durationSec, container, frames, hasAudioTrack, audioEvaluation } = input;
  const flags: AnomalyFlag[] = [];

  const motionFrames = frames.slice(1);
  const avgMotion =
    motionFrames.length > 0
      ? motionFrames.reduce((acc, f) => acc + f.motionScore, 0) / motionFrames.length
      : 16;

  const avgLaplacian =
    frames.length > 0
      ? frames.reduce((acc, f) => acc + f.laplacianEnergy, 0) / frames.length
      : 6;

  const avgFlatNoise =
    frames.length > 0
      ? frames.reduce((acc, f) => acc + f.flatRegionNoise, 0) / frames.length
      : 1.2;

  // 1. Provenance, Sensor Texture & Face-Swap Seam Score
  let provenanceTextureScore = 84;
  let hasAiTag = false;
  let hasFaceSeamAnomaly = false;

  if (container.aiGeneratorTag) {
    hasAiTag = true;
    provenanceTextureScore -= 65;
    flags.push({
      severity: 'critical',
      code: 'AI_VIDEO_SIGNATURE',
      label: `AI video generator tag: ${container.aiGeneratorTag}`,
      detail: 'Container metadata contains an explicit generative video or deepfake tool signature.',
    });
  }

  if (container.cameraProvenanceHint && !hasAiTag) {
    provenanceTextureScore = Math.min(95, provenanceTextureScore + 8);
  } else if (container.programmaticEncoderTag && !hasAiTag) {
    provenanceTextureScore -= 14;
    flags.push({
      severity: 'warning',
      code: 'PROGRAMMATIC_VIDEO_MUXER',
      label: `Non-camera muxer: ${container.programmaticEncoderTag}`,
      detail: 'Video container lacks mobile/hardware camera metadata and was muxed by a software encoder.',
    });
  }

  const dimKey = `${width}x${height}`;
  const isDiffusionDim = DIFFUSION_CANONICAL_DIMS.has(dimKey) && !container.cameraProvenanceHint;
  if (isDiffusionDim) {
    provenanceTextureScore -= 18;
    flags.push({
      severity: 'warning',
      code: 'DIFFUSION_CANONICAL_DIMENSIONS',
      label: `Canonical AI aspect/resolution (${dimKey})`,
      detail: 'Frame dimensions match standard diffusion video model presets without hardware camera provenance.',
    });
  }

  // Over-smoothed synthetic texture / zero CMOS sensor grain
  const isSyntheticSmooth = avgFlatNoise < 0.42 || avgLaplacian < 3.0;
  if (isSyntheticSmooth) {
    provenanceTextureScore -= 24;
    flags.push({
      severity: 'warning',
      code: 'SYNTHETIC_TEXTURE_SMOOTHING',
      label: 'Missing natural camera sensor grain',
      detail: `Low micro-texture energy (Laplacian ${avgLaplacian.toFixed(1)}, flat-plane noise ${avgFlatNoise.toFixed(2)}) matches synthetic canvas or diffusion rendering.`,
    });
  }

  // Face-swap inner-face vs background sharpness mismatch
  const seamRatios: number[] = [];
  for (const fr of frames) {
    if (
      fr.faceDetected &&
      fr.innerFaceSharpness !== null &&
      fr.outerBgSharpness !== null &&
      fr.outerBgSharpness > 0.4
    ) {
      seamRatios.push(fr.innerFaceSharpness / fr.outerBgSharpness);
    }
  }
  if (seamRatios.length >= 2) {
    const meanRatio = seamRatios.reduce((a, b) => a + b, 0) / seamRatios.length;
    if (meanRatio > 2.45 || meanRatio < 0.36) {
      hasFaceSeamAnomaly = true;
      provenanceTextureScore -= 22;
      flags.push({
        severity: 'warning',
        code: 'FACE_SWAP_BOUNDARY_SEAM',
        label: 'Inner-face vs background sharpness mismatch',
        detail: `Facial region texture ratio (${meanRatio.toFixed(2)}× vs background) deviates from uniform camera optics, a face-swap blending cue.`,
      });
    }
  }

  if (width < 480) {
    provenanceTextureScore -= 8;
    flags.push({
      severity: 'info',
      code: 'LOW_RESOLUTION_CLIP',
      label: 'Low spatial resolution',
      detail: `Video is ${width}×${height}; low resolution limits micro-texture and blink fidelity.`,
    });
  }

  provenanceTextureScore = Math.max(12, Math.min(96, Math.round(provenanceTextureScore)));

  // 2. Temporal Kinematics & MediaPipe Facial Dynamics Score
  let temporalMotionScore = 84;
  const lowMotion = avgMotion < 4.5;
  let hasFrozenUpperFace = false;

  if (lowMotion) {
    temporalMotionScore = 24;
    flags.push({
      severity: 'critical',
      code: 'STATIC_LOOP_OR_PHOTO_INJECTION',
      label: 'Near-static frame sequence',
      detail: 'Inter-frame pixel variance is abnormally low, consistent with a still image or frozen loop.',
    });
  } else if (avgMotion > 78) {
    temporalMotionScore = 48;
    flags.push({
      severity: 'warning',
      code: 'HIGH_FRAME_INSTABILITY',
      label: 'Abrupt frame-to-frame jump',
      detail: 'Large temporal jumps detected between sampled keyframes.',
    });
  } else {
    temporalMotionScore = Math.min(93, Math.round(70 + (26 - Math.min(26, Math.abs(24 - avgMotion))) * 0.85));
  }

  const faceFrames = frames.filter((f) => f.faceDetected);
  if (faceFrames.length >= 3) {
    const yaws = faceFrames.map((f) => f.yawDeg).filter((v): v is number => v !== null);
    const blinks = faceFrames.map((f) => f.eyeBlinkAvg).filter((v): v is number => v !== null);
    const jaws = faceFrames.map((f) => f.jawOpen).filter((v): v is number => v !== null);
    const brows = faceFrames.map((f) => f.browActivity).filter((v): v is number => v !== null);
    const aspects = faceFrames.map((f) => f.faceAspectRatio).filter((v): v is number => v !== null);

    const yawRange = rangeOf(yaws);
    const blinkRange = rangeOf(blinks);
    const jawRange = rangeOf(jaws);
    const browRange = rangeOf(brows);
    const aspectRange = rangeOf(aspects);

    // Talking-head deepfake: mouth animates while upper face + 3D head yaw remain frozen
    if (
      durationSec >= 1.8 &&
      jawRange >= 0.08 &&
      yawRange < 2.2 &&
      blinkRange < 0.06 &&
      browRange < 0.035
    ) {
      hasFrozenUpperFace = true;
      temporalMotionScore = Math.max(24, temporalMotionScore - 34);
      flags.push({
        severity: 'critical',
        code: 'FROZEN_UPPER_FACE_PUPPET',
        label: 'Frozen upper face during speech animation',
        detail: `Mouth/jaw motion detected while 3D head yaw (${yawRange.toFixed(1)}°) and brow/eye dynamics stay unnaturally locked — typical of talking-head lip-sync AI.`,
      });
    }

    // Generative AI facial proportion warping without strong head turn
    if (aspectRange > 0.16 && yawRange < 8) {
      temporalMotionScore = Math.max(28, temporalMotionScore - 20);
      flags.push({
        severity: 'warning',
        code: 'FACIAL_GEOMETRY_DRIFT',
        label: 'Unstable facial proportion drift',
        detail: 'Facial bounding proportions warped noticeably across keyframes without matching 3D head rotation.',
      });
    }
  } else if (frames.length >= 4 && !container.cameraProvenanceHint && avgMotion > 6 && isSyntheticSmooth) {
    // Non-face or failed-face synthetic clip with smooth pixels
    temporalMotionScore = Math.max(38, temporalMotionScore - 18);
  }

  temporalMotionScore = Math.max(12, Math.min(96, Math.round(temporalMotionScore)));

  // 3. Audio Track & Embedded Voice Forensics
  let audioIntegrityScore = 44;
  let hasAiAudioInVideo = false;

  if (audioEvaluation) {
    audioIntegrityScore = audioEvaluation.confidence;
    if (
      audioEvaluation.hasAiTag ||
      audioEvaluation.hasSyntheticPitch ||
      audioEvaluation.confidence < 54
    ) {
      hasAiAudioInVideo = true;
      flags.push({
        severity: 'critical',
        code: 'AI_VOICE_IN_VIDEO',
        label: `Embedded audio flagged (${audioEvaluation.confidence}% human confidence)`,
        detail:
          audioEvaluation.flags[0]?.detail ||
          'Video audio track exhibits synthetic TTS / neural vocoder characteristics.',
      });
    } else if (audioEvaluation.confidence < 76) {
      flags.push({
        severity: 'warning',
        code: 'AUDIO_TRACK_REVIEW',
        label: 'Embedded audio stream uncertain',
        detail: `Extracted audio scored ${audioEvaluation.confidence}% naturalness.`,
      });
    }
  } else if (hasAudioTrack) {
    audioIntegrityScore = 66;
    flags.push({
      severity: 'info',
      code: 'AUDIO_DECODE_UNAVAILABLE',
      label: 'Audio stream present (codec uninspected)',
      detail: 'Container declares an audio track that browser Web Audio could not decode directly.',
    });
  } else {
    audioIntegrityScore = 42;
    flags.push({
      severity: 'warning',
      code: 'NO_AUDIO_STREAM',
      label: 'Silent video (no audio track)',
      detail: 'Clip contains no audio stream; silent output is common in raw text-to-video / image-to-video AI generators.',
    });
  }

  // Risk-aware weighted fusion
  let confidence = Math.round(
    provenanceTextureScore * 0.36 + temporalMotionScore * 0.36 + audioIntegrityScore * 0.28
  );

  const syntheticCueCount =
    (hasAiTag ? 3 : 0) +
    (hasAiAudioInVideo ? 2 : 0) +
    (hasFrozenUpperFace ? 2 : 0) +
    (lowMotion ? 2 : 0) +
    (hasFaceSeamAnomaly ? 1 : 0) +
    (isSyntheticSmooth ? 1 : 0) +
    (isDiffusionDim ? 1 : 0) +
    (!hasAudioTrack ? 1 : 0) +
    (container.programmaticEncoderTag ? 1 : 0);

  if (hasAiTag || hasAiAudioInVideo) {
    confidence = Math.min(confidence, 28);
  } else if (lowMotion) {
    confidence = Math.min(confidence, 34);
  } else if (hasFrozenUpperFace) {
    confidence = Math.min(confidence, 42);
  } else if (syntheticCueCount >= 4) {
    confidence = Math.min(confidence, 44);
  } else if (syntheticCueCount === 3) {
    confidence = Math.min(confidence, 52);
  } else if (!hasAudioTrack && !container.cameraProvenanceHint && (isSyntheticSmooth || isDiffusionDim)) {
    confidence = Math.min(confidence, 56);
  }

  confidence = Math.max(8, Math.min(96, confidence));

  return {
    provenanceTextureScore,
    temporalMotionScore,
    audioIntegrityScore,
    confidence,
    flags,
    hasAiTag,
    lowMotion,
    hasFrozenUpperFace,
    hasFaceSeamAnomaly,
    hasAiAudioInVideo,
    avgMotion,
    avgLaplacian,
    avgFlatNoise,
  };
}
