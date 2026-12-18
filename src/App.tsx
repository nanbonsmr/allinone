import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { TowerViewport, TowerViewportHandle, LiveTelemetry } from './scene/TowerViewport';
import { TowerSectionDef } from './tower/buildInteriors';
import { ControlDock } from './components/ControlDock';
import { computeDecayTimes, computeStaticPhysics } from './physics/windPhysics';
import { exportTowerGLB, exportTowerSTL } from './utils/exporters';
import {
  DEFAULT_SIM_PARAMS,
  DockTab,
  InspectInfo,
  SHAPE_PRESETS,
  SimParams,
  SwaySample,
  TrialRecord,
} from './types/simulator';

export default function App() {
  const viewportRef = useRef<TowerViewportHandle>(null);
  const [params, setParams] = useState<SimParams>(DEFAULT_SIM_PARAMS);
  const [activeTab, setActiveTab] = useState<DockTab>('wind');
  const [dockExpanded, setDockExpanded] = useState<boolean>(false);
  const [inspectInfo, setInspectInfo] = useState<InspectInfo | null>(null);
  const [activeSection, setActiveSection] = useState<TowerSectionDef | null>(null);
  const [telemetry, setTelemetry] = useState<{ swayAmpMm: number; pendAngleDeg: number }>({
    swayAmpMm: 0,
    pendAngleDeg: 0,
  });
  const [history, setHistory] = useState<SwaySample[]>([]);
  const [trials, setTrials] = useState<TrialRecord[]>([]);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const staticRes = useMemo(
    () => computeStaticPhysics(params.wind.speedMs, params.wind.directionDeg, params.model, params.shape),
    [params.wind.speedMs, params.wind.directionDeg, params.model, params.shape]
  );

  const prismStaticRes = useMemo(
    () =>
      params.toggles.compareMode
        ? computeStaticPhysics(
            params.wind.speedMs,
            params.wind.directionDeg,
            { ...params.model, cdOverride: null },
            { ...SHAPE_PRESETS.prism.shape, includeCrown: params.shape.includeCrown }
          )
        : null,
    [params.toggles.compareMode, params.wind.speedMs, params.wind.directionDeg, params.model, params.shape.includeCrown]
  );

  const handleTelemetry = useCallback((data: LiveTelemetry) => {
    setTelemetry({ swayAmpMm: data.swayAmpMm, pendAngleDeg: data.pendAngleDeg });
    setHistory((prev) => {
      const next = [...prev, data.sample];
      return next.length > 90 ? next.slice(next.length - 90) : next;
    });
  }, []);

  // Keyboard shortcut H to toggle controls (Zen mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'h' || e.key === 'H') {
        setDockExpanded((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const flashNotice = (msg: string) => {
    setExportNotice(msg);
    setTimeout(() => setExportNotice(null), 3200);
  };

  const handleRecordTrial = () => {
    const decay = computeDecayTimes(params.damper);
    const rec: TrialRecord = {
      id: `${Date.now()}`,
      timestamp: new Date().toLocaleTimeString([], { hour12: false }),
      label: `Trial ${trials.length + 1}`,
      preset: 'custom',
      twistDeg: params.shape.twistDeg,
      taperPct: params.shape.taperPct,
      rounding: params.shape.rounding,
      groove: params.shape.groove,
      windSpeedMs: params.wind.speedMs,
      windDirDeg: params.wind.directionDeg,
      massG: params.model.massG,
      ballastG: params.model.ballastG,
      cd: staticRes.cd,
      areaCm2: staticRes.areaCm2,
      dragForceN: staticRes.dragForceN,
      vTipMs: staticRes.vTipMs,
      vSlideMs: staticRes.vSlideMs,
      status: staticRes.status,
      damperEnabled: params.damper.enabled,
      damperMassRatioPct: params.damper.massRatioPct,
      damperLengthCm: params.damper.lengthCm,
      decay20TimeS: params.damper.enabled ? decay.timeTo20OnS : decay.timeTo20OffS,
    };
    setTrials((prev) => [rec, ...prev]);
    flashNotice('Trial recorded');
  };

  const handleExportCSV = () => {
    const headers = [
      'timestamp',
      'twist_deg',
      'taper_pct',
      'rounding',
      'groove',
      'wind_speed_ms',
      'wind_dir_deg',
      'mass_g',
      'ballast_g',
      'cd',
      'area_cm2',
      'drag_force_n',
      'v_tip_ms',
      'v_slide_ms',
      'status',
      'damper_enabled',
      'damper_mass_ratio_pct',
      'damper_length_cm',
      'decay_20_s',
    ];
    const rows = trials.map((t) =>
      [
        t.timestamp,
        t.twistDeg,
        t.taperPct,
        t.rounding,
        t.groove,
        t.windSpeedMs.toFixed(2),
        t.windDirDeg,
        t.massG,
        t.ballastG,
        t.cd.toFixed(3),
        t.areaCm2.toFixed(2),
        t.dragForceN.toFixed(4),
        Number.isFinite(t.vTipMs) ? t.vTipMs.toFixed(2) : 'inf',
        Number.isFinite(t.vSlideMs) ? t.vSlideMs.toFixed(2) : 'inf',
        t.status,
        t.damperEnabled,
        t.damperMassRatioPct.toFixed(2),
        t.damperLengthCm.toFixed(2),
        t.decay20TimeS.toFixed(2),
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'twist_damper_trials.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    flashNotice('CSV exported');
  };

  const handleDownloadSTL = (fitPrinter: boolean, splitPart?: 'full' | 'bottom' | 'top' | 'damper') => {
    try {
      exportTowerSTL(params.shape, params.model, { fitPrinter, splitPart });
      flashNotice(`Downloaded STL (${splitPart || 'full'})`);
    } catch (err) {
      flashNotice(`STL export failed: ${err instanceof Error ? err.message : 'unknown error'}`);
    }
  };

  const handleDownloadGLB = async () => {
    try {
      await exportTowerGLB(params.shape, params.model);
      flashNotice('Downloaded GLB for Blender');
    } catch (err) {
      flashNotice(`GLB export failed: ${err instanceof Error ? err.message : 'unknown error'}`);
    }
  };

  const statusColor =
    staticRes.status === 'STABLE'
      ? 'text-emerald-300 border-emerald-700/80 bg-emerald-950/88'
      : staticRes.status === 'WARNING'
        ? 'text-amber-200 border-amber-600/80 bg-amber-950/88'
        : 'text-rose-200 border-rose-600/80 bg-rose-950/88';

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-slate-950" data-state={staticRes.status.toLowerCase()}>
      {/* Isolated Full-Viewport 3D Scene */}
      <TowerViewport
        ref={viewportRef}
        params={params}
        onInspect={setInspectInfo}
        onTelemetry={handleTelemetry}
        onActiveSectionChange={setActiveSection}
      />

      {/* Minimal Top-Left Title & Unboxed Context Metadata */}
      <header className="fixed top-4 left-4 z-10 pointer-events-none select-none max-w-[320px] flex flex-col gap-2">
        <div className="bg-slate-950/88 border border-slate-700/70 rounded-lg px-3.5 py-2.5 shadow-lg">
          <h1 className="text-base font-semibold tracking-tight text-slate-50 leading-tight">
            Twist &amp; Damper Tower
          </h1>
          <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
            {params.shape.twistDeg}° twist · {params.shape.taperPct}% taper · {params.model.heightCm.toFixed(1)} cm model · {params.damper.exaggeration}× sway view
          </p>
        </div>

        {activeSection && !inspectInfo && (
          <div className="bg-slate-950/90 border border-amber-500/60 rounded-lg px-3.5 py-2.5 shadow-lg">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono uppercase tracking-wider text-amber-300">
                Inside · {activeSection.heightRange}
              </span>
            </div>
            <h2 className="text-xs font-semibold text-slate-50 mt-0.5">
              {activeSection.label}
            </h2>
            <p className="text-[11px] text-slate-300 mt-1 leading-snug">
              {activeSection.summary}
            </p>
            <div className="mt-1.5 pt-1.5 border-t border-slate-800 flex flex-wrap gap-x-2 gap-y-0.5 text-[10px] font-mono text-sky-200/90">
              {activeSection.features.map((f) => (
                <span key={f}>· {f}</span>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* Top-Right Stability Readout (and side-by-side comparison column when Compare mode is active) */}
      <div className="fixed top-4 right-4 z-10 flex flex-col items-end gap-2 pointer-events-none">
        <div className={`border rounded-lg px-3 py-2 shadow-lg pointer-events-auto ${statusColor}`}>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[11px] font-medium uppercase tracking-wider opacity-90">
              {staticRes.status}
            </span>
            <span className="text-xs font-mono tabular-nums font-semibold">
              SF {Number.isFinite(staticRes.safetyFactor) ? staticRes.safetyFactor.toFixed(2) : '∞'}×
            </span>
          </div>
          <div className="mt-1 flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-100">
            <span>F_D {staticRes.dragForceN.toFixed(3)} N</span>
            <span aria-hidden="true" className="opacity-40">·</span>
            <span>{params.wind.speedMs.toFixed(1)} m/s</span>
            <span aria-hidden="true" className="opacity-40">·</span>
            <span>{params.wind.directionDeg}°</span>
          </div>
        </div>

        {params.toggles.compareMode && prismStaticRes && (
          <div className="bg-slate-950/92 border border-sky-700/80 rounded-lg px-3 py-2 text-[11px] font-mono tabular-nums shadow-lg w-60">
            <div className="grid grid-cols-3 gap-1 pb-1 mb-1 border-b border-slate-800 text-slate-400">
              <span>Metric</span>
              <span className="text-right text-sky-300">Current</span>
              <span className="text-right text-rose-300">Prism</span>
            </div>
            <div className="grid grid-cols-3 gap-1 text-slate-200">
              <span className="text-slate-400">C_D</span>
              <span className="text-right">{staticRes.cd.toFixed(2)}</span>
              <span className="text-right">{prismStaticRes.cd.toFixed(2)}</span>
              <span className="text-slate-400">Area</span>
              <span className="text-right">{staticRes.areaCm2.toFixed(1)}</span>
              <span className="text-right">{prismStaticRes.areaCm2.toFixed(1)}</span>
              <span className="text-slate-400">F_D (N)</span>
              <span className="text-right">{staticRes.dragForceN.toFixed(3)}</span>
              <span className="text-right">{prismStaticRes.dragForceN.toFixed(3)}</span>
              <span className="text-slate-400">v_tip</span>
              <span className="text-right">
                {Number.isFinite(staticRes.vTipMs) ? staticRes.vTipMs.toFixed(1) : '∞'}
              </span>
              <span className="text-right">
                {Number.isFinite(prismStaticRes.vTipMs) ? prismStaticRes.vTipMs.toFixed(1) : '∞'}
              </span>
            </div>
          </div>
        )}

        {exportNotice && (
          <div className="bg-slate-900 border border-amber-500/70 text-amber-200 text-xs rounded-md px-3 py-1.5 shadow-lg">
            {exportNotice}
          </div>
        )}
      </div>

      {/* Click-to-Inspect Info Card */}
      {inspectInfo && (
        <aside
          aria-label="Object inspection details"
          className="fixed top-28 left-4 z-20 w-72 bg-slate-950/95 border border-slate-700 rounded-lg p-3 shadow-2xl text-xs"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] text-amber-300 font-medium">{inspectInfo.category}</p>
              <h2 className="text-sm font-semibold text-slate-50">{inspectInfo.title}</h2>
            </div>
            <button
              type="button"
              onClick={() => setInspectInfo(null)}
              aria-label="Close inspection card"
              className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-slate-300 mt-1.5 leading-relaxed">{inspectInfo.summary}</p>
          <dl className="mt-2 pt-2 border-t border-slate-800 flex flex-col gap-1">
            {inspectInfo.details.map((d) => (
              <div key={d.label} className="flex justify-between gap-2 font-mono text-[11px]">
                <dt className="text-slate-400">{d.label}</dt>
                <dd className="text-slate-100 text-right">{d.value}</dd>
              </div>
            ))}
          </dl>
        </aside>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <ControlDock
        params={params}
        onChange={setParams}
        staticRes={staticRes}
        swayAmpMm={telemetry.swayAmpMm}
        pendAngleDeg={telemetry.pendAngleDeg}
        history={history}
        trials={trials}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        expanded={dockExpanded}
        onToggleExpand={() => setDockExpanded((v) => !v)}
        onFocusDamper={() => {
          viewportRef.current?.focusDamper();
          setParams((p) => ({ ...p, toggles: { ...p.toggles, cutaway: true } }));
        }}
        onLookInside={() => {
          viewportRef.current?.focusInside();
          setParams((p) => ({ ...p, toggles: { ...p.toggles, cutaway: true } }));
        }}
        onFocusSection={(id) => {
          viewportRef.current?.focusSection(id);
          setParams((p) => ({ ...p, toggles: { ...p.toggles, cutaway: true } }));
        }}
        activeSectionId={activeSection?.id ?? null}
        onResetCamera={() => viewportRef.current?.resetCamera()}
        onPushTop={() => viewportRef.current?.pushTop1Cm()}
        onShake={() => viewportRef.current?.triggerShake()}
        onRecordTrial={handleRecordTrial}
        onExportCSV={handleExportCSV}
        onDownloadSTL={handleDownloadSTL}
        onDownloadGLB={handleDownloadGLB}
      />
    </main>
  );
}
