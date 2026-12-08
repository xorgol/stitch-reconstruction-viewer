# Stitch Reconstruction Viewer & Interactive Tutorial

A browser-based 3D embroidery platform with two dedicated experiences built on a shared zero-build ES module core:

- **Display & Conservation Viewer (`index.html`)**: Replays historical embroidery stitch by stitch (DST, EXP, PES, PEC, and stitch-graph JSON) with hand/machine reading modes, back-of-work travels, and stitch certainty annotation.
- **Interactive Embroidery Tutorial (`tutorial.html`)**: A hands-busy follow-along studio for human embroiderers with parametric stitch kinematics (needle emerge, working-thread slack/loop/wrap, plunge, and cinch), numbered entry/exit holes, water-soluble transfer guidelines, auto-macro camera framing, single-stitch looping, and left-handed mirroring.

**Live:** https://xorgol.github.io/stitch-reconstruction-viewer/

## Architecture

```text
core/
  constants.js              # Layer 0: Shared enums, palettes, physical & rendering constants
  formats/                  # Layer 1: DST/EXP/PES/PEC parsers, graph flattening/mirroring, CHM catalog
  kinematics/               # Layer 1: Parametric hand-stitch motion & hole-marker evaluator
  tutorials/                # Layer 1: Core stitch drills + guided Botanical Flower Sprig project
  materials/                # Layer 2: Procedural PBR linen weave, transfer overlays, thread materials
  scene/                    # Layer 2: Reusable Three.js r170 StitchStage engine
apps/
  display/                  # Layer 3: Display & conservation annotation controller
  tutorial/                 # Layer 3: Interactive tutorial controller & styles
tests/
  core.test.mjs             # Node unit tests for Layer 0 & Layer 1 modules
```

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

The "flower sprig" sample and tutorial drills are invented, for illustration and instruction.

## Running locally & testing
Start any static server from the repository root:

```bash
python3 -m http.server 8000
```

Then open:
- Display viewer: `http://localhost:8000/index.html`
- Interactive tutorial: `http://localhost:8000/tutorial.html`

Run the pure core unit tests with Node:

```bash
node --test tests/core.test.mjs
```
