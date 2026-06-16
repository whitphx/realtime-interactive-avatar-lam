# Realtime Interactive Avatar

A real-time, browser-based interactive avatar: you speak, an AI replies by voice,
and an on-screen avatar lip-syncs and emotes in sync with the reply.

Voice I/O is handled by the **OpenAI Realtime API** (over WebRTC). This project
builds everything else: single-image face reconstruction (backend, later),
in-browser rendering, lip-sync, and expression control.

> Full technical rationale and the model/stack survey:
> [`docs/research/avatar-stack-research.md`](docs/research/avatar-stack-research.md).
> To finish the system on a GPU host (the two neural models):
> [`docs/gpu-deployment.md`](docs/gpu-deployment.md).

## Architecture

```
RECONSTRUCTION  (backend, GPU, one-time per avatar — Phase 2)
   photo ──► LAM ──► animatable 3D-Gaussian head (.zip)  ──► CDN/cache
─────────────────────────────────────────────────────────────────────
RUNTIME  (browser, per session)
   🎤 mic ─► OpenAI Realtime (WebRTC) ─► AI audio + data channel
                       │                          │ set_emotion tool calls
       AI audio ───────┼─► 🔊 speaker             │
                       └─► AnalyserNode ─► (audio2expression, Phase 3)
                                                  ▼
                              LAM_WebRender ◄── ARKit coeffs ── deform/render
   token endpoint: mints ephemeral OpenAI keys (the API key never reaches the browser)
```

The key scaling property: the heavy GPU work (reconstruction) is **one-time and
stateless**; runtime rendering happens **client-side**, so concurrent sessions
cost ~no server GPU. See the research doc for the full scaling argument.

## Stack

- **Vite + React + TypeScript**
- **OpenAI Realtime API** over WebRTC (`gpt-realtime-2`)
- **LAM** open stack (Apache-2.0) — `gaussian-splat-renderer-for-lam` (LAM_WebRender)
  for in-browser Gaussian-splat rendering

## Setup

```bash
pnpm install
cp .env.example .env      # then put your OpenAI API key in OPENAI_API_KEY
pnpm dev                  # http://localhost:5173
```

To generate an avatar from a photo, point `LAM_INFERENCE_URL` (in `.env`) at a
LAM GPU backend — a self-hosted `app_lam.py`, a Modal/RunPod endpoint, etc. The
server POSTs raw image bytes there and expects the LAM `.zip` back; it then
content-addresses and caches the result under `.cache/avatars/`. Without a
backend, `/api/reconstruct` returns a clean 503 and the rest of the app (voice
loop, transcript, level meter, upload UI) still works.

Alternatively, drop a pre-made LAM `.zip` into `public/avatar/` and set
`VITE_AVATAR_ASSET_URL` to load it on startup — see
[`public/avatar/README.md`](public/avatar/README.md).

## Build phases

| Phase | Scope | Status |
|---|---|---|
| 0 | Voice loop — token endpoint + Realtime WebRTC | ✅ done |
| 1 | Static LAM head rendered in-browser | ✅ done (needs an asset) |
| 2 | Reconstruction service — photo upload → cached LAM `.zip` (reloads to swap) | ✅ done (orchestrator; GPU backend via `LAM_INFERENCE_URL`) |
| 3a | Expression rig — push per-frame ARKit weights into `LAM_WebRender` | ✅ done (verified driving the real avatar with a canned sequence) |
| 3b | Audio2Expression — stream audio → ARKit coeffs → drive face | ✅ client transport done (verified both directions vs a mock); GPU service is a deployable skeleton in `services/audio2exp/` |
| 4 | Expressions — `set_emotion` tool → avatar face | ✅ done (emotion presets blended under lip-sync, smoothed; verified) |
| 5 | Polish — idle motion, listening/speaking states, barge-in | ✅ done (idle anim via the renderer's built-in `getChatState`; state machine + badge; barge-in on server-VAD events) |

The one remaining external dependency is the **LAM_Audio2Expression GPU model**:
the client transport, mock, and service skeleton are all in place; dropping the
real model into `services/audio2exp/` and pointing `VITE_AUDIO2EXP_WS_URL` at it
turns on phoneme-accurate lip-sync (verify on a GPU host).

## Layout

```
server/
  mint-token.ts                 framework-agnostic: photo → ephemeral Realtime token
  reconstruct.ts                photo → cached LAM .zip (pluggable GPU backend)
  vite-*-plugin.ts              dev adapters: /api/token, /api/reconstruct, mock audio2exp
src/
  realtime/useRealtimeSession.ts   WebRTC session: mic in, audio out, events, barge-in
  realtime/audio2expression.ts     audio → WS → ARKit frames transport
  avatar/AvatarStage.tsx           mounts LAM_WebRender (expression + chat-state drive)
  avatar/useExpressionSource.ts    emotion base + lip-sync layers → ARKit weights
  avatar/emotionExpressions.ts     set_emotion → ARKit presets
  avatar/useAvatarState.ts         idle/listening/speaking → renderer animations
  App.tsx                          UI wiring
services/audio2exp/             deployable LAM_Audio2Expression GPU service skeleton
```

## ⚠️ Licensing note

LAM's code/weights are Apache-2.0, but the **FLAME 3DMM** underpinning this class
of models carries a **research-only license**. Fine for this experimental
project; **clear FLAME licensing before any commercial/public deployment.** Details:
[`docs/research/avatar-stack-research.md`](docs/research/avatar-stack-research.md).
