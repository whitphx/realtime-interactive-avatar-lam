import { useCallback, useMemo, useRef } from "react";
import type { ArkitExpression } from "gaussian-splat-renderer-for-lam";

/**
 * Holds the avatar's current ARKit expression and exposes a STABLE
 * `getExpressionData` callback that LAM_WebRender polls every frame.
 *
 * Stability matters: `getExpressionData` is handed to the renderer once at
 * `getInstance` time, so it must read the latest frame through a ref rather than
 * close over changing state. Whatever produces frames — the audio2expression
 * transport (Phase 3), a canned sequence player, an emotion blend (Phase 4) —
 * just calls `setExpression`.
 */
export interface ExpressionSource {
  getExpressionData: () => ArkitExpression | undefined;
  setExpression: (expr: ArkitExpression | null) => void;
  clear: () => void;
}

export function useExpressionSource(): ExpressionSource {
  const frameRef = useRef<ArkitExpression | null>(null);

  const getExpressionData = useCallback(
    () => frameRef.current ?? undefined,
    [],
  );
  const setExpression = useCallback((expr: ArkitExpression | null) => {
    frameRef.current = expr;
  }, []);
  const clear = useCallback(() => {
    frameRef.current = null;
  }, []);

  return useMemo(
    () => ({ getExpressionData, setExpression, clear }),
    [getExpressionData, setExpression, clear],
  );
}
