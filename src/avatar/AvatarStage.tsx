import { useEffect, useRef, useState } from "react";
import { GaussianSplatRenderer } from "gaussian-splat-renderer-for-lam";

const ASSET_URL = import.meta.env.VITE_AVATAR_ASSET_URL ?? "/avatar/sample.zip";

type LoadState = "loading" | "ready" | "missing";

/**
 * Mounts LAM_WebRender and renders a static avatar head from a LAM `.zip` asset.
 *
 * Phase 1 scope: display only. The per-frame ARKit expression drive (fed by the
 * audio analyser in useRealtimeSession) lands in Phase 3 — `rendererRef` is the
 * handle that work will hang off.
 */
export function AvatarStage() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<GaussianSplatRenderer | null>(null);
  const [load, setLoad] = useState<LoadState>("loading");

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;

    async function mount(el: HTMLElement) {
      // Preflight: the renderer emits an unrecoverable console error if handed
      // anything that isn't a real zip, and a missing asset is answered by the
      // dev server's SPA fallback (HTTP 200, text/html). Detect that here and
      // show the setup state instead of letting the renderer choke on HTML.
      try {
        const res = await fetch(ASSET_URL, { method: "HEAD" });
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
        const renderer = await GaussianSplatRenderer.getInstance(el, ASSET_URL);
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

    void mount(container);

    return () => {
      cancelled = true;
      rendererRef.current?.dispose?.();
      rendererRef.current = null;
    };
  }, []);

  return (
    <div className="avatar-stage">
      <div ref={containerRef} className="avatar-canvas" aria-hidden={load !== "ready"} />
      {load !== "ready" && (
        <div className="avatar-overlay" role="status">
          {load === "loading" ? (
            <p>Loading avatar…</p>
          ) : (
            <div className="avatar-missing">
              <p>No avatar asset found.</p>
              <p>
                Drop a LAM <code>.zip</code> at <code>{ASSET_URL}</code> (see{" "}
                <code>public/avatar/README.md</code>).
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
