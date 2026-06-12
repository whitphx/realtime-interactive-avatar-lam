import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatState } from "../realtime/types";

const SPEAKING_THRESHOLD = 0.08; // output RMS above this = assistant speaking
const POLL_MS = 120;

/**
 * Derives the avatar's conversational state and exposes a STABLE `getChatState`
 * that LAM_WebRender polls to crossfade its built-in idle/listen/speak body
 * animations.
 *
 *  - not connected            → Idle
 *  - user speaking (barge-in) → Listening (immediately)
 *  - assistant audio active   → Responding
 *  - otherwise (connected)    → Listening
 */
export function useAvatarState(
  connected: boolean,
  userSpeaking: boolean,
  getOutputLevel: () => number,
): { getChatState: () => ChatState; state: ChatState } {
  const stateRef = useRef<ChatState>("Idle");
  const [state, setState] = useState<ChatState>("Idle");

  const set = useCallback((next: ChatState) => {
    if (next !== stateRef.current) {
      stateRef.current = next;
      setState(next);
    }
  }, []);

  useEffect(() => {
    if (!connected) {
      set("Idle");
      return;
    }
    if (userSpeaking) {
      set("Listening");
      return;
    }
    set("Listening");
    const id = setInterval(() => {
      set(getOutputLevel() > SPEAKING_THRESHOLD ? "Responding" : "Listening");
    }, POLL_MS);
    return () => clearInterval(id);
  }, [connected, userSpeaking, getOutputLevel, set]);

  const getChatState = useCallback(() => stateRef.current, []);
  return { getChatState, state };
}
