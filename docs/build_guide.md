# Build Guide — 3D Printed Twist & Damper Tower (215 mm)

## 1. Printer Size & Files
The complete model (podium, shaft, crown, and beacon pole) is **215 mm tall**, staying comfortably under the **220 mm** printer height limit.

Files in `export/`:
- `twist_damper_tower_print_215mm.stl` — single-piece print for drag/shape tests.
- `twist_damper_tower_split_bottom_172mm.stl` — lower shaft (0–0.80 H).
- `twist_damper_tower_split_top_43mm.stl` — upper crown + **hollow open damper hall** (0.80–1.00 H).
- `plain_prism_print_215mm.stl`, `twist_only_print_215mm.stl`, `taper_only_print_215mm.stl` — equal-volume comparison shapes.
- `damper_parts.stl` — golden-style sphere, suspension frame, and bumper ring.

## 2. Recommended Printing Settings
- **Material**: PLA (matte or silk gray/silver shows the twist clearly; gold filament optional for the damper).
- **Layer height**: `0.2 mm` (0.16 mm if you want extra crisp floor lines).
- **Wall loops / perimeters**: `2–3` (0.4 mm nozzle).
- **Infill**: `10–15%` gyroid or grid (minimizes mass while staying rigid).
- **Supports**: **None needed** for the twisting skin (max overhang angle is well under 45°). Use a small 5 mm brim if bed adhesion is weak.
- **Orientation**: Models are already exported in **mm, Z-up**, base flat on the build plate.

## 3. Joining the Split Halves
1. Dry-fit `split_bottom_172mm` and `split_top_43mm` together and check alignment of the spiral V-groove.
2. Wrap masking tape or rubber bands cleanly if testing multiple pendulum setups, **or** bond permanently with 2–3 small drops of CA glue or hot glue around the outer rim once the pendulum thread is installed.
3. Keep the top hall open or removable if you need to swap oil/syrup cups during Experiment 8.

## 4. Adding Sand / Coins as Podium Ballast
The podium base (`0–0.03 H`, wide ~2× tower footprint) is **hollow**:
1. Weigh the empty printed model and record `m_tower` (in grams).
2. Pour dry fine sand, steel washers, or coins into the lower podium cavity.
3. Seal the underside with painter's tape or a thin cardboard disc.
4. Weigh the filled model (`m_total = m_tower + m_ballast`) so you can compute the exact restoring torque `τ = m_total · g · L`.

## 5. Hanging a Real Tuned Pendulum (~0.86 H)
1. Measure or tie a fine sewing thread or fishing line to a **mass** (an **M6 hex nut**, stacked washers, or a small steel ball bearing — aim for **5–10% of the tower's vibrating mass**).
2. Attach the upper end of the thread to a small cross-pin (toothpick or paperclip) resting across the ceiling of the damper hall at **0.86 H (~18.5 cm above the base)**.
3. Place a small bottle-cap cup beneath the hanging weight and fill with air (no oil), vegetable oil, or corn syrup for Experiment 8.

## 6. Measuring Your Model's Natural Sway Frequency (`f_b`)
1. Mount the tower firmly on a flexible base (or clamp the podium lightly to a foam block/spring stand so it sways).
2. Gently flick the top sideways ~1 cm and film it with a phone in **slow motion (120 or 240 fps)**.
3. Count how many complete back-and-forth cycles occur over a measured time interval `Δt` (remember to divide video duration by the slow-mo factor!).
4. Compute `f_b = cycles / Δt`. Use this measured value in the simulator's **"Our model"** slider.

## 7. Pendulum Length Table — `L = g / (2π f_b)²`
| Measured Sway Freq `f_b` (Hz) | Period `T = 1/f_b` (s) | Tuned Length `L` (cm) | Fits in 13 mm Damper Hall? |
|---:|---:|---:|:---|
| 1.5 | 0.667 | 11.04 | External / lower floor test |
| 2.0 | 0.500 | 6.21 | External / lower floor test |
| 2.5 | 0.400 | 3.98 | Tight — lower damper hall |
| 3.0 | 0.333 | 2.76 | Needs 0.70–0.86 H open shaft |
| 4.0 | 0.250 | 1.55 | Slight trim — just over hall height |
| 5.0 | 0.200 | 0.99 | Yes (0.99 cm) |
| 6.0 | 0.167 | 0.69 | Yes (0.69 cm) |
| 8.0 | 0.125 | 0.39 | Very short (hard to tie) |
| 10.0 | 0.100 | 0.25 | Very short — consider flexible base |

*Tip*: Real 3D-printed PLA towers resting on a stiff table often vibrate faster than 5 Hz. Mounting the test tower on a lightly flexible foam pad or strip lowers `f_b` to ~2–5 Hz, making the pendulum length much easier to build and observe clearly!

## 8. Fan Setup & Measuring Wind Speed
- Place a household desk fan **40–60 cm** directly upwind, centered at mid-height of the tower.
- Place a cardboard flow straightener (bundle of drinking straws) if you want steadier, less swirling airflow.
- Measure wind speed `v` right at the model's front plane (with the model removed) using a handheld **anemometer** (or smartphone anemometer app calibrated against a known source). Record speed at each fan setting (Low / Medium / High) and at **3 heights** (base, middle, crown) to document non-uniform flow in your report.
