import type { AnomalyFlag } from '../../types/verification';

export interface AudioContainerInfo {
  format: string;
  nativeSampleRate: number | null;
  nativeChannels: number | null;
  aiGeneratorTag: string | null;
  programmaticEncoderTag: string | null;
  liveRecorderHint: string | null;
}

export interface AudioForensicMetrics {
  durationSec: number;
  effectiveSampleRate: number;
  nativeSampleRate: number | null;
  channels: number;
  isDualMonoStereo: boolean;
  rmsLevel: number;
  crestFactor: number;
  vadRatio: number;
  clippingRatio: number;
  digitalSilenceRatio: number;
  noiseFloorDb: number;
  noiseFloorStdDb: number;
  abruptGateRatio: number;
  breathOnsetRatio: number;
  activeRmsCV: number;
  pitchMeanHz: number | null;
  pitchRangeSemitones: number;
  pitchJitterPct: number;
  pitchJerkPct: number;
  shimmerPct: number;
  hnrMeanDb: number;
  hnrStdDb: number;
  voicedFrameCount: number;
  spectralCutoffHz: number;
  hfCliffDb: number;
  hfUpperCliffDb: number;
  hfSpectralFlatness: number;
  spectralFlux: number;
  spectralFluxCV: number;
  zcrStd: number;
  unvoicedRatio: number;
  waveformPeaks: number[];
}

export interface AudioForensicEvaluation {
  vadScore: number;
  naturalnessScore: number;
  spectralVocoderScore: number;
  confidence: number;
  flags: AnomalyFlag[];
  hasAiTag: boolean;
  hasDigitalSilence: boolean;
  hasBandwidthCutoff: boolean;
  hasSyntheticPitch: boolean;
  hasProgrammaticEncoder: boolean;
}

function hasBoundaryToken(text: string, token: string): boolean {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
  return re.test(text);
}

const AI_GENERATOR_TAGS: { pattern: string; label: string; exactBoundary?: boolean }[] = [
  { pattern: 'elevenlabs', label: 'ElevenLabs' },
  { pattern: '11labs', label: 'ElevenLabs' },
  { pattern: 'openai', label: 'OpenAI TTS' },
  { pattern: 'gpt-4o-mini-tts', label: 'OpenAI TTS' },
  { pattern: 'tts-1', label: 'OpenAI TTS', exactBoundary: true },
  { pattern: 'play.ht', label: 'PlayHT' },
  { pattern: 'playht', label: 'PlayHT' },
  { pattern: 'murf.ai', label: 'Murf AI' },
  { pattern: 'murf', label: 'Murf AI', exactBoundary: true },
  { pattern: 'resemble.ai', label: 'Resemble AI' },
  { pattern: 'resemble ai', label: 'Resemble AI' },
  { pattern: 'wellsaid', label: 'WellSaid Labs' },
  { pattern: 'coqui', label: 'Coqui TTS' },
  { pattern: 'xtts', label: 'XTTS', exactBoundary: true },
  { pattern: 'tortoise tts', label: 'Tortoise TTS' },
  { pattern: 'vall-e', label: 'VALL-E' },
  { pattern: 'styletts', label: 'StyleTTS' },
  { pattern: 'fishaudio', label: 'Fish Audio' },
  { pattern: 'fish audio', label: 'Fish Audio' },
  { pattern: 'cartesia', label: 'Cartesia' },
  { pattern: 'suno', label: 'Suno AI', exactBoundary: true },
  { pattern: 'udio', label: 'Udio', exactBoundary: true },
  { pattern: 'riffusion', label: 'Riffusion' },
  { pattern: 'speechify', label: 'Speechify' },
  { pattern: 'google tts', label: 'Google TTS' },
  { pattern: 'amazon polly', label: 'Amazon Polly' },
  { pattern: 'azure speech', label: 'Azure Neural TTS' },
  { pattern: 'microsoft server speech', label: 'Azure Neural TTS' },
  { pattern: 'edge-tts', label: 'Edge TTS' },
  { pattern: 'edge tts', label: 'Edge TTS' },
  { pattern: 'gtts', label: 'gTTS', exactBoundary: true },
  { pattern: 'pyttsx', label: 'pyttsx' },
  { pattern: 'kokoro', label: 'Kokoro TTS', exactBoundary: true },
  { pattern: 'f5-tts', label: 'F5-TTS' },
  { pattern: 'cosyvoice', label: 'CosyVoice' },
  { pattern: 'chatterbox', label: 'Chatterbox TTS', exactBoundary: true },
  { pattern: 'bark tts', label: 'Bark TTS' },
  { pattern: 'piper tts', label: 'Piper TTS' },
  { pattern: 'heygen', label: 'HeyGen' },
  { pattern: 'synthesia', label: 'Synthesia' },
  { pattern: 'lovo.ai', label: 'LOVO AI' },
  { pattern: 'overdub', label: 'Descript Overdub', exactBoundary: true },
  { pattern: 'minimax', label: 'MiniMax Audio' },
  { pattern: 'hailuo', label: 'Hailuo Audio' },
  { pattern: 'c2pa.ai_generated', label: 'C2PA AI Generated' },
  { pattern: 'trainedalgorithmicmedia', label: 'C2PA Trained Algorithmic Media' },
];

const PROGRAMMATIC_ENCODER_TAGS: { pattern: string; label: string }[] = [
  { pattern: 'lavf', label: 'FFmpeg Lavf' },
  { pattern: 'libavformat', label: 'FFmpeg libavformat' },
  { pattern: 'libsndfile', label: 'libsndfile' },
  { pattern: 'torchaudio', label: 'TorchAudio' },
  { pattern: 'soundfile', label: 'Python soundfile' },
  { pattern: 'pydub', label: 'pydub' },
];

const LIVE_RECORDER_HINTS: { pattern: string; label: string }[] = [
  { pattern: 'voice memos', label: 'Apple Voice Memos' },
  { pattern: 'coreaudio', label: 'Apple CoreAudio' },
  { pattern: 'iphone', label: 'iPhone capture' },
  { pattern: 'android', label: 'Android capture' },
  { pattern: 'samsung', label: 'Samsung capture' },
  { pattern: 'pixel', label: 'Pixel capture' },
  { pattern: 'audacity', label: 'Audacity' },
  { pattern: 'garageband', label: 'GarageBand' },
  { pattern: 'quicktime', label: 'QuickTime' },
];

function parseWavHeader(bytes: Uint8Array): { sampleRate: number | null; channels: number | null } {
  if (bytes.length < 44) return { sampleRate: null, channels: null };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const id = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3]
    );
    const size = view.getUint32(offset + 4, true);
    if (id === 'fmt ' && offset + 24 <= bytes.length) {
      const channels = view.getUint16(offset + 10, true);
      const sampleRate = view.getUint32(offset + 12, true);
      if (sampleRate >= 4000 && sampleRate <= 192000) {
        return { sampleRate, channels };
      }
      return { sampleRate: null, channels: null };
    }
    if (size === 0) break;
    offset += 8 + size + (size % 2);
  }
  return { sampleRate: null, channels: null };
}

function parseFlacHeader(bytes: Uint8Array): { sampleRate: number | null; channels: number | null } {
  if (bytes.length < 26) return { sampleRate: null, channels: null };
  // fLaC marker (4) + block header (4) + STREAMINFO (34 bytes); sample rate is 20 bits at byte 18..20
  const sr = (bytes[18] << 12) | (bytes[19] << 4) | ((bytes[20] >> 4) & 0x0f);
  const channels = ((bytes[20] >> 1) & 0x07) + 1;
  return {
    sampleRate: sr >= 4000 && sr <= 192000 ? sr : null,
    channels: channels >= 1 && channels <= 8 ? channels : null,
  };
}

function parseMp4AudioSampleRate(bytes: Uint8Array, ascii: string): number | null {
  const mp4aIdx = ascii.indexOf('mp4a');
  if (mp4aIdx !== -1 && mp4aIdx + 28 <= bytes.length) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // AudioSampleEntry: 4 bytes 'mp4a' + 6 reserved + 2 dataRef + 8 reserved + 2 ch + 2 sampleSize + 4 reserved + 2 srHi + 2 srLo
    const sr = view.getUint16(mp4aIdx + 24, false);
    if (sr >= 8000 && sr <= 192000) return sr;
  }
  return null;
}

function parseMp3Header(bytes: Uint8Array): { sampleRate: number | null; channels: number | null } {
  let offset = 0;
  if (bytes.length >= 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    const id3Size =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);
    offset = 10 + id3Size;
  }

  const srTable: Record<number, number[]> = {
    3: [44100, 48000, 32000],
    2: [22050, 24000, 16000],
    0: [11025, 12000, 8000],
  };

  const scanLimit = Math.min(bytes.length - 4, offset + 16384);
  for (let i = Math.max(0, offset); i < scanLimit; i++) {
    if (bytes[i] === 0xff && (bytes[i + 1] & 0xe0) === 0xe0) {
      const versionBits = (bytes[i + 1] >> 3) & 0x03;
      const layerBits = (bytes[i + 1] >> 1) & 0x03;
      const bitrateIdx = (bytes[i + 2] >> 4) & 0x0f;
      const srIdx = (bytes[i + 2] >> 2) & 0x03;
      const channelMode = (bytes[i + 3] >> 6) & 0x03;

      if (
        versionBits !== 1 &&
        layerBits === 1 &&
        bitrateIdx > 0 &&
        bitrateIdx < 15 &&
        srIdx < 3
      ) {
        const table = srTable[versionBits];
        if (table) {
          return {
            sampleRate: table[srIdx],
            channels: channelMode === 3 ? 1 : 2,
          };
        }
      }
    }
  }
  return { sampleRate: null, channels: null };
}

function parseOggHeader(bytes: Uint8Array, ascii: string): { sampleRate: number | null; channels: number | null } {
  const opusIdx = ascii.indexOf('OpusHead');
  if (opusIdx !== -1 && opusIdx + 16 <= bytes.length) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const channels = bytes[opusIdx + 9];
    const inputSr = view.getUint32(opusIdx + 12, true);
    return {
      sampleRate: inputSr >= 8000 && inputSr <= 192000 ? inputSr : 48000,
      channels: channels >= 1 && channels <= 8 ? channels : null,
    };
  }
  const vorbisIdx = ascii.indexOf('vorbis');
  if (vorbisIdx !== -1 && vorbisIdx + 15 <= bytes.length) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const channels = bytes[vorbisIdx + 10];
    const sr = view.getUint32(vorbisIdx + 11, true);
    return {
      sampleRate: sr >= 8000 && sr <= 192000 ? sr : null,
      channels: channels >= 1 && channels <= 8 ? channels : null,
    };
  }
  return { sampleRate: null, channels: null };
}

export function inspectAudioContainer(buffer: ArrayBuffer, mimeType: string, fileName: string): AudioContainerInfo {
  const bytes = new Uint8Array(buffer);
  const scanHead = Math.min(bytes.length, 131072);
  const headSlice = bytes.slice(0, scanHead);
  const tailStart = bytes.length > scanHead ? Math.max(scanHead, bytes.length - 65536) : bytes.length;
  const tailSlice = tailStart < bytes.length ? bytes.slice(tailStart) : new Uint8Array(0);

  const decoder = new TextDecoder('latin1');
  const headAscii = decoder.decode(headSlice);
  const tailAscii = decoder.decode(tailSlice);
  const searchable = `${headAscii}\n${tailAscii}`.replace(/\u0000/g, '').toLowerCase();

  let format = mimeType || 'audio/unknown';
  let nativeSampleRate: number | null = null;
  let nativeChannels: number | null = null;

  if (headAscii.startsWith('RIFF') && headAscii.slice(8, 12) === 'WAVE') {
    format = 'WAV (RIFF PCM)';
    const parsed = parseWavHeader(bytes);
    nativeSampleRate = parsed.sampleRate;
    nativeChannels = parsed.channels;
  } else if (headAscii.startsWith('fLaC')) {
    format = 'FLAC (Lossless)';
    const parsed = parseFlacHeader(bytes);
    nativeSampleRate = parsed.sampleRate;
    nativeChannels = parsed.channels;
  } else if (
    headAscii.startsWith('ID3') ||
    (bytes.length > 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) ||
    /\.mp3$/i.test(fileName)
  ) {
    format = 'MP3 (MPEG Audio)';
    const parsed = parseMp3Header(bytes);
    nativeSampleRate = parsed.sampleRate;
    nativeChannels = parsed.channels;
  } else if (headAscii.startsWith('OggS')) {
    format = headAscii.includes('OpusHead') ? 'OGG (Opus)' : 'OGG (Vorbis)';
    const parsed = parseOggHeader(headSlice, headAscii);
    nativeSampleRate = parsed.sampleRate;
    nativeChannels = parsed.channels;
  } else if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    format = 'WebM (Matroska Audio)';
    nativeSampleRate = 48000;
  } else if (headAscii.slice(4, 8) === 'ftyp') {
    format = 'MP4 / M4A';
    nativeSampleRate = parseMp4AudioSampleRate(headSlice, headAscii) ?? parseMp4AudioSampleRate(tailSlice, tailAscii);
  }

  const aiMatch = AI_GENERATOR_TAGS.find((t) =>
    t.exactBoundary ? hasBoundaryToken(searchable, t.pattern) : searchable.includes(t.pattern)
  );
  const progMatch = PROGRAMMATIC_ENCODER_TAGS.find((t) => searchable.includes(t.pattern));
  const liveMatch = LIVE_RECORDER_HINTS.find((t) => searchable.includes(t.pattern));

  return {
    format,
    nativeSampleRate,
    nativeChannels,
    aiGeneratorTag: aiMatch?.label ?? null,
    programmaticEncoderTag: progMatch?.label ?? null,
    liveRecorderHint: liveMatch?.label ?? null,
  };
}

function computePowerSpectrum(frame: Float32Array, window: Float32Array): Float32Array {
  const N = frame.length;
  const re = new Float32Array(N);
  const im = new Float32Array(N);

  for (let i = 0; i < N; i++) {
    re[i] = frame[i] * window[i];
  }

  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
    }
  }

  for (let len = 2; len <= N; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < N; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;

        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;

        const nextWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextWRe;
      }
    }
  }

  const halfBins = (N >> 1) + 1;
  const power = new Float32Array(halfBins);
  for (let k = 0; k < halfBins; k++) {
    power[k] = re[k] * re[k] + im[k] * im[k];
  }
  return power;
}

function estimateFrameF0(
  samples: Float32Array,
  start: number,
  frameLen: number,
  sampleRate: number
): { f0: number; hnrDb: number } | null {
  if (start + frameLen > samples.length) return null;
  const step = sampleRate >= 36000 ? 2 : 1;
  const effRate = sampleRate / step;
  const len = Math.floor(frameLen / step);
  if (len < 160) return null;

  const buf = new Float32Array(len);
  let mean = 0;
  for (let i = 0; i < len; i++) {
    const v = samples[start + i * step];
    buf[i] = v;
    mean += v;
  }
  mean /= len;
  for (let i = 0; i < len; i++) buf[i] -= mean;

  const minLag = Math.max(8, Math.floor(effRate / 380));
  const maxLag = Math.min(len - 32, Math.ceil(effRate / 72));
  if (maxLag <= minLag) return null;

  let bestLag = -1;
  let bestCorr = 0;
  const corrs = new Float32Array(maxLag + 2);

  for (let lag = minLag; lag <= maxLag; lag++) {
    let num = 0;
    let denA = 0;
    let denB = 0;
    const count = len - lag;
    for (let i = 0; i < count; i++) {
      const a = buf[i];
      const b = buf[i + lag];
      num += a * b;
      denA += a * a;
      denB += b * b;
    }
    const denom = Math.sqrt(denA * denB);
    const c = denom > 1e-10 ? num / denom : 0;
    corrs[lag] = c;
    if (c > bestCorr) {
      bestCorr = c;
      bestLag = lag;
    }
  }

  if (bestLag <= minLag || bestLag >= maxLag || bestCorr < 0.48) {
    return null;
  }

  const cPrev = corrs[bestLag - 1];
  const cCurr = corrs[bestLag];
  const cNext = corrs[bestLag + 1];
  const denom = 2 * (cPrev - 2 * cCurr + cNext);
  const delta = Math.abs(denom) > 1e-8 ? (cPrev - cNext) / denom : 0;
  const refinedLag = bestLag + Math.max(-0.5, Math.min(0.5, delta));

  const f0 = effRate / refinedLag;
  if (f0 < 70 || f0 > 400) return null;

  const clampedCorr = Math.min(0.9996, bestCorr);
  const hnrDb = 10 * Math.log10(clampedCorr / Math.max(1e-4, 1 - clampedCorr));
  return { f0, hnrDb };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)));
  return sorted[idx];
}

function stdDev(values: number[], meanVal?: number): number {
  if (values.length < 2) return 0;
  const m = meanVal ?? values.reduce((a, b) => a + b, 0) / values.length;
  let sq = 0;
  for (let i = 0; i < values.length; i++) {
    const d = values[i] - m;
    sq += d * d;
  }
  return Math.sqrt(sq / values.length);
}

/**
 * Selects up to `maxTotal` voiced frame indices in contiguous chunks across the
 * clip so consecutive-hop (10ms) jitter, shimmer, and F0 curvature remain accurate.
 */
function selectContiguousBlocks(candidates: number[], maxTotal = 240, chunkCount = 4): number[] {
  if (candidates.length <= maxTotal) return candidates;
  const perChunk = Math.floor(maxTotal / chunkCount);
  const chosen: number[] = [];
  for (let c = 0; c < chunkCount; c++) {
    const startIdx = Math.floor(((candidates.length - perChunk) * c) / Math.max(1, chunkCount - 1));
    for (let k = 0; k < perChunk && startIdx + k < candidates.length; k++) {
      chosen.push(candidates[startIdx + k]);
    }
  }
  return chosen;
}

export function analyzeAudioSamples(
  channelData: Float32Array,
  sampleRate: number,
  durationSec: number,
  channels: number,
  container: AudioContainerInfo,
  secondChannelData?: Float32Array | null
): AudioForensicMetrics {
  const totalSamples = channelData.length;

  let isDualMonoStereo = false;
  if (channels >= 2 && secondChannelData && secondChannelData.length === totalSamples) {
    const stride = Math.max(1, Math.floor(totalSamples / 4000));
    let diffSum = 0;
    let magSum = 0;
    for (let i = 0; i < totalSamples; i += stride) {
      diffSum += Math.abs(channelData[i] - secondChannelData[i]);
      magSum += Math.abs(channelData[i]) + Math.abs(secondChannelData[i]);
    }
    if (magSum > 1 && diffSum / magSum < 0.001) {
      isDualMonoStereo = true;
    }
  }

  const maxAnalyzeSamples = Math.min(totalSamples, Math.floor(sampleRate * 25));

  let sumSq = 0;
  let peakAbs = 0;
  let activeSamples = 0;
  let clippedSamples = 0;
  for (let i = 0; i < maxAnalyzeSamples; i++) {
    const s = channelData[i];
    const abs = Math.abs(s);
    sumSq += s * s;
    if (abs > peakAbs) peakAbs = abs;
    if (abs > 0.014) activeSamples++;
    if (abs > 0.985) clippedSamples++;
  }

  const rmsLevel = Math.sqrt(sumSq / Math.max(1, maxAnalyzeSamples));
  const crestFactor = rmsLevel > 1e-6 ? peakAbs / rmsLevel : 0;
  const sampleVadFallback = activeSamples / Math.max(1, maxAnalyzeSamples);
  const clippingRatio = clippedSamples / Math.max(1, maxAnalyzeSamples);

  const barCount = 56;
  const barStep = Math.max(1, Math.floor(totalSamples / barCount));
  const waveformPeaks: number[] = [];
  for (let b = 0; b < barCount; b++) {
    let peak = 0;
    const offset = b * barStep;
    const innerStep = Math.max(1, Math.floor(barStep / 32));
    for (let j = 0; j < barStep && offset + j < totalSamples; j += innerStep) {
      const val = Math.abs(channelData[offset + j]);
      if (val > peak) peak = val;
    }
    waveformPeaks.push(Math.min(100, Math.max(6, Math.round(peak * 100))));
  }

  const fftSize = 1024;
  const hopSize = 512;
  const frameRms: number[] = [];
  const frameDb: number[] = [];
  const frameZcr: number[] = [];
  const frameOffsets: number[] = [];

  for (let off = 0; off + fftSize <= maxAnalyzeSamples; off += hopSize) {
    let fSq = 0;
    let zc = 0;
    let prev = channelData[off];
    for (let i = 0; i < fftSize; i++) {
      const s = channelData[off + i];
      fSq += s * s;
      if ((s >= 0 && prev < 0) || (s < 0 && prev >= 0)) zc++;
      prev = s;
    }
    const r = Math.sqrt(fSq / fftSize);
    frameRms.push(r);
    frameDb.push(20 * Math.log10(Math.max(1e-6, r)));
    frameZcr.push(zc / fftSize);
    frameOffsets.push(off);
  }

  const sortedRms = [...frameRms].sort((a, b) => a - b);
  const sortedDb = [...frameDb].sort((a, b) => a - b);
  const p95Rms = percentile(sortedRms, 0.95);
  const activeThresh = Math.max(0.003, p95Rms * 0.14);
  const quietThresh = Math.max(0.0012, p95Rms * 0.06);

  // Digital silence (strictly < -92 dBFS / 0.000025 RMS) & noise floor forensics
  let digitalZeroFrames = 0;
  const quietDbList: number[] = [];
  const activeRmsList: number[] = [];
  const activeZcrList: number[] = [];
  const activeFrameIndices: number[] = [];
  let unvoicedActiveCount = 0;

  for (let i = 0; i < frameRms.length; i++) {
    if (frameRms[i] < 0.000025) {
      digitalZeroFrames++;
    }
    if (frameRms[i] <= quietThresh) {
      quietDbList.push(frameDb[i]);
    }
    if (frameRms[i] >= activeThresh) {
      activeRmsList.push(frameRms[i]);
      activeZcrList.push(frameZcr[i]);
      activeFrameIndices.push(i);
      if (frameZcr[i] > 0.14) {
        unvoicedActiveCount++;
      }
    }
  }

  const vadRatio =
    frameRms.length > 0 ? activeFrameIndices.length / frameRms.length : sampleVadFallback;
  const digitalSilenceRatio = digitalZeroFrames / Math.max(1, frameRms.length);
  const quietPool =
    quietDbList.length >= 6
      ? quietDbList
      : sortedDb.slice(0, Math.max(3, Math.floor(sortedDb.length * 0.15)));
  const noiseFloorDb = median(quietPool);
  const noiseFloorStdDb = stdDev(quietPool);

  // Abrupt silence-to-voice gating transitions & pre-onset micro-breath detection
  let gateEdges = 0;
  let breathOnsets = 0;
  let speechOnsets = 0;
  for (let i = 6; i < frameDb.length; i++) {
    if (frameRms[i] >= activeThresh && frameRms[i - 1] < activeThresh) {
      speechOnsets++;
      if (frameDb[i] - frameDb[i - 2] > 34 && frameDb[i - 2] < -64) {
        gateEdges++;
      }
      // Check 20-100ms before onset for soft unvoiced breath / aspiration
      let hasBreathLead = false;
      for (let b = 2; b <= 8 && i - b >= 0; b++) {
        if (frameDb[i - b] > -56 && frameDb[i - b] < -26 && frameZcr[i - b] > 0.07) {
          hasBreathLead = true;
          break;
        }
      }
      if (hasBreathLead) breathOnsets++;
    }
  }
  const abruptGateRatio = speechOnsets > 0 ? gateEdges / speechOnsets : 0;
  const breathOnsetRatio = speechOnsets > 0 ? breathOnsets / speechOnsets : 0;

  const activeMeanRms =
    activeRmsList.length > 0
      ? activeRmsList.reduce((a, b) => a + b, 0) / activeRmsList.length
      : rmsLevel;
  const activeRmsCV =
    activeMeanRms > 1e-6 ? stdDev(activeRmsList, activeMeanRms) / activeMeanRms : 0;

  const zcrStd = stdDev(activeZcrList);
  const unvoicedRatio = unvoicedActiveCount / Math.max(1, activeFrameIndices.length);

  // Pitch (F0), Strictly-Adjacent Jitter, Shimmer, F0 Jerk & HNR using 2048-sample F0 window at >=36kHz
  const f0WindowLen = sampleRate >= 36000 ? 2048 : 1024;
  const voicedCandidates = activeFrameIndices.filter((idx) => frameZcr[idx] < 0.22);
  const selectedVoiced = selectContiguousBlocks(voicedCandidates, 240, 4);

  const pitchF0s: number[] = [];
  const hnrValues: number[] = [];
  const jitterRelDiffs: number[] = [];
  const jerkRelDiffs: number[] = [];
  const shimmerRelDiffs: number[] = [];

  let prev2Idx = -10;
  let prev1Idx = -10;
  let prev2F0 = 0;
  let prev1F0 = 0;
  let prev1Rms = 0;

  for (let k = 0; k < selectedVoiced.length; k++) {
    const fIdx = selectedVoiced[k];
    const est = estimateFrameF0(channelData, frameOffsets[fIdx], f0WindowLen, sampleRate);
    if (!est) {
      prev2Idx = -10;
      prev1Idx = -10;
      prev1F0 = 0;
      continue;
    }

    pitchF0s.push(est.f0);
    hnrValues.push(est.hnrDb);

    // Strictly adjacent 1-hop (~10ms) cycle-to-cycle vocal fold perturbation
    if (fIdx - prev1Idx === 1 && prev1F0 > 0) {
      const relF0 = Math.abs(est.f0 - prev1F0) / prev1F0;
      if (relF0 < 0.12) {
        jitterRelDiffs.push(relF0 * 100);
      }
      const maxR = Math.max(frameRms[fIdx], prev1Rms);
      if (maxR > 1e-5) {
        shimmerRelDiffs.push((Math.abs(frameRms[fIdx] - prev1Rms) / maxR) * 100);
      }

      if (prev1Idx - prev2Idx === 1 && prev2F0 > 0) {
        const secondDiff = Math.abs(est.f0 - 2 * prev1F0 + prev2F0) / prev1F0;
        if (secondDiff < 0.18) {
          jerkRelDiffs.push(secondDiff * 100);
        }
      }
    }

    prev2Idx = prev1Idx;
    prev2F0 = prev1F0;
    prev1Idx = fIdx;
    prev1F0 = est.f0;
    prev1Rms = frameRms[fIdx];
  }

  const pitchMeanHz =
    pitchF0s.length >= 4
      ? pitchF0s.reduce((a, b) => a + b, 0) / pitchF0s.length
      : null;

  let pitchRangeSemitones = 0;
  if (pitchF0s.length >= 4) {
    const sortedPitch = [...pitchF0s].sort((a, b) => a - b);
    const p10 = percentile(sortedPitch, 0.1);
    const p90 = percentile(sortedPitch, 0.9);
    if (p10 > 0 && p90 >= p10) {
      pitchRangeSemitones = 12 * Math.log2(p90 / p10);
    }
  }

  const pitchJitterPct =
    jitterRelDiffs.length >= 3
      ? jitterRelDiffs.reduce((a, b) => a + b, 0) / jitterRelDiffs.length
      : 0;
  const pitchJerkPct =
    jerkRelDiffs.length >= 3
      ? jerkRelDiffs.reduce((a, b) => a + b, 0) / jerkRelDiffs.length
      : 0;
  const shimmerPct =
    shimmerRelDiffs.length >= 3
      ? shimmerRelDiffs.reduce((a, b) => a + b, 0) / shimmerRelDiffs.length
      : 0;
  const hnrMeanDb =
    hnrValues.length > 0 ? hnrValues.reduce((a, b) => a + b, 0) / hnrValues.length : 12;
  const hnrStdDb = stdDev(hnrValues, hnrMeanDb);

  // Spectral FFT analysis on contiguous/sampled active frames
  const hann = new Float32Array(fftSize);
  for (let i = 0; i < fftSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
  }

  const halfBins = (fftSize >> 1) + 1;
  const avgPower = new Float32Array(halfBins);
  const sampledActive = selectContiguousBlocks(activeFrameIndices, 160, 4);
  let specCount = 0;
  let prevFrameIdx = -10;
  let prevNormSpec: Float32Array | null = null;
  const fluxValues: number[] = [];

  for (let k = 0; k < sampledActive.length; k++) {
    const fIdx = sampledActive[k];
    const off = frameOffsets[fIdx];
    const frameSlice = channelData.subarray(off, off + fftSize);
    const power = computePowerSpectrum(frameSlice, hann);

    let frameTotal = 1e-12;
    for (let b = 0; b < halfBins; b++) {
      avgPower[b] += power[b];
      frameTotal += power[b];
    }
    specCount++;

    const normSpec = new Float32Array(halfBins);
    for (let b = 0; b < halfBins; b++) {
      normSpec[b] = Math.sqrt(power[b] / frameTotal);
    }
    if (prevNormSpec && fIdx - prevFrameIdx === 1) {
      let flux = 0;
      for (let b = 1; b < halfBins; b++) {
        const d = normSpec[b] - prevNormSpec[b];
        flux += d * d;
      }
      fluxValues.push(Math.sqrt(flux));
    }
    prevNormSpec = normSpec;
    prevFrameIdx = fIdx;
  }

  const spectralFlux =
    fluxValues.length > 0 ? fluxValues.reduce((a, b) => a + b, 0) / fluxValues.length : 0;
  const spectralFluxCV =
    spectralFlux > 1e-6 && fluxValues.length >= 4
      ? stdDev(fluxValues, spectralFlux) / spectralFlux
      : 0.5;

  if (specCount > 0) {
    for (let b = 0; b < halfBins; b++) avgPower[b] /= specCount;
  }

  const hzPerBin = sampleRate / fftSize;
  let refBandMax = 1e-12;
  for (let b = 1; b < halfBins; b++) {
    const hz = b * hzPerBin;
    if (hz >= 150 && hz <= 4000 && avgPower[b] > refBandMax) {
      refBandMax = avgPower[b];
    }
  }

  let spectralCutoffHz = sampleRate / 2;
  const cutoffFloor = refBandMax * Math.pow(10, -4.8); // -48 dB
  let highestActiveHz = 0;
  for (let b = 2; b < halfBins - 2; b++) {
    const smoothP =
      (avgPower[b - 2] + avgPower[b - 1] + avgPower[b] + avgPower[b + 1] + avgPower[b + 2]) / 5;
    if (smoothP >= cutoffFloor) {
      highestActiveHz = b * hzPerBin;
    }
  }
  if (highestActiveHz > 0) {
    spectralCutoffHz = Math.round(highestActiveHz);
  }

  // Lower brick-wall cliff (8-11.2 kHz vs 12.6-16.5 kHz) — 22.05/24 kHz TTS upsampled
  // Upper brick-wall cliff (14.0-15.6 kHz vs 16.6-19.2 kHz) — 32 kHz neural vocoders
  let bandLowerHf = 0;
  let bandLowerCount = 0;
  let bandUpperHf = 0;
  let bandUpperCount = 0;
  let band15k = 0;
  let band15kCount = 0;
  let band17k = 0;
  let band17kCount = 0;

  let hfLogSum = 0;
  let hfArithSum = 0;
  let hfFlatCount = 0;

  for (let b = 1; b < halfBins; b++) {
    const hz = b * hzPerBin;
    const p = Math.max(1e-14, avgPower[b]);
    if (hz >= 5500 && hz <= 10500) {
      hfLogSum += Math.log(p);
      hfArithSum += p;
      hfFlatCount++;
    }
    if (hz >= 8000 && hz <= 11200) {
      bandLowerHf += p;
      bandLowerCount++;
    } else if (hz >= 12600 && hz <= 16500) {
      bandUpperHf += p;
      bandUpperCount++;
    }
    if (hz >= 14000 && hz <= 15600) {
      band15k += p;
      band15kCount++;
    } else if (hz >= 16600 && hz <= 19200) {
      band17k += p;
      band17kCount++;
    }
  }

  let hfCliffDb = 0;
  if (bandLowerCount > 0 && bandUpperCount > 0) {
    hfCliffDb =
      10 * Math.log10((bandLowerHf / bandLowerCount) / (bandUpperHf / bandUpperCount));
  }
  let hfUpperCliffDb = 0;
  if (band15kCount > 0 && band17kCount > 0) {
    hfUpperCliffDb = 10 * Math.log10((band15k / band15kCount) / (band17k / band17kCount));
  }

  const hfSpectralFlatness =
    hfFlatCount > 0 && hfArithSum > 0
      ? Math.exp(hfLogSum / hfFlatCount) / (hfArithSum / hfFlatCount)
      : 0.25;

  return {
    durationSec,
    effectiveSampleRate: sampleRate,
    nativeSampleRate: container.nativeSampleRate,
    channels,
    isDualMonoStereo,
    rmsLevel,
    crestFactor,
    vadRatio,
    clippingRatio,
    digitalSilenceRatio,
    noiseFloorDb,
    noiseFloorStdDb,
    abruptGateRatio,
    breathOnsetRatio,
    activeRmsCV,
    pitchMeanHz,
    pitchRangeSemitones,
    pitchJitterPct,
    pitchJerkPct,
    shimmerPct,
    hnrMeanDb,
    hnrStdDb,
    voicedFrameCount: pitchF0s.length,
    spectralCutoffHz,
    hfCliffDb,
    hfUpperCliffDb,
    hfSpectralFlatness,
    spectralFlux,
    spectralFluxCV,
    zcrStd,
    unvoicedRatio,
    waveformPeaks,
  };
}

export function evaluateAudioForensics(
  metrics: AudioForensicMetrics,
  container: AudioContainerInfo,
  decodedSuccessfully: boolean
): AudioForensicEvaluation {
  const flags: AnomalyFlag[] = [];

  if (!decodedSuccessfully) {
    flags.push({
      severity: 'warning',
      code: 'CODEC_FALLBACK',
      label: 'Fallback waveform estimation',
      detail: 'Browser Web Audio decoder could not natively decode this container; confidence reduced.',
    });
    return {
      vadScore: 50,
      naturalnessScore: 46,
      spectralVocoderScore: 48,
      confidence: 48,
      flags,
      hasAiTag: false,
      hasDigitalSilence: false,
      hasBandwidthCutoff: false,
      hasSyntheticPitch: false,
      hasProgrammaticEncoder: false,
    };
  }

  // 1. Sub-score A: Voice Activity, Cadence & Breath Dynamics
  let vadScore = 84;
  if (metrics.vadRatio < 0.16) {
    vadScore = Math.max(24, Math.round(metrics.vadRatio * 240));
    flags.push({
      severity: 'critical',
      code: 'LOW_VOICE_ACTIVITY',
      label: 'Minimal voice activity (VAD)',
      detail: `Only ${Math.round(metrics.vadRatio * 100)}% of clip contains active speech energy.`,
    });
  } else if (metrics.vadRatio > 0.94 && metrics.durationSec >= 2.2) {
    vadScore = 48;
    flags.push({
      severity: 'warning',
      code: 'ZERO_BREATH_CADENCE',
      label: 'Continuous unpaused speech',
      detail: 'Absence of natural breath or pause intervals can indicate concatenated synthetic speech.',
    });
  } else {
    vadScore = Math.min(93, Math.round(70 + (1 - Math.abs(0.55 - metrics.vadRatio)) * 23));
  }

  if (metrics.activeRmsCV < 0.22 && metrics.durationSec >= 1.2) {
    vadScore = Math.max(28, vadScore - 14);
    flags.push({
      severity: 'warning',
      code: 'UNIFORM_LOUDNESS_ENVELOPE',
      label: 'Over-leveled loudness envelope',
      detail: `Active syllable RMS variation is unusually flat (CV ${metrics.activeRmsCV.toFixed(2)}), common in TTS normalization.`,
    });
  }

  if (metrics.spectralFluxCV < 0.24 && metrics.durationSec >= 1.5) {
    vadScore = Math.max(26, vadScore - 12);
    flags.push({
      severity: 'warning',
      code: 'UNIFORM_SPEECH_CADENCE',
      label: 'Overly uniform phoneme cadence',
      detail: `Spectral transition variance (CV ${metrics.spectralFluxCV.toFixed(2)}) is unusually rhythmic for spontaneous human speech.`,
    });
  }

  // 2. Sub-score B: Noise Floor & Biological Vocal Naturalness
  let naturalnessScore = 89;
  let hasDigitalSilence = false;
  let hasSyntheticPitch = false;

  const activeRmsApproxDb =
    20 * Math.log10(Math.max(1e-5, metrics.rmsLevel / Math.max(0.15, Math.sqrt(metrics.vadRatio || 0.5))));
  const snrEstimateDb = activeRmsApproxDb - metrics.noiseFloorDb;

  // Strict digital-zero vacuum vs natural quiet room / browser mic
  if (
    metrics.digitalSilenceRatio >= 0.08 ||
    (metrics.noiseFloorDb <= -86 && metrics.noiseFloorStdDb < 0.8 && snrEstimateDb > 68)
  ) {
    hasDigitalSilence = true;
    naturalnessScore -= 30;
    flags.push({
      severity: 'critical',
      code: 'DIGITAL_SILENCE_VACUUM',
      label: 'Zero-noise digital silence gaps',
      detail: `Noise floor drops to ${metrics.noiseFloorDb.toFixed(1)} dBFS (${Math.round(metrics.digitalSilenceRatio * 100)}% digital-zero frames), characteristic of synthetic TTS output.`,
    });
  } else if (
    metrics.noiseFloorDb <= -72 &&
    metrics.abruptGateRatio >= 0.5 &&
    metrics.breathOnsetRatio < 0.12
  ) {
    hasDigitalSilence = true;
    naturalnessScore -= 18;
    flags.push({
      severity: 'warning',
      code: 'SYNTHETIC_NOISE_GATING',
      label: 'Abruptly gated silence without breath lead',
      detail: `Onsets jump directly from ${metrics.noiseFloorDb.toFixed(1)} dBFS without natural pre-speech breath aspiration.`,
    });
  }

  if (metrics.voicedFrameCount >= 5) {
    const ultraFlatPureTone =
      (metrics.pitchJitterPct < 0.15 && metrics.pitchRangeSemitones < 0.55) ||
      (metrics.pitchJitterPct < 0.18 && metrics.hnrMeanDb > 25.5) ||
      (metrics.pitchRangeSemitones < 0.45 && metrics.voicedFrameCount >= 8 && metrics.shimmerPct < 1.5);

    const neuralSmoothContour =
      (metrics.pitchJitterPct < 0.28 && metrics.pitchJerkPct < 0.24 && metrics.hnrMeanDb > 21.5) ||
      (metrics.shimmerPct < 1.4 && metrics.pitchJitterPct < 0.34 && metrics.hnrStdDb < 1.8);

    if (ultraFlatPureTone) {
      hasSyntheticPitch = true;
      naturalnessScore -= 42;
      flags.push({
        severity: 'critical',
        code: 'SYNTHETIC_PITCH_CONTOUR',
        label: 'Synthetic pitch periodicity / flat F0',
        detail: `Cycle-to-cycle micro-jitter (${metrics.pitchJitterPct.toFixed(2)}%) and harmonic purity (${metrics.hnrMeanDb.toFixed(1)} dB HNR) deviate sharply from human vocal folds.`,
      });
    } else if (neuralSmoothContour) {
      hasSyntheticPitch = true;
      naturalnessScore -= 24;
      flags.push({
        severity: 'warning',
        code: 'OVER_SMOOTHED_PROSODY',
        label: 'Over-smoothed neural pitch contour',
        detail: `Low F0 micro-tremor (jitter ${metrics.pitchJitterPct.toFixed(2)}%, jerk ${metrics.pitchJerkPct.toFixed(2)}%) and uniform HNR suggest neural vocoder synthesis.`,
      });
    } else if (metrics.shimmerPct < 1.5 && metrics.voicedFrameCount >= 8) {
      naturalnessScore -= 8;
    }
  } else if (metrics.durationSec >= 1.5 && metrics.vadRatio > 0.2) {
    naturalnessScore -= 10;
  }

  if (metrics.zcrStd < 0.02 && metrics.unvoicedRatio < 0.015 && metrics.durationSec >= 2.0) {
    naturalnessScore -= 14;
    flags.push({
      severity: 'warning',
      code: 'MISSING_CONSONANT_TURBULENCE',
      label: 'Weak unvoiced fricative / breath texture',
      detail: 'Speech lacks natural broadband transitions between voiced vowels and unvoiced consonants/breaths.',
    });
  }

  if (metrics.clippingRatio > 0.02) {
    naturalnessScore -= 16;
    flags.push({
      severity: 'warning',
      code: 'CLIPPING_DISTORTION',
      label: 'Signal clipping / re-recording cue',
      detail: 'Peak amplitude saturation suggests loudspeaker playback into a secondary mic.',
    });
  }

  naturalnessScore = Math.max(12, Math.min(96, Math.round(naturalnessScore)));

  // 3. Sub-score C: Spectral Vocoder & Container Forensics
  let spectralVocoderScore = 89;
  let hasAiTag = false;
  let hasBandwidthCutoff = false;
  let hasProgrammaticEncoder = false;

  if (container.aiGeneratorTag) {
    hasAiTag = true;
    spectralVocoderScore -= 65;
    flags.push({
      severity: 'critical',
      code: 'AI_AUDIO_SIGNATURE',
      label: `AI generator signature: ${container.aiGeneratorTag}`,
      detail: 'Audio container metadata explicitly identifies an AI voice synthesis platform.',
    });
  }

  if (container.programmaticEncoderTag) {
    hasProgrammaticEncoder = true;
    spectralVocoderScore -= 14;
    flags.push({
      severity: 'warning',
      code: 'PROGRAMMATIC_ENCODER_TAG',
      label: `Server/API muxer: ${container.programmaticEncoderTag}`,
      detail: 'Container was written by a programmatic media library rather than a native hardware recorder.',
    });
  }

  const isTtsNativeRate =
    container.nativeSampleRate !== null &&
    [16000, 22050, 24000].includes(container.nativeSampleRate);

  if (isTtsNativeRate) {
    hasBandwidthCutoff = true;
    spectralVocoderScore -= 20;
    flags.push({
      severity: 'warning',
      code: 'TTS_NATIVE_SAMPLE_RATE',
      label: `Neural TTS sample rate (${container.nativeSampleRate?.toLocaleString()} Hz)`,
      detail: 'Native 16 / 22.05 / 24 kHz container rate is standard for neural vocoders rather than 44.1/48 kHz live microphones.',
    });
  }

  // Brick-wall vocoder cutoff (22.05/24 kHz upsampled OR 32 kHz vocoder cliff at ~16 kHz)
  const hasLowerBrickWall =
    metrics.effectiveSampleRate >= 38000 &&
    (metrics.spectralCutoffHz <= 11400 ||
      (metrics.hfCliffDb >= 30 && metrics.spectralCutoffHz <= 13500));
  const hasUpperBrickWall =
    metrics.effectiveSampleRate >= 40000 &&
    metrics.hfUpperCliffDb >= 28 &&
    metrics.spectralCutoffHz <= 16200;

  if (hasLowerBrickWall || hasUpperBrickWall) {
    if (!hasBandwidthCutoff) {
      hasBandwidthCutoff = true;
      spectralVocoderScore -= 22;
    } else {
      spectralVocoderScore -= 10;
    }
    const cliffVal = Math.max(metrics.hfCliffDb, metrics.hfUpperCliffDb);
    flags.push({
      severity: 'warning',
      code: 'VOCODER_BANDWIDTH_CEILING',
      label: `High-frequency cutoff at ${(metrics.spectralCutoffHz / 1000).toFixed(1)} kHz`,
      detail: `Sharp energy cliff (${cliffVal.toFixed(0)} dB drop) above ${(metrics.spectralCutoffHz / 1000).toFixed(1)} kHz matches an upsampled neural vocoder.`,
    });
  }

  // GAN/neural vocoder flat white-noise synthesis above 5.5 kHz when accompanied by zero fricative/unvoiced variance
  if (
    metrics.hfSpectralFlatness > 0.86 &&
    metrics.unvoicedRatio < 0.04 &&
    metrics.vadRatio > 0.25 &&
    metrics.durationSec >= 1.0
  ) {
    spectralVocoderScore -= 14;
    flags.push({
      severity: 'info',
      code: 'HF_VOCODER_PHASE_NOISE',
      label: 'Flat high-frequency noise floor (5.5–10.5 kHz)',
      detail: 'High-frequency band exhibits uniform noise synthesis rather than natural vocal tract harmonics.',
    });
  }

  if (metrics.spectralFlux < 0.06 && metrics.durationSec >= 1.0) {
    spectralVocoderScore -= 12;
  }

  if (metrics.isDualMonoStereo) {
    spectralVocoderScore -= 8;
    flags.push({
      severity: 'info',
      code: 'DUAL_MONO_STEREO',
      label: 'Identical L/R stereo channels',
      detail: 'Stereo file has identical left and right channels, common when mono TTS output is wrapped into stereo.',
    });
  }

  if (container.liveRecorderHint && !hasAiTag) {
    spectralVocoderScore = Math.min(95, spectralVocoderScore + 6);
  }

  spectralVocoderScore = Math.max(10, Math.min(96, Math.round(spectralVocoderScore)));

  let confidence = Math.round(
    vadScore * 0.22 + naturalnessScore * 0.42 + spectralVocoderScore * 0.36
  );

  // Compound risk calibration
  const syntheticCues =
    (hasAiTag ? 3 : 0) +
    (hasSyntheticPitch ? 2 : 0) +
    (hasDigitalSilence ? 1 : 0) +
    (hasBandwidthCutoff ? 1 : 0) +
    (hasProgrammaticEncoder ? 1 : 0) +
    (metrics.activeRmsCV < 0.22 && metrics.durationSec >= 1.2 ? 1 : 0) +
    (metrics.spectralFluxCV < 0.24 && metrics.durationSec >= 1.5 ? 1 : 0);

  if (hasAiTag) {
    confidence = Math.min(confidence, 26);
  } else if (syntheticCues >= 4) {
    confidence = Math.min(confidence, 36);
  } else if (syntheticCues === 3) {
    confidence = Math.min(confidence, 46);
  } else if (hasSyntheticPitch && syntheticCues >= 2) {
    confidence = Math.min(confidence, 48);
  } else if (hasSyntheticPitch) {
    confidence = Math.min(confidence, 58);
  } else if (hasDigitalSilence && metrics.digitalSilenceRatio >= 0.08) {
    confidence = Math.min(confidence, 52);
  }

  confidence = Math.max(8, Math.min(96, confidence));

  return {
    vadScore: Math.max(15, Math.min(96, vadScore)),
    naturalnessScore,
    spectralVocoderScore,
    confidence,
    flags,
    hasAiTag,
    hasDigitalSilence,
    hasBandwidthCutoff,
    hasSyntheticPitch,
    hasProgrammaticEncoder,
  };
}
