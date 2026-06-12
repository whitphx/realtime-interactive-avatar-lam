import type { Plugin } from "vite";
import { mintRealtimeToken } from "./mint-token";

/**
 * Dev-only adapter exposing `POST /api/token`, which mints an ephemeral
 * Realtime token from the server-side OPENAI_API_KEY. In production this route
 * becomes a serverless function wrapping the same mintRealtimeToken() core.
 */
export function tokenEndpoint(env: Record<string, string>): Plugin {
  return {
    name: "realtime-token-endpoint",
    configureServer(server) {
      server.middlewares.use("/api/token", async (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end("Method Not Allowed");
          return;
        }

        const apiKey = env.OPENAI_API_KEY;
        if (!apiKey) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({ error: "OPENAI_API_KEY is not set (see .env.example)" }),
          );
          return;
        }

        try {
          const token = await mintRealtimeToken({
            apiKey,
            model: env.OPENAI_REALTIME_MODEL || undefined,
            voice: env.OPENAI_REALTIME_VOICE || undefined,
          });
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(token));
        } catch (err) {
          res.statusCode = 502;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: (err as Error).message }));
        }
      });
    },
  };
}
