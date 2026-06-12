# Avatar assets

`AvatarStage` loads a LAM avatar from `VITE_AVATAR_ASSET_URL` (default
`/avatar/sample.zip`, i.e. a `sample.zip` placed in **this** folder). Without
one, the stage shows a "No avatar asset found" placeholder — the rest of the app
(voice loop, transcript, level meter) still works.

## Getting a `.zip`

The renderer (`gaussian-splat-renderer-for-lam`) consumes the zipped Gaussian
asset produced by **LAM** reconstruction. Until the Phase 2 reconstruction
service exists, get one of:

1. **A LAM sample asset** — the LAM_WebRender repo ships example assets (e.g.
   `asset/arkit/p2-1.zip`). Download one and save it here as `sample.zip`:
   <https://github.com/aigc3d/LAM_WebRender>

2. **Your own reconstruction** — run LAM on a single photo to produce the asset,
   then drop the resulting `.zip` here. <https://github.com/aigc3d/LAM>

`*.zip` in this folder is git-ignored (assets are large binaries).
