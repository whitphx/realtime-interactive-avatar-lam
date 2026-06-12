import { useCallback, useState } from "react";

export type ReconstructStatus = "idle" | "uploading" | "done" | "error";

interface ReconstructResponse {
  hash: string;
  assetUrl: string;
  cached: boolean;
}

/**
 * Uploads a single photo to the reconstruction service and returns the URL of
 * the generated LAM avatar asset. The image is sent as the raw request body
 * (Content-Type: image/*) — no multipart needed.
 */
export function useReconstruction() {
  const [status, setStatus] = useState<ReconstructStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [cached, setCached] = useState(false);

  const reconstruct = useCallback(
    async (file: File): Promise<string | null> => {
      setStatus("uploading");
      setError(null);
      try {
        const res = await fetch("/api/reconstruct", {
          method: "POST",
          headers: { "Content-Type": file.type || "application/octet-stream" },
          body: file,
        });
        if (!res.ok) {
          throw new Error(
            (await res.json().catch(() => null))?.error ??
              `reconstruct ${res.status}`,
          );
        }
        const data: ReconstructResponse = await res.json();
        setCached(data.cached);
        setStatus("done");
        return data.assetUrl;
      } catch (err) {
        setError((err as Error).message);
        setStatus("error");
        return null;
      }
    },
    [],
  );

  return { status, error, cached, reconstruct };
}
