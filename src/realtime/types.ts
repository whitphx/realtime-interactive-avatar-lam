export type SessionStatus = "idle" | "connecting" | "connected" | "error";

export interface TranscriptEntry {
  id: string;
  role: "assistant";
  text: string;
  done: boolean;
}

export type Emotion =
  | "neutral"
  | "happy"
  | "sad"
  | "angry"
  | "surprised"
  | "thinking";

export interface EmotionCue {
  emotion: Emotion;
  intensity: number;
}

/** Matches LAM_WebRender's TYVoiceChatState — drives its built-in body animations. */
export type ChatState = "Idle" | "Listening" | "Responding" | "Thinking";
