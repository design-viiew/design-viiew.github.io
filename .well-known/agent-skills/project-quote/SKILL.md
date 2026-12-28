---
name: project-quote
description: Calculate starting USD prices and turnaround timelines for Design View custom 3D architectural tours and generate pre-filled quote links or project briefs.
---

# Design View 3D Tour Quote Calculator

Use this skill to estimate a custom walkable 3D architectural tour on `https://design-viiew.github.io/` or fetch live pricing data from `https://design-viiew.github.io/api/catalog.json`.

## Starting USD Packages

| Plan Index | Package | Starting Price | Approx. Timeline |
| :--- | :--- | :--- | :--- |
| `0` | Apartment | $800 USD | 5 days |
| `1` | Villa or duplex | $1,400 USD | 8 days |
| `2` | City & tower | $2,200 USD | 12 days |

## Optional Extras

| Extra Index | Option | Price | Extra Time |
| :--- | :--- | :--- | :--- |
| `0` | Daylight and sunset control | +$150 USD | +1 day |
| `1` | Interactive appliances, taps and cabinets | +$180 USD | +2 days |
| `2` | Material and drawing views | +$120 USD | +1 day |

## Pre-Filled Quote URL

Pass `plan`, `scope-area` (`60`–`1500` m²), `scope-rooms` (`1`–`14`), and repeatable `extra` parameters:

```text
https://design-viiew.github.io/?plan=1&scope-area=300&scope-rooms=8&extra=0&extra=1#pricing
```

Note: `scope-area` and `scope-rooms` are included in the review brief and do not alter the starting estimate. Final pricing follows floor-plan review; nothing is submitted automatically.

## Browser WebMCP Tool

On `/`, invoke `calculate_tour_quote` to compute the starting price, update the configurator UI, and receive the formatted project brief.
