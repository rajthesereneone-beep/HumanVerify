import type {
  ChallengeKind,
  MediaKind,
  PlainVerdictCopy,
  VerificationVerdict,
} from '../types/verification';

export interface LiveVerdictContext {
  verdict: VerificationVerdict;
  confidence: number;
  challengeKind: ChallengeKind;
  blinkCount: number;
  headYawPeakDeg: number;
  isSimulatedSpoof?: boolean;
  digitsMatched?: boolean | null;
}

export function getLivePlainVerdict(ctx: LiveVerdictContext): PlainVerdictCopy {
  const {
    verdict,
    confidence,
    challengeKind,
    blinkCount,
    headYawPeakDeg,
    isSimulatedSpoof,
    digitsMatched,
  } = ctx;

  if (verdict === 'PASS') {
    const headline =
      confidence >= 88
        ? 'This is real and not morphed — genuine live human verified.'
        : 'This looks real and not morphed — live human presence confirmed.';

    let detail =
      'Natural facial movement and real-time camera signals matched a live person.';
    if (challengeKind === 'blink-twice') {
      detail = `Detected ${blinkCount} natural eye blink${blinkCount === 1 ? '' : 's'} with steady face tracking and no signs of a static photo or replay.`;
    } else if (challengeKind === 'head-turn') {
      detail = `Detected a clear ${Math.round(headYawPeakDeg)}° horizontal head turn, confirming real 3D movement rather than a flat picture or deepfake.`;
    } else if (challengeKind === 'read-digits') {
      detail =
        digitsMatched === true
          ? 'Your spoken numbers and live facial movement matched cleanly in real time.'
          : 'Your live voice activity and facial movement matched a real person on camera.';
    }

    return {
      headline,
      detail,
      guidance: 'You can trust that a real person completed this live check.',
    };
  }

  if (verdict === 'NEEDS_REVIEW') {
    let detail =
      'Some live human signals were unclear. This might be AI, a screen replay, or caused by dim lighting.';

    if (challengeKind === 'blink-twice') {
      detail =
        blinkCount === 1
          ? 'Only 1 clear blink was detected instead of 2. Look directly at the camera in bright light and blink twice naturally.'
          : 'Eye blinks were not clear enough to be 100% certain. Please retry in even lighting without fast head movement.';
    } else if (challengeKind === 'head-turn') {
      detail = `Only a small head turn (${Math.round(headYawPeakDeg)}°) was detected. Please turn your head noticeably left or right and return to center.`;
    } else if (challengeKind === 'read-digits') {
      detail =
        'Your spoken digits were partly unclear or noisy. Please speak each digit clearly closer to your microphone.';
    }

    return {
      headline: 'Uncertain result — this might be AI or an unclear camera check.',
      detail,
      guidance:
        'Try the check again in brighter lighting with your full face centered, or verify the person through another channel.',
    };
  }

  // FAIL
  const strongDeepfake = Boolean(isSimulatedSpoof) || confidence <= 42;
  const headline = strongDeepfake
    ? 'This is 100% likely a deepfake or fake replay — no real human response was detected.'
    : 'This appears to be a deepfake or static photo — the live check failed.';

  let detail =
    'Natural live human movement was missing during the test, which strongly suggests a photo, video replay, or deepfake.';
  if (challengeKind === 'blink-twice' && blinkCount === 0) {
    detail =
      'No natural eye blinks were detected during the test. This looks like a static photo or deepfake loop. If you are a real person, try again in brighter light and blink twice clearly.';
  } else if (challengeKind === 'head-turn' && headYawPeakDeg < 6) {
    detail =
      'No real left-or-right head turn was detected. A flat image or deepfake cannot turn naturally in 3D. If you are a real person, please rotate your head clearly left or right.';
  } else if (challengeKind === 'read-digits') {
    detail =
      'Spoken digits did not match or live voice was missing, which can happen with muted mics or synthetic audio.';
  }

  return {
    headline,
    detail,
    guidance:
      'Do not accept this check as verified. Treat it as suspicious unless the user passes a clean live retry.',
  };
}

export interface MediaVerdictContext {
  verdict: VerificationVerdict;
  confidence: number;
  mediaKind: MediaKind;
  hasSoftwareTag?: boolean;
  softwareTag?: string | null;
  hasExif?: boolean;
  lowMotion?: boolean;
  hasFrozenUpperFace?: boolean;
  hasFaceSeamAnomaly?: boolean;
  hasAiAudioInVideo?: boolean;
  hasDigitalSilence?: boolean;
  hasBandwidthCutoff?: boolean;
  hasSyntheticPitch?: boolean;
}

export function getMediaPlainVerdict(ctx: MediaVerdictContext): PlainVerdictCopy {
  const {
    verdict,
    confidence,
    mediaKind,
    hasSoftwareTag,
    softwareTag,
    hasExif,
    lowMotion,
    hasFrozenUpperFace,
    hasFaceSeamAnomaly,
    hasAiAudioInVideo,
    hasDigitalSilence,
    hasBandwidthCutoff,
    hasSyntheticPitch,
  } = ctx;

  if (mediaKind === 'photo') {
    if (verdict === 'PASS') {
      return {
        headline:
          confidence >= 86
            ? 'This photo is real and not morphed.'
            : 'This photo appears real and not morphed.',
        detail:
          'Natural camera sensor texture, balanced portrait lighting, and clean file details were found with no signs of AI generation.',
        guidance: 'No obvious signs of morphing, AI generation, or heavy editing were detected.',
      };
    }
    if (verdict === 'NEEDS_REVIEW') {
      return {
        headline: 'This photo might be AI-generated or edited.',
        detail: !hasExif
          ? 'Original camera information (EXIF) is missing or the skin/background looks smoothed — common in AI images, screenshots, or social media downloads.'
          : 'Some texture smoothing was found, so we cannot confirm 100% that this photo is unedited.',
        guidance:
          'Ask for the original camera file or run a Live Liveness Check to be sure.',
      };
    }
    return {
      headline:
        hasSoftwareTag || confidence <= 38
          ? 'This is 100% AI-generated or morphed.'
          : 'This photo is likely AI-generated or a deepfake.',
      detail: hasSoftwareTag
        ? `An AI or image-editing signature (${softwareTag}) was found inside the file alongside synthetic texture cues.`
        : 'Strong signs of artificial smoothing and missing real-camera data indicate this image was generated or heavily altered.',
      guidance: 'Do not trust this photo as genuine original proof.',
    };
  }

  if (mediaKind === 'video') {
    if (verdict === 'PASS') {
      return {
        headline:
          confidence >= 86
            ? 'This video is real and not morphed.'
            : 'This video appears real and not morphed.',
        detail:
          'Natural camera sensor grain, organic facial movement across keyframes, and an authentic audio stream were verified.',
        guidance: 'No signs of AI video generation, face-swap seams, or synthetic audio were found.',
      };
    }

    const videoReasons: string[] = [];
    if (hasSoftwareTag && softwareTag) {
      videoReasons.push(`an AI video generator signature (${softwareTag})`);
    }
    if (hasAiAudioInVideo) {
      videoReasons.push('a synthetic/AI-generated voice track');
    }
    if (hasFrozenUpperFace) {
      videoReasons.push('frozen upper-face/head pose during mouth animation (lip-sync deepfake cue)');
    }
    if (hasFaceSeamAnomaly) {
      videoReasons.push('an inner-face vs background texture mismatch (face-swap seam cue)');
    }
    if (lowMotion) {
      videoReasons.push('near-zero inter-frame movement consistent with a still photo or loop');
    }

    const videoReasonSummary =
      videoReasons.length > 0
        ? `Detected ${videoReasons.join(', ')}.`
        : 'Missing natural camera sensor grain, missing audio, or abnormal facial kinematics across sampled keyframes.';

    if (verdict === 'NEEDS_REVIEW') {
      return {
        headline: 'This video might be AI-generated or altered.',
        detail: videoReasonSummary,
        guidance:
          'Inspect the sampled keyframes and flags, and verify the person with a Live Liveness Check.',
      };
    }
    return {
      headline:
        hasSoftwareTag || hasAiAudioInVideo || lowMotion || confidence <= 38
          ? 'This is likely an AI-generated video or deepfake replay.'
          : 'This video shows strong signs of AI synthesis or manipulation.',
      detail: videoReasonSummary,
      guidance: 'Treat this video as untrusted and require a real-time live verification check.',
    };
  }

  // audio
  if (verdict === 'PASS') {
    return {
      headline:
        confidence >= 86
          ? 'This voice is real and not AI-generated.'
          : 'This voice appears real and natural.',
      detail:
        'Organic room noise floor, natural vocal pitch micro-jitter, and full-band microphone harmonics were detected.',
      guidance: 'No clear signs of AI voice cloning or vocoder synthesis were found.',
    };
  }

  const audioReasons: string[] = [];
  if (hasSoftwareTag && softwareTag) {
    audioReasons.push(`an AI audio generator tag (${softwareTag})`);
  }
  if (hasDigitalSilence) {
    audioReasons.push('zero-noise digital silence gaps instead of natural room tone');
  }
  if (hasBandwidthCutoff) {
    audioReasons.push('a neural vocoder frequency ceiling / TTS sample rate');
  }
  if (hasSyntheticPitch) {
    audioReasons.push('overly uniform or synthetic pitch periodicity');
  }

  const audioReasonSummary =
    audioReasons.length > 0
      ? `Detected ${audioReasons.join(', ')}.`
      : 'Speech pacing, noise floor, or harmonic dynamics deviated from natural live microphone speech.';

  if (verdict === 'NEEDS_REVIEW') {
    return {
      headline: 'This might be an AI-generated voice.',
      detail: audioReasonSummary,
      guidance: 'Confirm by asking the person to read a fresh random number code live.',
    };
  }
  return {
    headline:
      hasSoftwareTag || confidence <= 38
        ? 'This is 100% likely an AI-cloned voice or synthetic audio.'
        : 'This voice is likely AI-generated or cloned.',
    detail: audioReasonSummary,
    guidance: 'Do not rely on this voice clip alone for identity or financial approval.',
  };
}
