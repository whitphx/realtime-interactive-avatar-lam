/**
 * Minimal ambient types for `gaussian-splat-renderer-for-lam` (LAM_WebRender),
 * which ships no .d.ts. Surface confirmed against the package's bundled
 * sourcemap (src/render.ts). The renderer polls `getExpressionData` every frame
 * for the current ARKit blendshape weights — that's the lip-sync drive seam.
 */
declare module "gaussian-splat-renderer-for-lam" {
  /** ARKit blendshape name → weight (0–1). See ARKIT_BLENDSHAPES. */
  export type ArkitExpression = Record<string, number>;

  export interface RendererOptions {
    /** Polled each frame; return the current ARKit weights to apply. */
    getExpressionData?: () => ArkitExpression | undefined;
    /** Polled each frame; returns a chat state string for idle animations. */
    getChatState?: () => string;
    loadProgress?: (percent: number) => void;
    downloadProgress?: (percent: number) => void;
    backgroundColor?: string;
    alpha?: number;
  }

  export class GaussianSplatRenderer {
    /** Resolves `undefined` on failure (the impl swallows load errors). */
    static getInstance(
      dom: HTMLElement,
      assetPath: string,
      options?: RendererOptions,
    ): Promise<GaussianSplatRenderer | undefined>;
    dispose(): void;
  }
}
