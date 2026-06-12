import { useEffect, useRef, useState } from "react";
import { GaussianSplatRenderer } from "gaussian-splat-renderer-for-lam";

type LoadState = "empty" | "loading" | "ready" | "missing";

/**
 * Mounts LAM_WebRender and renders a static avatar head from a LAM `.zip`.
 *
 * `assetUrl` is dynamic — it changes when a photo is reconstructed (Phase 2).
 * The parent remounts this via `key={assetUrl}`, so each asset gets a fresh
 * mount and the baseline load state comes from the useState initializer (no
 * synchronous setState in the effect). Phase 1 scope is still display only; the
 * per-frame ARKit expression drive (fed by the audio analyser) lands in Phase 3,
 * which `rendererRef` is the handle for.
 */
export function AvatarStage({
  assetUrl,
  getExpressionData,
  getChatState,
}: {
  assetUrl: string | null;
  /** Polled by the renderer each frame for ARKit weights (lip-sync/expression). */
  getExpressionData?: () => Record<string, number> | undefined;
  /** Polled by the renderer each frame for the conversational state (animations). */
  getChatState?: () => string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<GaussianSplatRenderer | null>(null);
  const [load, setLoad] = useState<LoadState>(assetUrl ? "loading" : "empty");

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !assetUrl) return;
    let cancelled = false;

    async function mount(el: HTMLElement, url: string) {
      // Preflight: the renderer emits an unrecoverable console error if handed
      // anything that isn't a real zip, and a missing asset is answered by the
      // dev server's SPA fallback (HTTP 200, text/html). Detect that here and
      // show the setup state instead of letting the renderer choke on HTML.
      try {
        const res = await fetch(url, { method: "HEAD" });
        const type = res.headers.get("content-type") ?? "";
        if (!res.ok || type.includes("text/html")) {
          if (!cancelled) setLoad("missing");
          return;
        }
      } catch {
        if (!cancelled) setLoad("missing");
        return;
      }

      try {
        const renderer = await GaussianSplatRenderer.getInstance(el, url, {
          getExpressionData,
          getChatState,
        });
        // getInstance resolves `undefined` on an asset it can't parse (rather
        // than rejecting), so a null renderer is also the "missing" state.
        if (cancelled) {
          renderer?.dispose?.();
          return;
        }
        if (!renderer) {
          setLoad("missing");
          return;
        }
        rendererRef.current = renderer;
        setLoad("ready");
      } catch (err) {
        console.warn("[AvatarStage] failed to load avatar asset:", err);
        if (!cancelled) setLoad("missing");
      }
    }

    void mount(container, assetUrl);

    return () => {
      cancelled = true;
      rendererRef.current?.dispose?.();
      rendererRef.current = null;
    };
  }, [assetUrl, getExpressionData, getChatState]);

  return (
    <div className="avatar-stage">
      <div
        ref={containerRef}
        className="avatar-canvas"
        aria-hidden={load !== "ready"}
      />
      {load !== "ready" && (
        <div className="avatar-overlay" role="status">
          {load === "loading" && <p>Generating avatar…</p>}
          {load === "empty" && (
            <p>Upload a photo to generate your avatar.</p>
          )}
          {load === "missing" && (
            <div className="avatar-missing">
              <p>Couldn't load the avatar asset.</p>
              <p>It may not be a valid LAM model (see public/avatar/README.md).</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
