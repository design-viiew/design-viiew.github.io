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
