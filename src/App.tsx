import { AvatarStage } from "./avatar/AvatarStage";
import { OutputLevelMeter } from "./avatar/OutputLevelMeter";
import { useRealtimeSession } from "./realtime/useRealtimeSession";
import "./App.css";

const STATUS_LABEL: Record<string, string> = {
  idle: "Idle",
  connecting: "Connecting…",
  connected: "Live",
  error: "Error",
};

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

  const isLive = status === "connected";
  const isBusy = status === "connecting";

  return (
    <div className="app">
      <header className="app-header">
        <h1>Realtime Interactive Avatar</h1>
        <p className="subtitle">Phase 0 + 1 — voice loop &amp; static LAM head</p>
      </header>

      <main className="app-main">
        <section className="stage-pane" aria-label="Avatar">
          <AvatarStage />
        </section>

        <section className="control-pane" aria-label="Session">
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
