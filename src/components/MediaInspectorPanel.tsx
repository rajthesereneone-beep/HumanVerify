import React, { useEffect, useRef, useState } from 'react';
import {
  Upload,
  Image as ImageIcon,
  Film,
  FileAudio,
  FileSearch,
  AlertTriangle,
  Info,
  XOctagon,
  FlaskConical,
  CheckCircle2,
  XCircle,
  Play,
  Pause,
  Sparkles,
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
import { StatusBadge } from './StatusBadge';
import { ConfidenceMeter, ConfidenceRing } from './ConfidenceMeter';

interface MediaInspectorPanelProps {
  onRecordLog: (entry: VerificationLogEntry) => void;
}

const ALL_ACCEPT =
  'image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,audio/wav,audio/mpeg,audio/mp3,audio/webm,audio/ogg,audio/mp4,audio/x-m4a,audio/flac,.jpg,.jpeg,.png,.webp,.mp4,.webm,.mov,.wav,.mp3,.ogg,.m4a,.flac,.aac';

function inferMediaKindFromFile(file: File): MediaKind | null {
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();

  if (type.startsWith('image/') || /\.(jpe?g|png|webp)$/.test(name)) return 'photo';
  if (type.startsWith('audio/') || /\.(wav|mp3|ogg|m4a|flac|aac)$/.test(name)) return 'audio';
  if (type.startsWith('video/') || type.includes('webm') || /\.(mp4|webm|mov)$/.test(name)) {
    return 'video';
  }
  return null;
}

const KIND_BADGE_STYLES: Record<MediaKind, { pill: string; topBorder: string; label: string }> = {
  photo: {
    pill: 'border-violet-200 bg-gradient-to-r from-violet-50 to-fuchsia-50 text-violet-700',
    topBorder: 'border-t-4 border-t-violet-500',
    label: 'PHOTO',
  },
  video: {
    pill: 'border-sky-200 bg-gradient-to-r from-sky-50 to-cyan-50 text-sky-700',
    topBorder: 'border-t-4 border-t-sky-500',
    label: 'VIDEO',
  },
  audio: {
    pill: 'border-teal-200 bg-gradient-to-r from-teal-50 to-emerald-50 text-teal-700',
    topBorder: 'border-t-4 border-t-teal-500',
    label: 'AUDIO',
  },
};

export const MediaInspectorPanel: React.FC<MediaInspectorPanelProps> = ({ onRecordLog }) => {
  const [analyzingKind, setAnalyzingKind] = useState<MediaKind | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MediaInspectionResult | null>(null);

  // Scrubbable audio/video player state
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [audioProgress, setAudioProgress] = useState(0);
  const [audioCurrentSec, setAudioCurrentSec] = useState(0);
  const [audioDurationSec, setAudioDurationSec] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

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
    const kind = forcedKind ?? inferMediaKindFromFile(file);
    if (!kind) {
      setError(
        'Unsupported file format. Please provide a Photo (JPG, PNG, WEBP), Video (MP4, WEBM, MOV), or Audio file (WAV, MP3, OGG, M4A, FLAC, AAC).'
      );
      return;
    }

    setAnalyzingKind(kind);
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
            'Unsupported audio format. Please upload a WAV, MP3, WEBM, OGG, M4A, FLAC, or AAC file.'
          );
        }
        inspection = await inspectAudioFile(file);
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
      setAnalyzingKind(null);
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

  // Generates a local synthetic test asset for photo/video so reviewers can quickly preview inspection
  const runSampleAsset = async (kind: 'photo' | 'video') => {
    setError(null);
    if (kind === 'photo') {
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
    } else {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext('2d');
      if (!ctx || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
        setError('Canvas video capture is unavailable in this browser. Upload an MP4 or WebM file.');
        return;
      }
      setAnalyzingKind('video');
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
      if (
        audio.ended ||
        (Number.isFinite(audio.duration) &&
          audio.duration > 0 &&
          audio.currentTime >= audio.duration - 0.05)
      ) {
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
    <section aria-label="Unified Media Forensics Inspector" className="space-y-6">
      {/* Workspace Header & Quick Demo Samples */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 via-fuchsia-600 to-pink-500 text-white shadow-md shadow-fuchsia-500/20">
            <FileSearch className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-[21px] font-semibold tracking-[-0.02em] text-ink">
              Unified Media Inspector
            </h1>
            <p className="text-[13px] text-body">
              Upload any photo, video, or audio file — provenance, visual kinematics, and acoustic forensics in one place.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isAnalyzing}
            onClick={() => void runSampleAsset('photo')}
            className="transition-ui inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-violet-200 bg-gradient-to-r from-violet-50 to-fuchsia-50 px-3 text-[12.5px] font-medium text-violet-800 shadow-whisper hover:border-violet-300 hover:from-violet-100 hover:to-fuchsia-100 disabled:opacity-50 cursor-pointer"
          >
            <FlaskConical className="h-3.5 w-3.5 text-violet-600" />
            Sample Photo
          </button>
          <button
            type="button"
            disabled={isAnalyzing}
            onClick={() => void runSampleAsset('video')}
            className="transition-ui inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-sky-200 bg-gradient-to-r from-sky-50 to-cyan-50 px-3 text-[12.5px] font-medium text-sky-800 shadow-whisper hover:border-sky-300 hover:from-sky-100 hover:to-cyan-100 disabled:opacity-50 cursor-pointer"
          >
            <FlaskConical className="h-3.5 w-3.5 text-sky-600" />
            Sample Video
          </button>
        </div>
      </div>

      {/* Single Unified Dropzone for Photo, Video, and Audio Files */}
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
        className={`transition-ui relative overflow-hidden rounded-2xl border-2 border-dashed px-6 py-8 text-center cursor-pointer shadow-whisper ${
          isDragging
            ? 'scale-[1.005] border-fuchsia-500 bg-gradient-to-br from-indigo-100/80 via-violet-50 to-fuchsia-100/80 shadow-floating'
            : 'border-indigo-300/80 bg-gradient-to-br from-indigo-50/85 via-white to-fuchsia-50/75 hover:border-violet-400 hover:shadow-floating'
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

        <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-500 text-white shadow-md shadow-violet-500/25">
          <Upload className="h-5 w-5" />
        </div>

        <p className="text-[15.5px] font-semibold text-ink">
          Drop any Photo, Video, or Audio file here — or click to browse
        </p>
        <p className="mx-auto mt-1 max-w-xl text-[13px] text-body">
          File type is detected automatically and inspected strictly on-device with zero server uploads.
        </p>

        {/* Unified Format Badges for Photo, Video & Audio */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-xl border border-violet-200 bg-violet-50/90 px-3 py-1.5 shadow-xs">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-violet-600 text-white">
              <ImageIcon className="h-3.5 w-3.5" />
            </span>
            <div className="text-left">
              <span className="block text-[11px] font-semibold text-violet-900">Photo</span>
              <span className="block font-mono text-[10px] text-violet-700">JPG · PNG · WEBP</span>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50/90 px-3 py-1.5 shadow-xs">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-sky-600 text-white">
              <Film className="h-3.5 w-3.5" />
            </span>
            <div className="text-left">
              <span className="block text-[11px] font-semibold text-sky-900">Video</span>
              <span className="block font-mono text-[10px] text-sky-700">MP4 · WEBM · MOV</span>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50/90 px-3 py-1.5 shadow-xs">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-teal-600 text-white">
              <FileAudio className="h-3.5 w-3.5" />
            </span>
            <div className="text-left">
              <span className="block text-[11px] font-semibold text-teal-900">Audio File</span>
              <span className="block font-mono text-[10px] text-teal-700">
                WAV · MP3 · OGG · M4A · FLAC
              </span>
            </div>
          </div>
        </div>

        <div className="mt-5">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 px-4 py-2 text-[13px] font-medium text-white shadow-sm shadow-violet-500/25">
            <Sparkles className="h-3.5 w-3.5" />
            Choose Photo, Video, or Audio File
          </span>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-[13px] text-rose-800 shadow-whisper">
          <XOctagon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Split Results View: Left Media Preview / Scrubbable Player, Right Structured Forensic Breakdown */}
      {isAnalyzing ? (
        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-white via-indigo-50/40 to-fuchsia-50/40 py-16 text-center shadow-whisper">
          <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-3 border-indigo-200 border-t-violet-600" />
          <p className="text-[15px] font-semibold text-ink">
            Running on-device {analyzingKind ?? 'media'} forensics...
          </p>
          <p className="mt-1 font-mono text-[12px] text-indigo-700/80">
            Inspecting container headers, spatial/temporal cues, and spectral harmonics
          </p>
        </div>
      ) : result ? (
        <div className="animate-panel-enter grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left Column: Media Preview / Scrubbable Player with Waveform */}
          <div className="lg:col-span-5 space-y-4">
            <div
              className={`rounded-2xl border border-indigo-100 bg-white/95 p-4 shadow-whisper ${KIND_BADGE_STYLES[result.mediaKind].topBorder}`}
            >
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-indigo-100/80 pb-3">
                <div className="min-w-0">
                  <span className="block font-mono text-[10.5px] uppercase tracking-wider text-mute">
                    {result.mode === 'Voice Check' ? 'Audio Upload' : result.mode} · {result.durationMs}ms
                  </span>
                  <h2 className="mt-0.5 truncate text-[14px] font-semibold text-ink">
                    {result.fileName}
                  </h2>
                </div>
                <span
                  className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[10.5px] font-semibold uppercase ${KIND_BADGE_STYLES[result.mediaKind].pill}`}
                >
                  {KIND_BADGE_STYLES[result.mediaKind].label}
                </span>
              </div>

              {/* Photo Preview */}
              {result.mediaKind === 'photo' && result.previewUrl && (
                <div className="overflow-hidden rounded-xl border border-violet-200/70 bg-slate-900">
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
                      className="max-h-64 w-full rounded-xl border border-sky-200/70 bg-slate-900"
                    />
                  )}
                  {result.extractedFrames && result.extractedFrames.length > 0 && (
                    <div>
                      <span className="mb-2 block font-mono text-[10.5px] font-medium uppercase tracking-wider text-sky-800">
                        Sampled Keyframes (Click to Seek)
                      </span>
                      <div className="grid grid-cols-4 gap-1.5">
                        {result.extractedFrames.map((fr, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => seekVideoTo(fr.timestampSec)}
                            className="group overflow-hidden rounded-lg border border-sky-100 bg-sky-50/40 text-left transition-all hover:border-sky-500 hover:shadow-xs cursor-pointer"
                          >
                            <img
                              src={fr.dataUrl}
                              alt={`Keyframe at ${fr.timestampSec}s`}
                              className="h-14 w-full object-cover"
                            />
                            <div className="flex items-center justify-between px-1.5 py-1 font-mono text-[9.5px] tabular-nums text-mute group-hover:text-sky-800">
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
                        setAudioProgress(
                          safeDur > 0 ? Math.min(1, e.currentTarget.currentTime / safeDur) : 0
                        );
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

                  <div className="rounded-xl border border-teal-200/70 bg-gradient-to-br from-teal-50/70 via-white to-sky-50/70 p-3.5">
                    <div className="mb-3 flex items-center justify-between">
                      <button
                        type="button"
                        disabled={!result.previewUrl}
                        onClick={() => void toggleAudioPlay()}
                        className="transition-ui inline-flex h-8 items-center gap-1.5 rounded-lg bg-gradient-to-r from-teal-600 to-emerald-600 px-3.5 text-[12px] font-medium text-white shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        {isPlayingAudio ? (
                          <>
                            <Pause className="h-3.5 w-3.5" />
                            Pause
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5" />
                            Play Audio
                          </>
                        )}
                      </button>

                      <span className="font-mono text-[11.5px] font-medium tabular-nums text-teal-900">
                        {audioCurrentSec.toFixed(1)}s /{' '}
                        {Number.isFinite(audioDurationSec) && audioDurationSec > 0
                          ? audioDurationSec.toFixed(1)
                          : result.metadata
                              .find((m) => m.label === 'Duration')
                              ?.value.replace(/\s*s$/, '') ?? '—'}
                        s
                      </span>
                    </div>

                    {result.waveformPeaks && (
                      <div
                        className="flex h-16 cursor-pointer items-end gap-0.5 rounded-lg border border-teal-100 bg-white px-2.5 py-2"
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
                                  ? 'bg-gradient-to-t from-emerald-500 to-teal-400'
                                  : p > 26
                                  ? 'bg-gradient-to-t from-indigo-500/80 to-violet-400/80'
                                  : 'bg-indigo-200/70'
                              }`}
                              style={{ height: `${p}%` }}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Metadata Summary Card */}
            <div className="rounded-2xl border border-indigo-100 bg-white/95 p-4 shadow-whisper">
              <span className="mb-2.5 block font-mono text-[10.5px] font-semibold uppercase tracking-wider text-indigo-700">
                Forensic Metadata Summary
              </span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {result.metadata.map((m) => (
                  <div
                    key={m.label}
                    className="rounded-lg border border-indigo-100/80 bg-gradient-to-b from-indigo-50/40 to-white px-2.5 py-2"
                  >
                    <span className="block font-mono text-[9.5px] uppercase text-mute">
                      {m.label}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[11.5px] font-semibold tabular-nums text-ink">
                      {m.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Structured Forensic Breakdown */}
          <div className="lg:col-span-7 space-y-4">
            <div
              className={`rounded-2xl border border-indigo-100 bg-white/95 p-5 shadow-whisper space-y-5 border-t-4 ${
                result.verdict === 'PASS'
                  ? 'border-t-emerald-500'
                  : result.verdict === 'NEEDS_REVIEW'
                  ? 'border-t-amber-500'
                  : 'border-t-rose-500'
              }`}
            >
              {/* Verdict Header + Confidence Ring */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-indigo-100/80 pb-4">
                <div className="flex items-center gap-4">
                  <ConfidenceRing score={result.confidence} verdict={result.verdict} size={74} />
                  <div>
                    <StatusBadge verdict={result.verdict} size="md" />
                    <h3 className="mt-1.5 text-[15.5px] font-semibold text-ink">
                      {result.plainVerdict.headline}
                    </h3>
                  </div>
                </div>
              </div>

              {/* Plain-English Forensic Summary */}
              <div
                className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-[13px] ${
                  result.verdict === 'PASS'
                    ? 'border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50/80 text-emerald-900'
                    : result.verdict === 'NEEDS_REVIEW'
                    ? 'border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50/80 text-amber-900'
                    : 'border-rose-200 bg-gradient-to-r from-rose-50 to-red-50/80 text-rose-900'
                }`}
              >
                {result.verdict === 'PASS' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : result.verdict === 'NEEDS_REVIEW' ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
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
                <span className="block font-mono text-[10.5px] font-semibold uppercase tracking-wider text-indigo-700">
                  Forensic Signal Breakdown
                </span>
                {result.signals.map((sig) => (
                  <div
                    key={sig.label}
                    className="rounded-xl border border-indigo-100/80 bg-gradient-to-r from-slate-50/70 to-indigo-50/30 p-3.5"
                  >
                    <ConfidenceMeter score={sig.score} label={sig.label} compact />
                    <p className="mt-1.5 text-[12.5px] leading-relaxed text-body">{sig.detail}</p>
                  </div>
                ))}
              </div>

              {/* Anomaly Flags */}
              <div>
                <span className="mb-2 block font-mono text-[10.5px] font-semibold uppercase tracking-wider text-indigo-700">
                  Detected Anomalies &amp; Flags ({result.flags.length})
                </span>
                {result.flags.length === 0 ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-[13px] text-emerald-900">
                    No synthetic metadata signatures, vocoder ceilings, or spatial anomalies detected.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {result.flags.map((flag) => (
                      <div
                        key={flag.code}
                        className={`flex items-start gap-2.5 rounded-xl border p-3 text-[12.5px] ${
                          flag.severity === 'critical'
                            ? 'border-rose-200 bg-rose-50 text-rose-900'
                            : flag.severity === 'warning'
                            ? 'border-amber-200 bg-amber-50 text-amber-900'
                            : 'border-sky-200 bg-sky-50 text-sky-900'
                        }`}
                      >
                        {flag.severity === 'info' ? (
                          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                        ) : (
                          <AlertTriangle
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              flag.severity === 'critical' ? 'text-rose-600' : 'text-amber-600'
                            }`}
                          />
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
        <div className="rounded-2xl border border-indigo-100 bg-white/90 px-6 py-12 text-center shadow-whisper">
          <div className="mx-auto mb-4 flex items-center justify-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-100 text-violet-700 ring-1 ring-violet-200">
              <ImageIcon className="h-5 w-5" />
            </span>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-700 ring-1 ring-sky-200">
              <Film className="h-5 w-5" />
            </span>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-100 text-teal-700 ring-1 ring-teal-200">
              <FileAudio className="h-5 w-5" />
            </span>
          </div>
          <p className="text-[15.5px] font-semibold text-ink">No media inspected yet</p>
          <p className="mx-auto mt-1 max-w-md text-[13px] text-body">
            Drop or browse any photo, video, or audio file above to inspect forensic metadata, visual kinematics, and acoustic signals.
          </p>
        </div>
      )}
    </section>
  );
};
