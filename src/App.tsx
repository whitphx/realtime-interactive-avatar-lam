import { useEffect, useMemo, useRef, useState } from "react";
import { AvatarStage } from "./avatar/AvatarStage";
import { emotionToExpression } from "./avatar/emotionExpressions";
import { OutputLevelMeter } from "./avatar/OutputLevelMeter";
import { useAvatarState } from "./avatar/useAvatarState";
import { playArkitSequence } from "./avatar/playArkitSequence";
import { useExpressionSource } from "./avatar/useExpressionSource";
import type { Emotion } from "./realtime/types";
import { useReconstruction } from "./avatar/useReconstruction";
import { Audio2ExpressionTransport } from "./realtime/audio2expression";
import { createSpeechLikeStream } from "./realtime/testTone";
import { useRealtimeSession } from "./realtime/useRealtimeSession";
import "./App.css";

const STATUS_LABEL: Record<string, string> = {
  idle: "Idle",
  connecting: "Connecting…",
  connected: "Live",
  error: "Error",
};

const DEFAULT_ASSET_URL = import.meta.env.VITE_AVATAR_ASSET_URL ?? null;
const TEST_EXPRESSION_URL = import.meta.env.VITE_EXPRESSION_TEST_URL as
  | string
  | undefined;
const AUDIO2EXP_WS_URL = import.meta.env.VITE_AUDIO2EXP_WS_URL as
  | string
  | undefined;

/** Avatar swaps can't hot-reload (singleton renderer), so reconstruct reloads. */
function initialAssetUrl(): string | null {
  return (
    new URLSearchParams(window.location.search).get("avatar") ??
    DEFAULT_ASSET_URL
  );
}

function App() {
  const {
    status,
    error,
    transcript,
    emotion,
    remoteStream,
    userSpeaking,
    connect,
    disconnect,
    getOutputLevel,
  } = useRealtimeSession();

  const [assetUrl] = useState<string | null>(initialAssetUrl);
  const reconstruction = useReconstruction();
  const expression = useExpressionSource();
  const transport = useMemo(
    () => new Audio2ExpressionTransport(expression),
    [expression],
  );

  const stopTestRef = useRef<(() => void) | null>(null);
  const [testing, setTesting] = useState(false);
  const lipTestRef = useRef<{ stop: () => void } | null>(null);
  const [lipTesting, setLipTesting] = useState(false);

  const isLive = status === "connected";
  const isBusy = status === "connecting";
  const avatar = useAvatarState(isLive, userSpeaking, getOutputLevel);
  const avatarStateLabel =
    avatar.state === "Responding" ? "Speaking" : avatar.state;

  // Live lip-sync: stream the assistant audio to the audio2expression service
  // and let the returned ARKit frames drive the face.
  useEffect(() => {
    if (!AUDIO2EXP_WS_URL || !isLive || !remoteStream) return;
    void transport.start(AUDIO2EXP_WS_URL, remoteStream);
    return () => transport.stop();
  }, [isLive, remoteStream, transport]);

  // Emotion: a set_emotion tool call sets the avatar's expression base, blended
  // under the lip-sync.
  useEffect(() => {
    expression.setBase(
      emotion ? emotionToExpression(emotion.emotion, emotion.intensity) : null,
    );
  }, [emotion, expression]);

  async function onPhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await reconstruction.reconstruct(file);
    if (!url) return;
    // The renderer is a singleton that ignores asset changes, so swap by
    // reloading the page with the new asset in the query string.
    const params = new URLSearchParams(window.location.search);
    params.set("avatar", url);
    window.location.search = params.toString();
  }

  async function toggleTestFace() {
    if (stopTestRef.current) {
      stopTestRef.current();
      stopTestRef.current = null;
      setTesting(false);
      return;
    }
    if (!TEST_EXPRESSION_URL) return;
    stopTestRef.current = await playArkitSequence(expression, TEST_EXPRESSION_URL, {
      loop: true,
    });
    setTesting(true);
  }

  async function toggleTestLipSync() {
    if (lipTestRef.current) {
      transport.stop();
      lipTestRef.current.stop();
      lipTestRef.current = null;
      setLipTesting(false);
      return;
    }
    if (!AUDIO2EXP_WS_URL) return;
    const tone = createSpeechLikeStream();
    lipTestRef.current = tone;
    await transport.start(AUDIO2EXP_WS_URL, tone.stream);
    setLipTesting(true);
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>Realtime Interactive Avatar</h1>
        <p className="subtitle">
          Talk to a photoreal avatar — reconstruct, lip-sync, emote
        </p>
      </header>

      <main className="app-main">
        <section className="stage-pane" aria-label="Avatar">
          <AvatarStage
            key={assetUrl ?? "none"}
            assetUrl={assetUrl}
            getExpressionData={expression.getExpressionData}
            getChatState={avatar.getChatState}
          />
          <span className="avatar-state" aria-live="polite">
            {avatarStateLabel}
          </span>
        </section>

        <section className="control-pane" aria-label="Session">
          <div className="upload-row">
            <label className="upload-label" htmlFor="photo-input">
              Avatar photo
            </label>
            <input
              id="photo-input"
              type="file"
              accept="image/*"
              onChange={onPhotoChange}
              disabled={reconstruction.status === "uploading"}
            />
            {reconstruction.status === "uploading" && (
              <span className="upload-status">Reconstructing…</span>
            )}
            {reconstruction.status === "error" && (
              <span className="upload-status error-line" role="alert">
                {reconstruction.error}
              </span>
            )}
            {TEST_EXPRESSION_URL && (
              <button
                type="button"
                className="test-face-btn"
                onClick={toggleTestFace}
                aria-pressed={testing}
              >
                {testing ? "Stop test" : "Test face"}
              </button>
            )}
            {AUDIO2EXP_WS_URL && (
              <button
                type="button"
                className="test-face-btn"
                onClick={toggleTestLipSync}
                aria-pressed={lipTesting}
              >
                {lipTesting ? "Stop lip-sync" : "Test lip-sync"}
              </button>
            )}
            {import.meta.env.DEV && (
              <label className="emotion-picker">
                <span className="sr-only">Preview emotion</span>
                <select
                  aria-label="Preview emotion"
                  defaultValue="neutral"
                  onChange={(e) =>
                    expression.setBase(
                      emotionToExpression(e.target.value as Emotion),
                    )
                  }
                >
                  {(
                    [
                      "neutral",
                      "happy",
                      "sad",
                      "angry",
                      "surprised",
                      "thinking",
                    ] as Emotion[]
                  ).map((em) => (
                    <option key={em} value={em}>
                      {em}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <div className="control-row">
            <button
              type="button"
              className="connect-btn"
              onClick={isLive || isBusy ? disconnect : connect}
              aria-pressed={isLive}
            >
              {isLive || isBusy ? "Disconnect" : "Connect & talk"}
            </button>
            <span
              className={`status-badge status-${status}`}
              role="status"
              aria-live="polite"
            >
              {STATUS_LABEL[status] ?? status}
            </span>
          </div>

          <div className="meter-row">
            <span className="meter-label">Output</span>
            <OutputLevelMeter getLevel={getOutputLevel} active={isLive} />
          </div>

          <p className="emotion-line">
            Emotion:{" "}
            <strong>
              {emotion
                ? `${emotion.emotion} (${emotion.intensity.toFixed(2)})`
                : "—"}
            </strong>
          </p>

          {error && (
            <p className="error-line" role="alert">
              {error}
            </p>
          )}

          <h2 className="transcript-heading">Transcript</h2>
          <ul className="transcript" aria-live="polite">
            {transcript.length === 0 ? (
              <li className="transcript-empty">
                {isLive ? "Listening…" : "Connect to start talking."}
              </li>
            ) : (
              transcript.map((entry) => (
                <li key={entry.id} className={entry.done ? "done" : "streaming"}>
                  {entry.text}
                </li>
              ))
            )}
          </ul>
        </section>
      </main>
    </div>
  );
}

export default App;
