import type { ArkitExpression } from "gaussian-splat-renderer-for-lam";
import type { Emotion } from "../realtime/types";

/**
 * ARKit blendshape presets for each emotion the `set_emotion` tool can request.
 * Hand-tuned, deliberately moderate (≤0.7) so they read as expressions, not
 * grimaces, and leave headroom for the additive lip-sync layer on top.
 */
const PRESETS: Record<Emotion, ArkitExpression> = {
  neutral: {},
  happy: {
    mouthSmileLeft: 0.7,
    mouthSmileRight: 0.7,
    cheekSquintLeft: 0.35,
    cheekSquintRight: 0.35,
    eyeSquintLeft: 0.25,
    eyeSquintRight: 0.25,
  },
  sad: {
    mouthFrownLeft: 0.6,
    mouthFrownRight: 0.6,
    browInnerUp: 0.6,
    mouthShrugLower: 0.3,
  },
  angry: {
    browDownLeft: 0.7,
    browDownRight: 0.7,
    mouthPressLeft: 0.4,
    mouthPressRight: 0.4,
    noseSneerLeft: 0.3,
    noseSneerRight: 0.3,
  },
  surprised: {
    eyeWideLeft: 0.7,
    eyeWideRight: 0.7,
    browInnerUp: 0.5,
    browOuterUpLeft: 0.5,
    browOuterUpRight: 0.5,
    jawOpen: 0.3,
  },
  thinking: {
    browDownLeft: 0.3,
    eyeLookUpLeft: 0.3,
    eyeLookUpRight: 0.3,
    mouthPressLeft: 0.3,
  },
};

/** Scales an emotion preset by intensity (0–1) into an ARKit expression. */
export function emotionToExpression(
  emotion: Emotion,
  intensity = 1,
): ArkitExpression {
  const preset = PRESETS[emotion] ?? {};
  const scale = Math.max(0, Math.min(1, intensity));
  const out: ArkitExpression = {};
  for (const k in preset) out[k] = preset[k] * scale;
  return out;
}
