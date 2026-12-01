import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Mic,
  ShieldCheck,
  RefreshCw,
  Play,
  Square,
  Eye,
  MoveHorizontal,
  Volume2,
  AlertCircle,
  Lock,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  ChallengeKind,
  LivenessChallenge,
  LivenessResult,
  VerificationLogEntry,
} from '../types/verification';
import {
  createLivenessVisionTracker,
  createVoiceActivityDetector,
  evaluateLivenessSession,
  evaluateSpokenDigits,
  extractHeadPoseFromLandmarks,
  extractHeadPoseFromMatrix,
  generateChallenge,
  selectBestDigitTranscript,
  type ExternalFaceTelemetry,
  type FaceBoxNorm,
} from '../lib/pipelines/livenessPipeline';
import {
  detectFaceLandmarksForVideo,
  getFaceLandmarker,
} from '../lib/pipelines/faceLandmarkerClient';
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import { StatusBadge } from './StatusBadge';
import { ConfidenceMeter, ConfidenceRing } from './ConfidenceMeter';

interface LiveLivenessPanelProps {
  onRecordLog: (entry: VerificationLogEntry) => void;
}

type PermissionState = 'idle' | 'requesting' | 'granted' | 'denied' | 'simulated';
type SessionPhase = 'ready' | 'capturing' | 'analyzing' | 'completed';

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const LiveLivenessPanel: React.FC<LiveLivenessPanelProps> = ({ onRecordLog }) => {
  const [permission, setPermission] = useState<PermissionState>('idle');
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [micActive, setMicActive] = useState(false);

  const [challenge, setChallenge] = useState<LivenessChallenge>(() =>
    generateChallenge('read-digits')
  );
  const [phase, setPhase] = useState<SessionPhase>('ready');
  const [timeLeft, setTimeLeft] = useState<number>(challenge.durationSec);
  const [simOutcome, setSimOutcome] = useState<'pass' | 'review' | 'spoof'>('pass');

  const [facePresence, setFacePresence] = useState(0);
  const [motionCue, setMotionCue] = useState(0);
  const [blinkCount, setBlinkCount] = useState(0);
  const [headYawDeg, setHeadYawDeg] = useState(0);
  const [peakYawDeg, setPeakYawDeg] = useState(0);
  const [returnedToCenter, setReturnedToCenter] = useState(false);
  const [audioBars, setAudioBars] = useState<number[]>(() => Array(24).fill(8));
  const [audioPeak, setAudioPeak] = useState(0);
  const [transcript, setTranscript] = useState<string>('');
  const [speechSupported, setSpeechSupported] = useState(false);

  const [result, setResult] = useState<LivenessResult | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);
  const rafRef = useRef<number | null>(null);

  const phaseRef = useRef<SessionPhase>(phase);
  const challengeKindRef = useRef<ChallengeKind>(challenge.kind);
  const simOutcomeRef = useRef<'pass' | 'review' | 'spoof'>(simOutcome);
  phaseRef.current = phase;
  challengeKindRef.current = challenge.kind;
  simOutcomeRef.current = simOutcome;

  const visionTrackerRef = useRef(createLivenessVisionTracker());
  const voiceDetectorRef = useRef(createVoiceActivityDetector());
  const speechRestartTimerRef = useRef<number | null>(null);
  const finishTimerRef = useRef<number | null>(null);
  const speechFlushCallbackRef = useRef<(() => void) | null>(null);
  const facePresenceRef = useRef(0);
  const motionCueRef = useRef(0);
  const headYawRef = useRef(0);
  const peakYawRef = useRef(0);
  const faceBoxRef = useRef<FaceBoxNorm>({ x: 0.29, y: 0.18, w: 0.42, h: 0.64 });

  const sessionStatsRef = useRef({
    faceSamples: [] as number[],
    motionSamples: [] as number[],
    peakMotion: 0,
    blinkCount: 0,
    headYawPeakDeg: 0,
    yawTurnFrames: 0,
    returnedToCenter: false,
    audioRmsPeak: 0,
    vadFrames: 0,
    speechBurstCount: 0,
    transcript: '',
    speechRecognitionAvailable: false,
  });

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    setSpeechSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
  }, []);

  const stopHardware = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (speechRestartTimerRef.current) {
      window.clearTimeout(speechRestartTimerRef.current);
      speechRestartTimerRef.current = null;
    }
    if (finishTimerRef.current) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    speechFlushCallbackRef.current = null;
    const activeSpeech = speechRef.current;
    speechRef.current = null;
    if (activeSpeech) {
      try {
        activeSpeech.stop();
      } catch {
        // ignore
      }
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    visionTrackerRef.current.resetAll();
    voiceDetectorRef.current.resetAll();
    setMicActive(false);
  }, []);

  useEffect(() => {
    if (permission !== 'granted') return;
    let cancelled = false;
    getFaceLandmarker().then((lm) => {
      if (!cancelled && lm) {
        landmarkerRef.current = lm;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [permission]);

  useEffect(() => {
    return () => {
      stopHardware();
    };
  }, [stopHardware]);

  // Clean biometric alignment oval & corner reticle ticks
  const drawOverlay = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      width: number,
      height: number,
      presence: number,
      _motion: number,
      _blinks: number,
      yawDeg: number,
      faceBox: FaceBoxNorm,
      isSimulated: boolean,
      tick: number
    ) => {
      ctx.clearRect(0, 0, width, height);

      const curPhase = phaseRef.current;
      const curKind = challengeKindRef.current;
      const curSimOutcome = simOutcomeRef.current;

      if (isSimulated) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, width, height);

        ctx.strokeStyle = 'rgba(255,255,255,0.05)';
        ctx.lineWidth = 1;
        for (let gx = 0; gx < width; gx += 40) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, height);
          ctx.stroke();
        }
        for (let gy = 0; gy < height; gy += 40) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(width, gy);
          ctx.stroke();
        }

        const swayAmp =
          curSimOutcome === 'spoof' ? 2 : curSimOutcome === 'review' ? 10 : 28;
        const swayX =
          curPhase === 'capturing' && curKind === 'head-turn'
            ? Math.sin(tick * 0.065) * swayAmp
            : curSimOutcome === 'spoof'
            ? 0
            : Math.sin(tick * 0.03) * 3;
        const cx = width / 2 + swayX;
        const cy = height / 2 - 8;

        ctx.strokeStyle = 'rgba(248, 250, 252, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 62, 82, 0, 0, Math.PI * 2);
        ctx.stroke();

        const simBlinkWindow =
          curPhase === 'capturing' &&
          curKind === 'blink-twice' &&
          curSimOutcome !== 'spoof' &&
          ((tick >= 52 && tick <= 62) ||
            (curSimOutcome === 'pass' && tick >= 122 && tick <= 132));
        ctx.strokeStyle = 'rgba(167, 243, 208, 0.85)';
        ctx.lineWidth = 1.5;
        [-22, 22].forEach((dx) => {
          ctx.beginPath();
          if (simBlinkWindow) {
            ctx.moveTo(cx + dx - 10, cy - 12);
            ctx.lineTo(cx + dx + 10, cy - 12);
          } else {
            ctx.ellipse(cx + dx, cy - 12, 10, 5, 0, 0, Math.PI * 2);
          }
          ctx.stroke();
        });

        const mouthOpen =
          curPhase === 'capturing' && curKind === 'read-digits' && curSimOutcome !== 'spoof'
            ? Math.abs(Math.sin(tick * 0.25)) * 7 + 2
            : 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy + 32, 16, mouthOpen, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Thin biometric alignment oval centered in the viewfinder
      const ovalCx = width * 0.5;
      const ovalCy = height * 0.46;
      const ovalRx = width * 0.19;
      const ovalRy = height * 0.31;

      const isLocked = presence >= 65;
      ctx.save();
      ctx.strokeStyle = isLocked
        ? 'rgba(5, 150, 105, 0.55)'
        : 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash(isLocked ? [] : [5, 5]);
      ctx.beginPath();
      ctx.ellipse(ovalCx, ovalCy, ovalRx, ovalRy, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Subtle corner reticle ticks around the tracked face box
      const boxW = isSimulated ? Math.round(width * 0.42) : Math.round(width * faceBox.w);
      const boxH = isSimulated ? Math.round(height * 0.64) : Math.round(height * faceBox.h);
      const jitterX =
        isSimulated && curPhase === 'capturing' && curKind === 'head-turn'
          ? Math.sin(tick * 0.065) *
            (curSimOutcome === 'spoof' ? 1 : curSimOutcome === 'review' ? 7 : 18)
          : 0;
      const bx = isSimulated
        ? Math.round((width - boxW) / 2 + jitterX)
        : Math.round(width * faceBox.x);
      const by = isSimulated
        ? Math.round((height - boxH) / 2 - 8)
        : Math.round(height * faceBox.y);

      ctx.strokeStyle = isLocked ? '#10b981' : '#f59e0b';
      ctx.lineWidth = 2;
      const corner = 16;

      // Top-left
      ctx.beginPath();
      ctx.moveTo(bx, by + corner);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx + corner, by);
      ctx.stroke();
      // Top-right
      ctx.beginPath();
      ctx.moveTo(bx + boxW - corner, by);
      ctx.lineTo(bx + boxW, by);
      ctx.lineTo(bx + boxW, by + corner);
      ctx.stroke();
      // Bottom-left
      ctx.beginPath();
      ctx.moveTo(bx, by + boxH - corner);
      ctx.lineTo(bx, by + boxH);
      ctx.lineTo(bx + corner, by + boxH);
      ctx.stroke();
      // Bottom-right
      ctx.beginPath();
      ctx.moveTo(bx + boxW - corner, by + boxH);
      ctx.lineTo(bx + boxW, by + boxH);
      ctx.lineTo(bx + boxW, by + boxH - corner);
      ctx.stroke();

      // Compact yaw indicator bar only during head-turn challenge
      if (curKind === 'head-turn') {
        const gaugeW = Math.min(120, Math.max(72, boxW - 36));
        const gaugeX = bx + (boxW - gaugeW) / 2;
        const gaugeY = Math.min(height - 76, by + boxH + 12);

        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.beginPath();
        ctx.roundRect(gaugeX - 6, gaugeY - 6, gaugeW + 12, 12, 6);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(gaugeX, gaugeY);
        ctx.lineTo(gaugeX + gaugeW, gaugeY);
        ctx.stroke();

        const midX = gaugeX + gaugeW * 0.5;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.beginPath();
        ctx.moveTo(midX, gaugeY - 3);
        ctx.lineTo(midX, gaugeY + 3);
        ctx.stroke();

        const normYaw = Math.max(-1, Math.min(1, yawDeg / 35));
        const dotX = midX + normYaw * (gaugeW * 0.48);
        ctx.fillStyle = Math.abs(yawDeg) >= 11 ? '#10b981' : '#ffffff';
        ctx.beginPath();
        ctx.arc(dotX, gaugeY, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    []
  );

  useEffect(() => {
    if (permission !== 'granted' && permission !== 'simulated') return;

    let tick = 0;
    const freqData = analyserRef.current
      ? new Uint8Array(analyserRef.current.frequencyBinCount)
      : null;
    const timeData = analyserRef.current
      ? new Float32Array(analyserRef.current.fftSize)
      : null;

    const loop = () => {
      tick++;
      const overlay = overlayCanvasRef.current;
      const overlayCtx = overlay?.getContext('2d');
      const curPhase = phaseRef.current;
      const curKind = challengeKindRef.current;
      const curSimOutcome = simOutcomeRef.current;

      if (permission === 'granted' && videoRef.current && videoRef.current.readyState >= 2) {
        if (!sampleCanvasRef.current) {
          sampleCanvasRef.current = document.createElement('canvas');
          sampleCanvasRef.current.width = 256;
          sampleCanvasRef.current.height = 192;
        }
        const sCanvas = sampleCanvasRef.current;
        const sCtx = sCanvas.getContext('2d', { willReadFrequently: true });
        const video = videoRef.current;
        if (sCtx && tick % 2 === 0 && video.videoWidth > 0 && video.videoHeight > 0) {
          const vw = video.videoWidth;
          const vh = video.videoHeight;
          const targetAspect = sCanvas.width / sCanvas.height;
          const videoAspect = vw / vh;
          let sx = 0;
          let sy = 0;
          let sw = vw;
          let sh = vh;
          if (videoAspect > targetAspect) {
            sw = vh * targetAspect;
            sx = (vw - sw) / 2;
          } else if (videoAspect < targetAspect) {
            sh = vw / targetAspect;
            sy = (vh - sh) / 2;
          }

          sCtx.save();
          sCtx.translate(sCanvas.width, 0);
          sCtx.scale(-1, 1);
          sCtx.drawImage(video, sx, sy, sw, sh, 0, 0, sCanvas.width, sCanvas.height);
          sCtx.restore();

          let externalFace: ExternalFaceTelemetry | undefined;
          const landmarker = landmarkerRef.current;
          if (landmarker) {
            const mpResult = detectFaceLandmarksForVideo(landmarker, sCanvas, performance.now());
            if (mpResult) {
              const landmarks = mpResult.faceLandmarks?.[0];
              const matrixData = mpResult.facialTransformationMatrixes?.[0]?.data;
              const matrixPose = extractHeadPoseFromMatrix(matrixData);
              const lmPose = extractHeadPoseFromLandmarks(landmarks);

              if (matrixPose || lmPose) {
                externalFace = {
                  detected: true,
                  yawDeg: matrixPose ? matrixPose.yawDeg : lmPose?.yawDeg,
                  pitchDeg: matrixPose?.pitchDeg,
                  rollDeg: matrixPose?.rollDeg,
                  faceBox: lmPose?.faceBox,
                  poseSource: matrixPose ? 'mediapipe-matrix' : 'mediapipe-landmarks',
                };
              } else {
                externalFace = { detected: false };
              }
            }
          }

          const imgData = sCtx.getImageData(0, 0, sCanvas.width, sCanvas.height);
          const now = Date.now();
          const telemetry = visionTrackerRef.current.processFrame(
            imgData,
            now,
            curPhase === 'capturing',
            externalFace
          );

          facePresenceRef.current = telemetry.centerFacePresence;
          motionCueRef.current = telemetry.motionScore;
          headYawRef.current = telemetry.headYawDeg;
          peakYawRef.current = telemetry.peakHeadYawDeg;
          faceBoxRef.current = telemetry.faceBox;

          setFacePresence(telemetry.centerFacePresence);
          setMotionCue(telemetry.motionScore);
          setHeadYawDeg(telemetry.headYawDeg);
          setPeakYawDeg(telemetry.peakHeadYawDeg);
          setReturnedToCenter(telemetry.returnedToCenter);

          if (curPhase === 'capturing') {
            sessionStatsRef.current.faceSamples.push(telemetry.centerFacePresence);
            sessionStatsRef.current.motionSamples.push(telemetry.motionScore);
            if (telemetry.motionScore > sessionStatsRef.current.peakMotion) {
              sessionStatsRef.current.peakMotion = telemetry.motionScore;
            }
            if (telemetry.blinkCount !== sessionStatsRef.current.blinkCount) {
              sessionStatsRef.current.blinkCount = telemetry.blinkCount;
              setBlinkCount(telemetry.blinkCount);
            }
            sessionStatsRef.current.headYawPeakDeg = telemetry.peakHeadYawDeg;
            sessionStatsRef.current.yawTurnFrames = visionTrackerRef.current.getYawTurnFrames();
            sessionStatsRef.current.returnedToCenter = telemetry.returnedToCenter;
          }
        }
      } else if (permission === 'simulated' && tick % 3 === 0) {
        const presence = curSimOutcome === 'spoof' ? 42 + (tick % 6) : 93 + (tick % 5);
        const motion =
          curPhase === 'capturing'
            ? curSimOutcome === 'spoof'
              ? 3 + (tick % 3)
              : 24 + Math.round(Math.abs(Math.sin(tick * 0.14)) * 34)
            : 11 + (tick % 5);

        const simYaw =
          curPhase === 'capturing' && curKind === 'head-turn'
            ? curSimOutcome === 'spoof'
              ? Math.sin(tick * 0.08) * 1.4
              : curSimOutcome === 'review'
              ? Math.sin(tick * 0.065) * 7.2
              : Math.sin(tick * 0.065) * 22
            : 0;

        facePresenceRef.current = presence;
        motionCueRef.current = motion;
        headYawRef.current = Number(simYaw.toFixed(1));
        if (curPhase === 'capturing' && Math.abs(simYaw) > peakYawRef.current) {
          peakYawRef.current = Number(Math.abs(simYaw).toFixed(1));
        }
        if (curPhase === 'capturing' && peakYawRef.current >= 11 && Math.abs(simYaw) <= 8) {
          setReturnedToCenter(true);
        }

        if (curPhase === 'capturing' && curSimOutcome !== 'spoof') {
          if (
            (tick >= 60 && tick <= 63 && sessionStatsRef.current.blinkCount < 1) ||
            (curSimOutcome === 'pass' &&
              tick >= 129 &&
              tick <= 132 &&
              sessionStatsRef.current.blinkCount < 2)
          ) {
            sessionStatsRef.current.blinkCount += 1;
            setBlinkCount(sessionStatsRef.current.blinkCount);
          }
        }

        setFacePresence(presence);
        setMotionCue(motion);
        setHeadYawDeg(headYawRef.current);
        setPeakYawDeg(peakYawRef.current);
      }

      if (analyserRef.current && freqData && timeData && tick % 2 === 0) {
        if (audioCtxRef.current?.state === 'suspended' && curPhase === 'capturing') {
          audioCtxRef.current.resume().catch(() => {});
        }
        analyserRef.current.getFloatTimeDomainData(timeData);
        analyserRef.current.getByteFrequencyData(freqData);
        const voiceTelemetry = voiceDetectorRef.current.processFrame(
          timeData,
          freqData,
          audioCtxRef.current?.sampleRate ?? 48000,
          analyserRef.current.fftSize,
          Date.now(),
          curPhase === 'capturing'
        );

        setAudioBars(voiceTelemetry.bars);
        setAudioPeak(voiceTelemetry.levelPct);

        if (curPhase === 'capturing') {
          sessionStatsRef.current.audioRmsPeak = voiceTelemetry.audioRmsPeak;
          sessionStatsRef.current.vadFrames = voiceTelemetry.vadActiveFrames;
          sessionStatsRef.current.speechBurstCount = voiceTelemetry.speechBurstCount;
        }
      } else if (permission === 'simulated' && tick % 3 === 0) {
        const activeSpeech =
          curPhase === 'capturing' && curKind === 'read-digits' && curSimOutcome !== 'spoof';
        const nextBars = Array.from({ length: 24 }, (_, idx) => {
          const base = activeSpeech
            ? 24 + Math.abs(Math.sin(tick * 0.25 + idx * 0.5)) * 62
            : 8 + Math.abs(Math.sin(tick * 0.08 + idx)) * 12;
          return Math.round(base);
        });
        setAudioBars(nextBars);
        setAudioPeak(activeSpeech ? 46 : 10);
      }

      if (overlay && overlayCtx) {
        drawOverlay(
          overlayCtx,
          overlay.width,
          overlay.height,
          facePresenceRef.current,
          motionCueRef.current,
          sessionStatsRef.current.blinkCount,
          headYawRef.current,
          faceBoxRef.current,
          permission === 'simulated',
          tick
        );
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [permission, drawOverlay]);

  const enableCameraAndMic = async () => {
    stopHardware();
    setPermission('requesting');
    setPermissionError(null);
    setResult(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setPermission('denied');
      setPermissionError(
        'MediaDevices API is unavailable in this browser context. Use Simulated Feed to test.'
      );
      return;
    }

    try {
      let stream: MediaStream;
      let hasAudio = true;

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
            audio: true,
          });
        } catch {
          hasAudio = false;
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
            audio: false,
          });
        }
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      if (hasAudio && stream.getAudioTracks().length > 0) {
        stream.getAudioTracks().forEach((track) => {
          track.enabled = true;
        });
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const audioCtx = new AudioCtx();
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume().catch(() => {});
        }
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.55;
        source.connect(analyser);
        audioCtxRef.current = audioCtx;
        analyserRef.current = analyser;
        voiceDetectorRef.current.resetAll();
        setMicActive(true);
      }

      setPermission('granted');
      setPhase('ready');
    } catch (err) {
      setPermission('denied');
      const message =
        err instanceof Error ? err.message : 'Camera/microphone permission was declined.';
      setPermissionError(
        `${message} Grant access in your browser bar or use Simulated Feed below.`
      );
    }
  };

  const enableSimulatedMode = () => {
    stopHardware();
    setPermissionError(null);
    setResult(null);
    setMicActive(true);
    setPermission('simulated');
    setPhase('ready');
  };

  const pickChallenge = (kind?: ChallengeKind) => {
    const next = generateChallenge(kind);
    setChallenge(next);
    setTimeLeft(next.durationSec);
    setPhase('ready');
    setResult(null);
    setTranscript('');
    setBlinkCount(0);
    setHeadYawDeg(0);
    setPeakYawDeg(0);
    setReturnedToCenter(false);
    peakYawRef.current = 0;
  };

  const finishCapture = useCallback(() => {
    if (phaseRef.current === 'analyzing') return;
    phaseRef.current = 'analyzing';

    if (speechRestartTimerRef.current) {
      window.clearTimeout(speechRestartTimerRef.current);
      speechRestartTimerRef.current = null;
    }
    if (finishTimerRef.current) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }

    const activeSpeech = speechRef.current;
    speechRef.current = null;
    setPhase('analyzing');

    let settled = false;
    const startedAnalyzingAt = Date.now();

    const finalizeEvaluation = () => {
      if (settled) return;
      settled = true;
      speechFlushCallbackRef.current = null;
      if (finishTimerRef.current) {
        window.clearTimeout(finishTimerRef.current);
        finishTimerRef.current = null;
      }

      const stats = sessionStatsRef.current;
      const avgFace =
        stats.faceSamples.length > 0
          ? stats.faceSamples.reduce((a, b) => a + b, 0) / stats.faceSamples.length
          : 78;
      const avgMot =
        stats.motionSamples.length > 0
          ? stats.motionSamples.reduce((a, b) => a + b, 0) / stats.motionSamples.length
          : 18;

      const evalResult = evaluateLivenessSession({
        challenge,
        processingMode: permission === 'simulated' ? 'simulated-demo' : 'on-device-live',
        simulationOutcome: simOutcome,
        avgFacePresence: avgFace,
        peakMotion: stats.peakMotion,
        avgMotion: avgMot,
        blinkCount: stats.blinkCount,
        headYawPeakDeg: stats.headYawPeakDeg,
        yawTurnFrames: stats.yawTurnFrames,
        returnedToCenter: stats.returnedToCenter,
        audioRmsPeak: stats.audioRmsPeak,
        vadActiveFrames: stats.vadFrames,
        speechBurstCount: stats.speechBurstCount,
        transcriptObserved: stats.transcript || null,
        speechRecognitionAvailable: stats.speechRecognitionAvailable,
      });

      setResult(evalResult);
      setPhase('completed');

      onRecordLog({
        id: `log-${Date.now()}`,
        timestamp: evalResult.completedAt,
        mode: 'Live Challenge',
        targetName: evalResult.challenge.instruction,
        confidence: evalResult.confidence,
        verdict: evalResult.verdict,
        keyNotes: evalResult.notes,
        details: {
          processingMode:
            evalResult.processingMode === 'on-device-live'
              ? 'On-device WebRTC + Web Audio VAD'
              : 'Simulated On-Device Harness',
          signals: evalResult.signals.map((s) => ({
            label: s.label,
            score: s.score,
            summary: s.summary,
          })),
        },
      });
    };

    if (activeSpeech) {
      speechFlushCallbackRef.current = () => {
        const elapsed = Date.now() - startedAnalyzingAt;
        const remainingMinPause = Math.max(80, 480 - elapsed);
        if (finishTimerRef.current) {
          window.clearTimeout(finishTimerRef.current);
        }
        finishTimerRef.current = window.setTimeout(finalizeEvaluation, remainingMinPause);
      };
      try {
        activeSpeech.stop();
      } catch {
        // ignore
      }
      finishTimerRef.current = window.setTimeout(finalizeEvaluation, 850);
    } else {
      finishTimerRef.current = window.setTimeout(finalizeEvaluation, 550);
    }
  }, [challenge, onRecordLog, permission, simOutcome]);

  const startCapture = () => {
    if (permission !== 'granted' && permission !== 'simulated') return;

    if (speechRestartTimerRef.current) {
      window.clearTimeout(speechRestartTimerRef.current);
      speechRestartTimerRef.current = null;
    }
    if (finishTimerRef.current) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    speechFlushCallbackRef.current = null;

    if (audioCtxRef.current?.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }

    visionTrackerRef.current.resetSession();
    voiceDetectorRef.current.resetSession();
    peakYawRef.current = 0;
    headYawRef.current = 0;
    sessionStatsRef.current = {
      faceSamples: [],
      motionSamples: [],
      peakMotion: 0,
      blinkCount: 0,
      headYawPeakDeg: 0,
      yawTurnFrames: 0,
      returnedToCenter: false,
      audioRmsPeak: 0,
      vadFrames: 0,
      speechBurstCount: 0,
      transcript: '',
      speechRecognitionAvailable: false,
    };
    setBlinkCount(0);
    setHeadYawDeg(0);
    setPeakYawDeg(0);
    setReturnedToCenter(false);
    setTranscript('');
    setResult(null);
    setTimeLeft(challenge.durationSec);
    phaseRef.current = 'capturing';
    setPhase('capturing');

    if (permission === 'granted' && challenge.kind === 'read-digits' && micActive) {
      const win = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionLike;
        webkitSpeechRecognition?: new () => SpeechRecognitionLike;
      };
      const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (Recognition) {
        try {
          const rec = new Recognition();
          const targetDigits = challenge.targetDigits ?? '';
          rec.continuous = true;
          rec.interimResults = true;
          rec.maxAlternatives = 5;
          rec.lang =
            navigator.language && /^en-[a-z]{2}/i.test(navigator.language)
              ? navigator.language
              : 'en-US';
          let committedText = '';
          let currentSessionText = '';
          rec.onresult = (event) => {
            const parts: string[] = [];
            for (let i = 0; i < event.results.length; i++) {
              const res = event.results[i];
              const alts: string[] = [];
              for (let a = 0; a < res.length; a++) {
                const candidate = res[a]?.transcript?.trim();
                if (candidate) alts.push(candidate);
              }
              const bestPart = selectBestDigitTranscript(alts, targetDigits);
              if (bestPart) parts.push(bestPart);
            }
            currentSessionText = parts.join(' ');
            const fullText = [committedText, currentSessionText].filter(Boolean).join(' ');
            sessionStatsRef.current.transcript = fullText;
            setTranscript(fullText);
          };
          rec.onerror = (event) => {
            const errCode = event?.error;
            if (
              errCode === 'network' ||
              errCode === 'service-not-allowed' ||
              errCode === 'not-allowed' ||
              errCode === 'audio-capture' ||
              errCode === 'language-not-supported'
            ) {
              sessionStatsRef.current.speechRecognitionAvailable = false;
            }
          };
          rec.onend = () => {
            if (currentSessionText) {
              committedText = [committedText, currentSessionText].filter(Boolean).join(' ');
              currentSessionText = '';
            }
            if (phaseRef.current === 'analyzing' && speechFlushCallbackRef.current) {
              speechFlushCallbackRef.current();
              return;
            }
            if (
              phaseRef.current === 'capturing' &&
              speechRef.current === rec &&
              sessionStatsRef.current.speechRecognitionAvailable
            ) {
              speechRestartTimerRef.current = window.setTimeout(() => {
                speechRestartTimerRef.current = null;
                if (
                  phaseRef.current === 'capturing' &&
                  speechRef.current === rec &&
                  sessionStatsRef.current.speechRecognitionAvailable
                ) {
                  try {
                    rec.start();
                  } catch {
                    // ignore
                  }
                }
              }, 60);
            }
          };
          rec.start();
          speechRef.current = rec;
          sessionStatsRef.current.speechRecognitionAvailable = true;
        } catch {
          sessionStatsRef.current.speechRecognitionAvailable = false;
        }
      }
    }
  };

  useEffect(() => {
    if (phase !== 'capturing') return;
    if (timeLeft <= 0) {
      finishCapture();
      return;
    }
    const timer = window.setTimeout(() => setTimeLeft((t) => t - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [phase, timeLeft, finishCapture]);

  const liveDigitEval = evaluateSpokenDigits(transcript, challenge.targetDigits ?? '');
  const digitsMatchedLive =
    challenge.kind === 'read-digits' &&
    Boolean(challenge.targetDigits) &&
    (liveDigitEval.matched ||
      (permission === 'simulated' && phase === 'capturing' && simOutcome === 'pass'));

  const challengeStepStatus =
    challenge.kind === 'blink-twice'
      ? blinkCount >= 2
        ? '2 / 2 blinks confirmed'
        : blinkCount === 1
        ? '1 / 2 blinks detected — blink once more'
        : 'Look straight ahead and blink twice'
      : challenge.kind === 'head-turn'
      ? returnedToCenter && peakYawDeg >= 11
        ? `Head turn (${Math.round(peakYawDeg)}°) & return confirmed`
        : peakYawDeg >= 11
        ? `Turn detected (${Math.round(peakYawDeg)}°) — return to center`
        : `Turn head ~20° left or right · ${headYawDeg >= 0 ? '+' : ''}${Math.round(headYawDeg)}°`
      : digitsMatchedLive
      ? `Spoken digits verified`
      : `Read aloud: ${challenge.targetDigits?.slice(0, 3)} ${challenge.targetDigits?.slice(3)}`;

  const isStreamReady = permission === 'granted' || permission === 'simulated';

  return (
    <section aria-label="Live Liveness Verification" className="space-y-4">
      {/* Workspace Header Strip */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 via-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/20">
            <Camera className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-[21px] font-semibold tracking-[-0.02em] text-ink">
              Live Liveness Check
            </h1>
            <p className="text-[13px] text-body">
              Real-time facial kinematics and voice activity verification inside local browser memory.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200/80 bg-white/90 px-2.5 py-1 font-mono text-[11px] font-medium text-indigo-900 shadow-whisper">
            <span
              className={`h-2 w-2 rounded-full ${
                permission === 'granted'
                  ? 'bg-emerald-500'
                  : permission === 'simulated'
                  ? 'bg-blue-500'
                  : permission === 'denied'
                  ? 'bg-rose-500'
                  : 'bg-slate-400'
              }`}
            />
            {permission === 'idle' && 'STANDBY'}
            {permission === 'requesting' && 'REQUESTING ACCESS'}
            {permission === 'granted' && (micActive ? 'CAMERA + MIC ACTIVE' : 'CAMERA ONLY')}
            {permission === 'simulated' && 'SIMULATED FEED'}
            {permission === 'denied' && 'ACCESS BLOCKED'}
          </span>

          {permission !== 'granted' && (
            <button
              type="button"
              onClick={enableCameraAndMic}
              className="transition-ui inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-3.5 text-[13px] font-medium text-white shadow-sm shadow-indigo-500/25 hover:opacity-95 cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5" />
              Enable Camera &amp; Mic
            </button>
          )}
          {permission !== 'simulated' && (
            <button
              type="button"
              onClick={enableSimulatedMode}
              className="transition-ui inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/80 px-3 text-[13px] font-medium text-indigo-800 hover:bg-indigo-100/80 cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-600" />
              Simulated Feed
            </button>
          )}
          {isStreamReady && (
            <button
              type="button"
              onClick={() => {
                stopHardware();
                setPermission('idle');
                setPhase('ready');
              }}
              className="transition-ui inline-flex h-8.5 items-center rounded-lg border border-rose-200 bg-rose-50/70 px-3 text-[13px] font-medium text-rose-700 hover:bg-rose-100/80 cursor-pointer"
            >
              Disconnect
            </button>
          )}
        </div>
      </div>

      {permissionError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-[13px] text-rose-800 shadow-whisper">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <div>
            <span className="font-medium">Camera &amp; Microphone Access: </span>
            {permissionError}
          </div>
        </div>
      )}

      {/* Asymmetric 60% Camera Stage / 40% Telemetry & Challenge Panel */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[3fr_2fr] lg:items-start">
        {/* Left 60%: Rounded-2xl Viewfinder */}
        <div className="rounded-2xl border border-indigo-100 bg-white/95 p-3 shadow-whisper">
          <div className="relative aspect-4/3 w-full overflow-hidden rounded-xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full object-cover -scale-x-100 ${
                permission === 'granted' ? 'block' : 'hidden'
              }`}
            />
            <canvas
              ref={overlayCanvasRef}
              width={640}
              height={480}
              className={`absolute inset-0 h-full w-full object-cover ${
                isStreamReady ? 'block' : 'hidden'
              }`}
            />

            {/* Top Floating Status Bar inside Viewfinder */}
            {isStreamReady && (
              <div className="pointer-events-none absolute top-3 right-3 left-3 flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-slate-950/75 px-2.5 py-1 font-mono text-[11px] text-white backdrop-blur-md">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      facePresence >= 65 ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  <span>
                    {facePresence >= 65 ? 'FACE LOCK' : 'ALIGN FACE'} ·{' '}
                    <span className="tabular-nums">{facePresence}%</span>
                  </span>
                </div>

                {phase === 'capturing' && (
                  <div className="inline-flex items-center gap-2 rounded-lg border border-rose-400/40 bg-rose-950/80 px-2.5 py-1 font-mono text-[11px] font-medium text-white backdrop-blur-md">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-rose-400" />
                    <span className="tabular-nums">RECORDING · {timeLeft}s</span>
                  </div>
                )}
              </div>
            )}

            {/* Floating Glassmorphic Challenge Banner */}
            {isStreamReady && (
              <div className="pointer-events-none absolute right-3 bottom-3 left-3 flex justify-center">
                <div className="transition-ui flex w-full max-w-md items-center justify-between gap-3 rounded-xl border border-indigo-300/25 bg-slate-950/75 px-4 py-2.5 text-white backdrop-blur-md">
                  <div className="min-w-0">
                    <span className="block font-mono text-[10px] uppercase tracking-wider text-indigo-300">
                      {phase === 'capturing' ? 'Active Prompt' : 'Ready Prompt'}
                    </span>
                    <p className="truncate text-[13px] font-medium text-white">
                      {phase === 'capturing' ? challengeStepStatus : challenge.instruction}
                    </p>
                  </div>
                  {challenge.kind === 'read-digits' && challenge.targetDigits && (
                    <span className="shrink-0 rounded-lg border border-indigo-400/35 bg-indigo-500/25 px-2.5 py-1 font-mono text-[14px] font-semibold tracking-widest tabular-nums text-white">
                      {challenge.targetDigits.slice(0, 3)} {challenge.targetDigits.slice(3)}
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Permission / Standby Screen */}
            {!isStreamReady && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-indigo-950 to-violet-950 p-6 text-center">
                {/* Colourful biometric alignment reticle in standby */}
                <div className="mb-5 flex h-20 w-16 items-center justify-center rounded-full border-2 border-dashed border-indigo-300/45 bg-indigo-500/10 shadow-lg shadow-indigo-500/15">
                  <Camera className="h-6 w-6 text-indigo-200" />
                </div>
                <h2 className="text-[16.5px] font-semibold text-white">
                  {permission === 'requesting'
                    ? 'Waiting for camera & microphone permission'
                    : 'Local Camera & Microphone Required'}
                </h2>
                <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-indigo-100/75">
                  Video frames and spoken digits are analyzed strictly in browser memory to verify live 3D movement. No video or audio leaves your device.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    disabled={permission === 'requesting'}
                    onClick={enableCameraAndMic}
                    className="transition-ui inline-flex h-9 items-center gap-2 rounded-lg bg-gradient-to-r from-blue-500 via-indigo-500 to-violet-500 px-4 text-[13px] font-medium text-white shadow-md shadow-indigo-500/30 hover:opacity-95 disabled:opacity-60 cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Enable Camera &amp; Mic
                  </button>
                  <button
                    type="button"
                    onClick={enableSimulatedMode}
                    className="transition-ui inline-flex h-9 items-center gap-2 rounded-lg border border-indigo-300/30 bg-white/10 px-4 text-[13px] font-medium text-white backdrop-blur-sm hover:bg-white/20 cursor-pointer"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-300" />
                    Run Simulated Feed
                  </button>
                </div>
                <div className="mt-5 inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider text-teal-300/80">
                  <Lock className="h-3 w-3" />
                  Zero server transmission · Local WebRTC stream
                </div>
              </div>
            )}
          </div>

          {/* Real-Time Audio Waveform & Speech Bar under Viewfinder */}
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50/70 via-white to-sky-50/70 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-indigo-700">
                  <Volume2 className="h-3.5 w-3.5 text-indigo-600" />
                  Live Audio Level
                </span>
                <span className="font-mono text-[11px] font-medium tabular-nums text-indigo-900">
                  RMS {audioPeak}%
                </span>
              </div>
              <div className="flex h-9 items-end gap-1 rounded-lg border border-indigo-100 bg-white px-2 py-1.5">
                {audioBars.map((bar, i) => (
                  <div
                    key={i}
                    className={`flex-1 rounded-xs transition-all duration-100 ${
                      bar > 32
                        ? 'bg-gradient-to-t from-blue-600 via-indigo-500 to-cyan-400'
                        : 'bg-indigo-200/75'
                    }`}
                    style={{ height: `${bar}%` }}
                  />
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-teal-100 bg-gradient-to-br from-teal-50/70 via-white to-emerald-50/60 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-teal-800">
                  <Mic className="h-3.5 w-3.5 text-teal-600" />
                  Speech / VAD Monitor
                </span>
                <span
                  className={`font-mono text-[10.5px] font-semibold ${
                    challenge.kind !== 'read-digits'
                      ? 'text-teal-700'
                      : digitsMatchedLive
                      ? 'text-emerald-600'
                      : 'text-amber-600'
                  }`}
                >
                  {challenge.kind !== 'read-digits'
                    ? 'AMBIENT VAD'
                    : digitsMatchedLive
                    ? 'MATCHED'
                    : speechSupported || permission === 'simulated'
                    ? 'LISTENING'
                    : 'VAD FALLBACK'}
                </span>
              </div>
              <div className="flex h-9 items-center rounded-lg border border-teal-100 bg-white px-3 font-mono text-[12px] text-ink">
                <span className="truncate">
                  {challenge.kind === 'read-digits'
                    ? transcript
                      ? `"${transcript.trim()}"`
                      : permission === 'simulated' && phase === 'capturing' && simOutcome === 'pass'
                      ? `Matched "${challenge.targetDigits}"`
                      : `Target: ${challenge.targetDigits}`
                    : micActive
                    ? 'Ambient room tone active'
                    : 'Microphone standby'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right 40%: Telemetry, Challenge Controls & Verdict */}
        <div className="space-y-4">
          {/* Challenge & Telemetry Card */}
          <div className="rounded-2xl border border-indigo-100 border-t-4 border-t-indigo-500 bg-white/95 p-5 shadow-whisper">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-indigo-700">
                Challenge Configuration
              </span>
              <button
                type="button"
                disabled={phase === 'capturing'}
                onClick={() => pickChallenge()}
                className="transition-ui inline-flex h-7 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/80 px-2.5 text-[12px] font-medium text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                Randomize
              </button>
            </div>

            {/* Challenge Type Segmented Pills */}
            <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl border border-indigo-100 bg-indigo-50/60 p-1">
              {(
                [
                  { kind: 'read-digits', label: 'Read Digits' },
                  { kind: 'blink-twice', label: 'Blink Twice' },
                  { kind: 'head-turn', label: 'Turn Head' },
                ] as const
              ).map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  disabled={phase === 'capturing'}
                  onClick={() => pickChallenge(item.kind)}
                  className={`transition-ui rounded-lg px-2 py-1.5 text-[12px] font-medium cursor-pointer ${
                    challenge.kind === item.kind
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-xs'
                      : 'text-body hover:bg-white/70 hover:text-ink'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Active Challenge Detail */}
            <div className="mt-4 rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50/70 via-white to-violet-50/60 p-4">
              <p className="text-[14px] font-semibold text-ink">{challenge.instruction}</p>
              {challenge.targetDigits && (
                <div className="mt-3 flex items-center gap-1.5">
                  {challenge.targetDigits.split('').map((d, i) => (
                    <span
                      key={i}
                      className={`flex h-9 flex-1 items-center justify-center rounded-lg border border-indigo-200 bg-white font-mono text-[16px] font-semibold tabular-nums text-indigo-900 shadow-2xs ${
                        i === 2 ? 'mr-2' : ''
                      }`}
                    >
                      {d}
                    </span>
                  ))}
                </div>
              )}
              <p className="mt-2.5 text-[12.5px] leading-relaxed text-body">{challenge.detail}</p>
            </div>

            {/* Live Biometric Telemetry Pills */}
            <div className="mt-4 grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-3 py-2">
                <span className="block font-mono text-[10px] font-medium uppercase text-emerald-800">
                  Face Lock
                </span>
                <span className="mt-0.5 flex items-center gap-1.5 font-mono text-[13px] font-semibold tabular-nums text-emerald-950">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      facePresence >= 65 ? 'bg-emerald-500' : 'bg-slate-400'
                    }`}
                  />
                  {facePresence}%
                </span>
              </div>
              <div className="rounded-xl border border-violet-200/80 bg-violet-50/60 px-3 py-2">
                <span className="flex items-center gap-1 font-mono text-[10px] font-medium uppercase text-violet-800">
                  <Eye className="h-3 w-3 text-violet-600" />
                  Blinks
                </span>
                <span className="mt-0.5 block font-mono text-[13px] font-semibold tabular-nums text-violet-950">
                  {challenge.kind === 'blink-twice' ? `${blinkCount} / 2` : blinkCount}
                </span>
              </div>
              <div className="rounded-xl border border-sky-200/80 bg-sky-50/60 px-3 py-2">
                <span className="flex items-center gap-1 font-mono text-[10px] font-medium uppercase text-sky-800">
                  <MoveHorizontal className="h-3 w-3 text-sky-600" />
                  Head Yaw
                </span>
                <span className="mt-0.5 block font-mono text-[13px] font-semibold tabular-nums text-sky-950">
                  {headYawDeg >= 0 ? '+' : ''}
                  {Math.round(headYawDeg)}°
                </span>
              </div>
            </div>

            {/* Simulation Scenario Selector */}
            {permission === 'simulated' && (
              <div className="mt-3 flex items-center justify-between rounded-xl border border-indigo-100 bg-indigo-50/50 px-3 py-2">
                <span className="font-mono text-[10.5px] font-medium uppercase tracking-wider text-indigo-800">
                  Simulation Preset
                </span>
                <div className="flex gap-1">
                  {(['pass', 'review', 'spoof'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      disabled={phase === 'capturing'}
                      onClick={() => setSimOutcome(opt)}
                      className={`transition-ui rounded-md px-2 py-0.5 font-mono text-[11px] uppercase cursor-pointer ${
                        simOutcome === opt
                          ? opt === 'pass'
                            ? 'bg-emerald-600 text-white'
                            : opt === 'review'
                            ? 'bg-amber-500 text-white'
                            : 'bg-rose-600 text-white'
                          : 'text-body hover:bg-white hover:text-ink'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4">
              {phase !== 'capturing' ? (
                <button
                  type="button"
                  disabled={!isStreamReady}
                  onClick={startCapture}
                  className="transition-ui inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 px-4 text-[13.5px] font-semibold text-white shadow-sm shadow-emerald-500/25 hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" />
                  {phase === 'completed' ? 'Run Challenge Again' : 'Start Liveness Check'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={finishCapture}
                  className="transition-ui inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 text-[13.5px] font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5 fill-current text-rose-600" />
                  Finish Check Early ({timeLeft}s)
                </button>
              )}
            </div>
          </div>

          {/* Verdict & Signal Breakdown Card */}
          <div
            className={`rounded-2xl border border-indigo-100 bg-white/95 p-5 shadow-whisper ${
              result
                ? result.verdict === 'PASS'
                  ? 'border-t-4 border-t-emerald-500'
                  : result.verdict === 'NEEDS_REVIEW'
                  ? 'border-t-4 border-t-amber-500'
                  : 'border-t-4 border-t-rose-500'
                : 'border-t-4 border-t-sky-400'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-indigo-700">
                Verification Result
              </span>
              {result && <StatusBadge verdict={result.verdict} size="sm" />}
            </div>

            {phase === 'analyzing' ? (
              <div className="py-10 text-center">
                <div className="mx-auto mb-3 h-7 w-7 animate-spin rounded-full border-3 border-indigo-200 border-t-indigo-600" />
                <p className="text-[14px] font-medium text-ink">Evaluating liveness signals...</p>
                <p className="mt-1 font-mono text-[11.5px] text-indigo-700/80">
                  Checking facial kinematics &amp; audio coherence
                </p>
              </div>
            ) : result ? (
              <div className="animate-panel-enter mt-4 space-y-4">
                <div className="flex items-center gap-4 rounded-xl border border-indigo-100 bg-gradient-to-r from-indigo-50/60 to-white p-4">
                  <ConfidenceRing score={result.confidence} verdict={result.verdict} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold text-ink">
                      {result.plainVerdict.headline}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-mute">
                      {result.processingMode === 'on-device-live'
                        ? 'LIVE WEBRTC'
                        : 'SIMULATED'}{' '}
                      · Face lock {Math.round(result.telemetry.faceDetectedRatio * 100)}%
                    </p>
                  </div>
                </div>

                <div
                  className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-[12.5px] ${
                    result.verdict === 'PASS'
                      ? 'border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50/70 text-emerald-900'
                      : result.verdict === 'NEEDS_REVIEW'
                      ? 'border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50/70 text-amber-900'
                      : 'border-rose-200 bg-gradient-to-r from-rose-50 to-red-50/70 text-rose-900'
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
                    <p className="text-[11.5px] font-medium opacity-85">
                      {result.plainVerdict.guidance}
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {result.signals.map((sig) => (
                    <div
                      key={sig.key}
                      className="rounded-xl border border-indigo-100/80 bg-slate-50/70 p-3"
                    >
                      <ConfidenceMeter
                        score={sig.score}
                        verdict={sig.status}
                        label={sig.label}
                        compact
                      />
                      <p className="mt-1.5 text-[12px] text-body">{sig.summary}</p>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2 font-mono text-[11px] text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  Recorded to local audit log
                </div>
              </div>
            ) : (
              <div className="py-8 text-center">
                <p className="text-[14px] font-medium text-ink">Awaiting liveness capture</p>
                <p className="mt-1 text-[12.5px] text-mute">
                  Enable your camera or simulated feed, then start the check to measure real-time presence.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
