"""
LAM reconstruction service — HTTP wrapper.

Implements the backend contract that server/reconstruct.ts forwards to via
LAM_INFERENCE_URL:

  request:   POST <this service>  with raw image bytes (Content-Type: image/*)
  response:  the LAM avatar .zip (application/zip) that LAM_WebRender loads
             (contains the per-character folder with offset.ply etc.)

The HTTP plumbing is real; the LAM call in `reconstruct_to_zip` is the
integration point. It's written against app_lam.py's pipeline but CANNOT run in
this repo's CI — it needs a GPU, the LAM weights, and (for the ARKit export)
Blender + the Python FBX SDK. See docs/gpu-deployment.md.

LAM pipeline (from app_lam.py):
  core_fn(image_path, video_params, working_dir, enable_oac_file=True)
    → (processed_image, output_video, output_zip_path)
  with enable_oac_file=True the OpenAvatarChat .zip is written under
  ./output/open_avatar_chat/<id>.zip — that's the file we return.

Deploy: see docs/gpu-deployment.md.
"""

from __future__ import annotations

import logging
import tempfile
from pathlib import Path

from fastapi import FastAPI, Request, Response

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("reconstruct")

app = FastAPI()


def reconstruct_to_zip(image_path: str, work_dir: str) -> str:
    """Run LAM on `image_path`, return the path to the produced LAM `.zip`.

    Adapt the body to your LAM checkout — mirror the model build + `core_fn`
    setup in app_lam.py (it loads ./configs/inference/lam-20k-8gpu.yaml and the
    lam-20k weights, runs FLAME tracking, and exports the OAC zip). The stable
    contract is: image in → path of the OpenAvatarChat `.zip` out.
    """
    raise NotImplementedError(
        "Wire this to LAM's core_fn(image_path, video_params, working_dir, "
        "enable_oac_file=True) and return the open_avatar_chat/<id>.zip path. "
        "See app_lam.py and docs/gpu-deployment.md."
    )


@app.post("/")
async def reconstruct(request: Request) -> Response:
    body = await request.body()
    if not body:
        return Response("empty image body", status_code=400)
    if not request.headers.get("content-type", "").startswith("image/"):
        return Response("expected an image", status_code=415)

    with tempfile.TemporaryDirectory() as work_dir:
        suffix = "." + (request.headers["content-type"].split("/", 1)[1] or "png")
        img_path = Path(work_dir) / f"input{suffix}"
        img_path.write_bytes(body)

        zip_path = reconstruct_to_zip(str(img_path), work_dir)
        data = Path(zip_path).read_bytes()

    log.info("reconstructed %d-byte image → %d-byte zip", len(body), len(data))
    return Response(data, media_type="application/zip")
