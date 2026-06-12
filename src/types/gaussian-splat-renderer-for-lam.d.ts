/**
 * Minimal ambient types for `gaussian-splat-renderer-for-lam` (LAM_WebRender),
 * which ships no .d.ts. Covers only the surface we call. The per-frame ARKit
 * drive method is intentionally left as `unknown` extras until Phase 3 pins it
 * down against the renderer source.
 */
declare module "gaussian-splat-renderer-for-lam" {
  export class GaussianSplatRenderer {
    static getInstance(
      dom: HTMLElement,
      assetPath: string,
    ): Promise<GaussianSplatRenderer>;
    dispose?(): void;
  }
}
