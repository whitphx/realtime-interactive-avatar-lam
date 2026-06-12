import { useState } from "react";
import { AvatarStage } from "./avatar/AvatarStage";
import { OutputLevelMeter } from "./avatar/OutputLevelMeter";
import { useReconstruction } from "./avatar/useReconstruction";
import { useRealtimeSession } from "./realtime/useRealtimeSession";
import "./App.css";

const STATUS_LABEL: Record<string, string> = {
  idle: "Idle",
  connecting: "Connecting…",
  connected: "Live",
  error: "Error",
};

const DEFAULT_ASSET_URL = import.meta.env.VITE_AVATAR_ASSET_URL ?? null;

function App() {
  const {
    status,
    error,
    transcript,
    emotion,
    connect,
    disconnect,
    getOutputLevel,
  } = useRealtimeSession();

  const [assetUrl, setAssetUrl] = useState<string | null>(DEFAULT_ASSET_URL);
  const reconstruction = useReconstruction();

  const isLive = status === "connected";
  const isBusy = status === "connecting";

  async function onPhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await reconstruction.reconstruct(file);
    if (url) setAssetUrl(url);
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>Realtime Interactive Avatar</h1>
        <p className="subtitle">Phase 2 — reconstruct from a photo &amp; talk</p>
      </header>

      <main className="app-main">
        <section className="stage-pane" aria-label="Avatar">
          <AvatarStage key={assetUrl ?? "none"} assetUrl={assetUrl} />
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
            {reconstruction.status === "done" && (
              <span className="upload-status">
                Ready{reconstruction.cached ? " (cached)" : ""}
              </span>
            )}
            {reconstruction.status === "error" && (
              <span className="upload-status error-line" role="alert">
                {reconstruction.error}
              </span>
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
