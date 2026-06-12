import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Orchestrates single-photo → LAM avatar reconstruction. Deliberately a thin
 * orchestrator: validate → content-hash → cache → forward to a pluggable GPU
 * backend → store. The heavy LAM inference lives behind `inferenceUrl` (a
 * self-hosted `app_lam.py`, a Modal endpoint, etc.), so it swaps without
 * touching this code — the scaling seam from the design.
 *
 * Backend contract: POST the raw image bytes (Content-Type: image/*) to
 * `inferenceUrl`; receive the LAM avatar `.zip` (the asset LAM_WebRender loads).
 *
 * Caching is content-addressed: the same photo never reconstructs twice.
 */

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB — single portrait photo

export class ReconstructError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ReconstructError";
    this.status = status;
  }
}

export interface ReconstructConfig {
  /** GPU backend that maps image bytes → LAM `.zip`. Unset → 503. */
  inferenceUrl?: string;
  /** Directory cached `.zip` assets are written to and served from. */
  cacheDir: string;
}

export interface ReconstructResult {
  hash: string;
  /** Public URL the browser loads the asset from. */
  assetUrl: string;
  cached: boolean;
}

export function assetUrlForHash(hash: string): string {
  return `/avatar/cache/${hash}.zip`;
}

export async function reconstruct(
  image: Buffer,
  contentType: string,
  cfg: ReconstructConfig,
): Promise<ReconstructResult> {
  if (!contentType.startsWith("image/")) {
    throw new ReconstructError(415, `expected an image, got "${contentType}"`);
  }
  if (image.byteLength === 0) {
    throw new ReconstructError(400, "empty image body");
  }
  if (image.byteLength > MAX_IMAGE_BYTES) {
    throw new ReconstructError(413, "image exceeds 10 MB");
  }

  const hash = createHash("sha256").update(image).digest("hex").slice(0, 32);
  const assetUrl = assetUrlForHash(hash);
  const cachePath = join(cfg.cacheDir, `${hash}.zip`);

  // Content-addressed cache hit: same photo, skip the GPU round trip.
  try {
    await readFile(cachePath);
    return { hash, assetUrl, cached: true };
  } catch {
    /* not cached yet — reconstruct below */
  }

  if (!cfg.inferenceUrl) {
    throw new ReconstructError(
      503,
      "reconstruction backend not configured (set LAM_INFERENCE_URL)",
    );
  }

  let res: Response;
  try {
    res = await fetch(cfg.inferenceUrl, {
      method: "POST",
      headers: { "Content-Type": contentType },
      body: image,
    });
  } catch (err) {
    throw new ReconstructError(
      502,
      `reconstruction backend unreachable: ${(err as Error).message}`,
    );
  }
  if (!res.ok) {
    throw new ReconstructError(
      502,
      `reconstruction backend ${res.status}: ${await res.text().catch(() => "")}`,
    );
  }

  const zip = Buffer.from(await res.arrayBuffer());
  await mkdir(cfg.cacheDir, { recursive: true });
  await writeFile(cachePath, zip);

  return { hash, assetUrl, cached: false };
}

/** Reads a cached asset by hash; returns null if absent. */
export async function readCachedAsset(
  hash: string,
  cacheDir: string,
): Promise<Buffer | null> {
  // Guard against path traversal — hashes are hex only.
  if (!/^[0-9a-f]{1,64}$/.test(hash)) return null;
  try {
    return await readFile(join(cacheDir, `${hash}.zip`));
  } catch {
    return null;
  }
}
