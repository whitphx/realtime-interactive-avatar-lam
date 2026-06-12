import type { Plugin } from "vite";
import { WebSocketServer } from "ws";

const MOCK_PATH = "/audio2exp-mock";
const FPS = 30;

// ARKit indices we animate (order per src/avatar/arkit.ts).
const JAW_OPEN = 24;
const MOUTH_FUNNEL = 31;
const EYE_BLINK_L = 8;
const EYE_BLINK_R = 9;

/**
 * Dev-only stand-in for the LAM_Audio2Expression GPU service. Emits synthetic
 * ARKit frames (an oscillating mouth + periodic blink) so the client transport
 * and avatar drive can be verified end-to-end without a GPU. Ignores the audio
 * content but counts received bytes to confirm the upstream PCM path works.
 *
 * Point VITE_AUDIO2EXP_WS_URL at ws://localhost:<port>/audio2exp-mock.
 */
export function mockAudio2Exp(): Plugin {
  return {
    name: "mock-audio2exp",
    configureServer(server) {
      const wss = new WebSocketServer({ noServer: true });

      server.httpServer?.on("upgrade", (req, socket, head) => {
        // Only claim our path; leave Vite's HMR upgrades alone.
        if (!req.url || !req.url.startsWith(MOCK_PATH)) return;
        wss.handleUpgrade(req, socket, head, (ws) => {
          let t = 0;
          let audioBytes = 0;
          const timer = setInterval(() => {
            const weights = new Array(52).fill(0);
            const open = Math.sin(t * 2 * Math.PI * 3) * 0.5 + 0.5; // ~3 Hz
            weights[JAW_OPEN] = open;
            weights[MOUTH_FUNNEL] = open * 0.3;
            if (Math.floor(t * 2) % 5 === 0) {
              weights[EYE_BLINK_L] = weights[EYE_BLINK_R] = 1;
            }
            ws.send(JSON.stringify({ type: "expression", weights }));
            t += 1 / FPS;
          }, 1000 / FPS);

          ws.on("message", (data: Buffer) => {
            audioBytes += data.length;
          });
          ws.on("close", () => {
            clearInterval(timer);
            server.config.logger.info(
              `[mock-audio2exp] connection closed, received ${audioBytes} audio bytes`,
            );
          });
        });
      });
    },
  };
}
