"""
LAM_Audio2Expression streaming service — WebSocket wrapper.

Bridges the browser client (src/realtime/audio2expression.ts) to LAM's streaming
audio-to-ARKit model. Protocol (must match the client + the dev mock):

  client → server:  one JSON text frame {"type":"config","sampleRate":16000,
                    "channels":1,"format":"pcm_s16le"}, then binary PCM frames.
  server → client:  JSON text frames {"type":"expression","weights":[...52]}.

This is a deployable SKELETON: the WebSocket plumbing, framing, and chunking are
real, but the model load + inference call are marked TODO because they require a
GPU + LAM weights and cannot be exercised in this repo's CI. Fill them in against
LAM_Audio2Expression's streaming inference and deploy on a GPU host.

Refs:
  - https://github.com/aigc3d/LAM_Audio2Expression
    (weights: `huggingface-cli download 3DAIGC/LAM_audio2exp \
       LAM_audio2exp_streaming.tar`; entry: scripts/inference_streaming_audio.py)
  - ARKit order: src/avatar/arkit.ts (52 blendshapes)
"""

from __future__ import annotations

import json
import logging

import numpy as np
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("audio2exp")

app = FastAPI()

TARGET_RATE = 16000
CHUNK_SECONDS = 1.0  # LAM streaming: 1 s audio in → 30 frames out
CHUNK_SAMPLES = int(TARGET_RATE * CHUNK_SECONDS)


class Audio2ExpressionModel:
    """Thin wrapper around LAM_Audio2Expression streaming inference."""

    def __init__(self) -> None:
        # TODO: load LAM_audio2exp_streaming weights onto the GPU here, e.g. via
        # the repo's streaming pipeline (see scripts/inference_streaming_audio.py).
        self.model = None

    def infer(self, audio: np.ndarray) -> list[list[float]]:
        """A 1 s mono float32 chunk (16 kHz) → list of 52-length ARKit frames.

        LAM emits ~30 frames per 1 s chunk. Replace the stub below with the real
        streaming forward pass; keep the output ordered per src/avatar/arkit.ts.
        """
        # TODO: real inference. Stub returns silence (neutral face) so the
        # service is runnable end-to-end before the model is wired in.
        n_frames = 30
        return [[0.0] * 52 for _ in range(n_frames)]


model = Audio2ExpressionModel()


def pcm_s16le_to_float32(buf: bytes) -> np.ndarray:
    return np.frombuffer(buf, dtype="<i2").astype(np.float32) / 32768.0


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket) -> None:
    await ws.accept()
    buffer = np.zeros(0, dtype=np.float32)
    try:
        while True:
            msg = await ws.receive()
            if (text := msg.get("text")) is not None:
                cfg = json.loads(text)
                log.info("client config: %s", cfg)
                continue
            data = msg.get("bytes")
            if data is None:
                continue

            buffer = np.concatenate([buffer, pcm_s16le_to_float32(data)])
            # Emit one chunk's worth of frames whenever we have ≥1 s buffered.
            while buffer.shape[0] >= CHUNK_SAMPLES:
                chunk, buffer = buffer[:CHUNK_SAMPLES], buffer[CHUNK_SAMPLES:]
                for weights in model.infer(chunk):
                    await ws.send_text(
                        json.dumps({"type": "expression", "weights": weights})
                    )
    except WebSocketDisconnect:
        log.info("client disconnected")
