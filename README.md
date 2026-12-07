# Stitch reconstruction viewer

A browser-based 3D viewer that replays historical embroidery one stitch at a time, built as a starting point for expert-guided reconstruction from photographs and photogrammetry.

**Live:** https://xorgol.github.io/stitch-reconstruction-viewer/

## What it does
- Plays a design back stitch by stitch, with a needle, timeline, steps and back-of-work view.
- Reads real embroidery files in the browser: **DST, EXP, PES** (and a stitch-graph JSON format).
- "Hand reading" mode treats alternate needle holes as front and back, approximating hand working.
- Every stitch carries a certainty level (observed, inferred, hypothesis, not yet reviewed) that an expert can set by clicking it; the result exports as JSON.

## Bundled data
The five designs in `designs/` come from the Chicago History Museum's free
[Historical Florals](https://www.chicagohistory.org/historical-florals/) pack:
embroidery from an 18th-century robe à la française in the museum's collection,
digitized by Sewstine. Stitch geometry is from the DST files (stored base64-encoded),
colours from the PES files. **These designs are for personal, noncommercial use only**,
per the museum's terms (commercial use is strictly prohibited; noncommercial copying,
modification, distribution, and display are permitted without permission). Any code
license for the viewer does not extend to `designs/` or the bundled colour tables
derived from the pack.

The "flower sprig" sample is invented, for illustration only.

## Stitch-graph JSON (summary)
Coordinates in mm on the ground fabric. `threads` maps keys to `{name, color, width, material}`.
`steps` is the working order; each step has `title`, `technique`, `thread`, `note`, `evidence`
and `stitches`. Each stitch has `front` (points from where the needle comes up to where it goes
down; an optional third value is height above the fabric), `certainty`, optional `note`, and
`start: true` to begin a new thread.

## Running locally
Any static server, e.g. `python3 -m http.server`, then open http://localhost:8000.
Uses three.js r128 from cdnjs/jsDelivr.
