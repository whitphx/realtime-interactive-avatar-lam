import type { ExpressionSource } from "../avatar/useExpressionSource";
import { weightsToExpression } from "../avatar/arkit";

const TARGET_RATE = 16000;
const SEND_INTERVAL_MS = 100; // batch ~100ms of audio per WS message

/**
 * Streams audio to a LAM_Audio2Expression service over WebSocket and feeds the
 * returned ARKit frames into an ExpressionSource, driving the avatar's face.
 *
 * Direction-independent: the receive→drive path works even without an outgoing
 * stream, which lets a mock service drive the avatar for testing. In production
 * the stream is the OpenAI Realtime output track; in dev it can be a synthetic
 * oscillator (see the "Test lip-sync" affordance).
 *
 * Protocol — client→server: a JSON `{type:"config",...}` then binary PCM
 * (16 kHz mono s16le). server→client: JSON `{type:"expression",weights:[52]}`.
 */
export class Audio2ExpressionTransport {
  private ws: WebSocket | null = null;
  private ctx: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private pending: Float32Array[] = [];
  private pendingLen = 0;
  private readonly expression: ExpressionSource;

  constructor(expression: ExpressionSource) {
    this.expression = expression;
  }

  async start(wsUrl: string, stream: MediaStream | null): Promise<void> {
    this.stop();

    const ws = new WebSocket(wsUrl);
    ws.binaryType = "arraybuffer";
    this.ws = ws;

    ws.addEventListener("message", (e) => this.onMessage(e));
    ws.addEventListener("error", () => this.expression.clear());

    if (stream) {
      ws.addEventListener("open", () => {
        ws.send(
          JSON.stringify({
            type: "config",
            sampleRate: TARGET_RATE,
            channels: 1,
            format: "pcm_s16le",
          }),
        );
        void this.startCapture(stream);
      });
    }
  }

  stop(): void {
    this.node?.disconnect();
    this.source?.disconnect();
    void this.ctx?.close();
    this.ws?.close();
    this.node = this.source = null;
    this.ctx = null;
    this.ws = null;
    this.pending = [];
    this.pendingLen = 0;
    this.expression.clear();
  }

  private onMessage(e: MessageEvent): void {
    if (typeof e.data !== "string") return;
    let msg: { type?: string; weights?: number[] };
    try {
      msg = JSON.parse(e.data);
    } catch {
      return;
    }
    if (msg.type === "expression" && Array.isArray(msg.weights)) {
      this.expression.setExpression(weightsToExpression(msg.weights));
    } else if (msg.type === "idle") {
      this.expression.clear();
    }
  }

  private async startCapture(stream: MediaStream): Promise<void> {
    const ctx = new AudioContext();
    this.ctx = ctx;
    await ctx.audioWorklet.addModule("/pcm-capture-worklet.js");

    this.source = ctx.createMediaStreamSource(stream);
    this.node = new AudioWorkletNode(ctx, "pcm-capture");
    this.source.connect(this.node);

    const batchSamples = Math.floor((ctx.sampleRate * SEND_INTERVAL_MS) / 1000);
    this.node.port.onmessage = (e) => {
      const frame = e.data as Float32Array;
      this.pending.push(frame);
      this.pendingLen += frame.length;
      if (this.pendingLen >= batchSamples) this.flush(ctx.sampleRate);
    };
  }

  private flush(srcRate: number): void {
    if (this.ws?.readyState !== WebSocket.OPEN) {
      this.pending = [];
      this.pendingLen = 0;
      return;
    }
    const merged = new Float32Array(this.pendingLen);
    let off = 0;
    for (const f of this.pending) {
      merged.set(f, off);
      off += f.length;
    }
    this.pending = [];
    this.pendingLen = 0;
    this.ws.send(downsampleToInt16(merged, srcRate, TARGET_RATE));
  }
}

/** Linear-resample mono Float32 to `dstRate` and pack as little-endian s16. */
function downsampleToInt16(
  input: Float32Array,
  srcRate: number,
  dstRate: number,
): ArrayBuffer {
  const ratio = srcRate / dstRate;
  const outLen = Math.floor(input.length / ratio);
  const out = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const s = Math.max(-1, Math.min(1, input[Math.floor(i * ratio)]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out.buffer;
}
