import type { ArkitExpression } from "gaussian-splat-renderer-for-lam";

/**
 * The 52 ARKit blendshapes, in the canonical order LAM emits them (matches the
 * `names` array in LAM expression sequences and Audio2Face/LAM_Audio2Expression
 * output). Index i in a weights array maps to ARKIT_BLENDSHAPES[i].
 */
export const ARKIT_BLENDSHAPES = [
  "browDownLeft", "browDownRight", "browInnerUp", "browOuterUpLeft",
  "browOuterUpRight", "cheekPuff", "cheekSquintLeft", "cheekSquintRight",
  "eyeBlinkLeft", "eyeBlinkRight", "eyeLookDownLeft", "eyeLookDownRight",
  "eyeLookInLeft", "eyeLookInRight", "eyeLookOutLeft", "eyeLookOutRight",
  "eyeLookUpLeft", "eyeLookUpRight", "eyeSquintLeft", "eyeSquintRight",
  "eyeWideLeft", "eyeWideRight", "jawForward", "jawLeft", "jawOpen", "jawRight",
  "mouthClose", "mouthDimpleLeft", "mouthDimpleRight", "mouthFrownLeft",
  "mouthFrownRight", "mouthFunnel", "mouthLeft", "mouthLowerDownLeft",
  "mouthLowerDownRight", "mouthPressLeft", "mouthPressRight", "mouthPucker",
  "mouthRight", "mouthRollLower", "mouthRollUpper", "mouthShrugLower",
  "mouthShrugUpper", "mouthSmileLeft", "mouthSmileRight", "mouthStretchLeft",
  "mouthStretchRight", "mouthUpperUpLeft", "mouthUpperUpRight", "noseSneerLeft",
  "noseSneerRight", "tongueOut",
] as const;

/** Maps a 52-length weights array onto an ARKit name→weight object. */
export function weightsToExpression(weights: number[]): ArkitExpression {
  const expr: ArkitExpression = {};
  for (let i = 0; i < ARKIT_BLENDSHAPES.length; i++) {
    expr[ARKIT_BLENDSHAPES[i]] = weights[i] ?? 0;
  }
  return expr;
}
