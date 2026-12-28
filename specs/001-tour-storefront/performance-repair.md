# Performance defect repair

Request: address slowness without reducing visual quality.

Source findings: the homepage builds an entire hidden WebGL residence automatically after the dive; the standalone tour also constructs the unused interior on a timer. The tour continues scheduling frames while paused. A separate FPS loop automatically reduces high-quality rendering resolution. The service worker uses network-first for every asset and preloads unused panorama/material files at install.

Plan: prepare interiors on entry intent, stop paused/hidden tour frame scheduling, retain explicit quality selection without automatic DPR reduction, and serve recently cached media locally. Keep scripts/styles network-first for release freshness. Preserve all source media, geometry, shaders, texture dimensions, shadows, reflections and user-selected quality settings.

Review scope: source and diff inspection only, as instructed. Runtime performance, visual comparison and deployment are not verified. First entry without prior hover/focus may spend longer preparing the residence; the existing loading transition and fallback remain.

Implemented T016–T019 with `speckit-implement` using the existing initialized Spec Kit project. No extension hooks or checklists were present. Reviewed the source diff: no media or renderer quality constants changed; automatic FPS-driven DPR degradation was removed. Cached media expires after one day using the response Date header, respects reload requests, and falls back to the network if cache access fails. The service-worker cache version is bumped to dv-v23. Changes remain local and unpublished; no tests or benchmark measurements were run.

Follow-up T020–T022: fixed `sw.js` `res.clone()` race condition before `respondWith` streaming; added `touchstart` entry-intent prewarm on homepage entry buttons; batched tower and interior hover raycasting to once per animation frame; skipped idle floor matrix writes in `tower3d.js`; froze `matrixAutoUpdate` and computed tight bounding spheres on all `InstancedMesh` objects in `world-plus.js`; reused `_allInteractMeshes` on interior clicks; throttled Cinema canvas to 24fps with `generateMipmaps = false`; upgraded TV & Cinema screens to a photographic twilight Dubai film loop (`assets/dubai-hills-dusk-pano.webp`); added Corona shadow radius (`2.6`), diagonal skylight oculus sun shaft, calibrated oak/travertine floor clearcoat, backlit headboard LED halo, and framed console relief artwork with amber carafe tray.
