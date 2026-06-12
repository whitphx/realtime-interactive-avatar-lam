import type { IncomingMessage } from "node:http";
import { join } from "node:path";
import type { Plugin } from "vite";
import {
  ReconstructError,
  readCachedAsset,
  reconstruct,
} from "./reconstruct";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    total += (chunk as Buffer).length;
    if (total > MAX_IMAGE_BYTES) {
      throw new ReconstructError(413, "image exceeds 10 MB");
    }
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

/**
 * Dev adapter for the reconstruction service: `POST /api/reconstruct` (raw image
 * body → cached LAM `.zip`, returns `{ assetUrl, cached }`) and
 * `GET /avatar/cache/<hash>.zip` (streams the cached asset). In production both
 * become serverless routes over the same reconstruct() core.
 */
export function reconstructEndpoint(env: Record<string, string>): Plugin {
  const cacheDir = join(process.cwd(), ".cache", "avatars");

  return {
    name: "reconstruction-endpoint",
    configureServer(server) {
      server.middlewares.use("/api/reconstruct", async (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end("Method Not Allowed");
          return;
        }
        try {
          const image = await readBody(req);
          const result = await reconstruct(
            image,
            req.headers["content-type"] ?? "",
            { inferenceUrl: env.LAM_INFERENCE_URL || undefined, cacheDir },
          );
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(result));
        } catch (err) {
          const status = err instanceof ReconstructError ? err.status : 500;
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: (err as Error).message }));
        }
      });

      server.middlewares.use("/avatar/cache", async (req, res) => {
        const hash = (req.url ?? "").replace(/^\//, "").replace(/\.zip$/, "");
        const asset = await readCachedAsset(hash, cacheDir);
        if (!asset) {
          res.statusCode = 404;
          res.end("Not Found");
          return;
        }
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/zip");
        res.end(asset);
      });
    },
  };
}
