import type { FaceLandmarker, FaceLandmarkerResult } from '@mediapipe/tasks-vision';

export interface FaceLandmarkerHandle {
  detect: (
    source: TexImageSource | HTMLVideoElement | HTMLCanvasElement,
    timestampMs: number
  ) => FaceLandmarkerResult | null;
  isReady: () => boolean;
}

let cachedVideoLandmarker: FaceLandmarker | null = null;
let videoLoadingPromise: Promise<FaceLandmarker | null> | null = null;
let videoLoadFailed = false;
let lastVideoTs = 0;

let cachedImageLandmarker: FaceLandmarker | null = null;
let imageLoadingPromise: Promise<FaceLandmarker | null> | null = null;
let imageLoadFailed = false;

async function createLandmarker(runningMode: 'VIDEO' | 'IMAGE'): Promise<FaceLandmarker> {
  const vision = await import('@mediapipe/tasks-vision');
  const { FaceLandmarker: FaceLandmarkerCls, FilesetResolver } = vision;
  const filesetResolver = await FilesetResolver.forVisionTasks('/mediapipe/wasm');

  const createWithDelegate = async (delegate: 'GPU' | 'CPU') =>
    FaceLandmarkerCls.createFromOptions(filesetResolver, {
      baseOptions: {
        modelAssetPath: '/mediapipe/face_landmarker.task',
        delegate,
      },
      runningMode,
      numFaces: 1,
      minFaceDetectionConfidence: 0.45,
      minFacePresenceConfidence: 0.45,
      minTrackingConfidence: 0.45,
      outputFacialTransformationMatrixes: true,
      outputFaceBlendshapes: true,
    });

  try {
    return await createWithDelegate('GPU');
  } catch {
    return await createWithDelegate('CPU');
  }
}

/**
 * Lazily initializes MediaPipe FaceLandmarker in VIDEO mode using locally
 * hosted WASM and model assets under `/mediapipe/`.
 * Safe to import in SSR/Node — returns null outside browser environments.
 */
export async function getFaceLandmarker(): Promise<FaceLandmarker | null> {
  if (typeof window === 'undefined') return null;
  if (cachedVideoLandmarker) return cachedVideoLandmarker;
  if (videoLoadFailed) return null;
  if (videoLoadingPromise) return videoLoadingPromise;

  videoLoadingPromise = (async () => {
    try {
      cachedVideoLandmarker = await createLandmarker('VIDEO');
      return cachedVideoLandmarker;
    } catch (err) {
      console.warn('[HumanVerify] MediaPipe FaceLandmarker (VIDEO) unavailable, using pixel fallback:', err);
      videoLoadFailed = true;
      return null;
    } finally {
      videoLoadingPromise = null;
    }
  })();

  return videoLoadingPromise;
}

/**
 * Lazily initializes MediaPipe FaceLandmarker in IMAGE mode for inspecting
 * independent keyframes in uploaded videos and photos without temporal carry-over.
 */
export async function getImageFaceLandmarker(): Promise<FaceLandmarker | null> {
  if (typeof window === 'undefined') return null;
  if (cachedImageLandmarker) return cachedImageLandmarker;
  if (imageLoadFailed) return null;
  if (imageLoadingPromise) return imageLoadingPromise;

  imageLoadingPromise = (async () => {
    try {
      cachedImageLandmarker = await createLandmarker('IMAGE');
      return cachedImageLandmarker;
    } catch (err) {
      console.warn('[HumanVerify] MediaPipe FaceLandmarker (IMAGE) unavailable:', err);
      imageLoadFailed = true;
      return null;
    } finally {
      imageLoadingPromise = null;
    }
  })();

  return imageLoadingPromise;
}

export function detectFaceLandmarksForVideo(
  landmarker: FaceLandmarker,
  source: HTMLVideoElement | HTMLCanvasElement,
  timestampMs: number
): FaceLandmarkerResult | null {
  try {
    const monotonicTs = Math.max(lastVideoTs + 1, Math.round(timestampMs));
    lastVideoTs = monotonicTs;
    return landmarker.detectForVideo(source, monotonicTs);
  } catch {
    return null;
  }
}

export function detectFaceLandmarksForImage(
  landmarker: FaceLandmarker,
  source: HTMLCanvasElement | HTMLImageElement
): FaceLandmarkerResult | null {
  try {
    return landmarker.detect(source);
  } catch {
    return null;
  }
}
