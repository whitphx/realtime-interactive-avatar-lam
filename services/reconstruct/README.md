# reconstruct — LAM reconstruction service

HTTP service that turns an uploaded photo into a LAM avatar `.zip`. It's the GPU
backend `server/reconstruct.ts` forwards to via `LAM_INFERENCE_URL`.

> **Status: skeleton.** The HTTP plumbing is real; `reconstruct_to_zip()` raises
> `NotImplementedError` — wire it to LAM's `core_fn(..., enable_oac_file=True)`.
> Needs a GPU, LAM weights, and Blender + the Python FBX SDK for the ARKit export.

## Contract

- **request:** `POST /` with raw image bytes (`Content-Type: image/*`).
- **response:** the LAM avatar `.zip` (`application/zip`) — the per-character
  folder (`offset.ply` + configs/GLBs) that `LAM_WebRender` loads.

## Run

See [`../../docs/gpu-deployment.md`](../../docs/gpu-deployment.md) — clone LAM,
install (`scripts/install/install_cu121.sh` + Blender + FBX SDK), download the
lam-20k weights, then run this wrapper from the LAM repo root so its modules
import:

```bash
cp server.py /path/to/LAM/ && cd /path/to/LAM
uvicorn server:app --host 0.0.0.0 --port 8000
```

Then set `LAM_INFERENCE_URL=http://localhost:8000` for the frontend.

## Upstream

LAM (Apache-2.0): <https://github.com/aigc3d/LAM> — pipeline in `app_lam.py`,
export in `tools/AVATAR_EXPORT_GUIDE.md`.
