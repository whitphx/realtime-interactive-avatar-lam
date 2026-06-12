import { useMemo, useRef } from "react";
import type { ArkitExpression } from "gaussian-splat-renderer-for-lam";

/** Per-frame lerp factor for the emotion base (~150ms settle at 30fps). */
const BASE_SMOOTHING = 0.15;
const EPSILON = 0.001;

/**
 * Holds the avatar's current ARKit expression as two layers and exposes a STABLE
 * `getExpressionData` callback that LAM_WebRender polls every frame:
 *
 *  - base (emotion): persistent, set by `setBase`, smoothed toward its target.
 *  - speech (lip-sync): per-frame, set by `setExpression` / cleared by `clear`.
 *
 * They combine additively (clamped to 1) so the mouth can move while a smile or
 * frown holds underneath. Stability matters: the renderer is handed this
 * callback once at `getInstance` time, so it reads layers through refs rather
 * than closing over changing state.
 */
export interface ExpressionSource {
  getExpressionData: () => ArkitExpression | undefined;
  /** Speech / lip-sync layer (set every frame). */
  setExpression: (expr: ArkitExpression | null) => void;
  /** Emotion layer (persistent, smoothly blended). */
  setBase: (expr: ArkitExpression | null) => void;
  /** Clears the speech layer (leaves the emotion base). */
  clear: () => void;
}

export function useExpressionSource(): ExpressionSource {
  const speechRef = useRef<ArkitExpression | null>(null);
  const baseTargetRef = useRef<ArkitExpression>({});
  const baseCurrentRef = useRef<ArkitExpression>({});

  return useMemo<ExpressionSource>(() => {
    const getExpressionData = () => {
      // Smooth the emotion base toward its target (called once per render frame).
      const current = baseCurrentRef.current;
      const target = baseTargetRef.current;
      const next: ArkitExpression = {};
      for (const k of new Set([
        ...Object.keys(current),
        ...Object.keys(target),
      ])) {
        const v =
          (current[k] ?? 0) +
          ((target[k] ?? 0) - (current[k] ?? 0)) * BASE_SMOOTHING;
        if (Math.abs(v) > EPSILON) next[k] = v;
      }
      baseCurrentRef.current = next;

      const speech = speechRef.current;
      const hasBase = Object.keys(next).length > 0;
      if (!hasBase && !speech) return undefined;
      if (!speech) return next;
      if (!hasBase) return speech;

      // Additive blend, clamped — mouth movement on top of the held emotion.
      const out: ArkitExpression = { ...next };
      for (const k in speech) {
        out[k] = Math.min(1, (out[k] ?? 0) + speech[k]);
      }
      return out;
    };

    return {
      getExpressionData,
      setExpression: (expr) => {
        speechRef.current = expr;
      },
      setBase: (expr) => {
        baseTargetRef.current = expr ?? {};
      },
      clear: () => {
        speechRef.current = null;
      },
    };
  }, []);
}
