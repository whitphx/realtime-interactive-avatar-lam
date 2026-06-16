"""
LAM_Audio2Expression streaming service — WebSocket wrapper.

Bridges the browser client (src/realtime/audio2expression.ts) to LAM's streaming
audio-to-ARKit model. Protocol (must match the client + the dev mock):

  client → server:  one JSON text frame {"type":"config","sampleRate":16000,
                    "channels":1,"format":"pcm_s16le"}, then binary PCM frames.
  server → client:  JSON text frames {"type":"expression","weights":[...52]}.

The WebSocket plumbing, framing, and 1 s chunking are real. The model wrapper is
written against LAM_Audio2Expression's actual streaming API (see
inference_streaming_audio.py) but CANNOT be exercised in this repo's CI — it needs
a GPU, the weights, and that repo importable. Run with A2E_STUB=1 to serve a
neutral face for pure connectivity testing without the model.

Streaming API (from inference_streaming_audio.py):
  infer = INFER.build(dict(type=cfg.infer.type, cfg=cfg)); infer.model.eval()
  output, context = infer.infer_streaming_audio(audio_1s_16k, 16000, context)
  # output["expression"]: (n_frames≈30, 52) ARKit weights, order = ARKitBlendShape

Deploy: see docs/gpu-deployment.md.
"""

from __future__ import annotations

import json
import logging
import os

import numpy as np
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("audio2exp")

app = FastAPI()

TARGET_RATE = 16000
CHUNK_SECONDS = 1.0  # LAM streaming consumes 1 s chunks (gap=16000) → ~30 frames
CHUNK_SAMPLES = int(TARGET_RATE * CHUNK_SECONDS)


class Audio2ExpressionModel:
    """Wraps LAM_Audio2Expression streaming inference.

    Mirrors LAM_Audio2Expression/inference_streaming_audio.py. Requires that repo
    importable (run uvicorn from its root, or set PYTHONPATH) and the extracted
    streaming weights present. The config-loading boilerplate may differ slightly
    by checkout — the load + per-chunk call are the stable surface.
    """

    def __init__(self) -> None:
        from engines.infer import INFER  # noqa: PLC0415
        from models.utils import ARKitBlendShape  # noqa: PLC0415
        from utils.config import Config  # noqa: PLC0415

        cfg = Config.fromfile("configs/lam_audio2exp_config_streaming.py")
        cfg.infer.weight = os.environ.get(
            "A2E_WEIGHT", "pretrained_models/LAM_audio2exp_streaming.tar"
        )
        self.infer = INFER.build(dict(type=cfg.infer.type, cfg=cfg))
        self.infer.model.eval()
        # Output column order. Must match src/avatar/arkit.ts ARKIT_BLENDSHAPES —
        # verify once; remap here if a future weights release reorders them.
        self.arkit_names = list(ARKitBlendShape)

    def new_context(self) -> object | None:
        return None

    def infer_chunk(
        self, audio_16k: np.ndarray, context: object | None
    ) -> tuple[np.ndarray, object | None]:
        output, context = self.infer.infer_streaming_audio(
            audio_16k, TARGET_RATE, context
        )
        return output["expression"], context  # (n_frames, 52)


class StubModel:
    """Neutral-face fallback (A2E_STUB=1) — exercises the WS path without a GPU."""

    def new_context(self) -> object | None:
        return None

    def infer_chunk(
        self, audio_16k: np.ndarray, context: object | None
    ) -> tuple[np.ndarray, object | None]:
        return np.zeros((30, 52), dtype=np.float32), context


def build_model() -> Audio2ExpressionModel | StubModel:
    if os.environ.get("A2E_STUB"):
        log.warning("A2E_STUB set — serving neutral expressions, no model loaded")
        return StubModel()
    return Audio2ExpressionModel()


model = build_model()


def pcm_s16le_to_float32(buf: bytes) -> np.ndarray:
    return np.frombuffer(buf, dtype="<i2").astype(np.float32) / 32768.0


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket) -> None:
    await ws.accept()
    buffer = np.zeros(0, dtype=np.float32)
    context = model.new_context()
    try:
        while True:
            msg = await ws.receive()
            if (text := msg.get("text")) is not None:
                log.info("client config: %s", json.loads(text))
                continue
            data = msg.get("bytes")
            if data is None:
                continue

            buffer = np.concatenate([buffer, pcm_s16le_to_float32(data)])
            # Run inference whenever a full 1 s chunk is buffered.
            while buffer.shape[0] >= CHUNK_SAMPLES:
                chunk, buffer = buffer[:CHUNK_SAMPLES], buffer[CHUNK_SAMPLES:]
                frames, context = model.infer_chunk(chunk, context)
                for weights in np.asarray(frames).tolist():
                    await ws.send_text(
                        json.dumps({"type": "expression", "weights": weights})
                    )
    except WebSocketDisconnect:
        log.info("client disconnected")
