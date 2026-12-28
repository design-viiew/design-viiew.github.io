---
name: tour-navigation
description: Deep-link into Design View's Burj Al Waha 3D tower and six walkable apartment rooms (including Master Suite bed/sleep), or control lighting, weather, and interactive room features via URLs and WebMCP.
---

# Design View 3D Tour Navigation

Use this skill to open specific views of **Burj Al Waha (Dubai Hills)** or control the interactive WebGL 2 experience on `https://design-viiew.github.io/`.

## Direct Room URLs

| Room | URL | Highlights |
| :--- | :--- | :--- |
| Living Room | `https://design-viiew.github.io/tour.html#/room=reception` | Olive tree under skylight oculus, bouclé sofa seating, TV, fireplace |
| Sky Terrace | `https://design-viiew.github.io/tour.html#/room=terrace` | Sliding glass balcony door, outdoor fire bowl, Dubai Hills sunset |
| Oak Kitchen | `https://design-viiew.github.io/tour.html#/room=kitchen` | Interactive fridge, double ovens, cooktop, cabinets, brass faucet |
| Private Spa | `https://design-viiew.github.io/tour.html#/room=spa` | Planar mirror reflection, dual vanity faucets, rain shower |
| Master Suite | `https://design-viiew.github.io/tour.html#/room=bedroom` | Corner skyline glass, sculpted king bed, interactive Lie / Sleep mode |
| Home Cinema | `https://design-viiew.github.io/tour.html#/room=cinema` | 4K screening wall, dimmed lighting, night skyline |
| Tower Exterior | `https://design-viiew.github.io/tour.html#/room=exterior` | 40-floor 360° tower orbit with Day, Dusk, Night, and Storm |

## Floor Selection

Open a specific floor (`1` to `40`) with:

```text
https://design-viiew.github.io/tour.html#/fl=21
```

## Browser WebMCP Tools

- On `/` (`index.html`): `preview_room`, `control_tower_view`, `get_studio_catalog`
- On `/tour.html`: `navigate_tour_room`, `toggle_interior_feature`
