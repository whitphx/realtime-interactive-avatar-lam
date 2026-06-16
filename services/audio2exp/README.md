# audio2exp — LAM_Audio2Expression streaming service

WebSocket service that turns streamed speech audio into ARKit blendshape frames,
driving the browser avatar's lip-sync. It's the GPU half of Phase 3b; the client
half is `src/realtime/audio2expression.ts`.

> **Status: GPU-ready.** The WebSocket protocol, framing, 1-second chunking, and
> the model wrapper (against `infer.infer_streaming_audio`) are all written; it
> just can't run in this repo's CI (needs a GPU + weights + the LAM repo
> importable). Run with `A2E_STUB=1` to serve a neutral face for connectivity
> testing without the model. Full deployment runbook:
> [`../../docs/gpu-deployment.md`](../../docs/gpu-deployment.md).

## Protocol

Matches the client and the dev mock (`server/vite-mock-audio2exp-plugin.ts`):

- **client → server:** one JSON `{"type":"config","sampleRate":16000,"channels":1,"format":"pcm_s16le"}`, then binary PCM frames (16 kHz mono s16le).
- **server → client:** JSON `{"type":"expression","weights":[…52]}` frames, ARKit order per `src/avatar/arkit.ts`.

## Run (GPU host)

```bash
pip install -r requirements.txt          # + LAM_Audio2Expression's own deps
huggingface-cli download 3DAIGC/LAM_audio2exp LAM_audio2exp_streaming.tar
# implement the TODOs in server.py (model load + infer)
uvicorn server:app --host 0.0.0.0 --port 8080
```

Then point the client at it: `VITE_AUDIO2EXP_WS_URL=ws://<host>:8080/ws`.

## Verifying the client without this service

Set `MOCK_AUDIO2EXP=1` and `VITE_AUDIO2EXP_WS_URL=ws://localhost:5173/audio2exp-mock`;
the Vite dev server hosts a fake that emits synthetic ARKit frames, so the client
transport and avatar drive can be tested without a GPU.

## Upstream

LAM_Audio2Expression (Apache-2.0): <https://github.com/aigc3d/LAM_Audio2Expression>
— Python/PyTorch/CUDA only; streaming entry `scripts/inference_streaming_audio.py`.
See the repo root `docs/research/avatar-stack-research.md` for the FLAME licensing
checkpoint that applies before any commercial deployment.
