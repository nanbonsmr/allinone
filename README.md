# Twist & Damper Tower — 3D Wind & Earthquake Simulator

Interactive 3D simulator, printable STL/GLB model generator, and SIT Physics 1 experiment kit recreating the **Shanghai Tower** (twisting double-skin glass facade, spiral V-groove, bronze podium, observation deck, open slatted crown, and golden tuned mass damper).

> **"The twist reduces what the wind does to the building. The pendulum calms the motion that's left. Our tower does both."**

## Quick Start (Run Simulator Locally)
```bash
npm install
npm run dev
```
Open `http://localhost:3000`. Press **`H`** anytime to hide/show the bottom control dock for an unobstructed view.

## Regenerate Printable STL & Blender GLB Files
All geometry comes from the single shared function `buildTower(THREE, params)` in `src/tower/buildTower.ts`. Every exported part is checked for **closed outward normals (positive signed volume)** and **height ≤ 220 mm**.

```bash
npx tsx scripts/export-models.ts
```

Generated files in `export/`:
- `twist_damper_tower_print_215mm.stl` — full 215 mm model (Z-up, mm)
- `twist_damper_tower_split_bottom_172mm.stl` — bottom shaft (0–0.80 H)
- `twist_damper_tower_split_top_43mm.stl` — top section with hollow open damper hall (0.80–1.00 H)
- `plain_prism_print_215mm.stl`, `twist_only_print_215mm.stl`, `taper_only_print_215mm.stl` — equal-volume comparison models
- `damper_parts.stl` — sphere, frame, and bumper ring
- `twist_damper_tower.glb` — full rest-position assembly for Blender

## Opening in Blender
1. Open Blender → **File → Import → glTF 2.0 (.glb/.gltf)**.
2. Select `export/twist_damper_tower.glb`.
3. The building parts, podium, crown, and golden damper import with PBR materials and hierarchy ready for rendering or animation.

## Documentation & Experiments
- `docs/build_guide.md` — slicer settings, joining split halves, sand ballast, hanging a real pendulum, and measuring `f_b`
- `docs/experiment_plan.md` — 8 controlled experiments (≥ 3 trials each)
- `docs/report_template.md` — structured SIT Physics 1 report template & scaling limits
- `docs/data_sheet_template.csv` — ready-to-fill data sheet

## GitHub Pages Standalone Simulator
A zero-build, single-file HTML version loading Three.js r0.170 from a CDN lives in `public/github-pages/simulator.html`, paired with a redirecting `public/github-pages/index.html` for GitHub Pages deployment.

## Run Unit Tests
```bash
npx tsx --test src/physics/windPhysics.test.ts
```
