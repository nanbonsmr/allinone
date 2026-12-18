# SIT Physics 1 — Experiment Plan (8 Controlled Experiments)

Each experiment changes **one independent variable**, lists constants, specifies the measurement method and prediction, requires **at least 3 trials** per condition, and links to `docs/data_sheet_template.csv`.

---

### Experiment 1 — Shape Comparison at Constant Wind Speed
- **Variable changed**: Tower shape (`Plain prism`, `Taper only`, `Twist only`, `Shanghai Tower` — all 215 mm tall, equal material volume).
- **Constants**: Fan distance (50 cm), fan speed setting, wind direction (0° flat face), base mounting.
- **Measured**: Drag force `F_D` (force sensor or calibrated deflection of a spring-mounted base).
- **Prediction**: `F_D(Plain prism) > F_D(Taper only) ≈ F_D(Twist only) > F_D(Shanghai Tower)` due to smaller projected upper area, rounding, twist, and groove.
- **Trials**: ≥ 3 per shape (12+ total).

### Experiment 2 — Wind Direction Sweep (0° to 120°)
- **Variable changed**: Wind incidence angle (`0°, 15°, 30°, 45°, 60°, 75°, 90°, 105°, 120°`).
- **Constants**: Fan speed, distance, model mass. Compare `Plain prism` vs `Shanghai Tower`.
- **Measured**: Drag force `F_D` and `(max − min) / max` percentage variation.
- **Prediction**: Plain prism peaks sharply at flat-face angles and drops at corners; the 120° twisted Shanghai Tower shows a noticeably **flatter curve** with lower variation.
- **Trials**: ≥ 3 per angle per shape.

### Experiment 3 — Twist Angle Optimization
- **Variable changed**: Twist angle (`0°, 60°, 120°, 180°`).
- **Constants**: Taper (55%), rounding (0.6), groove (on), height (215 mm), volume, wind speed.
- **Measured**: Drag force `F_D` averaged across 0° and 60° wind directions, plus cross-wind jitter.
- **Prediction**: Drag variation and cross-wind excitation fall sharply from 0° to 120°; gains taper off between 120° and 180°.
- **Trials**: ≥ 3 per angle.

### Experiment 4 — Tipping & Sliding Speed vs Mass / Ballast
- **Variable changed**: Podium ballast (`0 g, 100 g, 200 g, 300 g`).
- **Constants**: Shape (Shanghai Tower), surface friction `μ` (same table sheet), wind direction (0°).
- **Measured**: Minimum wind speed `v_tip` (with sliding stop) or `v_slide` (without sliding stop).
- **Prediction**: Both `v_tip = √(2mgL / (ρ C_D A h_cp))` and `v_slide = √(2μmg / (ρ C_D A))` increase proportionally with **`√m`**.
- **Trials**: ≥ 3 per ballast level.

### Experiment 5 — Cross-Wind Vortex Shaking (Prism vs Shanghai)
- **Variable changed**: Tower shape (`Plain prism` vs `Shanghai Tower`), mounted on a lightly flexible base.
- **Constants**: Low/medium fan speed scanned toward lock-in resonance, camera slow-motion setup.
- **Measured**: Peak cross-wind tip amplitude (mm) tracked from slow-motion video.
- **Prediction**: Plain prism exhibits stronger rhythmic cross-wind oscillation (organized vortices adding in phase); Shanghai Tower shakes less because twist shifts shedding phases and taper spreads frequencies.
- **Trials**: ≥ 3 per shape.

### Experiment 6 — Free Sway Decay (Pendulum Locked vs Free)
- **Variable changed**: Pendulum state (`Locked` vs `Free / Tuned`).
- **Constants**: Initial top push (`1.0 cm` pull-and-release), tower shape, damping fluid (oil).
- **Measured**: Time `t_20%` for tip sway amplitude to drop from 1.0 cm down to **0.2 cm (20%)**, measured from slow-motion video.
- **Prediction**: With the tuned pendulum free, energy transfers from the tower to the sphere and dissipates in the oil, cutting `t_20%` drastically compared with the locked case.
- **Trials**: ≥ 3 locked, ≥ 3 free.

### Experiment 7 — Pendulum Length Tuning (Detuned vs Tuned)
- **Variable changed**: Pendulum length `L` (`0.5 × L_tuned` short, `1.0 × L_tuned` tuned, `1.6 × L_tuned` long).
- **Constants**: Bob mass, oil viscosity, initial 1 cm push, building frequency `f_b`.
- **Measured**: Decay time `t_20%` to 20% amplitude.
- **Prediction**: The **tuned** length `L = g / (2π f_b)²` achieves the fastest decay; both shorter and longer detuned pendulums fall out of phase and damp much more slowly.
- **Trials**: ≥ 3 per length.

### Experiment 8 — Oil Damping Amount
- **Variable changed**: Damping fluid in the cup (`None / air`, `Vegetable oil`, `Thick syrup`).
- **Constants**: Pendulum length `L = L_tuned`, bob mass, 1 cm push.
- **Measured**: Decay time `t_20%` and number of visible swings before settling.
- **Prediction**: Air (under-damped) lets the pendulum keep swinging energy back into the tower; medium oil (near-optimal `ζ_p ≈ 0.1–0.2`) settles fastest; thick syrup (over-damped) locks the bob partially so it performs worse than oil.
- **Trials**: ≥ 3 per fluid.

---

### Quick Data Sheet Reference
Record every run in `docs/data_sheet_template.csv` or export directly from the simulator's **Trial Log → Export CSV** button. Always report mean ± range (or standard deviation) across the ≥ 3 trials.
