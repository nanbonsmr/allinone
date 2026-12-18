export type ShapePresetId = 'prism' | 'taper' | 'twist' | 'shanghai';
export type SimMode = 'model' | 'real';
export type QuakeType = 'sine' | 'record';
export type StabilityStatus = 'STABLE' | 'WARNING' | 'TIPPING' | 'SLIDING';
export type DockTab = 'wind' | 'shape' | 'damper' | 'sections' | 'charts' | 'log' | 'export';

export interface ShapeParams {
  twistDeg: number; // 0..180, default 120
  taperPct: number; // 40..100, default 55
  rounding: number; // 0..1, default 0.6
  groove: boolean; // default true
  includeCrown: boolean; // default true
}

export interface ModelParams {
  heightCm: number; // default 21.5 cm
  baseWidthCm: number; // default 4.2 cm (base diameter / side span)
  massG: number; // building mass in grams, default 120 g
  ballastG: number; // podium ballast mass in grams, default 200 g
  frictionMu: number; // default 0.4
  slidingStop: boolean; // default false
  cdOverride: number | null; // manual override for C_D
}

export interface DamperParams {
  enabled: boolean; // true = free, false = locked
  massRatioPct: number; // 0.1..10 %, default 8 (model) / 0.3 (real)
  lengthCm: number; // pendulum length in cm
  dampingZeta: number; // 0..0.4, default 0.12
  heightPct: number; // 40..90 % of roof height, default 86
  mode: SimMode; // 'model' or 'real'
  buildingFreqHz: number; // model mode measured freq 1..30 Hz, default 5 Hz
  exaggeration: number; // sway visual exaggeration default 4x
}

export interface WindParams {
  speedMs: number; // 0..15 m/s
  directionDeg: number; // 0..359 deg
}

export interface SceneToggles {
  cutaway: boolean;
  night: boolean;
  lampsBright: boolean;
  compareMode: boolean;
  showArrows: boolean;
  showVortices: boolean;
}

export interface SimParams {
  wind: WindParams;
  model: ModelParams;
  shape: ShapeParams;
  damper: DamperParams;
  toggles: SceneToggles;
  quakeFreqHz: number;
  quakeType: QuakeType;
}

export interface StaticPhysicsResult {
  cd: number;
  cdAssumed: number;
  isCdOverridden: boolean;
  areaM2: number; // frontal area A in m^2
  areaCm2: number;
  hCpM: number; // center of pressure height in m
  hCpCm: number;
  leverArmM: number; // leeward podium lever arm L in m
  leverArmCm: number;
  totalMassKg: number;
  dragForceN: number;
  tipMomentNm: number;
  restoreMomentNm: number;
  frictionForceN: number;
  vTipMs: number;
  vSlideMs: number;
  tipSafetyFactor: number;
  slideSafetyFactor: number;
  safetyFactor: number;
  status: StabilityStatus;
  volumeScale: number; // scale applied to preserve volume
  effectiveBaseWidthCm: number;
}

export interface VortexSlice {
  index: number;
  zFrac: number; // 0..1
  heightCm: number;
  widthCm: number; // D(z) projected perpendicular to wind
  strouhal: number;
  freqHz: number;
  phaseRad: number;
  twistAtZDeg: number;
  color: string;
}

export interface SwaySample {
  t: number;
  xOn: number; // roof sway (m) with damper on
  xOff: number; // roof sway (m) with damper locked
  zCross: number; // cross-wind sway (m)
  pendAngleDeg: number; // pendulum swing angle
  coherenceForceN: number; // summed slice cross-wind force
  prismCoherenceForceN: number;
}

export interface TrialRecord {
  id: string;
  timestamp: string;
  label: string;
  preset: ShapePresetId | 'custom';
  twistDeg: number;
  taperPct: number;
  rounding: number;
  groove: boolean;
  windSpeedMs: number;
  windDirDeg: number;
  massG: number;
  ballastG: number;
  cd: number;
  areaCm2: number;
  dragForceN: number;
  vTipMs: number;
  vSlideMs: number;
  status: StabilityStatus;
  damperEnabled: boolean;
  damperMassRatioPct: number;
  damperLengthCm: number;
  decay20TimeS: number;
}

export interface InspectInfo {
  title: string;
  category: string;
  summary: string;
  details: { label: string; value: string }[];
}

export const SHAPE_PRESETS: Record<ShapePresetId, { label: string; shape: Omit<ShapeParams, 'includeCrown'> }> = {
  prism: {
    label: 'Plain prism',
    shape: { twistDeg: 0, taperPct: 100, rounding: 0, groove: false },
  },
  taper: {
    label: 'Taper only',
    shape: { twistDeg: 0, taperPct: 55, rounding: 0, groove: false },
  },
  twist: {
    label: 'Twist only',
    shape: { twistDeg: 120, taperPct: 100, rounding: 0.6, groove: false },
  },
  shanghai: {
    label: 'Shanghai Tower',
    shape: { twistDeg: 120, taperPct: 55, rounding: 0.6, groove: true },
  },
};

export const DEFAULT_SIM_PARAMS: SimParams = {
  wind: {
    speedMs: 6.0,
    directionDeg: 0,
  },
  model: {
    heightCm: 21.5,
    baseWidthCm: 4.4,
    massG: 120,
    ballastG: 200,
    frictionMu: 0.4,
    slidingStop: false,
    cdOverride: null,
  },
  shape: {
    twistDeg: 120,
    taperPct: 55,
    rounding: 0.6,
    groove: true,
    includeCrown: true,
  },
  damper: {
    enabled: true,
    massRatioPct: 8.0,
    lengthCm: 0.99, // tuned for ~5 Hz: g / (2*pi*5)^2 = 0.00994 m = 0.99 cm
    dampingZeta: 0.14,
    heightPct: 86,
    mode: 'model',
    buildingFreqHz: 5.0,
    exaggeration: 4,
  },
  toggles: {
    cutaway: false,
    night: false,
    lampsBright: true,
    compareMode: false,
    showArrows: true,
    showVortices: true,
  },
  quakeFreqHz: 5.0,
  quakeType: 'sine',
};

export const REAL_BUILDING_CONSTANTS = {
  heightM: 632,
  floors: 128,
  baseWidthM: 83,
  twistDeg: 120,
  taperPct: 55,
  massKg: 8.5e8,
  swayPeriodS: 9.0, // Real Shanghai Tower ~9 s fundamental period (approx 0.111 Hz)
  freqHz: 1 / 9.0,
  damperMassKg: 1.0e6, // ~1000 metric ton TMD (Shanghai Tower's is ~1000 t eddy-current TMD)
  damperMassRatioPct: 0.3, // typical tall-building effective modal mass ratio ~0.3-1%
  damperHeightPct: 86,
};
