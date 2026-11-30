# HumanVerify — On-Device Identity, Liveness & Synthetic Media Verification

**HumanVerify** is a privacy-first, 100% client-side web application for real-time human liveness verification and synthetic media forensics. Every camera frame, microphone stream, photo, video, and audio file is processed strictly in browser memory with zero server uploads.

---

## Problem

The rapid rise of generative AI—photorealistic diffusion images, face-swapped or lip-synced deepfake videos, and neural voice clones—has made it increasingly difficult to trust digital identity checks and user-submitted media. At the same time, traditional verification and deepfake-detection services typically require uploading sensitive biometric video, selfies, and voice recordings to remote third-party servers, introducing:

- **Privacy & compliance risks** from transmitting raw biometric data and personal media off-device.
- **Network latency and server dependency** for simple authenticity and liveness checks.
- **Opaque results** that fail to explain *why* a capture or file was flagged.

---

## Solution

HumanVerify solves this by moving multi-modal liveness detection and media forensics directly into the browser through three integrated workspaces:

1. **Live Liveness (`src/components/LiveLivenessPanel.tsx`)**
   - Guides users through randomized real-time challenges: **Head Turn** (`head-turn`), **Blink Twice** (`blink-twice`), and **Read Digits** (`read-digits`).
   - Combines 3D face pose tracking, motion-gated bilateral eye-blink detection, live microphone Voice Activity Detection (VAD), and spoken-digit sequence matching (`evaluateSpokenDigits` in `src/lib/pipelines/livenessPipeline.ts`).
   - Includes a **pixel-CV fallback** when MediaPipe WASM is unavailable and an interactive **simulated demo mode** when camera/microphone permissions are unavailable.

2. **Unified Media Inspector (`src/components/MediaInspectorPanel.tsx`)**
   - **Photo Forensics (`inspectPhotoFile`)**: Parses JPEG/PNG/WebP headers for camera EXIF vs. AI/editing software tags (e.g., C2PA, Stable Diffusion, Midjourney, DALL·E, Photoshop), checks canonical diffusion aspect/resolutions, and measures Laplacian sensor grain and micro-edge energy.
   - **Video Forensics (`inspectVideoFile`)**: Inspects MP4/MOV/WebM container metadata for generative video signatures and hardware camera provenance, samples 8 evenly spaced keyframes to evaluate 3D head pose, blendshape expression activity, inner-face vs. background sharpness seams, and temporal motion, and decodes any embedded audio track for voice forensics.
   - **Voice & Audio Forensics (`inspectAudioFile`)**: Parses WAV, FLAC, MP3, OGG (Opus/Vorbis), WebM, and MP4/M4A containers, decodes PCM samples, and computes a radix-2 FFT power spectrum along with pitch jitter, shimmer, Harmonic-to-Noise Ratio (HNR), noise-floor/digital-silence ratios, active VAD cadence, and neural vocoder bandwidth cutoffs.

3. **Local Audit Trail (`src/components/AttemptLogPanel.tsx`)**
   - Stores every verification timestamp, mode, confidence score (0–100), plain-language verdict (`PASS`, `NEEDS_REVIEW`, `FAIL`), and forensic anomaly flags locally in `localStorage` (`src/lib/storage.ts`).

> **Note:** Confidence scores and forensic flags are **probabilistic on-device signals** rather than cryptographic proof of authenticity.

---

## AI Tools Used

- **Google MediaPipe Face Landmarker (`@mediapipe/tasks-vision`)**
  - Uses the locally hosted `face_landmarker.task` model and WASM runtime (`/public/mediapipe/`) with automatic GPU-to-CPU delegate fallback (`src/lib/pipelines/faceLandmarkerClient.ts`).
  - Runs in **`VIDEO` mode** for real-time webcam 478-point facial landmarks and 4×4 `facialTransformationMatrixes` 3D head-pose estimation during live liveness challenges.
  - Runs in **`IMAGE` mode** on sampled keyframes of uploaded videos to extract 3D yaw, `faceBlendshapes` (`eyeBlinkLeft`, `eyeBlinkRight`, `jawOpen`, `browInnerUp`, `browDownLeft`), and facial bounding boxes for seam-consistency checks.
- **Browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`)**
  - Transcribes live spoken digits during the `read-digits` challenge and normalizes number words/homophones against the target sequence using Longest Common Subsequence (LCS) matching.
- **On-Device Computer Vision & DSP Heuristics (No External Cloud AI APIs)**
  - Custom TypeScript pipelines in `src/lib/pipelines/` handle YCbCr skin-mask + intra-face symmetry fallback tracking, Laplacian sensor-grain estimation, and radix-2 FFT spectral/vocoder analysis completely offline without calling external LLM or inference APIs.

---

## Existing APIs, Datasets & Libraries

### Libraries & Frameworks (`package.json`)

| Package | Version | Role |
| :--- | :--- | :--- |
| `astro` | `^7.4.13` | Static site & islands architecture (`src/pages/index.astro`) |
| `react` / `react-dom` / `@astrojs/react` | `^19.3.1` / `^7.1.9` | Interactive verification panels and UI state |
| `tailwindcss` / `@tailwindcss/vite` | `^4.3.5` | Utility-first styling (`src/styles/global.css`) |
| `@mediapipe/tasks-vision` | `^1.2.3` | On-device MediaPipe `FaceLandmarker` & `FilesetResolver` |
| `lucide-react` | `^1.84.0` | UI iconography |

### Pre-Trained Models, Assets & Reference Signatures

HumanVerify does not bundle or train on external raw media datasets. Instead, it uses:

- **MediaPipe Pre-Trained Model & WASM Binaries** (`public/mediapipe/face_landmarker.task` and `public/mediapipe/wasm/vision_wasm_*`) — pre-trained facial landmark, transformation matrix, and blendshape weights served locally.
- **Curated Metadata & Resolution Signatures** (`src/lib/pipelines/mediaInspectorPipeline.ts`, `videoForensics.ts`, `audioForensics.ts`) — reference lists of C2PA (`c2pa.ai_generated`, `trainedAlgorithmicMedia`), AI image/video/TTS generator tags, programmatic muxers (e.g., FFmpeg `Lavf`, `libsndfile`, `TorchAudio`), hardware camera hints, and canonical diffusion output dimensions.
- **Built-In Sample Audit Fixtures** (`getSampleVerificationLogs` in `src/lib/storage.ts`) — optional demonstration log entries loadable in the Audit Log tab.

### Browser & Web APIs

- **Media Capture and Streams API (`navigator.mediaDevices.getUserMedia`)** — Live webcam video and microphone audio capture.
- **Web Audio API (`AudioContext`, `AnalyserNode`, `decodeAudioData`)** — Real-time microphone RMS/VAD bar metering and PCM decoding of uploaded audio and video tracks.
- **HTML5 Canvas 2D & Media Elements (`HTMLVideoElement`, `HTMLImageElement`, `CanvasRenderingContext2D`)** — Keyframe seeking, pixel `ImageData` extraction, and JPEG thumbnail generation.
- **Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`)** — Spoken digit transcription in supported browsers.
- **File, Binary & Encoding APIs (`File.arrayBuffer`, `DataView`, `TextDecoder`, `URL.createObjectURL`)** — Client-side parsing of EXIF/PNG/WebP, MP4/MOV/WebM, and WAV/FLAC/MP3/OGG headers.
- **Web Storage API (`window.localStorage`)** — Client-only persistence of verification logs (`humanverify_attempt_logs_v1`) and theme preference.
- **Google Fonts** — Loads `Geist`, `Geist Mono`, `Inter`, and `JetBrains Mono` in `src/layouts/Layout.astro`.

---

## Project Structure

```text
/
├── public/
│   └── mediapipe/
│       ├── face_landmarker.task       # Locally hosted MediaPipe model bundle
│       └── wasm/                      # Locally hosted MediaPipe Vision WASM files
├── src/
│   ├── components/
│   │   ├── HumanVerifyApp.tsx         # Main workspace shell & tab navigation
│   │   ├── LiveLivenessPanel.tsx      # Webcam/mic liveness challenge UI
│   │   ├── MediaInspectorPanel.tsx    # Unified photo/video/audio forensic inspector
│   │   ├── AttemptLogPanel.tsx        # Local audit trail table & detail drawer
│   │   ├── ConfidenceMeter.tsx        # Score bars & radial confidence ring
│   │   ├── StatusBadge.tsx            # PASS / NEEDS_REVIEW / FAIL badge
│   │   └── HowItWorksSection.astro    # Architecture & privacy footer
│   ├── lib/
│   │   ├── pipelines/
│   │   │   ├── faceLandmarkerClient.ts    # Lazy VIDEO/IMAGE MediaPipe loader
│   │   │   ├── livenessPipeline.ts        # Pose, blink, pixel-CV & digit matching
│   │   │   ├── mediaInspectorPipeline.ts  # Photo, video & audio inspection entrypoints
│   │   │   ├── videoForensics.ts          # Container, keyframe & seam forensics
│   │   │   └── audioForensics.ts          # Container parser, radix-2 FFT & vocal DSP
│   │   ├── storage.ts                 # localStorage audit log persistence & samples
│   │   └── verdictCopy.ts             # Plain-language verdict explanations
│   ├── layouts/Layout.astro
│   ├── pages/index.astro
│   └── types/verification.ts
└── package.json
```

---

## Local Development

Requires **Node.js `>= 22.23.4`**.

| Command | Action |
| :--- | :--- |
| `npm install` | Installs dependencies |
| `npm run dev` | Starts local dev server at `localhost:4321` |
| `npm run build` | Builds production site to `./dist/` |
| `npm run preview` | Previews the production build locally |
