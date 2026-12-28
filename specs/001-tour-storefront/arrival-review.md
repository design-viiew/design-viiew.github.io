# WebGL arrival review

Open the homepage in a fresh Chrome profile with WebGL2. Let the cloud dive finish. Check the rotating tower and Arrival at dusk, then use Night, Day and Orbit. Focus the floor button, press ArrowDown from 40 and enter the residence. Return to the building and advance the room preview. Inspect the portrait layout and confirm that the camera controls leave the tower unobstructed.

Local Playwright observations during development on Windows with AMD Radeon Graphics via ANGLE D3D11, Ultra mode, unthrottled network to localhost

| Viewport | Time from navigation to dv:tower-ready | Orbit fps | Arrival fps |
| --- | --- | --- | --- |
| 1440 x 810 desktop | 4.03 s | 89.0 | 86.3 |
| 390 x 844 touch emulation, 780 x 1688 drawing buffer | 2.94 s | 81.0 | 81.6 |

Each rate uses the engine frame counter over a three-second interval after warm-up. The desktop check preceded the final cloud color and preload adjustments. Portrait uses the same computer GPU. These are individual samples, not phone hardware measurements or field data. The animated sky starts before the tower is ready. Direct3D reported shader compiler warnings on the FXAA path. The scene rendered, floor 39 opened, return navigation worked and the gallery advanced to Sky Terrace.
