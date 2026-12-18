import {
  DamperParams,
  ModelParams,
  REAL_BUILDING_CONSTANTS,
  ShapeParams,
  StabilityStatus,
  StaticPhysicsResult,
  VortexSlice,
} from '../types/simulator';

export const AIR_DENSITY = 1.225; // kg/m^3
export const GRAVITY = 9.81; // m/s^2
export const LIFT_COEFF = 0.3; // C_L per slice
export const BUILDING_ZETA = 0.02; // ζ_b
export const PODIUM_HEIGHT_FRAC = 0.03;
export const SKIN_TOP_FRAC = 0.93;
export const CROWN_TOP_FRAC = 1.0;
export const DAMPER_HALL_BOTTOM_FRAC = 0.80;
export const DAMPER_HALL_TOP_FRAC = 0.86;
export const OBS_DECK_BOTTOM_FRAC = 0.87;
export const OBS_DECK_TOP_FRAC = 0.92;
export const VORTEX_SLICE_COUNT = 20;

export interface Point2D {
  x: number;
  z: number;
}

/**
 * Generates a rounded equilateral triangle outline with optional V-groove notch on one corner.
 * Matches the Shanghai Tower cross-section geometry used in buildTower().
 * Nominal circumradius before scaling is 1.0 (plan width ≈ 1.85–2.0 depending on rounding).
 */
export function generatePlanOutline(
  rounding: number,
  groove: boolean,
  segmentsPerSide = 24
): Point2D[] {
  const r = Math.max(0, Math.min(1, rounding));
  const total = segmentsPerSide * 3;
  const pts: Point2D[] = [];

  for (let i = 0; i < total; i++) {
    const theta = (i / total) * Math.PI * 2;
    // Equilateral triangle polar radius with smooth corner rounding and gentle side bulge
    // 3 lobes aligned at angles 0, 2π/3, 4π/3
    const sector = ((theta % ((2 * Math.PI) / 3)) + (2 * Math.PI) / 3) % ((2 * Math.PI) / 3);
    const localAngle = sector - Math.PI / 3; // [-π/3, π/3]

    // Exact flat-sided triangle distance from center (circumradius = 1, apothem = 0.5)
    const cosA = Math.cos(localAngle);
    const triR = 0.5 / Math.max(0.5, cosA);

    // Crisp rounded equilateral triangle with sculptural lobes + corner rounding
    // When rounding=0 -> crisp sharp triangle; rounding=0.6 (Shanghai) -> dramatic rounded triangle
    const bulgeFactor = 1.0 + 0.18 * r * Math.cos(3 * theta);
    const circleBlend = 0.04 + 0.34 * r;
    const baseTri = 0.5 / Math.cos(localAngle);
    const smoothPower = 1.4 + (1.0 - r) * 7.0;
    // Softly cap corners with smooth harmonic rounding
    const cornerSoft = Math.pow(
      Math.pow(Math.abs(baseTri), -smoothPower) + Math.pow(0.95, -smoothPower),
      -1 / smoothPower
    );
    let rad = (1 - circleBlend) * cornerSoft + circleBlend * (0.8 * bulgeFactor);

    // Normalize sharp triangle corners gently
    if (r < 0.01) {
      rad = baseTri * 0.92;
    }

    // Clamp mild sanity range
    rad = Math.max(0.34, Math.min(1.08, rad));

    // V-shaped vertical groove (notch) on ONE corner (around theta = 0), deeply sculpted so the spiral reads clearly
    if (groove) {
      let dTheta = theta;
      if (dTheta > Math.PI) dTheta -= Math.PI * 2;
      const grooveHalfAngle = 0.27; // ~31° wide sculptural notch
      if (Math.abs(dTheta) < grooveHalfAngle) {
        const u = Math.abs(dTheta) / grooveHalfAngle; // 0 at center of groove, 1 at rim
        // Crisp V-notch profile with slightly softened root for clean 3D printing
        const notchShape = 1.0 - Math.pow(u, 1.45);
        const depth = 0.29; // pronounced spiral V-channel
        rad -= depth * notchShape;
      }
    }

    pts.push({
      x: rad * Math.cos(theta),
      z: rad * Math.sin(theta),
    });
  }

  return pts;
}

/**
 * Computes signed 2D polygon area (shoelace formula, positive for CCW).
 */
export function computePolygonArea(pts: Point2D[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.z - b.x * a.z;
  }
  return Math.abs(sum) * 0.5;
}

/**
 * Taper profile from u=0 (top of podium, 0.03H) to u=1 (top of skin/crown, 0.93H/1.0H).
 * Fuller in the lower half, narrowing faster near the top (matching Shanghai Tower profile).
 */
export function computeTaperScale(u: number, taperPct: number): number {
  const clampedU = Math.max(0, Math.min(1.15, u));
  const minScale = Math.max(0.4, Math.min(1.0, taperPct / 100));
  // Smooth fuller lower half: stays near 1.0 longer, drops steeper toward u=1
  const curve = 0.25 * clampedU + 0.75 * Math.pow(Math.min(1, clampedU), 2.1);
  if (clampedU <= 1) {
    return 1 - (1 - minScale) * curve;
  }
  // Crown gently continues narrowing slightly
  return minScale * (1 - 0.08 * (clampedU - 1));
}

/**
 * Smooth twist angle in radians at normalized shaft height u ∈ [0, 1].
 */
export function computeTwistRad(u: number, twistDeg: number): number {
  const clampedU = Math.max(0, Math.min(1.12, u));
  return (twistDeg * Math.PI / 180) * clampedU;
}

/**
 * Computes normalized volume factor (integral of taper(u)^2 du * baseArea) for a shape.
 */
export function computeNormalizedVolume(shape: Pick<ShapeParams, 'taperPct' | 'rounding' | 'groove'>): number {
  const outline = generatePlanOutline(shape.rounding, shape.groove, 20);
  const baseArea = computePolygonArea(outline);
  const steps = 40;
  let vol = 0;
  for (let i = 0; i < steps; i++) {
    const u = (i + 0.5) / steps;
    const s = computeTaperScale(u, shape.taperPct);
    vol += baseArea * s * s / steps;
  }
  return vol;
}

const REFERENCE_SHANGHAI_VOLUME = computeNormalizedVolume({
  taperPct: 55,
  rounding: 0.6,
  groove: true,
});

/**
 * Volume preservation scale factor so comparing Prism vs Twist vs Taper vs Shanghai uses
 * the exact same volume of material (normalized to the default Shanghai Tower volume).
 */
export function computeVolumeScale(shape: Pick<ShapeParams, 'taperPct' | 'rounding' | 'groove'>): number {
  const vol = computeNormalizedVolume(shape);
  if (vol <= 1e-6) return 1;
  return Math.sqrt(REFERENCE_SHANGHAI_VOLUME / vol);
}

/**
 * Computes the assumed drag coefficient C_D from the cross-section shape.
 * 1.3 for a sharp prism, falling to ~0.9 for full rounding, minus 0.05 with the groove.
 */
export function computeAssumedCd(rounding: number, groove: boolean): number {
  const r = Math.max(0, Math.min(1, rounding));
  const cd = 1.3 - 0.4 * r - (groove ? 0.05 : 0);
  return Math.max(0.5, Math.min(1.6, Number(cd.toFixed(3))));
}

/**
 * Projects a rotated 2D outline perpendicular to the wind direction to measure its width D.
 * windDirRad = 0 means wind travels along +X (hits -X face), so cross-wind axis is Z.
 */
export function projectedWidth(outline: Point2D[], rotRad: number, windDirRad: number): number {
  const relAngle = rotRad - windDirRad;
  const sinA = Math.sin(relAngle);
  const cosA = Math.cos(relAngle);
  let minP = Infinity;
  let maxP = -Infinity;
  for (let i = 0; i < outline.length; i++) {
    const p = outline[i];
    // Cross-wind projection = -x*sin(rel) + z*cos(rel)
    const proj = -p.x * sinA + p.z * cosA;
    if (proj < minP) minP = proj;
    if (proj > maxP) maxP = proj;
  }
  return maxP - minP;
}

/**
 * Computes the frontal area A and center of pressure h_cp by integrating the tower's
 * orthographic silhouette slices as seen from the wind direction.
 */
export function measureSilhouette(
  shape: ShapeParams,
  heightCm: number,
  baseWidthCm: number,
  windDirDeg: number
): {
  areaCm2: number;
  hCpCm: number;
  volumeScale: number;
  effectiveBaseWidthCm: number;
} {
  const volScale = computeVolumeScale(shape);
  const effectiveBaseWidthCm = baseWidthCm * volScale;
  // Nominal outline spans ~1.84 units wide, so unit-to-cm factor is baseWidthCm / 1.84
  const unitScaleCm = (baseWidthCm / 1.84) * volScale;
  const outline = generatePlanOutline(shape.rounding, shape.groove, 20);
  const windRad = (windDirDeg * Math.PI) / 180;

  const topFrac = shape.includeCrown ? CROWN_TOP_FRAC : SKIN_TOP_FRAC;
  const slices = 50;
  const shaftStart = PODIUM_HEIGHT_FRAC * heightCm;
  const shaftHeight = (topFrac - PODIUM_HEIGHT_FRAC) * heightCm;
  const dz = shaftHeight / slices;

  // Include podium silhouette (2x base tower width, height 0.03H)
  const podiumHeight = PODIUM_HEIGHT_FRAC * heightCm;
  const podiumWidth = baseWidthCm * 2.0; // podium stays wide as the fixed tipping-resistant base
  let areaCm2 = podiumWidth * podiumHeight;
  let momentCm3 = areaCm2 * (podiumHeight * 0.5);

  for (let i = 0; i < slices; i++) {
    const zMid = shaftStart + (i + 0.5) * dz;
    const u = (zMid - shaftStart) / ((SKIN_TOP_FRAC - PODIUM_HEIGHT_FRAC) * heightCm);
    const scale = computeTaperScale(u, shape.taperPct);
    const twist = computeTwistRad(u, shape.twistDeg);
    const widthCm = projectedWidth(outline, twist, windRad) * unitScaleCm * scale;
    const dA = widthCm * dz;
    areaCm2 += dA;
    momentCm3 += dA * zMid;
  }

  const hCpCm = areaCm2 > 0 ? momentCm3 / areaCm2 : heightCm * 0.5;
  return { areaCm2, hCpCm, volumeScale: volScale, effectiveBaseWidthCm };
}

/**
 * Computes static rigid-body wind stability physics (drag, moments, v_tip, v_slide, SF, badge).
 */
export function computeStaticPhysics(
  windSpeedMs: number,
  windDirDeg: number,
  model: ModelParams,
  shape: ShapeParams
): StaticPhysicsResult {
  const cdAssumed = computeAssumedCd(shape.rounding, shape.groove);
  const isCdOverridden = model.cdOverride !== null && Number.isFinite(model.cdOverride);
  const cd = isCdOverridden ? Math.max(0.2, Math.min(2.5, model.cdOverride as number)) : cdAssumed;

  const sil = measureSilhouette(shape, model.heightCm, model.baseWidthCm, windDirDeg);
  const areaM2 = sil.areaCm2 * 1e-4;
  const hCpM = sil.hCpCm * 1e-2;
  // Podium footprint is ~2x tower base width (radius = baseWidthCm)
  const leverArmCm = model.baseWidthCm * 1.0;
  const leverArmM = leverArmCm * 1e-2;

  const totalMassKg = Math.max(0.01, (model.massG + model.ballastG) * 1e-3);
  const dragForceN = 0.5 * AIR_DENSITY * cd * areaM2 * windSpeedMs * windSpeedMs;
  const tipMomentNm = dragForceN * hCpM;
  const restoreMomentNm = totalMassKg * GRAVITY * leverArmM;
  const frictionForceN = model.frictionMu * totalMassKg * GRAVITY;

  const denomTip = AIR_DENSITY * cd * areaM2 * hCpM;
  const denomSlide = AIR_DENSITY * cd * areaM2;

  const vTipMs = denomTip > 0 ? Math.sqrt((2 * totalMassKg * GRAVITY * leverArmM) / denomTip) : Infinity;
  const vSlideMs = model.slidingStop
    ? Infinity
    : denomSlide > 0
      ? Math.sqrt((2 * frictionForceN) / denomSlide)
      : Infinity;

  const tipSafetyFactor = tipMomentNm > 1e-12 ? restoreMomentNm / tipMomentNm : Infinity;
  const slideSafetyFactor =
    model.slidingStop || dragForceN <= 1e-12 ? Infinity : frictionForceN / dragForceN;

  const safetyFactor = Math.min(tipSafetyFactor, slideSafetyFactor);

  let status: StabilityStatus = 'STABLE';
  if (tipSafetyFactor < 1) {
    status = 'TIPPING';
  } else if (!model.slidingStop && slideSafetyFactor < 1) {
    status = 'SLIDING';
  } else if (safetyFactor < 1.5) {
    status = 'WARNING';
  }

  return {
    cd,
    cdAssumed,
    isCdOverridden,
    areaM2,
    areaCm2: sil.areaCm2,
    hCpM,
    hCpCm: sil.hCpCm,
    leverArmM,
    leverArmCm,
    totalMassKg,
    dragForceN,
    tipMomentNm,
    restoreMomentNm,
    frictionForceN,
    vTipMs,
    vSlideMs,
    tipSafetyFactor,
    slideSafetyFactor,
    safetyFactor,
    status,
    volumeScale: sil.volumeScale,
    effectiveBaseWidthCm: sil.effectiveBaseWidthCm,
  };
}

/**
 * Computes drag force vs wind direction sweep (0..360 deg).
 */
export function computeDirectionSweep(
  windSpeedMs: number,
  model: ModelParams,
  shape: ShapeParams,
  stepDeg = 10
): { dirDeg: number; currentN: number; prismN: number }[] {
  const prismShape: ShapeParams = {
    twistDeg: 0,
    taperPct: 100,
    rounding: 0,
    groove: false,
    includeCrown: shape.includeCrown,
  };
  const rows: { dirDeg: number; currentN: number; prismN: number }[] = [];
  for (let d = 0; d <= 360; d += stepDeg) {
    const cur = computeStaticPhysics(windSpeedMs, d, model, shape);
    const pr = computeStaticPhysics(windSpeedMs, d, { ...model, cdOverride: null }, prismShape);
    rows.push({
      dirDeg: d,
      currentN: cur.dragForceN,
      prismN: pr.dragForceN,
    });
  }
  return rows;
}

const SLICE_PALETTE = [
  '#2563eb', '#2171b5', '#1d91c0', '#238b45', '#41ab5d',
  '#74c476', '#a6d854', '#d9ef8b', '#fee08b', '#fdae61',
  '#f46d43', '#d73027', '#c51b7d', '#9e0142', '#5e4fa2',
  '#3288bd', '#66c2a5', '#abdda4', '#e6f598', '#f59e0b',
];

/**
 * Splits the tower shaft into 20 horizontal vortex-shedding slices.
 */
export function computeVortexSlices(
  shape: ShapeParams,
  heightCm: number,
  baseWidthCm: number,
  windSpeedMs: number,
  windDirDeg: number
): VortexSlice[] {
  const volScale = computeVolumeScale(shape);
  const unitScaleCm = (baseWidthCm / 1.84) * volScale;
  const outline = generatePlanOutline(shape.rounding, shape.groove, 20);
  const windRad = (windDirDeg * Math.PI) / 180;
  const strouhal = 0.13 + 0.07 * Math.max(0, Math.min(1, shape.rounding));

  const shaftStart = PODIUM_HEIGHT_FRAC * heightCm;
  const shaftHeight = (SKIN_TOP_FRAC - PODIUM_HEIGHT_FRAC) * heightCm;
  const slices: VortexSlice[] = [];

  for (let i = 0; i < VORTEX_SLICE_COUNT; i++) {
    const u = (i + 0.5) / VORTEX_SLICE_COUNT;
    const heightAtSlice = shaftStart + u * shaftHeight;
    const taperScale = computeTaperScale(u, shape.taperPct);
    const twistRad = computeTwistRad(u, shape.twistDeg);
    const widthCm = Math.max(0.4, projectedWidth(outline, twistRad, windRad) * unitScaleCm * taperScale);
    const widthM = widthCm * 1e-2;
    const freqHz = windSpeedMs > 0.01 ? (strouhal * windSpeedMs) / widthM : 0;
    // Twist rotates the shedding separation line around the cylinder -> strong phase decorrelation
    const phaseRad = twistRad * 2.0 + (shape.groove ? Math.sin(twistRad * 3) * 0.45 : 0);
    slices.push({
      index: i,
      zFrac: heightAtSlice / heightCm,
      heightCm: heightAtSlice,
      widthCm,
      strouhal,
      freqHz,
      phaseRad,
      twistAtZDeg: (twistRad * 180) / Math.PI,
      color: SLICE_PALETTE[i % SLICE_PALETTE.length],
    });
  }

  return slices;
}

/**
 * Summed cross-wind vortex lift force at time t from all 20 slices.
 */
export function computeVortexSideForceN(
  slices: VortexSlice[],
  heightCm: number,
  windSpeedMs: number,
  tSec: number
): number {
  const dzM = ((SKIN_TOP_FRAC - PODIUM_HEIGHT_FRAC) * heightCm * 1e-2) / slices.length;
  let totalF = 0;
  const q = 0.5 * AIR_DENSITY * LIFT_COEFF * windSpeedMs * windSpeedMs;
  for (let i = 0; i < slices.length; i++) {
    const s = slices[i];
    const widthM = s.widthCm * 1e-2;
    totalF += q * widthM * dzM * Math.sin(2 * Math.PI * s.freqHz * tSec + s.phaseRad);
  }
  return totalF;
}

/**
 * Computes the optimal tuned pendulum length L = g / (2π f_b)^2 in meters and cm.
 */
export function tunePendulumLengthCm(buildingFreqHz: number): number {
  const f = Math.max(0.05, buildingFreqHz);
  const omega = 2 * Math.PI * f;
  const lMeters = GRAVITY / (omega * omega);
  return lMeters * 100;
}

export function getActiveBuildingFreqHz(damper: DamperParams): number {
  return damper.mode === 'real' ? REAL_BUILDING_CONSTANTS.freqHz : Math.max(0.5, damper.buildingFreqHz);
}

export function getModalParticipationFactor(heightPct: number): number {
  const frac = Math.max(0.4, Math.min(0.9, heightPct / 100));
  return Math.pow(frac, 1.5);
}

export interface CoupledAxisState {
  x: number; // roof displacement (m)
  vx: number; // roof velocity (m/s)
  y: number; // pendulum mass displacement (m)
  vy: number; // pendulum mass velocity (m/s)
}

/**
 * Steps the 2-DOF coupled building + tuned mass damper system using 4th-order Runge-Kutta.
 * Equations (per unit building mass):
 *   x'' = -ωb² x - 2ζb ωb x' + μ φ² (ωp² (y - φx) + 2ζp ωp (y' - φx')) / φ + F(t)/m - a_ground(t)
 *   y'' = -(ωp² (y - φx) + 2ζp ωp (y' - φx')) - a_ground(t)
 */
export function stepCoupledAxis(
  state: CoupledAxisState,
  dt: number,
  omegaB: number,
  zetaB: number,
  omegaP: number,
  zetaP: number,
  mu: number,
  phi: number,
  damperEnabled: boolean,
  forcePerMass: number,
  groundAccel: number
): CoupledAxisState {
  const substeps = Math.max(1, Math.ceil(dt * omegaB * 6));
  const h = dt / substeps;
  const effMu = damperEnabled ? mu : 0;

  let { x, vx, y, vy } = state;

  const accel = (cx: number, cvx: number, cy: number, cvy: number): [number, number] => {
    if (!damperEnabled) {
      const ax = -omegaB * omegaB * cx - 2 * zetaB * omegaB * cvx + forcePerMass - groundAccel;
      // Rigidly locked to building floor at φx
      return [ax, phi * ax];
    }
    const relY = cy - phi * cx;
    const relVy = cvy - phi * cvx;
    const coup = omegaP * omegaP * relY + 2 * zetaP * omegaP * relVy;
    const ax = -omegaB * omegaB * cx - 2 * zetaB * omegaB * cvx + effMu * phi * coup + forcePerMass - groundAccel;
    const ay = -coup - groundAccel;
    return [ax, ay];
  };

  for (let s = 0; s < substeps; s++) {
    const [k1vx, k1vy] = accel(x, vx, y, vy);
    const [k2vx, k2vy] = accel(x + 0.5 * h * vx, vx + 0.5 * h * k1vx, y + 0.5 * h * vy, vy + 0.5 * h * k1vy);
    const [k3vx, k3vy] = accel(x + 0.5 * h * vx + 0.25 * h * h * k1vx, vx + 0.5 * h * k2vx, y + 0.5 * h * vy + 0.25 * h * h * k1vy, vy + 0.5 * h * k2vy);
    const [k4vx, k4vy] = accel(x + h * vx, vx + h * k3vx, y + h * vy, vy + h * k3vy);

    x += (h / 6) * (vx + 2 * (vx + 0.5 * h * k1vx) + 2 * (vx + 0.5 * h * k2vx) + (vx + h * k3vx));
    vx += (h / 6) * (k1vx + 2 * k2vx + 2 * k3vx + k4vx);

    if (damperEnabled) {
      y += (h / 6) * (vy + 2 * (vy + 0.5 * h * k1vy) + 2 * (vy + 0.5 * h * k2vy) + (vy + h * k3vy));
      vy += (h / 6) * (k1vy + 2 * k2vy + 2 * k3vy + k4vy);
    } else {
      y = phi * x;
      vy = phi * vx;
    }
  }

  return { x, vx, y, vy };
}

/**
 * Simulates free sway decay from a 1 cm push (scaled for real mode) to compute time to die down to 20%.
 */
export function computeDecayTimes(damper: DamperParams): {
  timeTo20OnS: number;
  timeTo20OffS: number;
  series: { t: number; on: number; off: number }[];
} {
  const fB = getActiveBuildingFreqHz(damper);
  const omegaB = 2 * Math.PI * fB;
  const lengthM = Math.max(0.002, damper.lengthCm * 1e-2);
  const omegaP = Math.sqrt(GRAVITY / lengthM);
  const mu = damper.massRatioPct / 100;
  const phi = getModalParticipationFactor(damper.heightPct);
  const initX = damper.mode === 'real' ? 0.5 : 0.01; // 1 cm push for model, 0.5 m for real tower

  const maxTime = damper.mode === 'real' ? 120 : 4.0;
  const dt = damper.mode === 'real' ? 0.1 : 0.004;
  const steps = Math.floor(maxTime / dt);

  let sOn: CoupledAxisState = { x: initX, vx: 0, y: phi * initX, vy: 0 };
  let sOff: CoupledAxisState = { x: initX, vx: 0, y: phi * initX, vy: 0 };

  let lastAbove20On = 0;
  let lastAbove20Off = 0;
  const threshold = initX * 0.2;
  const series: { t: number; on: number; off: number }[] = [];
  const stride = Math.max(1, Math.floor(steps / 120));

  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    if (Math.abs(sOn.x) >= threshold) lastAbove20On = t;
    if (Math.abs(sOff.x) >= threshold) lastAbove20Off = t;
    if (i % stride === 0) {
      series.push({ t, on: sOn.x * 100, off: sOff.x * 100 }); // cm
    }
    sOn = stepCoupledAxis(sOn, dt, omegaB, BUILDING_ZETA, omegaP, damper.dampingZeta, mu, phi, true, 0, 0);
    sOff = stepCoupledAxis(sOff, dt, omegaB, BUILDING_ZETA, omegaP, damper.dampingZeta, mu, phi, false, 0, 0);
  }

  return {
    timeTo20OnS: Number(lastAbove20On.toFixed(2)),
    timeTo20OffS: Number(lastAbove20Off.toFixed(2)),
    series,
  };
}

/**
 * Analytical steady-state frequency response |H(ω)| of the 2-DOF coupled building-TMD system.
 * Normalized to static deflection (F/k = 1).
 */
export function computeFrequencyResponse(
  damper: DamperParams,
  points = 80
): { freqHz: number; ampOn: number; ampOff: number }[] {
  const fB = getActiveBuildingFreqHz(damper);
  const wB = 2 * Math.PI * fB;
  const lengthM = Math.max(0.002, damper.lengthCm * 1e-2);
  const wP = Math.sqrt(GRAVITY / lengthM);
  const zB = BUILDING_ZETA;
  const zP = damper.dampingZeta;
  const mu = damper.massRatioPct / 100;
  const phi = getModalParticipationFactor(damper.heightPct);

  const fMin = fB * 0.55;
  const fMax = fB * 1.45;
  const out: { freqHz: number; ampOn: number; ampOff: number }[] = [];

  for (let i = 0; i <= points; i++) {
    const f = fMin + ((fMax - fMin) * i) / points;
    const w = 2 * Math.PI * f;

    // Complex arithmetic for A(w) = (-w^2 + wB^2 + i 2 zB wB w)
    // and D(w) = (-w^2 + wP^2 + i 2 zP wP w)
    // Coupling term from damper: -mu * phi^2 * w^2 * (wP^2 + i 2 zP wP w) / D(w)
    const ar = wB * wB - w * w;
    const ai = 2 * zB * wB * w;

    const dr = wP * wP - w * w;
    const di = 2 * zP * wP * w;
    const dMag2 = dr * dr + di * di + 1e-18;

    // Damper force numerator K_p = wP^2 + i 2 zP wP w
    const kpr = wP * wP;
    const kpi = 2 * zP * wP * w;

    // Ratio = K_p / D = (kpr*dr + kpi*di + i*(kpi*dr - kpr*di)) / dMag2
    const qr = (kpr * dr + kpi * di) / dMag2;
    const qi = (kpi * dr - kpr * di) / dMag2;

    // Total effective impedance Z = A - mu * phi^2 * w^2 * Q
    const scale = -mu * phi * phi * w * w;
    const zr = ar + scale * qr;
    const zi = ai + scale * qi;

    const ampOff = (wB * wB) / Math.sqrt(ar * ar + ai * ai);
    const ampOn = (wB * wB) / Math.sqrt(zr * zr + zi * zi);

    out.push({
      freqHz: Number(f.toFixed(3)),
      ampOn: Math.min(40, ampOn),
      ampOff: Math.min(40, ampOff),
    });
  }

  return out;
}

/**
 * Computes the 2x2 result grid: {Plain prism, Shanghai shape} x {Damper off, Damper on}
 * peak cross-wind sway (in mm) at the current wind speed over a short steady simulation.
 */
export function computeGrid2x2(
  windSpeedMs: number,
  windDirDeg: number,
  model: ModelParams,
  damper: DamperParams
): {
  prismOffMm: number;
  prismOnMm: number;
  shanghaiOffMm: number;
  shanghaiOnMm: number;
} {
  const prismShape: ShapeParams = { twistDeg: 0, taperPct: 100, rounding: 0, groove: false, includeCrown: true };
  const shanghaiShape: ShapeParams = { twistDeg: 120, taperPct: 55, rounding: 0.6, groove: true, includeCrown: true };

  const simPeak = (shape: ShapeParams, enabled: boolean): number => {
    const slices = computeVortexSlices(shape, model.heightCm, model.baseWidthCm, windSpeedMs, windDirDeg);
    const fB = getActiveBuildingFreqHz(damper);
    const omegaB = 2 * Math.PI * fB;
    const lengthM = Math.max(0.002, damper.lengthCm * 1e-2);
    const omegaP = Math.sqrt(GRAVITY / lengthM);
    const mu = damper.massRatioPct / 100;
    const phi = getModalParticipationFactor(damper.heightPct);
    const massKg = damper.mode === 'real' ? REAL_BUILDING_CONSTANTS.massKg : Math.max(0.05, model.massG * 1e-3);

    let s: CoupledAxisState = { x: 0, vx: 0, y: 0, vy: 0 };
    const dt = damper.mode === 'real' ? 0.15 : 0.005;
    const totalT = damper.mode === 'real' ? 40 : 1.5;
    const steps = Math.floor(totalT / dt);
    let peak = 0;

    // Scale lift force smoothly when comparing real building vs model
    const forceScale = damper.mode === 'real' ? 1e5 : 1.0;

    for (let i = 0; i < steps; i++) {
      const t = i * dt;
      const fSide = computeVortexSideForceN(slices, model.heightCm, windSpeedMs, t) * forceScale;
      s = stepCoupledAxis(s, dt, omegaB, BUILDING_ZETA, omegaP, damper.dampingZeta, mu, phi, enabled, fSide / massKg, 0);
      if (i > steps * 0.25 && Math.abs(s.x) > peak) {
        peak = Math.abs(s.x);
      }
    }
    return peak * 1000; // meters -> mm
  };

  return {
    prismOffMm: simPeak(prismShape, false),
    prismOnMm: simPeak(prismShape, true),
    shanghaiOffMm: simPeak(shanghaiShape, false),
    shanghaiOnMm: simPeak(shanghaiShape, true),
  };
}

/**
 * Generates ground acceleration a_ground(t) for the earthquake "Shake" feature.
 */
export function computeEarthquakeAccel(
  elapsedS: number,
  durationS: number,
  quakeFreqHz: number,
  quakeType: 'sine' | 'record',
  mode: 'model' | 'real'
): number {
  if (elapsedS < 0 || elapsedS > durationS) return 0;
  const env = Math.sin((elapsedS / durationS) * Math.PI);
  const amp = mode === 'real' ? 1.8 : 4.5; // m/s^2
  if (quakeType === 'sine') {
    return amp * env * Math.sin(2 * Math.PI * quakeFreqHz * elapsedS);
  }
  // Multi-harmonic seismic-like record (deterministic pseudo-random spectrum)
  const w1 = 2 * Math.PI * (quakeFreqHz * 0.65);
  const w2 = 2 * Math.PI * (quakeFreqHz * 1.05);
  const w3 = 2 * Math.PI * (quakeFreqHz * 1.72);
  const w4 = 2 * Math.PI * (quakeFreqHz * 2.41);
  return (
    amp *
    env *
    (0.45 * Math.sin(w1 * elapsedS) +
      0.55 * Math.sin(w2 * elapsedS + 1.1) +
      0.3 * Math.sin(w3 * elapsedS + 2.3) +
      0.18 * Math.sin(w4 * elapsedS + 0.7))
  );
}
