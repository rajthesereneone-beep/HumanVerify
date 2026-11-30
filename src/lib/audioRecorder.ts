/**
 * Client-side PCM audio capture and 16-bit RIFF WAV encoding helpers.
 * Captures uncompressed microphone samples directly via Web Audio so playback
 * duration, seeking, and forensic spectral/pitch analysis stay exact.
 */

const WORKLET_PROCESSOR_NAME = 'humanverify-pcm-capture';

const WORKLET_SOURCE = `
class HumanVerifyPcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      const channel = input[0];
      const copy = new Float32Array(channel.length);
      copy.set(channel);
      this.port.postMessage(copy, [copy.buffer]);
    }
    return true;
  }
}
registerProcessor('${WORKLET_PROCESSOR_NAME}', HumanVerifyPcmCaptureProcessor);
`;

export interface PcmCaptureSession {
  sampleRate: number;
  stop: () => Promise<{ samples: Float32Array; sampleRate: number }>;
  abort: () => Promise<void>;
}

/**
 * Merges captured Float32Array PCM chunks into one contiguous buffer.
 */
export function mergePcmChunks(chunks: Float32Array[]): Float32Array {
  let totalLength = 0;
  for (let i = 0; i < chunks.length; i++) {
    totalLength += chunks[i].length;
  }
  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    merged.set(chunks[i], offset);
    offset += chunks[i].length;
  }
  return merged;
}

/**
 * Computes peak absolute amplitude and RMS for a PCM sample buffer.
 */
export function computePcmPeakAndRms(samples: Float32Array): { peak: number; rms: number } {
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const abs = Math.abs(s);
    if (abs > peak) peak = abs;
    sumSq += s * s;
  }
  return {
    peak,
    rms: samples.length > 0 ? Math.sqrt(sumSq / samples.length) : 0,
  };
}

/**
 * Applies constant linear gain to very quiet raw microphone recordings
 * (e.g. when browser AGC is disabled) without altering SNR, noise floor shape,
 * or harmonic dynamics.
 */
export function applyLinearHeadroomGain(samples: Float32Array): Float32Array {
  const { peak } = computePcmPeakAndRms(samples);
  if (peak < 1e-4 || peak >= 0.35) {
    return samples;
  }
  const gain = Math.min(8, 0.55 / peak);
  const scaled = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    scaled[i] = Math.max(-0.99, Math.min(0.99, samples[i] * gain));
  }
  return scaled;
}

/**
 * Encodes mono Float32 PCM samples (-1..1) into a standard 16-bit RIFF WAV Blob.
 */
export function encodeWavPcm16(samples: Float32Array, sampleRate: number): Blob {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // IEEE/PCM format = 1 (linear PCM)
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Opens an AudioWorklet (with ScriptProcessor fallback) PCM capture pipeline
 * attached to an active microphone MediaStreamAudioSourceNode.
 */
export async function startPcmCapture(
  audioCtx: AudioContext,
  source: MediaStreamAudioSourceNode
): Promise<PcmCaptureSession> {
  const chunks: Float32Array[] = [];
  const silentGain = audioCtx.createGain();
  silentGain.gain.value = 0;
  silentGain.connect(audioCtx.destination);

  let workletNode: AudioWorkletNode | null = null;
  let workletUrl: string | null = null;
  let scriptNode: ScriptProcessorNode | null = null;
  let cleanedUp = false;

  const canUseWorklet =
    typeof AudioWorkletNode !== 'undefined' &&
    Boolean(audioCtx.audioWorklet) &&
    typeof Blob !== 'undefined' &&
    typeof URL.createObjectURL === 'function';

  if (canUseWorklet) {
    try {
      const blob = new Blob([WORKLET_SOURCE], { type: 'application/javascript' });
      workletUrl = URL.createObjectURL(blob);
      await audioCtx.audioWorklet.addModule(workletUrl);
      workletNode = new AudioWorkletNode(audioCtx, WORKLET_PROCESSOR_NAME, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        channelCount: 1,
      });
      workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
        if (event.data && event.data.length > 0) {
          chunks.push(event.data);
        }
      };
      source.connect(workletNode);
      workletNode.connect(silentGain);
    } catch {
      if (workletUrl) {
        URL.revokeObjectURL(workletUrl);
        workletUrl = null;
      }
      workletNode = null;
    }
  }

  if (!workletNode) {
    // Fallback for browsers without Blob AudioWorklet support
    scriptNode = audioCtx.createScriptProcessor(4096, 1, 1);
    scriptNode.onaudioprocess = (ev: AudioProcessingEvent) => {
      const input = ev.inputBuffer.getChannelData(0);
      if (input.length > 0) {
        chunks.push(new Float32Array(input));
      }
    };
    source.connect(scriptNode);
    scriptNode.connect(silentGain);
  }

  const cleanup = async () => {
    if (cleanedUp) return;
    cleanedUp = true;
    try {
      if (workletNode) {
        workletNode.port.onmessage = null;
        workletNode.disconnect();
      }
      if (scriptNode) {
        scriptNode.onaudioprocess = null;
        scriptNode.disconnect();
      }
      silentGain.disconnect();
    } catch {
      // Ignore disconnect errors on already-closed context
    }
    if (workletUrl) {
      URL.revokeObjectURL(workletUrl);
      workletUrl = null;
    }
  };

  return {
    sampleRate: audioCtx.sampleRate,
    stop: async () => {
      await cleanup();
      return {
        samples: mergePcmChunks(chunks),
        sampleRate: audioCtx.sampleRate,
      };
    },
    abort: cleanup,
  };
}
