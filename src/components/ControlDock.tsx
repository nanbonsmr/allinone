import React from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Sliders,
  Wind,
  Layers,
  Crosshair,
  Eye,
  Sun,
  Moon,
  RotateCcw,
} from 'lucide-react';
import {
  DockTab,
  REAL_BUILDING_CONSTANTS,
  SHAPE_PRESETS,
  ShapePresetId,
  SimParams,
  StaticPhysicsResult,
  SwaySample,
  TrialRecord,
} from '../types/simulator';
import { tunePendulumLengthCm } from '../physics/windPhysics';
import { TOWER_SECTIONS, TowerSectionDef } from '../tower/buildInteriors';
import { ChartsPanel } from './Charts';

interface ControlDockProps {
  params: SimParams;
  onChange: (next: SimParams) => void;
  staticRes: StaticPhysicsResult;
  swayAmpMm: number;
  pendAngleDeg: number;
  history: SwaySample[];
  trials: TrialRecord[];
  activeTab: DockTab;
  onTabChange: (tab: DockTab) => void;
  expanded: boolean;
  onToggleExpand: () => void;
  onFocusDamper: () => void;
  onLookInside: () => void;
  onFocusSection: (id: TowerSectionDef['id']) => void;
  activeSectionId: TowerSectionDef['id'] | null;
  onResetCamera: () => void;
  onPushTop: () => void;
  onShake: () => void;
  onRecordTrial: () => void;
  onExportCSV: () => void;
  onDownloadSTL: (fitPrinter: boolean, splitPart?: 'full' | 'bottom' | 'top' | 'damper') => void;
  onDownloadGLB: () => void;
}

const TABS: { id: DockTab; label: string; icon: React.ReactNode }[] = [
  { id: 'wind', label: 'Wind & Model', icon: <Wind className="w-3.5 h-3.5" /> },
  { id: 'shape', label: 'Shape', icon: <Layers className="w-3.5 h-3.5" /> },
  { id: 'damper', label: 'Damper & Quake', icon: <Activity className="w-3.5 h-3.5" /> },
  { id: 'sections', label: 'Sections', icon: <Building2 className="w-3.5 h-3.5" /> },
  { id: 'charts', label: 'Charts', icon: <BarChart3 className="w-3.5 h-3.5" /> },
  { id: 'log', label: 'Trial Log', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
  { id: 'export', label: 'Export 3D', icon: <Download className="w-3.5 h-3.5" /> },
];

export function ControlDock(props: ControlDockProps) {
  const {
    params,
    onChange,
    staticRes,
    swayAmpMm,
    pendAngleDeg,
    history,
    trials,
    activeTab,
    onTabChange,
    expanded,
    onToggleExpand,
    onFocusDamper,
    onLookInside,
    onFocusSection,
    activeSectionId,
    onResetCamera,
    onPushTop,
    onShake,
    onRecordTrial,
    onExportCSV,
    onDownloadSTL,
    onDownloadGLB,
  } = props;

  const updateWind = (patch: Partial<SimParams['wind']>) =>
    onChange({ ...params, wind: { ...params.wind, ...patch } });
  const updateModel = (patch: Partial<SimParams['model']>) =>
    onChange({ ...params, model: { ...params.model, ...patch } });
  const updateShape = (patch: Partial<SimParams['shape']>) =>
    onChange({ ...params, shape: { ...params.shape, ...patch } });
  const updateDamper = (patch: Partial<SimParams['damper']>) =>
    onChange({ ...params, damper: { ...params.damper, ...patch } });
  const updateToggles = (patch: Partial<SimParams['toggles']>) =>
    onChange({ ...params, toggles: { ...params.toggles, ...patch } });

  const applyPreset = (id: ShapePresetId) => {
    const preset = SHAPE_PRESETS[id];
    updateShape({ ...preset.shape });
  };

  const handleTune = () => {
    const fB = params.damper.mode === 'real' ? REAL_BUILDING_CONSTANTS.freqHz : params.damper.buildingFreqHz;
    const Lcm = tunePendulumLengthCm(fB);
    updateDamper({ lengthCm: Number(Lcm.toFixed(2)) });
  };

  const damperHallHeightCm = params.model.heightCm * 0.06;
  const pendulumTooLong = params.damper.mode === 'model' && params.damper.lengthCm > damperHallHeightCm;
  const pendulumTooShort = params.damper.mode === 'model' && params.damper.lengthCm < 1.0;

  return (
    <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(980px,96vw)] flex flex-col items-center pointer-events-none">
      {/* Compact quick-action bar attached above the dock */}
      <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 mb-1.5 bg-slate-950/92 border border-slate-700/80 rounded-lg px-2 py-1 shadow-lg">
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          {expanded ? 'Hide Controls' : 'Show Controls'}
        </button>
        <span className="text-slate-700 hidden sm:inline">|</span>
        <button
          type="button"
          onClick={() => updateToggles({ cutaway: !params.toggles.cutaway })}
          className={`px-2 py-1 rounded text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
            params.toggles.cutaway ? 'bg-amber-600 text-white' : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          Cutaway
        </button>
        <button
          type="button"
          onClick={onFocusDamper}
          className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <Crosshair className="w-3 h-3" />
          Focus damper
        </button>
        <button
          type="button"
          onClick={onLookInside}
          className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-amber-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <Eye className="w-3 h-3" />
          Look inside
        </button>
        <button
          type="button"
          onClick={() => {
            onTabChange('sections');
            if (!expanded) onToggleExpand();
          }}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
            expanded && activeTab === 'sections'
              ? 'bg-amber-600 text-white'
              : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Building2 className="w-3 h-3" />
          Sections
        </button>
        <button
          type="button"
          onClick={() => updateToggles({ compareMode: !params.toggles.compareMode })}
          className={`px-2 py-1 rounded text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
            params.toggles.compareMode ? 'bg-sky-600 text-white' : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          Compare prism
        </button>
        <button
          type="button"
          onClick={() => updateToggles({ night: !params.toggles.night })}
          className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          {params.toggles.night ? <Sun className="w-3.5 h-3.5 text-amber-300" /> : <Moon className="w-3.5 h-3.5" />}
          {params.toggles.night ? 'Day' : 'Night'}
        </button>
        <button
          type="button"
          onClick={onResetCamera}
          aria-label="Reset camera view"
          className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Main collapsible drawer */}
      {expanded && (
        <div className="pointer-events-auto w-full bg-slate-950/95 border border-slate-700/80 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[44vh]">
          {/* Tab header */}
          <div className="flex items-center gap-1 px-2 pt-2 pb-1.5 border-b border-slate-800 overflow-x-auto thin-scroll">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onTabChange(t.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === t.id
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>

          {/* Active tab content */}
          <div className="p-3 overflow-y-auto thin-scroll text-xs">
            {activeTab === 'wind' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Wind controls */}
                <div className="flex flex-col gap-2.5">
                  <div className="flex justify-between">
                    <label htmlFor="wind-speed" className="text-slate-300 font-medium">Wind speed</label>
                    <span className="font-mono tabular-nums text-amber-300">{params.wind.speedMs.toFixed(1)} m/s</span>
                  </div>
                  <input
                    id="wind-speed"
                    type="range"
                    min={0}
                    max={15}
                    step={0.1}
                    value={params.wind.speedMs}
                    onChange={(e) => updateWind({ speedMs: parseFloat(e.target.value) })}
                    className="w-full"
                  />

                  <div className="flex justify-between mt-1">
                    <label htmlFor="wind-dir" className="text-slate-300 font-medium">Direction</label>
                    <span className="font-mono tabular-nums text-slate-200">{params.wind.directionDeg}°</span>
                  </div>
                  <input
                    id="wind-dir"
                    type="range"
                    min={0}
                    max={359}
                    step={1}
                    value={params.wind.directionDeg}
                    onChange={(e) => updateWind({ directionDeg: parseInt(e.target.value, 10) })}
                    className="w-full"
                  />
                  <div className="flex gap-1.5">
                    {[0, 60, 90].map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() => updateWind({ directionDeg: deg })}
                        className={`px-2 py-1 rounded text-[11px] font-mono border ${
                          params.wind.directionDeg === deg
                            ? 'bg-sky-700 border-sky-500 text-white'
                            : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-slate-300">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={params.toggles.showArrows}
                        onChange={(e) => updateToggles({ showArrows: e.target.checked })}
                      />
                      Force arrows
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={params.toggles.showVortices}
                        onChange={(e) => updateToggles({ showVortices: e.target.checked })}
                      />
                      Vortices
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={params.toggles.lampsBright}
                        onChange={(e) => updateToggles({ lampsBright: e.target.checked })}
                      />
                      Lamps
                    </label>
                  </div>
                </div>

                {/* Model mass & friction */}
                <div className="flex flex-col gap-2">
                  <div className="flex justify-between">
                    <label htmlFor="model-mass" className="text-slate-300">Tower mass</label>
                    <span className="font-mono tabular-nums text-slate-200">{params.model.massG} g</span>
                  </div>
                  <input
                    id="model-mass"
                    type="range"
                    min={30}
                    max={400}
                    step={5}
                    value={params.model.massG}
                    onChange={(e) => updateModel({ massG: parseInt(e.target.value, 10) })}
                  />

                  <div className="flex justify-between">
                    <label htmlFor="model-ballast" className="text-slate-300">Podium ballast</label>
                    <span className="font-mono tabular-nums text-slate-200">{params.model.ballastG} g</span>
                  </div>
                  <input
                    id="model-ballast"
                    type="range"
                    min={0}
                    max={600}
                    step={10}
                    value={params.model.ballastG}
                    onChange={(e) => updateModel({ ballastG: parseInt(e.target.value, 10) })}
                  />

                  <div className="grid grid-cols-2 gap-2 pt-0.5">
                    <div>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">Friction μ</span>
                        <span className="font-mono">{params.model.frictionMu.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={1.0}
                        step={0.05}
                        value={params.model.frictionMu}
                        onChange={(e) => updateModel({ frictionMu: parseFloat(e.target.value) })}
                        className="w-full"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">C_D override</span>
                        <span className="font-mono">{staticRes.cd.toFixed(2)}</span>
                      </div>
                      <input
                        type="number"
                        step={0.05}
                        min={0.3}
                        max={2.2}
                        placeholder={staticRes.cdAssumed.toFixed(2)}
                        value={params.model.cdOverride ?? ''}
                        onChange={(e) =>
                          updateModel({
                            cdOverride: e.target.value === '' ? null : parseFloat(e.target.value),
                          })
                        }
                        className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] font-mono text-slate-200"
                      />
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={params.model.slidingStop}
                      onChange={(e) => updateModel({ slidingStop: e.target.checked })}
                    />
                    Sliding stop (blocks horizontal slip)
                  </label>
                </div>

                {/* Static physics results table */}
                <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-2.5 flex flex-col gap-1">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-1 mb-1">
                    <span className="font-semibold text-slate-200">Static Equilibrium</span>
                    <span
                      className={`text-[11px] font-mono font-semibold ${
                        staticRes.status === 'STABLE'
                          ? 'text-emerald-400'
                          : staticRes.status === 'WARNING'
                            ? 'text-amber-300'
                            : 'text-rose-400'
                      }`}
                    >
                      {staticRes.status}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-y-1 text-[11px] font-mono tabular-nums">
                    <span className="text-slate-400">Drag F_D</span>
                    <span className="text-right text-slate-100">{staticRes.dragForceN.toFixed(3)} N</span>
                    <span className="text-slate-400">Frontal area A</span>
                    <span className="text-right text-slate-100">{staticRes.areaCm2.toFixed(1)} cm²</span>
                    <span className="text-slate-400">Centre of press. h_cp</span>
                    <span className="text-right text-slate-100">{staticRes.hCpCm.toFixed(1)} cm</span>
                    <span className="text-slate-400">Lever arm L</span>
                    <span className="text-right text-slate-100">{staticRes.leverArmCm.toFixed(2)} cm</span>
                    <span className="text-slate-400">v_tip</span>
                    <span className="text-right text-slate-100">
                      {Number.isFinite(staticRes.vTipMs) ? `${staticRes.vTipMs.toFixed(1)} m/s` : '∞'}
                    </span>
                    <span className="text-slate-400">v_slide</span>
                    <span className="text-right text-slate-100">
                      {Number.isFinite(staticRes.vSlideMs) ? `${staticRes.vSlideMs.toFixed(1)} m/s` : 'Blocked'}
                    </span>
                    <span className="text-slate-400">Safety factor</span>
                    <span className="text-right text-amber-300">
                      {Number.isFinite(staticRes.safetyFactor) ? `${staticRes.safetyFactor.toFixed(2)}×` : '∞'}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 pt-1">
                    C_D = {staticRes.cd.toFixed(2)} (assumed, check with fan test)
                  </p>
                </div>
              </div>
            )}

            {activeTab === 'shape' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-2.5">
                  <span className="text-slate-300 font-medium">Shape presets (volume kept constant)</span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {(Object.keys(SHAPE_PRESETS) as ShapePresetId[]).map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => applyPreset(id)}
                        className="px-2 py-1.5 rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-medium whitespace-nowrap"
                      >
                        {SHAPE_PRESETS[id].label}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Changing the shape rescales base width (×{staticRes.volumeScale.toFixed(3)} →{' '}
                    {staticRes.effectiveBaseWidthCm.toFixed(2)} cm) so every comparison uses identical material volume.
                  </p>
                  <div className="flex gap-4 pt-1">
                    <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={params.shape.groove}
                        onChange={(e) => updateShape({ groove: e.target.checked })}
                      />
                      Spiral V-groove
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={params.shape.includeCrown}
                        onChange={(e) => updateShape({ includeCrown: e.target.checked })}
                      />
                      Include crown
                    </label>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex justify-between">
                    <label htmlFor="twist-deg" className="text-slate-300">Twist angle</label>
                    <span className="font-mono tabular-nums text-amber-300">{params.shape.twistDeg}°</span>
                  </div>
                  <input
                    id="twist-deg"
                    type="range"
                    min={0}
                    max={180}
                    step={5}
                    value={params.shape.twistDeg}
                    onChange={(e) => updateShape({ twistDeg: parseInt(e.target.value, 10) })}
                  />

                  <div className="flex justify-between">
                    <label htmlFor="taper-pct" className="text-slate-300">Taper (top width %)</label>
                    <span className="font-mono tabular-nums text-slate-200">{params.shape.taperPct}%</span>
                  </div>
                  <input
                    id="taper-pct"
                    type="range"
                    min={40}
                    max={100}
                    step={1}
                    value={params.shape.taperPct}
                    onChange={(e) => updateShape({ taperPct: parseInt(e.target.value, 10) })}
                  />

                  <div className="flex justify-between">
                    <label htmlFor="rounding" className="text-slate-300">Corner rounding</label>
                    <span className="font-mono tabular-nums text-slate-200">{params.shape.rounding.toFixed(2)}</span>
                  </div>
                  <input
                    id="rounding"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={params.shape.rounding}
                    onChange={(e) => updateShape({ rounding: parseFloat(e.target.value) })}
                  />
                </div>
              </div>
            )}

            {activeTab === 'damper' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateDamper({
                          mode: 'model',
                          massRatioPct: 8.0,
                          buildingFreqHz: 5.0,
                          lengthCm: Number(tunePendulumLengthCm(5.0).toFixed(2)),
                        })
                      }
                      className={`flex-1 px-2 py-1 rounded text-xs font-medium border ${
                        params.damper.mode === 'model'
                          ? 'bg-amber-600 border-amber-500 text-white'
                          : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      Our model
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateDamper({
                          mode: 'real',
                          massRatioPct: 0.3,
                          lengthCm: Number(tunePendulumLengthCm(REAL_BUILDING_CONSTANTS.freqHz).toFixed(1)),
                        })
                      }
                      className={`flex-1 px-2 py-1 rounded text-xs font-medium border ${
                        params.damper.mode === 'real'
                          ? 'bg-sky-700 border-sky-500 text-white'
                          : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      Real building
                    </button>
                  </div>

                  {params.damper.mode === 'model' ? (
                    <>
                      <div className="flex justify-between">
                        <label htmlFor="bld-freq" className="text-slate-300">Building freq (measure it)</label>
                        <span className="font-mono tabular-nums text-slate-200">{params.damper.buildingFreqHz.toFixed(1)} Hz</span>
                      </div>
                      <input
                        id="bld-freq"
                        type="range"
                        min={1}
                        max={30}
                        step={0.5}
                        value={params.damper.buildingFreqHz}
                        onChange={(e) => updateDamper({ buildingFreqHz: parseFloat(e.target.value) })}
                      />
                    </>
                  ) : (
                    <p className="text-[11px] text-slate-400">
                      Real Shanghai Tower (~632 m): sway period ≈ {REAL_BUILDING_CONSTANTS.swayPeriodS} s (f_b ≈{' '}
                      {REAL_BUILDING_CONSTANTS.freqHz.toFixed(3)} Hz).
                    </p>
                  )}

                  <div className="flex justify-between">
                    <span className="text-slate-300">Visual exaggeration</span>
                    <span className="font-mono tabular-nums text-amber-300">{params.damper.exaggeration}×</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={12}
                    step={1}
                    value={params.damper.exaggeration}
                    onChange={(e) => updateDamper({ exaggeration: parseInt(e.target.value, 10) })}
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex justify-between">
                    <span className="text-slate-300">Mass ratio μ</span>
                    <span className="font-mono tabular-nums text-slate-200">{params.damper.massRatioPct.toFixed(1)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={10}
                    step={0.1}
                    value={params.damper.massRatioPct}
                    onChange={(e) => updateDamper({ massRatioPct: parseFloat(e.target.value) })}
                  />

                  <div className="flex justify-between">
                    <span className="text-slate-300">Pendulum length L</span>
                    <span className="font-mono tabular-nums text-slate-200">
                      {params.damper.mode === 'real'
                        ? `${(params.damper.lengthCm / 100).toFixed(2)} m`
                        : `${params.damper.lengthCm.toFixed(2)} cm`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={params.damper.mode === 'real' ? 500 : 0.2}
                    max={params.damper.mode === 'real' ? 3500 : 4.0}
                    step={params.damper.mode === 'real' ? 20 : 0.05}
                    value={params.damper.lengthCm}
                    onChange={(e) => updateDamper({ lengthCm: parseFloat(e.target.value) })}
                  />
                  {pendulumTooLong && (
                    <p className="text-[10px] text-rose-400">
                      Warning: L exceeds damper hall height ({damperHallHeightCm.toFixed(2)} cm).
                    </p>
                  )}
                  {pendulumTooShort && (
                    <p className="text-[10px] text-amber-300">
                      Note: L &lt; 1 cm is tight to build physically — tune to a lower sway freq.
                    </p>
                  )}

                  <div className="flex justify-between">
                    <span className="text-slate-300">Oil damping ζ_p</span>
                    <span className="font-mono tabular-nums text-slate-200">{params.damper.dampingZeta.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.4}
                    step={0.01}
                    value={params.damper.dampingZeta}
                    onChange={(e) => updateDamper({ dampingZeta: parseFloat(e.target.value) })}
                  />

                  <div className="flex justify-between">
                    <span className="text-slate-300">Damper height</span>
                    <span className="font-mono tabular-nums text-slate-200">{params.damper.heightPct}% H</span>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={90}
                    step={1}
                    value={params.damper.heightPct}
                    onChange={(e) => updateDamper({ heightPct: parseInt(e.target.value, 10) })}
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <div className="bg-slate-900 border border-slate-800 rounded p-2 font-mono tabular-nums text-[11px] flex justify-between">
                    <span className="text-slate-400">Live sway: {swayAmpMm.toFixed(2)} mm</span>
                    <span className="text-amber-300">θ: {pendAngleDeg.toFixed(1)}°</span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateDamper({ enabled: !params.damper.enabled })}
                      className={`px-2 py-1.5 rounded font-medium border ${
                        params.damper.enabled
                          ? 'bg-emerald-700 border-emerald-500 text-white'
                          : 'bg-slate-800 border-slate-600 text-slate-200'
                      }`}
                    >
                      {params.damper.enabled ? 'Lock pendulum' : 'Unlock pendulum'}
                    </button>
                    <button
                      type="button"
                      onClick={handleTune}
                      className="px-2 py-1.5 rounded font-medium bg-amber-600 hover:bg-amber-500 text-white"
                    >
                      Tune to building
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={onPushTop}
                    className="px-2 py-1.5 rounded font-medium border border-sky-600 text-sky-200 hover:bg-sky-900/50"
                  >
                    Push top 1 cm and let go
                  </button>

                  <div className="border-t border-slate-800 pt-2 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-300 font-medium">Earthquake</span>
                      <select
                        value={params.quakeType}
                        onChange={(e) =>
                          onChange({ ...params, quakeType: e.target.value as 'sine' | 'record' })
                        }
                        className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-slate-200"
                      >
                        <option value="sine">Sine burst</option>
                        <option value="record">Seismic record</option>
                      </select>
                    </div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-400">Quake freq</span>
                      <span className="font-mono">{params.quakeFreqHz.toFixed(1)} Hz</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={15}
                      step={0.5}
                      value={params.quakeFreqHz}
                      onChange={(e) => onChange({ ...params, quakeFreqHz: parseFloat(e.target.value) })}
                    />
                    <button
                      type="button"
                      onClick={onShake}
                      className="px-2 py-1.5 rounded font-medium bg-rose-700 hover:bg-rose-600 text-white"
                    >
                      Shake Ground
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'sections' && (
              <div className="flex flex-col gap-2.5">
                <p className="text-slate-300 text-[11px]">
                  Zoom anywhere into the tower with the mouse wheel to fade the glass and reveal all interior floors, or jump directly to a building section below:
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {TOWER_SECTIONS.map((sec) => {
                    const isActive = activeSectionId === sec.id;
                    return (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() => onFocusSection(sec.id)}
                        className={`text-left p-2 rounded-lg border transition-colors ${
                          isActive
                            ? 'bg-amber-950/60 border-amber-500 text-amber-100'
                            : 'bg-slate-900/90 border-slate-700/80 hover:border-amber-400/70 hover:bg-slate-800/90 text-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-xs leading-tight">{sec.label}</span>
                        </div>
                        <p className="text-[10px] font-mono text-amber-300/90 mt-0.5">{sec.heightRange}</p>
                        <p className="text-[10px] text-slate-400 mt-1 line-clamp-2 leading-snug">
                          {sec.features.join(' · ')}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'charts' && <ChartsPanel params={params} history={history} />}

            {activeTab === 'log' && (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-slate-300">
                    Record the current configuration and results to compare experiments in your report.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={onRecordTrial}
                      className="px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-white font-medium"
                    >
                      Record trial
                    </button>
                    <button
                      type="button"
                      onClick={onExportCSV}
                      disabled={trials.length === 0}
                      className="px-3 py-1.5 rounded border border-slate-700 text-slate-200 hover:bg-slate-800 disabled:opacity-40"
                    >
                      Export CSV ({trials.length})
                    </button>
                  </div>
                </div>
                {trials.length === 0 ? (
                  <p className="text-slate-400 py-4 text-center border border-dashed border-slate-800 rounded">
                    No trials logged yet. Set wind, shape, or damper parameters and click Record trial.
                  </p>
                ) : (
                  <div className="max-h-48 overflow-auto thin-scroll border border-slate-800 rounded">
                    <table className="w-full text-[11px] font-mono tabular-nums text-left">
                      <thead className="sticky top-0 bg-slate-800 text-slate-300">
                        <tr>
                          <th className="px-2 py-1">Time</th>
                          <th className="px-2 py-1">Twist/Taper</th>
                          <th className="px-2 py-1">Wind</th>
                          <th className="px-2 py-1">C_D</th>
                          <th className="px-2 py-1">F_D (N)</th>
                          <th className="px-2 py-1">v_tip</th>
                          <th className="px-2 py-1">Status</th>
                          <th className="px-2 py-1">Damper</th>
                          <th className="px-2 py-1">Decay 20%</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800 text-slate-300">
                        {trials.map((tr) => (
                          <tr key={tr.id}>
                            <td className="px-2 py-1 whitespace-nowrap">{tr.timestamp}</td>
                            <td className="px-2 py-1 whitespace-nowrap">
                              {tr.twistDeg}° / {tr.taperPct}%
                            </td>
                            <td className="px-2 py-1 whitespace-nowrap">
                              {tr.windSpeedMs.toFixed(1)} m/s @ {tr.windDirDeg}°
                            </td>
                            <td className="px-2 py-1">{tr.cd.toFixed(2)}</td>
                            <td className="px-2 py-1">{tr.dragForceN.toFixed(3)}</td>
                            <td className="px-2 py-1">
                              {Number.isFinite(tr.vTipMs) ? `${tr.vTipMs.toFixed(1)}` : '∞'}
                            </td>
                            <td className="px-2 py-1">{tr.status}</td>
                            <td className="px-2 py-1">{tr.damperEnabled ? 'On' : 'Locked'}</td>
                            <td className="px-2 py-1">{tr.decay20TimeS.toFixed(2)} s</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'export' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 flex flex-col gap-2">
                  <h4 className="font-semibold text-slate-100">3D Printing (STL · millimetres · Z-up)</h4>
                  <p className="text-[11px] text-slate-400">
                    “Fit printer” scales the complete model (crown and beacon included) to 215 mm tall, comfortably under the 220 mm printer limit. All parts are closed meshes with outward normals.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onDownloadSTL(true, 'full')}
                      className="px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-white font-medium"
                    >
                      Download STL (215 mm)
                    </button>
                    <button
                      type="button"
                      onClick={() => onDownloadSTL(true, 'bottom')}
                      className="px-2.5 py-1.5 rounded border border-slate-700 text-slate-200 hover:bg-slate-800"
                    >
                      Split Bottom (0–0.80H)
                    </button>
                    <button
                      type="button"
                      onClick={() => onDownloadSTL(true, 'top')}
                      className="px-2.5 py-1.5 rounded border border-slate-700 text-slate-200 hover:bg-slate-800"
                    >
                      Split Top (Hollow Hall)
                    </button>
                    <button
                      type="button"
                      onClick={() => onDownloadSTL(true, 'damper')}
                      className="px-2.5 py-1.5 rounded border border-slate-700 text-slate-200 hover:bg-slate-800"
                    >
                      Damper Parts STL
                    </button>
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 flex flex-col gap-2">
                  <h4 className="font-semibold text-slate-100">Blender &amp; Visualization (GLB)</h4>
                  <p className="text-[11px] text-slate-400">
                    Exports the full twisting double-skin tower, bronze podium, crown, and golden tuned mass damper pivot group in its rest position.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onDownloadGLB}
                      className="px-3 py-1.5 rounded bg-sky-700 hover:bg-sky-600 text-white font-medium"
                    >
                      Download GLB (Blender)
                    </button>
                  </div>
                  <p className="text-[10px] text-slate-400 pt-1">
                    Pre-generated comparison STLs, build guide, experiment plan, report template, and CSV sheet are included in <code>export/</code> and <code>docs/</code>.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
