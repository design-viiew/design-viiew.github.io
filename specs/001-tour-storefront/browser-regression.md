# Tower and tour regression review

Headless Chrome with WebGL 2 on AMD Radeon graphics, desktop 1366 × 768 and touch emulation 390 × 844. Additional storefront width checks at 320, 360, 412, 844, 1024, 1280 and 1920 CSS pixels. Separate scopes for the published baseline and local fixes.

| Exercise | Observation after changes |
| --- | --- |
| Inspect all tower position buffers and cast rays down the facade | 201 geometries with finite positions. All 40 floor IDs detected on both layouts. |
| Scroll the full height and enter floor 21 | Ordered 40 through 1. The visit action opened reception on 21. Returning through a floor 17 link selected 17. |
| Change daylight, storm and camera | Day, night, storm and dusk updated the world. Desktop waypoint controls responded. |
| Walk and navigate | Keyboard and touch changed position. All five room tabs retained floor 14. Returning outside, advancing orbit and re-entering worked. |
| Kitchen, bathroom and light controls | Fridge, water, oven, cabinets, lights, LED, curtains, balcony and fireplace toggled. Material and comparison controls accepted input. |
| Explore other views | Sun panel opened, stacking grid contained 40 units, dollhouse and reference views rendered. |
| Round-trip an estimate | Villa with appliances gave $1,580. Tower with two extras gave $2,530. Returning retained 300 m² and eight spaces and placed pricing within one pixel of the viewport top. |
| Block WebGL | Storefront opened previews and pricing. Failed cinema start offered the matching Home Cinema still. |
| Storefront and access | Switched previews, menu, theme, filters, FAQ and editable request. Checked page images and internal anchors. Request and login headings changed in all five languages and both back links use the current domain. |

First GPU use can still take several seconds. Smooth is the default for new visitors. Explicit Ultra selection is retained. No physical mobile device, Safari, real license issuance, outbound messaging, payment, or authenticated client data was used.

## Garden reception and tower continuity

The reference informed an original live scene with a branching tree, circular roof light, slats and upholstered seating. The existing apartment has no bedroom. The TV displays an animated landscape. First movement or pointer input interrupts the introductory camera.

Local Chrome at 1366×768 and touch emulation at 390×844 reached the apartment in about 0.6 seconds from activation after background preparation, measured to the start of the fade. This excludes first load and shader compilation. Both runs restored the controls, seated the camera at 1.12 m, operated the TV and hearth, stood up, walked, opened the spa, returned to the tower and re-entered. A separate Web Audio recording captured three distinct steps. Keep the seating, TV and hearth buttons adjacent on narrow screens.

## Corona realism, planar spa mirror & independent cold-session audit

Headless Chrome with WebGL 2 across desktop (1366 × 768), touch portrait (390 × 844), and touch landscape (844 × 390), tested in separate cold browser processes with clean HTTP caches (`serviceWorkers: 'block'`) plus live GitHub Pages checks (`serviceWorkers: 'allow'`). No physical mobile phone or Safari device was used.

| Check | Verified result |
| --- | --- |
| Cold storefront load (independent processes) | Desktop: 7.92 s ready / 7.97 s first interactive (28.9 FPS initial, 41.5 FPS during cloud dive, 20.0 MB heap). Mobile touch: 9.10 s ready / 9.13 s first interactive (60.3 FPS, p95 8.5 ms, 21.5 MB heap). |
| Cold direct tour (`tour.html#/room=reception`) | Desktop: 5.74 s ready / 5.75 s interactive (86.0 FPS, 0 jank frames, 23.5 MB). Mobile touch: 5.38 s ready / 5.44 s interactive (120.0 FPS, 0 jank frames, 24.0 MB). |
| Apartment entry (immediate vs prewarmed) | Immediate click before prewarm: 7.05 s. Post-prewarm transition: 0.49 s (487 ms). Hidden iframe renders before entry: 0; hidden tower renders while inside: 0; hidden iframe renders after return: 0 (38.8 MB heap after return). |
| Network, `saveData`, quality & WebGL fallback | `saveData` skipped automatic iframe prewarm while manual entry succeeded. Throttled mobile network loaded in 7.78 s. Default Smooth + persisted Ultra toggle verified. WebGL-disabled fallback hid `#building` cleanly and kept room previews and pricing active. |
| Visual realism & UI fixes | Fixed `deriveCoronaPBRMaps` 1024px row stride bug (eliminated flat grey lower fireplace wall & white oak floor blowout), fixed black spa mirror with live 1-pass planar reflection + mipmapped cube capture refreshing on lighting/time/palette changes, centered hearth flames cleanly inside firebox, replaced pergola stripes with dappled leaf sunlight, opened sightline-aligned volumetric cloud canyon, framed full tower from fountain to crown, grounded skyline in aerial haze, de-cluttered desktop/mobile HUD, and fixed `3D Measure` banner & stale hover prompt. |
| 3-viewport full regression & audio | 0 console/page/HTTP errors, 0 broken images across 19 storefront + 6 project images, 0 horizontal overflow on 1366×768 / 390×844 / 844×390, all 5 rooms & appliances + Dollhouse/Sun/Stacking(40)/Measure/CAD/Render Preview verified, collision bounds verified, 4 unmuted footsteps / 0 muted footsteps, 106,496 samples @ 48 kHz captured. |
