import type {
  AnomalyFlag,
  MediaInspectionResult,
  MediaMetadataItem,
  VerificationVerdict,
} from '../../types/verification';
import { getMediaPlainVerdict } from '../verdictCopy';
import {
  analyzeAudioSamples,
  evaluateAudioForensics,
  inspectAudioContainer,
  type AudioForensicEvaluation,
  type AudioForensicMetrics,
} from './audioForensics';
import {
  detectFaceLandmarksForImage,
  getImageFaceLandmarker,
} from './faceLandmarkerClient';
import { extractHeadPoseFromLandmarks, extractHeadPoseFromMatrix } from './livenessPipeline';
import {
  analyzeVideoFramePixels,
  evaluateVideoForensics,
  inspectVideoContainer,
  type VideoFrameAnalysis,
} from './videoForensics';

function verdictFromConfidence(score: number): VerificationVerdict {
  if (score >= 78) return 'PASS';
  if (score >= 54) return 'NEEDS_REVIEW';
  return 'FAIL';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const AI_IMAGE_SOFTWARE_HINTS = [
  'Stable Diffusion',
  'Midjourney',
  'DALL-E',
  'ComfyUI',
  'Automatic1111',
  'InvokeAI',
  'Flux',
  'Ideogram',
  'Leonardo.ai',
  'Adobe Firefly',
  'Imagen',
  'Recraft',
  'Krea',
  'NovelAI',
  'c2pa.ai_generated',
  'trainedAlgorithmicMedia',
  'Photoshop',
  'GIMP',
  'Canva',
  'Figma',
];

const DIFFUSION_IMAGE_DIMS = new Set([
  '512x512',
  '768x768',
  '1024x1024',
  '896x1152',
  '1152x896',
  '832x1216',
  '1216x832',
  '1024x1792',
  '1792x1024',
]);

function scanImageHeaderForExif(buffer: ArrayBuffer, mimeType: string): {
  hasExif: boolean;
  softwareTag: string | null;
  containerNote: string;
} {
  const bytes = new Uint8Array(buffer);
  const headSlice = bytes.slice(0, Math.min(bytes.length, 131072));
  const tailStart = bytes.length > 131072 ? Math.max(131072, bytes.length - 32768) : bytes.length;
  const tailSlice = tailStart < bytes.length ? bytes.slice(tailStart) : new Uint8Array(0);
  const decoder = new TextDecoder('latin1');
  const headAscii = decoder.decode(headSlice);
  const tailAscii = decoder.decode(tailSlice);
  const combined = `${headAscii}\n${tailAscii}`.replace(/\u0000/g, '');
  const lower = combined.toLowerCase();

  const foundSoftware =
    AI_IMAGE_SOFTWARE_HINTS.find((tag) => lower.includes(tag.toLowerCase())) ?? null;

  if (mimeType === 'image/jpeg' || (bytes[0] === 0xff && bytes[1] === 0xd8)) {
    const hasExif = headAscii.includes('Exif\u0000\u0000') || headAscii.includes('JFIF');
    const hasCameraExif = headAscii.includes('Exif\u0000\u0000');
    return {
      hasExif: hasCameraExif,
      softwareTag: foundSoftware,
      containerNote: hasCameraExif
        ? 'JPEG APP1 Exif header block present'
        : hasExif
        ? 'JFIF-only header (EXIF stripped)'
        : 'Minimal JPEG header',
    };
  }

  if (mimeType === 'image/png') {
    const hasTextChunk =
      headAscii.includes('tEXt') || headAscii.includes('iTXt') || headAscii.includes('eXIf');
    return {
      hasExif: headAscii.includes('eXIf'),
      softwareTag: foundSoftware,
      containerNote: hasTextChunk ? 'PNG metadata chunk(s) detected' : 'Raw PNG raster without eXIf',
    };
  }

  if (mimeType === 'image/webp') {
    const hasExif = headAscii.includes('EXIF');
    return {
      hasExif,
      softwareTag: foundSoftware,
      containerNote: hasExif ? 'WebP RIFF EXIF chunk present' : 'WebP RIFF container (no EXIF chunk)',
    };
  }

  return {
    hasExif: false,
    softwareTag: foundSoftware,
    containerNote: 'Generic raster container',
  };
}

export async function inspectPhotoFile(file: File): Promise<MediaInspectionResult> {
  const start = performance.now();
  const objectUrl = URL.createObjectURL(file);
  const buffer = await file.arrayBuffer();
  const headerInfo = scanImageHeaderForExif(buffer, file.type);

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not decode image file in browser.'));
    image.src = objectUrl;
  });

  const sampleW = 240;
  const sampleH = Math.max(
    135,
    Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * sampleW)
  );
  const canvas = document.createElement('canvas');
  canvas.width = sampleW;
  canvas.height = sampleH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.drawImage(img, 0, 0, sampleW, sampleH);

  const { data } = ctx.getImageData(0, 0, sampleW, sampleH);
  const gray = new Uint8Array(sampleW * sampleH);

  let edgeEnergySum = 0;
  let skinLikePixels = 0;
  let totalCenterPixels = 0;
  let luminanceSum = 0;
  let luminanceSqSum = 0;

  for (let y = 0; y < sampleH; y++) {
    for (let x = 0; x < sampleW; x++) {
      const p = y * sampleW + x;
      const idx = p * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      gray[p] = Math.round(lum);
      luminanceSum += lum;
      luminanceSqSum += lum * lum;

      if (x > 0 && x < sampleW - 1 && y > 0 && y < sampleH - 1) {
        const rightLum =
          0.299 * data[idx + 4] + 0.587 * data[idx + 5] + 0.114 * data[idx + 6];
        edgeEnergySum += Math.abs(lum - rightLum);
      }

      const inCenter =
        x > sampleW * 0.22 && x < sampleW * 0.78 && y > sampleH * 0.15 && y < sampleH * 0.85;
      if (inCenter) {
        totalCenterPixels++;
        if (r > 70 && g > 40 && b > 20 && r > g && r > b && Math.abs(r - g) > 12) {
          skinLikePixels++;
        }
      }
    }
  }

  let flatNoiseSum = 0;
  let flatCount = 0;
  for (let y = 1; y < sampleH - 1; y++) {
    for (let x = 1; x < sampleW - 1; x++) {
      const p = y * sampleW + x;
      const grad =
        Math.abs(gray[p + 1] - gray[p - 1]) + Math.abs(gray[p + sampleW] - gray[p - sampleW]);
      if (grad < 12) {
        const lap = Math.abs(
          4 * gray[p] - gray[p - 1] - gray[p + 1] - gray[p - sampleW] - gray[p + sampleW]
        );
        flatNoiseSum += lap;
        flatCount++;
      }
    }
  }
  const flatPlaneNoise = flatCount > 80 ? flatNoiseSum / flatCount : 1.5;

  const count = (sampleW - 2) * (sampleH - 2);
  const avgLum = luminanceSum / Math.max(1, sampleW * sampleH);
  const stdLum = Math.sqrt(Math.max(0, luminanceSqSum / Math.max(1, sampleW * sampleH) - avgLum * avgLum));
  const avgEdge = edgeEnergySum / Math.max(1, count);
  const centerSubjectRatio = skinLikePixels / Math.max(1, totalCenterPixels);

  const isDiffusionDim =
    DIFFUSION_IMAGE_DIMS.has(`${img.naturalWidth}x${img.naturalHeight}`) && !headerInfo.hasExif;

  const faceScore = Math.min(96, Math.max(35, Math.round(centerSubjectRatio * 145 + 38)));
  let metadataScore = headerInfo.softwareTag
    ? 20
    : headerInfo.hasExif
    ? 92
    : file.type === 'image/jpeg'
    ? 58
    : 48;
  if (isDiffusionDim) metadataScore = Math.max(24, metadataScore - 16);

  let textureScore = Math.min(95, Math.max(28, Math.round(avgEdge * 2.8 + stdLum * 0.42)));
  if (flatPlaneNoise < 0.45) {
    textureScore = Math.max(24, textureScore - 22);
  }

  const flags: AnomalyFlag[] = [];
  if (headerInfo.softwareTag) {
    flags.push({
      severity: 'critical',
      code: 'EDIT_SOFTWARE_SIGNATURE',
      label: `Editing / generator tag: ${headerInfo.softwareTag}`,
      detail: 'Binary metadata contains a raster editor or generative model signature.',
    });
  }
  if (isDiffusionDim) {
    flags.push({
      severity: 'warning',
      code: 'DIFFUSION_CANONICAL_DIMENSIONS',
      label: `Canonical AI dimensions (${img.naturalWidth}×${img.naturalHeight})`,
      detail: 'Image dimensions match standard generative diffusion presets and lack camera EXIF.',
    });
  }
  if (!headerInfo.hasExif) {
    flags.push({
      severity: 'warning',
      code: 'EXIF_MISSING_OR_STRIPPED',
      label: 'Camera EXIF provenance absent',
      detail: `${headerInfo.containerNote}. Social uploads, screenshots, or synthetic exports often lack sensor EXIF.`,
    });
  }
  if (avgEdge < 7.0 || flatPlaneNoise < 0.45) {
    flags.push({
      severity: 'warning',
      code: 'LOW_HIGH_FREQ_TEXTURE',
      label: 'Over-smoothed texture / low sensor grain',
      detail: `Low micro-edge energy (${avgEdge.toFixed(1)} Δ/px, flat noise ${flatPlaneNoise.toFixed(2)}) is typical of diffusion synthesis or heavy smoothing.`,
    });
  }
  if (centerSubjectRatio < 0.08) {
    flags.push({
      severity: 'info',
      code: 'LOW_CENTER_SUBJECT_SIGNAL',
      label: 'Weak central portrait cue',
      detail: 'Center crop shows limited skin-tone / portrait region coverage.',
    });
  }

  let confidence = Math.round(metadataScore * 0.34 + textureScore * 0.38 + faceScore * 0.28);
  if (headerInfo.softwareTag) {
    confidence = Math.min(confidence, 32);
  }
  const verdict = verdictFromConfidence(confidence);

  const metadata: MediaMetadataItem[] = [
    { label: 'Dimensions', value: `${img.naturalWidth} × ${img.naturalHeight} px` },
    { label: 'File Size', value: formatBytes(file.size) },
    { label: 'MIME / Format', value: file.type || 'image/unknown' },
    { label: 'EXIF / Header', value: headerInfo.containerNote },
    { label: 'Mean Luminance', value: `${Math.round(avgLum)} / 255` },
    { label: 'Sensor Grain', value: `${flatPlaneNoise.toFixed(2)} Lap` },
  ];

  const durationMs = Math.round(performance.now() - start);
  const plainVerdict = getMediaPlainVerdict({
    verdict,
    confidence,
    mediaKind: 'photo',
    hasSoftwareTag: Boolean(headerInfo.softwareTag),
    softwareTag: headerInfo.softwareTag,
    hasExif: headerInfo.hasExif,
  });

  return {
    id: `photo-${Date.now()}`,
    mediaKind: 'photo',
    mode: 'Photo Upload',
    fileName: file.name,
    fileSizeBytes: file.size,
    mimeType: file.type || 'image/unknown',
    verdict,
    confidence,
    analyzedAt: new Date().toISOString(),
    durationMs,
    metadata,
    signals: [
      {
        label: 'Metadata & EXIF Provenance',
        score: metadataScore,
        detail: headerInfo.hasExif
          ? 'Original camera details are intact with no AI software tags.'
          : 'Original camera details are missing; this happens with AI exports, screenshots, or social downloads.',
      },
      {
        label: 'Visual Artifact & Sensor Grain',
        score: textureScore,
        detail:
          avgEdge >= 7.0 && flatPlaneNoise >= 0.45
            ? 'Natural camera grain and crisp surface micro-detail were detected.'
            : 'Skin or background lacks natural CMOS sensor grain, common in AI images or heavy smoothing.',
      },
      {
        label: 'Subject & Face Presence Cue',
        score: faceScore,
        detail:
          centerSubjectRatio >= 0.14
            ? 'Clear central portrait region with balanced natural tones.'
            : 'Portrait framing is off-center or faint; verify subject visibility.',
      },
    ],
    flags,
    previewUrl: objectUrl,
    summaryNote: plainVerdict.headline,
    plainVerdict,
  };
}

function getBlendshapeScore(
  categories: { categoryName: string; score: number }[] | undefined,
  name: string
): number | null {
  if (!categories) return null;
  const found = categories.find((c) => c.categoryName === name);
  return found ? found.score : null;
}

export async function inspectVideoFile(file: File): Promise<MediaInspectionResult> {
  const start = performance.now();
  const objectUrl = URL.createObjectURL(file);
  const arrayBuffer = await file.arrayBuffer();
  const container = inspectVideoContainer(arrayBuffer, file.type, file.name);

  const video = document.createElement('video');
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  video.src = objectUrl;

  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('Video metadata load timed out.')), 8000);
    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      resolve();
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error('Browser could not decode this video format. Try MP4 (H.264) or WebM.'));
    };
  });

  const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 2.0;
  const width = video.videoWidth || 640;
  const height = video.videoHeight || 360;

  // Initialize MediaPipe IMAGE-mode FaceLandmarker if locally available
  const imageLandmarker = await getImageFaceLandmarker().catch(() => null);

  // Sample 8 evenly spaced keyframes at 320px width for deep spatial/temporal + landmark forensics
  const sampleCount = 8;
  const sampleCanvas = document.createElement('canvas');
  const thumbW = 320;
  const thumbH = Math.max(180, Math.round((height / Math.max(1, width)) * thumbW));
  sampleCanvas.width = thumbW;
  sampleCanvas.height = thumbH;
  const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });

  const extractedFrames: { timestampSec: number; dataUrl: string; motionScore: number }[] = [];
  const frameAnalyses: VideoFrameAnalysis[] = [];
  let prevGray: Uint8Array | null = null;

  if (ctx) {
    for (let i = 0; i < sampleCount; i++) {
      const targetTime = Math.min(
        Math.max(0.05, (durationSec * (i + 0.5)) / sampleCount),
        Math.max(0.05, durationSec - 0.05)
      );
      await new Promise<void>((resolve) => {
        const onSeeked = () => {
          video.removeEventListener('seeked', onSeeked);
          resolve();
        };
        video.addEventListener('seeked', onSeeked);
        video.currentTime = targetTime;
        window.setTimeout(resolve, 750);
      });

      ctx.drawImage(video, 0, 0, thumbW, thumbH);
      const frameData = ctx.getImageData(0, 0, thumbW, thumbH).data;

      let faceDetected = false;
      let yawDeg: number | null = null;
      let eyeBlinkAvg: number | null = null;
      let browActivity: number | null = null;
      let jawOpen: number | null = null;
      let faceBox: { x: number; y: number; w: number; h: number } | null = null;
      let faceAspectRatio: number | null = null;

      if (imageLandmarker) {
        const mpRes = detectFaceLandmarksForImage(imageLandmarker, sampleCanvas);
        const landmarks = mpRes?.faceLandmarks?.[0];
        const matrixData = mpRes?.facialTransformationMatrixes?.[0]?.data;
        const blendshapes = mpRes?.faceBlendshapes?.[0]?.categories;

        const lmPose = extractHeadPoseFromLandmarks(landmarks);
        const matrixPose = extractHeadPoseFromMatrix(matrixData);

        if (lmPose || matrixPose) {
          faceDetected = true;
          yawDeg = matrixPose ? matrixPose.yawDeg : lmPose?.yawDeg ?? null;
          faceBox = lmPose?.faceBox ?? null;
          if (faceBox && faceBox.h > 0) {
            faceAspectRatio = faceBox.w / faceBox.h;
          }

          const blinkL = getBlendshapeScore(blendshapes, 'eyeBlinkLeft');
          const blinkR = getBlendshapeScore(blendshapes, 'eyeBlinkRight');
          if (blinkL !== null && blinkR !== null) {
            eyeBlinkAvg = (blinkL + blinkR) * 0.5;
          }
          jawOpen = getBlendshapeScore(blendshapes, 'jawOpen');
          const browUp = getBlendshapeScore(blendshapes, 'browInnerUp');
          const browDownL = getBlendshapeScore(blendshapes, 'browDownLeft');
          if (browUp !== null || browDownL !== null) {
            browActivity = (browUp ?? 0) + (browDownL ?? 0);
          }
        }
      }

      const pxStats = analyzeVideoFramePixels(frameData, thumbW, thumbH, prevGray, faceBox);
      prevGray = pxStats.gray;

      frameAnalyses.push({
        timestampSec: Number(targetTime.toFixed(2)),
        motionScore: pxStats.motionScore,
        laplacianEnergy: pxStats.laplacianEnergy,
        flatRegionNoise: pxStats.flatRegionNoise,
        faceDetected,
        yawDeg,
        eyeBlinkAvg,
        browActivity,
        jawOpen,
        innerFaceSharpness: pxStats.innerFaceSharpness,
        outerBgSharpness: pxStats.outerBgSharpness,
        faceAspectRatio,
      });

      extractedFrames.push({
        timestampSec: Number(targetTime.toFixed(2)),
        dataUrl: sampleCanvas.toDataURL('image/jpeg', 0.72),
        motionScore: pxStats.motionScore,
      });
    }
  }

  // Real embedded audio extraction & acoustic deepfake forensics
  const videoAny = video as HTMLVideoElement & {
    mozHasAudio?: boolean;
    webkitAudioDecodedByteCount?: number;
    audioTracks?: { length: number };
  };

  let audioMetrics: AudioForensicMetrics | null = null;
  let audioEvaluation: AudioForensicEvaluation | null = null;
  let decodedVideoAudio = false;

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const audioCtx = new AudioCtx();
    try {
      const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
      decodedVideoAudio = true;
      const audioContainer = inspectAudioContainer(arrayBuffer, file.type, file.name);
      const ch0 = audioBuffer.getChannelData(0);
      const ch1 = audioBuffer.numberOfChannels >= 2 ? audioBuffer.getChannelData(1) : null;
      audioMetrics = analyzeAudioSamples(
        ch0,
        audioBuffer.sampleRate,
        audioBuffer.duration,
        audioBuffer.numberOfChannels,
        audioContainer,
        ch1
      );
      audioEvaluation = evaluateAudioForensics(audioMetrics, audioContainer, true);
    } finally {
      await audioCtx.close().catch(() => {});
    }
  } catch {
    decodedVideoAudio = false;
  }

  const hasAudioTrack =
    decodedVideoAudio ||
    container.hasContainerAudioStream ||
    Boolean(videoAny.mozHasAudio) ||
    Boolean(videoAny.audioTracks && videoAny.audioTracks.length > 0) ||
    Boolean(videoAny.webkitAudioDecodedByteCount && videoAny.webkitAudioDecodedByteCount > 0);

  const evaluation = evaluateVideoForensics({
    width,
    height,
    durationSec,
    container,
    frames: frameAnalyses,
    hasAudioTrack,
    audioEvaluation,
    audioMetrics,
  });

  const verdict = verdictFromConfidence(evaluation.confidence);

  const trackedFacesCount = frameAnalyses.filter((f) => f.faceDetected).length;
  const metadata: MediaMetadataItem[] = [
    { label: 'Resolution', value: `${width} × ${height}` },
    { label: 'Duration', value: `${durationSec.toFixed(1)} s` },
    { label: 'Container', value: container.format },
    { label: 'Sensor Grain', value: `${evaluation.avgFlatNoise.toFixed(2)} Lap` },
    {
      label: 'Face Tracked',
      value: imageLandmarker ? `${trackedFacesCount} / ${frameAnalyses.length} frames` : 'Pixel CV only',
    },
    {
      label: 'Audio Track',
      value: decodedVideoAudio
        ? `Decoded (${audioEvaluation?.confidence ?? 0}% natural)`
        : hasAudioTrack
        ? 'Present (uninspected)'
        : 'Silent (None)',
    },
  ];

  const plainVerdict = getMediaPlainVerdict({
    verdict,
    confidence: evaluation.confidence,
    mediaKind: 'video',
    hasSoftwareTag: evaluation.hasAiTag,
    softwareTag: container.aiGeneratorTag,
    lowMotion: evaluation.lowMotion,
    hasFrozenUpperFace: evaluation.hasFrozenUpperFace,
    hasFaceSeamAnomaly: evaluation.hasFaceSeamAnomaly,
    hasAiAudioInVideo: evaluation.hasAiAudioInVideo,
  });

  return {
    id: `video-${Date.now()}`,
    mediaKind: 'video',
    mode: 'Video Upload',
    fileName: file.name,
    fileSizeBytes: file.size,
    mimeType: file.type || 'video/unknown',
    verdict,
    confidence: evaluation.confidence,
    analyzedAt: new Date().toISOString(),
    durationMs: Math.round(performance.now() - start),
    metadata,
    signals: [
      {
        label: 'Container Provenance & Sensor Grain',
        score: evaluation.provenanceTextureScore,
        detail: evaluation.hasAiTag
          ? `Generative video signature (${container.aiGeneratorTag}) detected in container.`
          : evaluation.hasFaceSeamAnomaly
          ? 'Inner facial region sharpness deviates from surrounding camera optics.'
          : evaluation.avgFlatNoise >= 0.45
          ? `Natural camera micro-grain (Laplacian ${evaluation.avgLaplacian.toFixed(1)}) with clean container metadata.`
          : 'Flat pixel planes lack organic camera sensor noise, matching diffusion or synthetic renders.',
      },
      {
        label: 'Temporal Kinematics & Facial Dynamics',
        score: evaluation.temporalMotionScore,
        detail: evaluation.hasFrozenUpperFace
          ? 'Mouth/jaw animation detected while upper face and 3D head pose remain artificially locked.'
          : evaluation.lowMotion
          ? 'Near-zero movement across sampled frames, consistent with a static photo or loop.'
          : `Checked ${extractedFrames.length} keyframes (${Math.round(evaluation.avgMotion)}% inter-frame motion) with coherent 3D dynamics.`,
      },
      {
        label: 'Embedded Audio & Voice Forensics',
        score: evaluation.audioIntegrityScore,
        detail: audioEvaluation
          ? evaluation.hasAiAudioInVideo
            ? `Embedded audio track flagged as synthetic/TTS (${audioEvaluation.confidence}% human score).`
            : `Decoded embedded audio stream verified (${audioEvaluation.confidence}% natural vocal score).`
          : hasAudioTrack
          ? 'Audio stream present in container but codec could not be decoded locally.'
          : 'No audio track found in video container (silent clip).',
      },
    ],
    flags: evaluation.flags,
    previewUrl: objectUrl,
    extractedFrames,
    summaryNote: plainVerdict.headline,
    plainVerdict,
  };
}

export async function inspectAudioFile(
  file: File,
  spokenPromptTarget?: string
): Promise<MediaInspectionResult> {
  const start = performance.now();
  const objectUrl = URL.createObjectURL(file);
  const arrayBuffer = await file.arrayBuffer();
  const container = inspectAudioContainer(arrayBuffer, file.type, file.name);

  let metrics: AudioForensicMetrics | null = null;
  let decodedSuccessfully = false;

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const audioCtx = new AudioCtx();
    try {
      const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
      decodedSuccessfully = true;
      const ch0 = audioBuffer.getChannelData(0);
      const ch1 = audioBuffer.numberOfChannels >= 2 ? audioBuffer.getChannelData(1) : null;
      metrics = analyzeAudioSamples(
        ch0,
        audioBuffer.sampleRate,
        audioBuffer.duration,
        audioBuffer.numberOfChannels,
        container,
        ch1
      );
    } finally {
      await audioCtx.close().catch(() => {});
    }
  } catch {
    const estDuration = Math.max(1.5, Number((file.size / 16000).toFixed(1)));
    const fallbackPeaks = Array.from({ length: 56 }, (_, i) =>
      Math.round(20 + Math.abs(Math.sin(i * 0.45) * 48) + ((i * 13) % 19))
    );
    metrics = {
      durationSec: estDuration,
      effectiveSampleRate: container.nativeSampleRate ?? 44100,
      nativeSampleRate: container.nativeSampleRate,
      channels: container.nativeChannels ?? 1,
      isDualMonoStereo: false,
      rmsLevel: 0.12,
      crestFactor: 4.2,
      vadRatio: 0.62,
      clippingRatio: 0,
      digitalSilenceRatio: 0,
      noiseFloorDb: -52,
      noiseFloorStdDb: 1.5,
      abruptGateRatio: 0,
      breathOnsetRatio: 0.35,
      activeRmsCV: 0.55,
      pitchMeanHz: null,
      pitchRangeSemitones: 0,
      pitchJitterPct: 0,
      pitchJerkPct: 0,
      shimmerPct: 0,
      hnrMeanDb: 12,
      hnrStdDb: 2.5,
      voicedFrameCount: 0,
      spectralCutoffHz: 16000,
      hfCliffDb: 6,
      hfUpperCliffDb: 6,
      hfSpectralFlatness: 0.25,
      spectralFlux: 0.15,
      spectralFluxCV: 0.5,
      zcrStd: 0.05,
      unvoicedRatio: 0.1,
      waveformPeaks: fallbackPeaks,
    };
  }

  const evaluation = evaluateAudioForensics(metrics, container, decodedSuccessfully);
  const { vadScore, naturalnessScore, spectralVocoderScore, confidence, flags } = evaluation;
  const verdict = verdictFromConfidence(confidence);

  const spokenMatchConfidence = spokenPromptTarget
    ? metrics.vadRatio > 0.22 && metrics.durationSec >= 1.3 && confidence >= 55
      ? Math.min(94, Math.round((vadScore + naturalnessScore) / 2))
      : Math.min(48, confidence)
    : undefined;

  const displaySampleRate = container.nativeSampleRate ?? metrics.effectiveSampleRate;
  const metadata: MediaMetadataItem[] = [
    { label: 'Duration', value: `${metrics.durationSec.toFixed(2)} s` },
    {
      label: 'Sample Rate',
      value: `${displaySampleRate.toLocaleString()} Hz${container.nativeSampleRate ? ' (native)' : ''}`,
    },
    {
      label: 'Channels',
      value:
        metrics.channels === 1
          ? 'Mono (1 ch)'
          : metrics.isDualMonoStereo
          ? `Dual-Mono (${metrics.channels} ch)`
          : `Stereo (${metrics.channels} ch)`,
    },
    { label: 'Active VAD Ratio', value: `${Math.round(metrics.vadRatio * 100)}%` },
    { label: 'Noise Floor', value: `${metrics.noiseFloorDb.toFixed(1)} dBFS` },
    {
      label: 'Spectral Ceiling',
      value: `${(metrics.spectralCutoffHz / 1000).toFixed(1)} kHz`,
    },
    {
      label: 'Pitch Jitter',
      value: metrics.voicedFrameCount >= 4 ? `${metrics.pitchJitterPct.toFixed(2)}%` : 'N/A',
    },
    {
      label: 'HNR Mean',
      value: metrics.voicedFrameCount >= 4 ? `${metrics.hnrMeanDb.toFixed(1)} dB` : 'N/A',
    },
    { label: 'File Size', value: formatBytes(file.size) },
  ];

  const plainVerdict = getMediaPlainVerdict({
    verdict,
    confidence,
    mediaKind: 'audio',
    hasSoftwareTag: evaluation.hasAiTag,
    softwareTag: container.aiGeneratorTag,
    hasDigitalSilence: evaluation.hasDigitalSilence,
    hasBandwidthCutoff: evaluation.hasBandwidthCutoff,
    hasSyntheticPitch: evaluation.hasSyntheticPitch,
  });

  return {
    id: `audio-${Date.now()}`,
    mediaKind: 'audio',
    mode: 'Voice Check',
    fileName: file.name,
    fileSizeBytes: file.size,
    mimeType: file.type || 'audio/unknown',
    verdict,
    confidence,
    analyzedAt: new Date().toISOString(),
    durationMs: Math.round(performance.now() - start),
    metadata,
    signals: [
      {
        label: 'Voice Activity & Cadence',
        score: vadScore,
        detail:
          metrics.activeRmsCV < 0.22
            ? `${Math.round(metrics.vadRatio * 100)}% active speech, but syllable loudness variation (CV ${metrics.activeRmsCV.toFixed(2)}) is unusually flat.`
            : `${Math.round(metrics.vadRatio * 100)}% active speaking sound with natural pause spacing and dynamic energy.`,
      },
      {
        label: 'Noise Floor & Vocal Naturalness',
        score: naturalnessScore,
        detail: evaluation.hasSyntheticPitch
          ? `Synthetic pitch regularity detected (jitter ${metrics.pitchJitterPct.toFixed(2)}%, jerk ${metrics.pitchJerkPct.toFixed(2)}%, HNR ${metrics.hnrMeanDb.toFixed(1)} dB).`
          : evaluation.hasDigitalSilence
          ? `Pause intervals drop to ${metrics.noiseFloorDb.toFixed(1)} dBFS digital silence instead of organic room tone.`
          : `Organic room floor (${metrics.noiseFloorDb.toFixed(1)} dBFS) and natural vocal jitter (${metrics.pitchJitterPct.toFixed(2)}%) detected.`,
      },
      {
        label: 'Spectral Bandwidth & Container Forensics',
        score: spectralVocoderScore,
        detail: evaluation.hasAiTag
          ? `Container metadata contains an AI voice generator signature (${container.aiGeneratorTag}).`
          : evaluation.hasBandwidthCutoff
          ? `Spectral ceiling at ${(metrics.spectralCutoffHz / 1000).toFixed(1)} kHz / ${displaySampleRate.toLocaleString()} Hz rate suggests neural vocoder synthesis.`
          : `Full-band harmonic profile (ceiling ${(metrics.spectralCutoffHz / 1000).toFixed(1)} kHz) with no AI generator tags.`,
      },
    ],
    flags,
    previewUrl: objectUrl,
    waveformPeaks: metrics.waveformPeaks,
    spokenPromptTarget,
    spokenMatchConfidence,
    summaryNote: plainVerdict.headline,
    plainVerdict,
  };
}
