# Design View — Public Catalog & Agent Integration Docs

Design View builds photoreal, browser-based walkable 3D architectural tours for apartments, villas, and towers.

## Read-Only JSON Endpoints

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `https://design-viiew.github.io/api/catalog.json` | `GET` | Full catalog of Burj Al Waha rooms, deep links, pricing plans, and optional extras. |
| `https://design-viiew.github.io/api/status.json` | `GET` | Service status and canonical URLs. |
| `https://design-viiew.github.io/docs/openapi.json` | `GET` | OpenAPI 3.1 specification for the read-only catalog endpoints. |

## Deep-Link Tour URLs

- Reception (Living Room): `https://design-viiew.github.io/tour.html#/room=reception`
- Sky Terrace: `https://design-viiew.github.io/tour.html#/room=terrace`
- Oak Kitchen: `https://design-viiew.github.io/tour.html#/room=kitchen`
- Private Spa: `https://design-viiew.github.io/tour.html#/room=spa`
- Master Bedroom Suite: `https://design-viiew.github.io/tour.html#/room=bedroom`
- Home Cinema: `https://design-viiew.github.io/tour.html#/room=cinema`
- Exterior Tower (40 Floors): `https://design-viiew.github.io/tour.html#/room=exterior`
- Specific Tower Floor (`1`–`40`): `https://design-viiew.github.io/tour.html#/fl=21`

## Pre-Filled Quote Query Parameters

Open `https://design-viiew.github.io/?plan=1&scope-area=300&scope-rooms=8&extra=0&extra=1#pricing` to pre-select a package, area (`60`–`1500` m²), connected spaces (`1`–`14`), and extras (`0` Daylight, `1` Appliances, `2` Materials).

## Browser WebMCP Tools

When visited in a WebMCP-enabled browser (`window.toolManager` or `document.modelContext`), the homepage registers:

- `get_studio_catalog`
- `calculate_tour_quote`
- `preview_room`
- `control_tower_view`

And `tour.html` registers:

- `navigate_tour_room`
- `toggle_interior_feature`
