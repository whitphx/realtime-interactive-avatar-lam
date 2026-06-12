/**
 * Mints a short-lived ephemeral token for an OpenAI Realtime session.
 *
 * Kept transport-agnostic on purpose: it takes an API key + config and returns
 * a plain object. The Vite dev middleware (vite-token-plugin.ts) is the only
 * adapter today; the same function lifts unchanged into a serverless function
 * when the reconstruction/runtime backend gets stood up for scale.
 *
 * Endpoint + payload per the OpenAI Realtime WebRTC guide:
 * https://developers.openai.com/api/docs/guides/realtime-webrtc
 */

const CLIENT_SECRETS_URL = "https://api.openai.com/v1/realtime/client_secrets";

export const DEFAULT_MODEL = "gpt-realtime-2";
export const DEFAULT_VOICE = "marin";

/**
 * The assistant's behaviour and the one tool it can call. Owned by the server
 * so the client can't tamper with the system prompt. The `set_emotion` tool is
 * the data-channel seam the avatar will react to in Phase 4 — for now the
 * client just surfaces the calls.
 */
const INSTRUCTIONS = [
  "You are a warm, concise conversational companion rendered as an on-screen avatar.",
  "Keep replies short and natural — this is a spoken conversation, not an essay.",
  "Whenever your emotional tone shifts, call set_emotion so your face can match your voice.",
].join(" ");

const SET_EMOTION_TOOL = {
  type: "function",
  name: "set_emotion",
  description:
    "Set the avatar's facial expression to match your current emotional tone. Call this whenever your mood shifts.",
  parameters: {
    type: "object",
    properties: {
      emotion: {
        type: "string",
        enum: ["neutral", "happy", "sad", "angry", "surprised", "thinking"],
        description: "The emotion to display.",
      },
      intensity: {
        type: "number",
        minimum: 0,
        maximum: 1,
        description: "How strongly to express it, 0–1.",
      },
    },
    required: ["emotion"],
  },
} as const;

export interface MintTokenConfig {
  apiKey: string;
  model?: string;
  voice?: string;
}

export interface MintedToken {
  /** The ephemeral key the browser uses to authenticate the SDP exchange. */
  value: string;
  model: string;
  expiresAt: number | null;
}

export async function mintRealtimeToken(
  config: MintTokenConfig,
): Promise<MintedToken> {
  const model = config.model ?? DEFAULT_MODEL;
  const voice = config.voice ?? DEFAULT_VOICE;

  const res = await fetch(CLIENT_SECRETS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      session: {
        type: "realtime",
        model,
        instructions: INSTRUCTIONS,
        audio: { output: { voice } },
        tools: [SET_EMOTION_TOOL],
        tool_choice: "auto",
      },
    }),
  });

  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`client_secrets ${res.status}: ${detail}`);
  }

  const data = (await res.json()) as {
    value?: string;
    expires_at?: number;
    client_secret?: { value?: string; expires_at?: number };
  };

  // The GA shape returns `value` at the top level; tolerate the nested
  // `client_secret` shape some SDK versions still emit.
  const value = data.value ?? data.client_secret?.value;
  if (!value) {
    throw new Error("client_secrets response missing ephemeral token value");
  }

  return {
    value,
    model,
    expiresAt: data.expires_at ?? data.client_secret?.expires_at ?? null,
  };
}
