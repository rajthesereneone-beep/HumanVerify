import React, { useEffect, useRef, useState } from 'react';
import {
  Upload,
  Image as ImageIcon,
  Film,
  Mic,
  FileAudio,
  AlertTriangle,
  Info,
  XOctagon,
  Square,
  FlaskConical,
  CheckCircle2,
  XCircle,
  Play,
  Pause,
  RefreshCw,
} from 'lucide-react';
import type {
  MediaInspectionResult,
  MediaKind,
  VerificationLogEntry,
} from '../types/verification';
import {
  inspectAudioFile,
  inspectPhotoFile,
  inspectVideoFile,
} from '../lib/pipelines/mediaInspectorPipeline';
import { generateRandomDigits } from '../lib/pipelines/livenessPipeline';
import {
  applyLinearHeadroomGain,
  computePcmPeakAndRms,
  encodeWavPcm16,
  startPcmCapture,
  type PcmCaptureSession,
} from '../lib/audioRecorder';
import { StatusBadge } from './StatusBadge';
import { ConfidenceMeter, ConfidenceRing } from './ConfidenceMeter';

interface MediaInspectorPanelProps {
  onRecordLog: (entry: VerificationLogEntry) => void;
}

const ALL_ACCEPT =
  'image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,audio/wav,audio/mpeg,audio/mp3,audio/webm,audio/ogg,audio/mp4,audio/x-m4a,audio/flac,.jpg,.jpeg,.png,.webp,.mp4,.webm,.mov,.wav,.mp3,.ogg,.m4a,.flac,.aac';

const FORMAT_PILLS = ['JPG', 'PNG', 'MP4', 'WEBM', 'WAV', 'MP3'] as const;

function inferMediaKindFromFile(file: File, fallback: MediaKind): MediaKind {
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();

  if (type.startsWith('image/') || /\.(jpe?g|png|webp)$/.test(name)) return 'photo';
  if (type.startsWith('video/') || /\.(mp4|mov)$/.test(name)) return 'video';
  if (
    type.startsWith('audio/') ||
    /\.(wav|mp3|ogg|m4a|flac|aac)$/.test(name)
  ) {
    return 'audio';
  }
  if (type.includes('webm') || /\.webm$/.test(name)) {
    return fallback === 'audio' ? 'audio' : 'video';
  }
  return fallback;
}

export const MediaInspectorPanel: React.FC<MediaInspectorPanelProps> = ({ onRecordLog }) => {
  const [mediaKind, setMediaKind] = useState<MediaKind>('audio');
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MediaInspectionResult | null>(null);

  // Voice recording & optional spoken-digit prompt
  const [enableSpokenPrompt, setEnableSpokenPrompt] = useState(false);
  const [spokenDigits, setSpokenDigits] = useState(() => generateRandomDigits(6));
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [micBars, setMicBars] = useState<number[]>(() => Array(16).fill(12));

  // Scrubbable audio/video player state
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [audioProgress, setAudioProgress] = useState(0);
  const [audioCurrentSec, setAudioCurrentSec] = useState(0);
  const [audioDurationSec, setAudioDurationSec] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const pcmCaptureRef = useRef<PcmCaptureSession | null>(null);
  const recSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const recAudioCtxRef = useRef<AudioContext | null>(null);
  const recRafRef = useRef<number | null>(null);

  const releaseRecordingResources = async () => {
    if (recRafRef.current) {
      cancelAnimationFrame(recRafRef.current);
      recRafRef.current = null;
    }
    if (pcmCaptureRef.current) {
      await pcmCaptureRef.current.abort();
      pcmCaptureRef.current = null;
    }
    if (recSourceRef.current) {
      try {
        recSourceRef.current.disconnect();
      } catch {
        // Ignore already-disconnected source
      }
      recSourceRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (recAudioCtxRef.current) {
      await recAudioCtxRef.current.close().catch(() => {});
      recAudioCtxRef.current = null;
    }
    setMicBars(Array(16).fill(12));
  };

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      void releaseRecordingResources();
    };
  }, []);

  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => setRecordingSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  const recordToLog = (res: MediaInspectionResult) => {
    onRecordLog({
      id: `log-${Date.now()}`,
      timestamp: res.analyzedAt,
      mode: res.mode,
      targetName: res.fileName,
      confidence: res.confidence,
      verdict: res.verdict,
      keyNotes: res.summaryNote,
      details: {
        processingMode: `On-device ${res.mediaKind.toUpperCase()} Pipeline (${res.durationMs}ms)`,
        signals: res.signals.map((s) => ({
          label: s.label,
          score: s.score,
          summary: s.detail,
        })),
        flags: res.flags,
        metadata: res.metadata,
      },
    });
  };

  const handleFile = async (file: File, forcedKind?: MediaKind) => {
    const kind = forcedKind ?? inferMediaKindFromFile(file, mediaKind);
    setMediaKind(kind);
    setError(null);
    setIsAnalyzing(true);
    setIsPlayingAudio(false);
    setAudioProgress(0);
    setAudioCurrentSec(0);
    setAudioDurationSec(0);

    try {
      let inspection: MediaInspectionResult;
      if (kind === 'photo') {
        if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
          throw new Error('Unsupported image format. Please upload a JPG, PNG, or WEBP file.');
        }
        inspection = await inspectPhotoFile(file);
      } else if (kind === 'video') {
        if (!file.type.startsWith('video/') && !/\.(mp4|webm|mov)$/i.test(file.name)) {
          throw new Error('Unsupported video format. Please upload an MP4, WEBM, or MOV clip.');
        }
        inspection = await inspectVideoFile(file);
      } else {
        if (
          !file.type.startsWith('audio/') &&
          !file.type.includes('webm') &&
          !/\.(wav|mp3|webm|ogg|m4a|flac|aac)$/i.test(file.name)
        ) {
          throw new Error(
            'Unsupported audio format. Please upload a WAV, MP3, WEBM, OGG, M4A, or FLAC clip.'
          );
        }
        inspection = await inspectAudioFile(
          file,
          enableSpokenPrompt ? spokenDigits : undefined
        );
      }

      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
      if (inspection.previewUrl) {
        previewUrlRef.current = inspection.previewUrl;
      }
      setResult(inspection);
      recordToLog(inspection);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to inspect the selected file.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

  const startVoiceRecording = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Live voice recording is unavailable in this browser. Upload a WAV or MP3 file instead.');
      return;
    }

    await releaseRecordingResources();

    try {
      // Prefer raw microphone capture without browser noiseSuppression/echoCancellation/AGC
      // and fall back to default constraints if the device rejects strict audio flags.
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
      } catch (constraintErr) {
        if (
          constraintErr instanceof DOMException &&
          (constraintErr.name === 'NotAllowedError' || constraintErr.name === 'PermissionDeniedError')
        ) {
          throw constraintErr;
        }
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) {
        stream.getTracks().forEach((t) => t.stop());
        throw new Error('No active microphone track was provided by the browser.');
      }

      micStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      recAudioCtxRef.current = audioCtx;

      const source = audioCtx.createMediaStreamSource(stream);
      recSourceRef.current = source;

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);

      pcmCaptureRef.current = await startPcmCapture(audioCtx, source);

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const timeData = new Uint8Array(analyser.fftSize);
      const updateBars = () => {
        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);

        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          const norm = (timeData[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rmsBoost = Math.min(1, Math.sqrt(sumSq / Math.max(1, timeData.length)) * 4.5);

        const step = Math.max(1, Math.floor(freqData.length / 16));
        const next: number[] = [];
        for (let i = 0; i < 16; i++) {
          const freqVal = (freqData[i * step] ?? 0) / 255;
          const level = Math.max(freqVal, rmsBoost * (0.65 + (i % 4) * 0.1));
          next.push(Math.max(12, Math.min(100, Math.round(level * 140))));
        }
        setMicBars(next);
        recRafRef.current = requestAnimationFrame(updateBars);
      };
      recRafRef.current = requestAnimationFrame(updateBars);

      setRecordingSec(0);
      setIsRecording(true);
    } catch (err) {
      await releaseRecordingResources();
      setError(
        err instanceof Error ? `Microphone error: ${err.message}` : 'Microphone access was denied.'
      );
    }
  };

  const stopVoiceRecording = async () => {
    if (!isRecording) return;
    setIsRecording(false);

    if (recRafRef.current) {
      cancelAnimationFrame(recRafRef.current);
      recRafRef.current = null;
    }

    const session = pcmCaptureRef.current;
    pcmCaptureRef.current = null;

    let captured: { samples: Float32Array; sampleRate: number } | null = null;
    if (session) {
      captured = await session.stop();
    }

    await releaseRecordingResources();

    if (!captured || captured.samples.length < Math.floor(captured.sampleRate * 0.35)) {
      setError('Recording was too short. Please speak for at least 1–2 seconds before stopping.');
      return;
    }

    const { peak } = computePcmPeakAndRms(captured.samples);
    if (peak < 1e-5) {
      setError(
        'No microphone audio was detected (input level was silent). Check your microphone mute switch or browser input device and try again.'
      );
      return;
    }

    const normalized = applyLinearHeadroomGain(captured.samples);
    const wavBlob = encodeWavPcm16(normalized, captured.sampleRate);
    const file = new File([wavBlob], `voice_sample_${Date.now()}.wav`, { type: 'audio/wav' });
    await handleFile(file, 'audio');
  };

  // Generates a local synthetic test asset for photo/video so reviewers can verify anomaly detection
  const runSampleAsset = async () => {
    setError(null);
    if (mediaKind === 'photo') {
      const canvas = document.createElement('canvas');
      canvas.width = 768;
      canvas.height = 768;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(0, 0, 768, 768);
        const grad = ctx.createRadialGradient(384, 340, 24, 384, 340, 180);
        grad.addColorStop(0, '#e0ac8b');
        grad.addColorStop(1, '#c58c6d');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(384, 345, 115, 150, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
      if (blob) {
        const file = new File([blob], 'synthetic_sample_portrait.png', { type: 'image/png' });
        await handleFile(file, 'photo');
      }
    } else if (mediaKind === 'video') {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext('2d');
      if (!ctx || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
        setError('Canvas video capture is unavailable in this browser. Upload an MP4 or WebM file.');
        return;
      }
      setIsAnalyzing(true);
      const stream = canvas.captureStream(20);
      const rec = new MediaRecorder(stream, { mimeType: 'video/webm' });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunks, { type: 'video/webm' });
        const file = new File([blob], 'synthetic_video_sample.webm', { type: 'video/webm' });
        void handleFile(file, 'video');
      };
      rec.start();
      let frame = 0;
      const interval = window.setInterval(() => {
        frame++;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, 512, 512);
        const cx = 256 + Math.sin(frame * 0.22) * 32;
        ctx.fillStyle = '#e0ac8b';
        ctx.beginPath();
        ctx.ellipse(cx, 256, 68, 88, 0, 0, Math.PI * 2);
        ctx.fill();
        if (frame >= 26) {
          window.clearInterval(interval);
          rec.stop();
        }
      }, 50);
    }
  };

  const toggleAudioPlay = async () => {
    const audio = audioElRef.current;
    if (!audio) return;
    if (audio.paused) {
      if (audio.ended || (Number.isFinite(audio.duration) && audio.duration > 0 && audio.currentTime >= audio.duration - 0.05)) {
        audio.currentTime = 0;
      }
      try {
        await audio.play();
      } catch (err) {
        setIsPlayingAudio(false);
        setError(
          err instanceof Error
            ? `Unable to play audio sample: ${err.message}`
            : 'Unable to play audio sample.'
        );
      }
    } else {
      audio.pause();
    }
  };

  const seekAudioByRatio = (ratio: number) => {
    const audio = audioElRef.current;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    audio.currentTime = clamped * audio.duration;
    setAudioProgress(clamped);
    setAudioCurrentSec(audio.currentTime);
  };

  const seekVideoTo = (sec: number) => {
    const video = videoElRef.current;
    if (!video) return;
    video.currentTime = sec;
  };

  return (
    <section aria-label="Media and Voice Forensics Inspector" className="space-y-6">
      {/* Workspace Header & Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">
            Media &amp; Voice Inspector
          </h1>
          <p className="text-[13px] text-body">
            Forensic provenance, sensor grain, facial kinematics, and neural vocoder analysis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-hairline bg-elevated p-1 shadow-whisper">
            {(
              [
                { id: 'photo', label: 'Photo', icon: ImageIcon },
                { id: 'video', label: 'Video', icon: Film },
                { id: 'audio', label: 'Audio / Voice', icon: FileAudio },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = mediaKind === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setMediaKind(tab.id);
                    setError(null);
                  }}
                  className={`transition-ui inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium cursor-pointer ${
                    active
                      ? 'bg-primary text-on-primary'
                      : 'text-body hover:text-ink'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {mediaKind !== 'audio' && (
            <button
              type="button"
              disabled={isAnalyzing || isRecording}
              onClick={runSampleAsset}
              className="transition-ui inline-flex h-9 items-center gap-1.5 rounded-lg border border-hairline bg-elevated px-3 text-[12.5px] font-medium text-ink hover:bg-hairline-soft disabled:opacity-50 cursor-pointer"
            >
              <FlaskConical className="h-3.5 w-3.5 text-body" />
              Test Synthetic {mediaKind === 'photo' ? 'Photo' : 'Video'}
            </button>
          )}
        </div>
      </div>

      {/* Architectural Dropzone + Instant Voice Capture */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => !isAnalyzing && fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !isAnalyzing) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`transition-ui lg:col-span-8 flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-7 text-center cursor-pointer ${
            isDragging
              ? 'border-cobalt bg-cobalt-soft/50'
              : 'border-hairline bg-elevated hover:border-faint hover:bg-hairline-soft/35'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={ALL_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
              e.target.value = '';
            }}
          />

          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-hairline bg-canvas text-ink">
            <Upload className="h-4.5 w-4.5" />
          </div>

          <p className="text-[14.5px] font-semibold text-ink">
            Drop a photo, video, or voice file to inspect — or browse local files
          </p>
          <p className="mt-1 text-[12.5px] text-body">
            File type is detected automatically and analyzed strictly on-device.
          </p>

          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-1.5">
            {FORMAT_PILLS.map((fmt) => (
              <span
                key={fmt}
                className="rounded-md border border-hairline bg-canvas px-2 py-0.5 font-mono text-[10.5px] font-medium text-mute"
              >
                {fmt}
              </span>
            ))}
          </div>
        </div>

        {/* Instant Record Voice Sample Card */}
        <div className="lg:col-span-4 flex flex-col justify-between rounded-2xl border border-hairline bg-elevated p-5 shadow-whisper">
          <div>
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-mute">
                Instant Voice Sample
              </span>
              <label className="inline-flex items-center gap-1.5 text-[11.5px] text-body cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableSpokenPrompt}
                  onChange={(e) => setEnableSpokenPrompt(e.target.checked)}
                  className="rounded border-hairline accent-ink"
                />
                Digit prompt
              </label>
            </div>

            {enableSpokenPrompt ? (
              <div className="mt-2.5 flex items-center justify-between rounded-lg border border-hairline bg-canvas px-3 py-2">
                <span className="font-mono text-[13px] font-semibold tracking-wider tabular-nums text-ink">
                  {spokenDigits.slice(0, 3)} {spokenDigits.slice(3)}
                </span>
                <button
                  type="button"
                  onClick={() => setSpokenDigits(generateRandomDigits(6))}
                  className="inline-flex items-center gap-1 rounded border border-hairline bg-elevated px-2 py-0.5 font-mono text-[10.5px] text-body hover:text-ink cursor-pointer"
                >
                  <RefreshCw className="h-2.5 w-2.5" />
                  New
                </button>
              </div>
            ) : (
              <p className="mt-2 text-[12.5px] leading-relaxed text-body">
                Capture raw microphone audio directly without browser noise gating to verify vocal naturalness.
              </p>
            )}
          </div>

          <div className="mt-4 space-y-2.5">
            {isRecording && (
              <div className="flex h-7 items-end gap-1 rounded-md border border-hairline bg-canvas px-2 py-1">
                {micBars.map((b, idx) => (
                  <div
                    key={idx}
                    className="flex-1 rounded-xs bg-crimson/80 transition-all duration-75"
                    style={{ height: `${b}%` }}
                  />
                ))}
              </div>
            )}

            {!isRecording ? (
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={startVoiceRecording}
                className="transition-ui inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-[13px] font-medium text-on-primary hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                <Mic className="h-3.5 w-3.5" />
                Record Voice Sample
              </button>
            ) : (
              <button
                type="button"
                onClick={stopVoiceRecording}
                className="transition-ui inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-crimson px-4 text-[13px] font-medium text-white hover:opacity-90 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop &amp; Inspect ({recordingSec}s)
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-crimson-border bg-crimson-soft px-4 py-3 text-[13px] text-crimson-deep">
          <XOctagon className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Split Results View: Left Media Preview / Scrubbable Player, Right Structured Forensic Breakdown */}
      {isAnalyzing ? (
        <div className="rounded-2xl border border-hairline bg-elevated py-16 text-center shadow-whisper">
          <div className="mx-auto mb-3 h-7 w-7 animate-spin rounded-full border-2 border-hairline border-t-ink" />
          <p className="text-[14.5px] font-semibold text-ink">
            Running on-device {mediaKind} forensics...
          </p>
          <p className="mt-1 font-mono text-[12px] text-mute">
            Inspecting container headers, spatial/temporal cues, and spectral harmonics
          </p>
        </div>
      ) : result ? (
        <div className="animate-panel-enter grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left Column: Media Preview / Scrubbable Player with Waveform */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-hairline bg-elevated p-4 shadow-whisper">
              <div className="mb-3 flex items-center justify-between border-b border-hairline pb-3">
                <div className="min-w-0">
                  <span className="block font-mono text-[10.5px] uppercase tracking-wider text-mute">
                    {result.mode} · {result.durationMs}ms
                  </span>
                  <h2 className="mt-0.5 truncate text-[14px] font-semibold text-ink">
                    {result.fileName}
                  </h2>
                </div>
                <span className="shrink-0 rounded-md border border-hairline bg-canvas px-2 py-0.5 font-mono text-[10.5px] uppercase text-body">
                  {result.mediaKind}
                </span>
              </div>

              {/* Photo Preview */}
              {result.mediaKind === 'photo' && result.previewUrl && (
                <div className="overflow-hidden rounded-xl border border-hairline bg-[#0f172a]">
                  <img
                    src={result.previewUrl}
                    alt={`Preview of ${result.fileName}`}
                    className="max-h-72 w-full object-contain"
                  />
                </div>
              )}

              {/* Video Preview + Scrubbable Keyframes */}
              {result.mediaKind === 'video' && (
                <div className="space-y-3">
                  {result.previewUrl && (
                    <video
                      ref={videoElRef}
                      src={result.previewUrl}
                      controls
                      className="max-h-64 w-full rounded-xl border border-hairline bg-[#0f172a]"
                    />
                  )}
                  {result.extractedFrames && result.extractedFrames.length > 0 && (
                    <div>
                      <span className="mb-2 block font-mono text-[10.5px] font-medium uppercase tracking-wider text-mute">
                        Sampled Keyframes (Click to Seek)
                      </span>
                      <div className="grid grid-cols-4 gap-1.5">
                        {result.extractedFrames.map((fr, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => seekVideoTo(fr.timestampSec)}
                            className="group overflow-hidden rounded-lg border border-hairline bg-canvas text-left transition-colors hover:border-cobalt cursor-pointer"
                          >
                            <img
                              src={fr.dataUrl}
                              alt={`Keyframe at ${fr.timestampSec}s`}
                              className="h-14 w-full object-cover"
                            />
                            <div className="flex items-center justify-between px-1.5 py-1 font-mono text-[9.5px] tabular-nums text-mute group-hover:text-ink">
                              <span>{fr.timestampSec}s</span>
                              <span>Δ{fr.motionScore}%</span>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Audio Scrubbable Waveform Player */}
              {result.mediaKind === 'audio' && (
                <div className="space-y-3">
                  {result.previewUrl && (
                    <audio
                      key={result.id}
                      ref={audioElRef}
                      src={result.previewUrl}
                      preload="auto"
                      onPlay={() => setIsPlayingAudio(true)}
                      onPause={() => setIsPlayingAudio(false)}
                      onLoadedMetadata={(e) => {
                        const dur = e.currentTarget.duration;
                        if (Number.isFinite(dur) && dur > 0) setAudioDurationSec(dur);
                      }}
                      onDurationChange={(e) => {
                        const dur = e.currentTarget.duration;
                        if (Number.isFinite(dur) && dur > 0) setAudioDurationSec(dur);
                      }}
                      onTimeUpdate={(e) => {
                        const dur = e.currentTarget.duration;
                        const safeDur = Number.isFinite(dur) && dur > 0 ? dur : audioDurationSec;
                        setAudioCurrentSec(e.currentTarget.currentTime);
                        setAudioProgress(safeDur > 0 ? Math.min(1, e.currentTarget.currentTime / safeDur) : 0);
                      }}
                      onEnded={() => {
                        setIsPlayingAudio(false);
                        setAudioProgress(0);
                        setAudioCurrentSec(0);
                      }}
                      onError={() => {
                        setIsPlayingAudio(false);
                        setError('Unable to play this audio sample in the browser.');
                      }}
                      className="hidden"
                    />
                  )}

                  <div className="rounded-xl border border-hairline bg-canvas p-3.5">
                    <div className="mb-3 flex items-center justify-between">
                      <button
                        type="button"
                        disabled={!result.previewUrl}
                        onClick={() => void toggleAudioPlay()}
                        className="transition-ui inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-[12px] font-medium text-on-primary hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        {isPlayingAudio ? (
                          <>
                            <Pause className="h-3.5 w-3.5" />
                            Pause
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5" />
                            Play Sample
                          </>
                        )}
                      </button>

                      <span className="font-mono text-[11.5px] tabular-nums text-body">
                        {audioCurrentSec.toFixed(1)}s /{' '}
                        {Number.isFinite(audioDurationSec) && audioDurationSec > 0
                          ? audioDurationSec.toFixed(1)
                          : result.metadata.find((m) => m.label === 'Duration')?.value.replace(/\s*s$/, '') ?? '—'}
                        s
                      </span>
                    </div>

                    {result.waveformPeaks && (
                      <div
                        className="flex h-16 cursor-pointer items-end gap-0.5 rounded-lg border border-hairline bg-elevated px-2.5 py-2"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const ratio = (e.clientX - rect.left) / Math.max(1, rect.width);
                          seekAudioByRatio(ratio);
                        }}
                        title="Click anywhere on waveform to scrub"
                      >
                        {result.waveformPeaks.map((p, idx) => {
                          const barRatio = (idx + 0.5) / result.waveformPeaks!.length;
                          const played = barRatio <= audioProgress;
                          return (
                            <div
                              key={idx}
                              className={`flex-1 rounded-xs transition-colors ${
                                played
                                  ? 'bg-emerald'
                                  : p > 26
                                  ? 'bg-ink/70'
                                  : 'bg-faint/60'
                              }`}
                              style={{ height: `${p}%` }}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {result.spokenPromptTarget && (
                    <div className="flex items-center justify-between rounded-lg border border-hairline bg-canvas px-3 py-2 text-[12px]">
                      <span className="text-body">
                        Prompt Check ({result.spokenPromptTarget})
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-ink">
                        {result.spokenMatchConfidence}% cadence match
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Metadata Summary Card */}
            <div className="rounded-2xl border border-hairline bg-elevated p-4 shadow-whisper">
              <span className="mb-2.5 block font-mono text-[10.5px] font-medium uppercase tracking-wider text-mute">
                Forensic Metadata Summary
              </span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {result.metadata.map((m) => (
                  <div
                    key={m.label}
                    className="rounded-lg border border-hairline bg-canvas px-2.5 py-2"
                  >
                    <span className="block font-mono text-[9.5px] uppercase text-mute">
                      {m.label}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[11.5px] font-medium tabular-nums text-ink">
                      {m.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Structured Forensic Breakdown */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-hairline bg-elevated p-5 shadow-whisper space-y-5">
              {/* Verdict Header + Confidence Ring */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4">
                <div className="flex items-center gap-4">
                  <ConfidenceRing score={result.confidence} verdict={result.verdict} size={72} />
                  <div>
                    <StatusBadge verdict={result.verdict} size="md" />
                    <h3 className="mt-1.5 text-[15px] font-semibold text-ink">
                      {result.plainVerdict.headline}
                    </h3>
                  </div>
                </div>
              </div>

              {/* Plain-English Forensic Summary */}
              <div
                className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-[13px] ${
                  result.verdict === 'PASS'
                    ? 'border-emerald-border bg-emerald-soft text-emerald-deep'
                    : result.verdict === 'NEEDS_REVIEW'
                    ? 'border-amber-border bg-amber-soft text-amber-deep'
                    : 'border-crimson-border bg-crimson-soft text-crimson-deep'
                }`}
              >
                {result.verdict === 'PASS' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : result.verdict === 'NEEDS_REVIEW' ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <div className="space-y-1">
                  <p className="leading-relaxed">{result.plainVerdict.detail}</p>
                  <p className="text-[12px] font-medium opacity-85">
                    Recommendation: {result.plainVerdict.guidance}
                  </p>
                </div>
              </div>

              {/* Signal Breakdown */}
              <div className="space-y-2.5">
                <span className="block font-mono text-[10.5px] font-medium uppercase tracking-wider text-mute">
                  Forensic Signal Breakdown
                </span>
                {result.signals.map((sig) => (
                  <div
                    key={sig.label}
                    className="rounded-xl border border-hairline bg-canvas p-3.5"
                  >
                    <ConfidenceMeter score={sig.score} label={sig.label} compact />
                    <p className="mt-1.5 text-[12.5px] leading-relaxed text-body">{sig.detail}</p>
                  </div>
                ))}
              </div>

              {/* Anomaly Flags */}
              <div>
                <span className="mb-2 block font-mono text-[10.5px] font-medium uppercase tracking-wider text-mute">
                  Detected Anomalies &amp; Flags ({result.flags.length})
                </span>
                {result.flags.length === 0 ? (
                  <div className="rounded-xl border border-hairline bg-canvas px-4 py-3 text-[13px] text-body">
                    No synthetic metadata signatures, vocoder ceilings, or spatial anomalies detected.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {result.flags.map((flag) => (
                      <div
                        key={flag.code}
                        className={`flex items-start gap-2.5 rounded-xl border p-3 text-[12.5px] ${
                          flag.severity === 'critical'
                            ? 'border-crimson-border bg-crimson-soft text-crimson-deep'
                            : flag.severity === 'warning'
                            ? 'border-amber-border bg-amber-soft text-amber-deep'
                            : 'border-hairline bg-canvas text-body'
                        }`}
                      >
                        {flag.severity === 'info' ? (
                          <Info className="mt-0.5 h-4 w-4 shrink-0" />
                        ) : (
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        )}
                        <div>
                          <div className="font-medium">
                            {flag.label}{' '}
                            <span className="font-mono text-[10px] opacity-75">
                              [{flag.code}]
                            </span>
                          </div>
                          <p className="mt-0.5 leading-relaxed opacity-90">{flag.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-hairline bg-elevated px-6 py-14 text-center shadow-whisper">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-hairline bg-canvas text-mute">
            {mediaKind === 'photo' && <ImageIcon className="h-5 w-5" />}
            {mediaKind === 'video' && <Film className="h-5 w-5" />}
            {mediaKind === 'audio' && <FileAudio className="h-5 w-5" />}
          </div>
          <p className="text-[15px] font-semibold text-ink">
            No media inspected yet
          </p>
          <p className="mx-auto mt-1 max-w-md text-[13px] text-body">
            {mediaKind === 'audio'
              ? 'Drop any voice clip above or record a live voice sample to view forensic signals and metadata.'
              : 'Drop any photo, video, or voice clip above, record a live voice sample, or run a synthetic test artifact to view forensic signals and metadata.'}
          </p>
        </div>
      )}
    </section>
  );
};
