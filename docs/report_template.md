# SIT Physics 1 Project Report Template
**Project**: Design a Model Building to Withstand Wind  
**Driving Question**: *What design features make a structure more resistant to wind?*

---

## 1. The Problem
Tall, slender buildings experience four wind hazards:
1. **Tipping over** when wind overturning torque `F_D · h_cp` exceeds restoring torque `m g L`.
2. **Sliding / frame collapse** when horizontal wind shear exceeds friction `μ m g` or structural yield limits.
3. **Organized vortex shedding** producing rhythmic cross-wind forces near the building's natural frequency `f_b`.
4. **Resonant sway** that lingers dangerously without energy dissipation.

## 2. Our Design (Inspired by Real Skyscrapers)
| Wind Problem | Our Feature | Inspired By | How We Prove It |
|---|---|---|---|
| Tipping over | Wide, heavy bronze podium base (~2× width) with sand/coin ballast | Eiffel Tower | Torque calculation + fan test (Exp. 4) |
| Wind load & organized vortices | 120° twist, 55% taper, rounded corners (`r = 0.6`), spiral V-groove | Shanghai Tower | Equal-volume shape & direction tests (Exps. 1–3, 5) |
| Remaining sway | Tuned pendulum near top (`0.86 H`) with oil damping | Taipei 101 / Shanghai Tower | Slow-motion decay time `t_20%` (Exps. 6–8) |

*Note on real Shanghai Tower reference (verify before final submission)*: ~632 m tall, 128 floors, ~120° twist, ~55% taper, reported to cut wind loads by roughly a quarter compared with a rectangular prism, with a ~1,000-tonne tuned mass damper near its top.

## 3. Physics Equations Used
- **Drag force**: `F_D = ½ ρ C_D A v²` (`ρ ≈ 1.225 kg/m³`)
- **Tipping equilibrium**: `F_D · h_cp ≤ m g L` → `v_tip = √(2 m g L / (ρ C_D A h_cp))`
- **Sliding equilibrium**: `F_D ≤ μ m g` → `v_slide = √(2 μ m g / (ρ C_D A))`
- **Strouhal vortex shedding**: `f_s(z) = St · v / D(z)` (`St ≈ 0.13` sharp → `0.20` rounded)
- **Tuned pendulum length**: `L = g / (2π f_b)²`
- **Modal participation**: `φ = (z_d / H_roof)^1.5` (highest floors sway most, so the damper works best near the top)

## 4. Predictions vs Measured Results
Summarize your simulator predictions alongside your physical wind-tunnel trials (minimum 3 trials per condition):

| Experiment | Independent Variable | Simulator Prediction | Measured Mean (± SD) | Match / Explanation |
|---|---|---|---|---|
| Exp. 1 | Shape (4 presets) | | | |
| Exp. 2 | Wind direction 0–120° | | | |
| Exp. 3 | Twist angle 0–180° | | | |
| Exp. 4 | Ballast mass | | | |
| Exp. 5 | Cross-wind shaking | | | |
| Exp. 6 | Damper locked vs free | | | |
| Exp. 7 | Pendulum length | | | |
| Exp. 8 | Damping fluid | | | |

*Include your plots exported from the simulator (Drag vs Speed, Direction Sweep, Vortex Frequency vs Height, Sway Time-Series, Frequency Response, and 2×2 Matrix).*

## 5. Efficiency Score
Our goal is to **survive the specified airflow while using minimal material**:
- Pass/Fail Gate: `STABLE` at target wind speed `v_target` (no tipping, no sliding, safety factor ≥ 1.0).
- Among passing designs: lower total structural mass `m_structure` (excluding removable ballast if scored separately) scores higher.
- Efficiency Metric (fill in): `Survived v_target? [Y/N] · Mass = ___ g · Peak Sway = ___ mm · t_20% = ___ s`.

## 6. Limits of Scaling to a Real Building
Discuss these six real-world physical limitations:
1. **Square-cube law**: Area scales as `s²` while mass/volume scales as `s³`. A miniature model cannot preserve both realistic density and wind-load ratios simultaneously.
2. **Reynolds number mismatch**: `Re = ρ v D / μ` is orders of magnitude lower in a desk-fan test than around a 632 m tower in a typhoon. Corner rounding and spiral grooves can have weaker boundary-layer effects at model scale.
3. **Damper mass ratio (`μ`)**: Real skyscrapers use a tiny effective modal mass ratio (~**0.3%** to 1% of building mass), whereas our desktop model uses **5–10%** so the swing and damping are clearly visible in a short video.
4. **Sway period**: Real Shanghai Tower sways slowly with a period of several seconds (~0.11 Hz), whereas a stiff 21.5 cm PLA model oscillates at several Hz (requiring a very short pendulum unless mounted on a flexible test base).
5. **Wind profile (atmospheric boundary layer)**: Real wind is gusty and speeds up strongly with height above the ground; city roughness creates turbulence across multiple scales.
6. **Desk-fan airflow**: A household fan creates a **swirling, non-uniform jet** that weakens away from the center — not a laminar wind tunnel.

## 7. Presentation Closing Line
> **"The twist reduces what the wind does to the building. The pendulum calms the motion that's left. Our tower does both."**
