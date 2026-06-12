import { useCallback, useEffect, useRef, useState } from "react";
import type { EmotionCue, SessionStatus, TranscriptEntry } from "./types";

const CALLS_URL = "https://api.openai.com/v1/realtime/calls";

interface MintedToken {
  value: string;
  model: string;
  expiresAt: number | null;
}

/**
 * Owns the browser side of an OpenAI Realtime session over WebRTC:
 * mic in, assistant audio out, and the `oai-events` data channel.
 *
 * Beyond the voice loop it exposes two seams the avatar consumes:
 *  - getOutputLevel(): live RMS of the assistant audio (drives the level meter
 *    today; the same AnalyserNode tap feeds the audio2expression model in Phase 3).
 *  - emotion: the latest set_emotion tool call (Phase 4 will map this onto the
 *    avatar's expression; for now it's surfaced in the UI).
 */
export function useRealtimeSession() {
  const [status, setStatus] = useState<SessionStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [emotion, setEmotion] = useState<EmotionCue | null>(null);
  // The assistant audio track, exposed so the audio2expression transport can
  // tap the same stream that drives playback.
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  // Server-VAD: true while the user is speaking (drives barge-in → Listening).
  const [userSpeaking, setUserSpeaking] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const levelBufRef = useRef<Float32Array<ArrayBuffer> | null>(null);

  const disconnect = useCallback(() => {
    dcRef.current?.close();
    dcRef.current = null;

    pcRef.current?.getSenders().forEach((s) => s.track?.stop());
    pcRef.current?.close();
    pcRef.current = null;

    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;

    void audioCtxRef.current?.close();
    audioCtxRef.current = null;
    analyserRef.current = null;

    if (audioElRef.current) {
      audioElRef.current.srcObject = null;
      audioElRef.current.remove();
      audioElRef.current = null;
    }

    setRemoteStream(null);
    setUserSpeaking(false);
    setStatus("idle");
  }, []);

  // Tear the session down if the component unmounts mid-call.
  useEffect(() => disconnect, [disconnect]);

  const handleEvent = useCallback((raw: string) => {
    let event: { type?: string; [k: string]: unknown };
    try {
      event = JSON.parse(raw);
    } catch {
      return;
    }
    const type = event.type ?? "";

    // Assistant speech transcript. Field names differ slightly across API
    // revisions (audio_transcript vs output_audio_transcript), so match the suffix.
    if (type.endsWith("audio_transcript.delta")) {
      const delta = String(event.delta ?? "");
      const id = String(event.response_id ?? event.item_id ?? "current");
      setTranscript((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.id === id && !last.done) {
          return [...prev.slice(0, -1), { ...last, text: last.text + delta }];
        }
        return [...prev, { id, role: "assistant", text: delta, done: false }];
      });
      return;
    }
    if (type.endsWith("audio_transcript.done")) {
      setTranscript((prev) =>
        prev.map((e, i) =>
          i === prev.length - 1 ? { ...e, done: true } : e,
        ),
      );
      return;
    }

    // Server-VAD barge-in: the user started/stopped talking.
    if (type === "input_audio_buffer.speech_started") {
      setUserSpeaking(true);
      return;
    }
    if (type === "input_audio_buffer.speech_stopped") {
      setUserSpeaking(false);
      return;
    }

    // set_emotion tool call → surface the cue (Phase 4 drives the face from it).
    if (type === "response.function_call_arguments.done") {
      if (event.name !== "set_emotion") return;
      try {
        const args = JSON.parse(String(event.arguments ?? "{}"));
        setEmotion({
          emotion: args.emotion ?? "neutral",
          intensity: typeof args.intensity === "number" ? args.intensity : 1,
        });
      } catch {
        /* ignore malformed arguments */
      }
      return;
    }

    if (type === "error") {
      const message =
        (event.error as { message?: string } | undefined)?.message ??
        "Realtime API error";
      setError(message);
    }
  }, []);

  const connect = useCallback(async () => {
    if (status === "connecting" || status === "connected") return;
    setError(null);
    setTranscript([]);
    setEmotion(null);
    setStatus("connecting");

    try {
      const tokenRes = await fetch("/api/token", { method: "POST" });
      if (!tokenRes.ok) {
        throw new Error(
          (await tokenRes.json().catch(() => null))?.error ??
            `token endpoint ${tokenRes.status}`,
        );
      }
      const token: MintedToken = await tokenRes.json();

      const pc = new RTCPeerConnection();
      pcRef.current = pc;

      // Assistant audio: play it, and tap it for the lip-sync analyser.
      const audioEl = document.createElement("audio");
      audioEl.autoplay = true;
      audioElRef.current = audioEl;
      pc.ontrack = (e) => {
        const [stream] = e.streams;
        audioEl.srcObject = stream;
        setRemoteStream(stream);

        const ctx = new AudioContext();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        source.connect(analyser);
        audioCtxRef.current = ctx;
        analyserRef.current = analyser;
        levelBufRef.current = new Float32Array(analyser.fftSize);
      };

      pc.onconnectionstatechange = () => {
        const s = pc.connectionState;
        if (s === "connected") setStatus("connected");
        if (s === "failed" || s === "disconnected") {
          setError(`peer connection ${s}`);
          setStatus("error");
        }
      };

      // Microphone in.
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = mic;
      pc.addTrack(mic.getTracks()[0], mic);

      // Events channel (transcripts, tool calls).
      const dc = pc.createDataChannel("oai-events");
      dcRef.current = dc;
      dc.addEventListener("message", (e) => handleEvent(e.data));

      // SDP offer/answer exchange. The model + session config are baked into
      // the ephemeral token, so the call endpoint needs only the bearer.
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const sdpRes = await fetch(CALLS_URL, {
        method: "POST",
        body: offer.sdp,
        headers: {
          Authorization: `Bearer ${token.value}`,
          "Content-Type": "application/sdp",
        },
      });
      if (!sdpRes.ok) {
        throw new Error(`SDP exchange ${sdpRes.status}: ${await sdpRes.text()}`);
      }
      await pc.setRemoteDescription({
        type: "answer",
        sdp: await sdpRes.text(),
      });
    } catch (err) {
      // disconnect() resets status to "idle"; set the error state after it so
      // the "Error" badge and message survive the teardown.
      disconnect();
      setError((err as Error).message);
      setStatus("error");
    }
  }, [status, handleEvent, disconnect]);

  /** Live 0–1 RMS level of the assistant audio. 0 when no audio is flowing. */
  const getOutputLevel = useCallback(() => {
    const analyser = analyserRef.current;
    const buf = levelBufRef.current;
    if (!analyser || !buf) return 0;
    analyser.getFloatTimeDomainData(buf);
    let sumSq = 0;
    for (let i = 0; i < buf.length; i++) sumSq += buf[i] * buf[i];
    const rms = Math.sqrt(sumSq / buf.length);
    return Math.min(1, rms * 4); // scale: speech RMS is small, lift it into 0–1
  }, []);

  return {
    status,
    error,
    transcript,
    emotion,
    remoteStream,
    userSpeaking,
    connect,
    disconnect,
    getOutputLevel,
  };
}
