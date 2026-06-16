# GPU deployment — completing the system

Everything except two neural models runs without a GPU. This guide stands those
two up on a GPU host and wires the app to them:

| Service | Repo | Turns on | Frontend env |
|---|---|---|---|
| **Reconstruction** | [aigc3d/LAM](https://github.com/aigc3d/LAM) | photo upload → real avatar | `LAM_INFERENCE_URL` (server-side) |
| **Audio2Expression** | [aigc3d/LAM_Audio2Expression](https://github.com/aigc3d/LAM_Audio2Expression) | phoneme-accurate lip-sync | `VITE_AUDIO2EXP_WS_URL` (browser) |

The wrappers are in `services/reconstruct/` and `services/audio2exp/`; each has a
clearly marked integration point where the LAM model is called.

> ⚠️ **Before anything public/commercial**, clear the FLAME 3DMM license (it's
> research-only and underpins both models). See
> [`research/avatar-stack-research.md`](research/avatar-stack-research.md). Fine
> for the current internal/experimental use.

## Recommended topology (≈10 users)

One GPU box runs everything; keep it simple before splitting for scale:

```
            ┌──────────────────────── GPU host ────────────────────────┐
 browser ──►│  reverse proxy (Caddy/nginx, TLS)                          │
            │    ├─ /            → frontend (pnpm dev or static build)    │
            │    ├─ /api/token   → mints OpenAI ephemeral keys           │
            │    ├─ /api/reconstruct → forwards to reconstruct svc       │
            │    └─ /ws          → audio2exp svc (WebSocket)             │
            │                                                            │
            │  reconstruct  (uvicorn :8000)  ── LAM (Blender + FBX SDK)  │
            │  audio2exp    (uvicorn :8080)  ── LAM_Audio2Expression     │
            │  frontend     (vite :5173)     OPENAI_API_KEY server-side  │
            └────────────────────────────────────────────────────────────┘
```

**Note on the token/reconstruct endpoints:** today `/api/token` and
`/api/reconstruct` are Vite **dev** middleware (`server/vite-*-plugin.ts`). For
~10 internal users, just run `pnpm dev` on the box — it serves the app and both
endpoints. For a hardened deployment, port those two to a small Node/serverless
service (the cores `server/mint-token.ts` and `server/reconstruct.ts` are already
framework-agnostic) and serve the built frontend statically.

## Hardware

- **GPU:** one 24 GB card is comfortable for both models (e.g. RTX 4090 / A10G /
  L4 / A100). Both are modest — LAM reconstructs in ~1.4 s on an A100; the
  audio2exp net is a small wav2vec/WavLM encoder + decoder.
- **CUDA 12.1** (both repos ship `scripts/install/install_cu121.sh`; `cu118` also
  available). **Python 3.10.**
- **Reconstruction also needs Blender > 4.0 + the Python FBX SDK** for the ARKit
  GLB export step — install these on the host (CPU-side).
- Hosts: a persistent cloud GPU VM (Lambda, RunPod, Vast, AWS g5/g6, GCP L4).
  Reconstruction *could* go serverless (Modal/Replicate — it's one-shot), but
  **audio2exp wants a long-running process** (stateful WebSocket, latency-
  sensitive) — avoid cold-start serverless for it.

---

## Service A — Audio2Expression (lip-sync)

```bash
git clone https://github.com/aigc3d/LAM_Audio2Expression && cd LAM_Audio2Expression
conda create -n lam_a2e python=3.10 && conda activate lam_a2e
sh ./scripts/install/install_cu121.sh

# weights (HuggingFace; ModelScope/OSS mirrors in the repo README)
huggingface-cli download 3DAIGC/LAM_audio2exp --local-dir ./
tar -xzvf LAM_audio2exp_assets.tar && tar -xzvf LAM_audio2exp_streaming.tar

# sanity-check the model with the repo's own streaming script first
python inference_streaming_audio.py   # drives assets/sample_audio → ARKit json

# then run our WebSocket wrapper from inside the repo (so its modules import)
pip install fastapi 'uvicorn[standard]'
cp /path/to/this-repo/services/audio2exp/server.py .
A2E_WEIGHT=./LAM_audio2exp_streaming.tar uvicorn server:app --host 0.0.0.0 --port 8080
```

`server.py` calls the repo's real streaming API per connection:

```python
infer = INFER.build(dict(type=cfg.infer.type, cfg=cfg)); infer.model.eval()
output, context = infer.infer_streaming_audio(audio_1s_16k, 16000, context)
# output["expression"]: (~30, 52) ARKit weights → sent as {"type":"expression","weights":[…]}
```

The config-loading boilerplate at the top of `Audio2ExpressionModel.__init__` may
need a tweak to match your checkout — model it on `inference_streaming_audio.py`.
Run with `A2E_STUB=1` first to verify the WebSocket path end-to-end (it serves a
neutral face without loading the model).

**Ordering check (do once):** the model's `ARKitBlendShape` order must equal
`src/avatar/arkit.ts` `ARKIT_BLENDSHAPES`. Both are the standard 52 in canonical
order, so they should match — but diff them once; if a release reorders them,
remap in `infer_chunk`.

Point the frontend at it: `VITE_AUDIO2EXP_WS_URL=ws://<host>:8080/ws` (or `wss://`
behind TLS — required if the page is served over https).

---

## Service B — Reconstruction (photo → avatar)

```bash
git clone https://github.com/aigc3d/LAM && cd LAM
conda create -n lam python=3.10 && conda activate lam
sh ./scripts/install/install_cu121.sh
# install Blender >4.0 and the Python FBX SDK (2020.2+) — see tools/AVATAR_EXPORT_GUIDE.md

# weights: lam-20k → model_zoo/lam_models/releases/lam/lam-20k/step_045500/model.safetensors
#   (download per the LAM README's HuggingFace/OSS instructions)

# verify the full image→zip pipeline with the Gradio app first
python app_lam.py --blender_path /path/to/blender

# then run our HTTP wrapper from inside the repo
pip install fastapi 'uvicorn[standard]'
cp /path/to/this-repo/services/reconstruct/server.py .
uvicorn server:app --host 0.0.0.0 --port 8000
```

`services/reconstruct/server.py` has one `NotImplementedError` to fill —
`reconstruct_to_zip(image_path, work_dir)`. Wire it to LAM's pipeline:

```python
# mirror app_lam.py's model build, then:
core_fn(image_path, video_params, working_dir, enable_oac_file=True)
#   → writes ./output/open_avatar_chat/<id>.zip   (return that path)
```

The `.zip` contains the per-character folder (`offset.ply` + configs + GLBs) that
`LAM_WebRender` loads — same shape as the `p2-1.zip` sample we tested with.

Point the orchestrator at it (server-side, not exposed to the browser):
`LAM_INFERENCE_URL=http://localhost:8000`.

---

## Frontend wiring

On the GPU box (or wherever the app is served), set:

```bash
# .env
OPENAI_API_KEY=sk-...                              # token minting (server-side)
LAM_INFERENCE_URL=http://localhost:8000            # reconstruction backend
VITE_AVATAR_ASSET_URL=                             # leave empty; upload drives it
VITE_AUDIO2EXP_WS_URL=wss://<host>/ws              # audio2exp (browser-reachable)
```

Then `pnpm install && pnpm dev` (experimental) — or build + serve statically with
the two endpoints ported to a real backend (production).

## Networking & TLS

- **Reconstruction** is server-to-server (`/api/reconstruct` → `LAM_INFERENCE_URL`).
  Keep port 8000 private to the box; no browser CORS involved.
- **Audio2Expression** is browser-to-service. If the app is served over **https**,
  the WebSocket must be **wss://** (mixed-content rules block ws:// from https
  pages). Terminate TLS at a reverse proxy and route `/ws` → `:8080`. Example
  (Caddy): `reverse_proxy /ws localhost:8080` under your domain block.
- Lock down origins on the WS if it's internet-facing.

## End-to-end verification

1. **Reconstruction:** upload a photo → page reloads to `?avatar=/avatar/cache/<hash>.zip`
   → a head built from *your* photo renders (not the sample).
2. **Lip-sync:** Connect & talk → the assistant replies → the mouth tracks the
   speech (not the synthetic mock pattern). Watch the avatar-state badge go
   Listening → Speaking.
3. **Emotion:** confirm a `set_emotion` cue shifts the face mid-reply.
4. **Barge-in:** talk over the assistant → state snaps back to Listening.

## Known issues & tuning

- ⚠️ **Lip-sync latency / A-V sync.** The model needs a full **1 s** chunk
  buffered before it emits frames (plus a short warm-up), while WebRTC plays the
  assistant audio immediately — so the mouth lags the voice by ~1 s. Options:
  (a) accept it for the experimental build; (b) see whether your weights support a
  shorter streaming stride and lower `CHUNK_SECONDS`; (c) delay audio playback to
  match the expression stream (route the assistant track through a buffered
  element instead of autoplay) — the most correct fix, but the most work. Decide
  per how much the lag bothers your users.
- **First-chunk warm-up.** The first inference after connect is slower; the
  earlier dev-forum note mentioned ~170–500 ms. Keep the process warm.
- **GPU contention.** One box serving both models under concurrent load will
  contend — fine for ~10 users; split onto separate GPUs when reconstruction
  bursts start stalling live lip-sync.

## Scaling later (unchanged from the design)

Reconstruction is **stateless and one-shot** → put it behind a queue + autoscaled
GPU workers and **cache the `.zip` on a CDN** (the orchestrator already
content-addresses by image hash, so each avatar reconstructs once, ever).
Audio2expression is **one persistent GPU process per N concurrent sessions** →
scale it horizontally behind a WS-aware load balancer. The browser-side rendering
stays free, which is the whole reason this architecture scales better than
server-streamed neural video.
