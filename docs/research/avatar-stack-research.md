# Real-Time Interactive Avatar — Technical Research Report

**Date:** 2026-06-12
**Scope:** Open-source stack for a real-time, browser-rendered, photorealistic talking-head avatar driven by a single reference image, with voice I/O handled by the OpenAI Realtime API.

---

## Project framing (decisions this research was conducted under)

- **Own pipeline on open-source models** — building the system is the point; not a commercial avatar API.
- **Photoreal-first** — anime/illustrated input explicitly deferred (different 2D-warp lineage).
- **Family B architecture** — backend reconstructs a 3D asset **once** from a single uploaded photo; the **browser renders + deforms** it per-frame. Chosen over server-streamed neural video because runtime has ~zero per-session server GPU cost.
- **Scale** — experimental now (~10 users, modest budget), but architected to scale later without re-architecture.
- **Voice** — OpenAI Realtime API (over WebRTC) handles speech in/out; the system only drives lip-sync + expressions from the AI's output audio.

---

## Executive summary

The strongest open-source path for a single-image-driven, browser-rendered photorealistic talking-head avatar in 2025–2026 is the **LAM** stack (Tongyi Lab / Alibaba, Apache-2.0). LAM is the standout because it uniquely closes all three gaps under a single permissive project:

1. **Reconstruction** — single image → animatable 3D Gaussian head in one forward pass (~1.4s on A100).
2. **Audio → expression** — `LAM_Audio2Expression` emits ARKit blendshapes from audio in real time.
3. **Browser render + deform** — `LAM_WebRender` is a released WebGL renderer that deforms the splat head per-frame from ARKit coefficients, plus an `OpenAvatarChat` reference SDK.

Alternatives leave one or more stages unsolved:
- **GAGAvatar** (MIT, NeurIPS 2024) — FLAME-rigged, one-shot, real-time reenactment, but PyTorch/CUDA-only, video/3DMM-driven (not audio), **no browser renderer**.
- **SEGA** (Apr 2025) — single-image FLAME-rigged 3DGS, ~20 FPS, but needs a one-time ~2-min per-person fine-tune and has no browser renderer.

The **audio-to-coefficient** stage is mature and streaming-capable (NVIDIA Audio2Face-3D, open weights, ARKit output, 1s-chunk streaming). The genuinely **immature/high-risk area is browser-side *deformable* splat rendering** in general — but LAM_WebRender already provides a working WebGL implementation for its own avatars, which removes most of that risk for this specific stack.

**Format alignment is the deciding factor:** LAM's avatar is ARKit-driven and LAM_Audio2Expression *emits* ARKit → no conversion layer. FLAME-rigged routes (GAGAvatar/SEGA) would require an ARKit→FLAME retarget.

**Licensing trap:** although LAM (Apache-2.0) and GAGAvatar (MIT) code/weights are permissive, the **FLAME 3DMM** underpinning most of these models carries a **research-only license** requiring a separate agreement for commercial use. Fine for an experimental research project; a hard gate before commercialization.

---

## 1. Single-image → animatable 3D head reconstruction

### LAM (recommended spine) — `aigc3d/LAM`
- **Org / venue / license:** Tongyi Lab (Alibaba), SIGGRAPH 2025, **Apache-2.0**.
- **What:** single image → animatable 3D Gaussian head in **one forward pass (~1.4s on A100)**.
- **Real-time render:** author-reported 562.9 FPS (A100) / 110+ FPS (phone) for the LAM-20K (VFHQ+NeRSemble) variant. **Peer-reviewed arXiv v2 reports lower: 280.96 FPS (A100) / 26 FPS (Xiaomi 14)** — treat vendor numbers as optimistic ceilings.
- **Unique advantage:** ships a browser WebGL renderer (`LAM_WebRender`), an audio-to-expression model (`LAM_Audio2Expression`), and a chat SDK (`OpenAvatarChat`) — the only end-to-end open stack.
- **Confidence:** High (3-0 on reconstruction/license/audio2expression; 2-1 on FPS+WebGL figures because vendor benchmarks exceed peer-reviewed).
- **Sources:** github.com/aigc3d/LAM · github.com/aigc3d/LAM_WebRender · github.com/aigc3d/LAM_Audio2Expression · arXiv 2502.17796 · doi.org/10.1145/3721238.3730706

### GAGAvatar — `xg-chu/GAGAvatar`
- **Org / venue / license:** Univ. of Tokyo / RIKEN, NeurIPS 2024, **MIT (with weights)**.
- **What:** single image → controllable 3DGS head in one forward pass (dual-lifting). **FLAME-rigged** (driven by shapecode/expcode/posecode/eyecode from a FLAME-based monocular tracker). Real-time reenactment ~67 FPS (A100).
- **Limits:** native PyTorch/CUDA only; driven by video/3DMM coefficients, **not audio**; **no browser renderer**. FLAME dependency = research-only license, so the full pipeline is not MIT-clean for commercial use.
- **Confidence:** High (3-0 on all four sub-claims).
- **Sources:** github.com/xg-chu/GAGAvatar · github.com/xg-chu/GAGAvatar_track · arXiv 2410.07971

### SEGA — "Drivable 3D Gaussian Head Avatar from a Single Image"
- **Venue / date:** arXiv 2504.14373, Apr 2025.
- **What:** single image → drivable 3DGS head; **FLAME-rigged** via a hierarchical UV-space Gaussian Splatting framework with FLAME structural priors and a dual static/dynamic-branch design. ~20 FPS (~50ms/frame) on A100-class GPU.
- **Limits:** "real-time" requires a one-time **~2-min per-person fine-tuning** step; zero-shot driving is not real-time. No browser renderer.
- **Confidence:** High (3-0 on single-image→drivable-3DGS, FLAME-rigging, real-time).
- **Sources:** arXiv 2504.14373 · sega-head.github.io

---

## 2. Single-image FLAME / 3DMM fitting

LAM is feed-forward from the image and does **not** require a separate FLAME fitter — a simplification. A fitter is only needed if pursuing a FLAME-rigged route (GAGAvatar/SEGA). Candidates surfaced (specifics not deeply verified in this pass): **MICA** (`Zielon/MICA`), **EMOCA** (`radekd91/emoca`), **SMIRK** (`georgeretsi/smirk`), **pixel3dmm** (`SimonGiebenhain/pixel3dmm`). Accuracy/speed/license tradeoffs on in-the-wild photos remain an open question (see below).

---

## 3. Audio → facial animation coefficients

### NVIDIA Audio2Face-3D (recommended upgrade driver)
- **Open status:** **open-sourced** — arXiv submitted 22 Aug 2025, code released ~24 Sep 2025 (networks, SDK, training framework, weights, example dataset).
- **Output:** raw vertex/geometry motion deltas (facial skin, tongue, jaw, eyeballs), convertible via blendshape decomposition to **ARKit blendshape weights** (NOT FLAME params). Usable by MetaHuman or custom blendshape rigs.
- **Streaming:** diffusion network processes audio in a streaming manner — **1-second audio chunk → 30-frame animation**, 0.5s sliding-window stride, 2 diffusion steps. Dev-forum notes ~170ms playback gap / ~500ms initial warmup buffering.
- **Licensing (tiered):** model weights under **NVIDIA Open Model License** (commercial use permitted, not OSI-permissive); GitHub sample code **Apache-2.0**; deployable **NIM microservice proprietary**. → open weights you can self-host/fine-tune, but the turnkey service is proprietary.
- **Confidence:** High (3-0 on open-sourcing, ARKit/vertex-delta output, streaming).
- **Sources:** arXiv 2508.16401 · github.com/NVIDIA/Audio2Face-3D-Samples · docs.nvidia.com/nim/digital-human/a2f-3d · huggingface.co/nvidia/Audio2Face-3D-v3.0 · developer.nvidia.com/blog/nvidia-open-sources-audio2face-animation-model

### LAM_Audio2Expression (recommended for v1 — natively format-aligned)
- Generates **ARKit expression from audio in real time**; pairs directly with LAM avatars via OpenAvatarChat. No retarget needed. Apache-2.0.

### UniTalker (ECCV 2024) — the FLAME-output option
- **What:** unified audio-driven 3D facial animation; a single model emits multiple formats including **FLAME parameters**, ARKit-style blendshape weights, and mesh-vertex PCA values. Far faster than real-time as a **batch** forward pass (10s audio in 0.054s on V100, ~185×).
- **Limit:** non-autoregressive (Wav2vec2/WavLM encoder + TCN decoder); **does NOT support streaming/incremental live-audio inference** (the Nov-2025 "StreamingTalker" paper exists specifically to add streaming, implying UniTalker lacks it). → use only if you need native FLAME output, and only offline/batch.
- **Sources:** arXiv 2408.00762 · github.com/X-niper/UniTalker

### Output-format mismatch (core integration decision)
Most real-time audio-driven open models emit **ARKit** (Audio2Face-3D, LAM_Audio2Expression); the single-image 3DGS heads are **FLAME-rigged** (GAGAvatar, SEGA) — **except LAM**, which is itself ARKit-expression-driven. This makes **LAM + LAM_Audio2Expression the only self-consistent streaming-aligned open stack out of the box**; FLAME-splat routes incur a retargeting/format-bridge cost.

---

## 4. Browser-side deformable Gaussian-splat rendering (the real risk area)

This is the genuinely immature, high-risk area in general — though LAM_WebRender already provides a working WebGL renderer for LAM's own avatars.

### Spark 2.0 (World Labs) — open-source three.js / WebGL2
- Runs desktop / iOS / Android / VR. Supports per-splat GPU-side dynamic manipulation (recolor, opacity, SDF clipping, animated transitions, 4DGS interpolation).
- Adds only **EXPERIMENTAL Linear Blend Skinning** for rigged characters → skeletal/FLAME-driven splat deformation in-browser is possible but bleeding-edge, not turnkey. Per-splat shader manipulation ≠ FLAME/blendshape rigging.
- **Sources:** worldlabs.ai/blog/spark-2.0 · sparkjs.dev/docs/new-features-2.0 · github.com/sparkjsdev/spark

### Visionary (Shanghai AI Lab) — WebGPU, the forward path
- **arXiv 2512.08478, Dec 2025.** Unifies per-frame **ONNX neural inference** with a **WebGPU renderer** in-browser; generates/updates Gaussians each frame (packed position/opacity/covariance/appearance fed directly as WebGPU storage buffers). 4DGS + neural avatars at **7–8ms/frame on RTX 4090**. Benchmarks ~135× faster end-to-end than SparkJS (176.90ms → 2.09ms/frame at 6.06M Gaussians).
- **Caveats:** single **unverified v1 preprint**; demonstrated animatable avatars are **SMPL-X BODY, not FLAME face/lip-sync**; high-end GPU; the 135× SparkJS comparison is a self-comparison partly reflecting SparkJS's deliberate lazy-sort design (not fully apples-to-apples).
- **Takeaway:** proves the WebGPU inference+deform+render loop is viable in principle, but **not yet demonstrated for talking heads**. The likely WebGPU rewrite target if LAM's WebGL renderer caps out at scale.
- **Confidence:** Medium.
- **Sources:** arXiv 2512.08478v1 · github.com/Visionary-Laboratory/visionary

---

## 5. In-browser vs backend audio2expression inference

Open design decision (to be settled by measurement in build Phase 3):

- **In-browser** (ONNX Runtime Web / WebGPU / transformers.js): runtime becomes **pure client compute** → zero per-session server cost, best for scaling. The OpenAI audio already arrives in the browser, avoiding a round-trip. Feasibility for the specific LAM_Audio2Expression model is the one thing not fully confirmed by this research.
- **Backend**: simpler to stand up, but reintroduces a per-session compute cost. Lightweight (small model — nothing like server-streamed video diffusion), but the audio would need routing browser→backend→browser.

**Recommendation:** target in-browser; accept backend as fallback; decide on a real measurement.

*(Concrete client-side-vs-backend latency numbers were not pinned down in this pass — see open questions.)*

---

## 6. OpenAI Realtime API integration

- **Transport:** WebRTC is the browser-native path (official docs: platform.openai.com/docs/guides/realtime-webrtc). The connection yields the AI's voice as a remote audio track plus a data channel for transcripts and function calls.
- **Lip-sync tap:** attach the remote audio track to a Web Audio `MediaStreamAudioSourceNode` → feed samples to the audio2expression model. Because lip-sync reads the same samples the speaker plays, mouth animation stays in sync without timestamp alignment.
- **Emotion cues:** define a `set_emotion` function (tool) in the Realtime session; the model's function-call events arrive on the data channel and drive ARKit expression blends.
- **Security:** never ship the OpenAI API key — mint ephemeral session tokens from a tiny backend endpoint.

*(Detailed Realtime WebRTC audio-tap specifics were not exhaustively verified in this pass — see open questions.)*

---

## 7. Scaling considerations

**Why the client-rendered approach scales better than server-streamed neural video:**

- **Heavy GPU work is one-time and stateless.** Reconstruction is ~1.4s, runs once per avatar ever; cache the result on a CDN keyed by image hash. 10 users → barely any GPU; 1000 users → add stateless GPU workers behind a queue. No re-architecture.
- **Runtime has ~zero server GPU cost** — rendering happens on each user's machine. Cost grows with **# distinct avatars** (amortized once), not concurrent sessions.
- **Contrast — server-streamed (LivePortrait / Hallo / EMO):** needs a **GPU per concurrent session, continuously**; cost grows linearly with concurrent users.

**For ~10 users (don't over-build):**
- Reconstruction → **on-demand serverless GPU** (Modal / Replicate / RunPod). Pay per second, ~zero idle. No cluster/autoscaler.
- Assets → object storage + CDN (same component used at scale).
- Token endpoint → edge function or tiny always-on box.
- Recurring cost dominated by **OpenAI Realtime API usage**, not infra.

Scaling seams (reconstruction queue, worker autoscaling, possible WebGPU renderer rewrite) are **identified but not built** until load demands.

*(Quantitative per-session cost / cold-start / CDN numbers were not pinned down — see open questions.)*

---

## Caveats & time-sensitivity

1. **Vendor FPS optimism** — LAM headline numbers (562.9 FPS A100 / 110+ FPS phone) exceed its own peer-reviewed paper (280.96 / 26). Plan with the lower figures; measure commodity hardware early.
2. **Visionary is a single Dec-2025 v1 preprint** with no independent verification, and demonstrates **body (SMPL-X), not FLAME face** avatars — proves the WebGPU loop in principle, not for talking heads.
3. **The 135×-vs-SparkJS benchmark** is a self-comparison partly reflecting SparkJS's deliberate lazy-sort design — not fully apples-to-apples.
4. **⚠️ Licensing trap** — FLAME 3DMM (underpinning GAGAvatar, SEGA, likely LAM's rig topology) is **research-only/non-commercial**, requiring a separate agreement. Commercial deployment is NOT cleanly open. Audio2Face weights are commercial-OK (NVIDIA Open Model License), but the turnkey NIM service is proprietary.
5. **"Real-time" figures assume high-end GPUs** (A100 / RTX 4090); mobile/commodity performance is largely unverified except LAM's (disputed) phone claim.

---

## Open questions (not resolved by this pass)

1. For a FLAME-rigged splat route (GAGAvatar/SEGA), what is the actual quality/latency of an **ARKit→FLAME retarget** — or is LAM's native ARKit pipeline strictly preferable to avoid the bridge entirely?
2. Can **LAM_WebRender's WebGL2 renderer** deform splats per-frame from streamed ARKit coefficients at interactive rates on **commodity laptops/phones**, or does it need a WebGPU rewrite (Visionary-style) to scale?
3. Which **single-image FLAME fitter** (DECA/EMOCA/MICA/SMIRK/pixel3dmm) is best as a front-end for FLAME routes, with what accuracy/speed/license on in-the-wild photos?
4. Concrete **per-session GPU cost, cold-start, and CDN/asset-caching numbers** for the stateless reconstruction + client-render approach vs server-streamed neural video at 10→1000 user scale.
5. **In-browser vs backend** audio2expression — concrete latency/sync numbers via ONNX Runtime Web / transformers.js.
6. **OpenAI Realtime WebRTC** audio-tap integration specifics and any 2025–2026 API changes relevant to lip-sync.

---

## Recommended stack (bottom line)

| Layer | Choice | License | Notes |
|---|---|---|---|
| Reconstruction | **LAM** (`aigc3d/LAM`) | Apache-2.0 | single image → 3DGS head, ~1.4s/A100, feed-forward (no separate FLAME fitter) |
| Browser render + deform | **LAM_WebRender** (npm `gaussian-splat-renderer-for-lam`) | Apache-2.0 | solves the highest-risk piece |
| Audio → expression (v1) | **LAM_Audio2Expression** | Apache-2.0 | ARKit output, natively aligned with LAM rig |
| Audio → expression (upgrade) | **NVIDIA Audio2Face-3D** | NVIDIA Open Model License (commercial-OK weights) | true streaming, higher quality, heavier |
| Reference wiring | **OpenAvatarChat** | Apache-2.0 | keep avatar wiring, swap LLM/ASR/TTS for OpenAI Realtime |
| Voice I/O | **OpenAI Realtime API** (WebRTC) | — | ephemeral-token backend; `set_emotion` function calls |
| Scale path (later) | Spark 2.0 (WebGL2) / Visionary (WebGPU) | open | only if LAM_WebRender caps out |

---

## Sources

**Primary (reconstruction):** github.com/aigc3d/LAM · github.com/xg-chu/GAGAvatar · github.com/xg-chu/GAGAvatar_track · arXiv 2502.17796 · arXiv 2410.07971 · arXiv 2504.14373 · sega-head.github.io · doi.org/10.1145/3721238.3730706

**Audio → coefficients:** arXiv 2508.16401 · github.com/NVIDIA/Audio2Face-3D-Samples · docs.nvidia.com/nim/digital-human/a2f-3d · huggingface.co/nvidia/Audio2Face-3D-v3.0 · developer.nvidia.com/blog/nvidia-open-sources-audio2face-animation-model · arXiv 2408.00762 · github.com/X-niper/UniTalker

**Browser rendering:** worldlabs.ai/blog/spark-2.0 · sparkjs.dev/docs/new-features-2.0 · github.com/sparkjsdev/spark · github.com/mkkellogg/GaussianSplats3D · arXiv 2512.08478v1 · github.com/Visionary-Laboratory/visionary

**Integration / transport:** platform.openai.com/docs/guides/realtime-webrtc · webrtchacks.com/the-unofficial-guide-to-openai-realtime-webrtc-api · developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API · onnxruntime.ai/docs/tutorials/web/ep-webgpu.html · huggingface.co/blog/transformersjs-v3

**Scaling / comparison:** github.com/Alibaba-Quark/LiveAvatar · dataloop.ai/library/model/kwaivgi_liveportrait

**FLAME fitters:** github.com/Zielon/MICA · github.com/radekd91/emoca · github.com/georgeretsi/smirk · github.com/SimonGiebenhain/pixel3dmm

---

*Research method: fan-out web searches across 6 angles → 27 sources fetched → 127 falsifiable claims extracted → top 25 verified via 3-vote adversarial verification (2/3 refutes to kill) → 25 confirmed, 0 killed → synthesized to 9 findings.*
