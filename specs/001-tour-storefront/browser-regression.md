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
