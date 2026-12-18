import React, { useMemo, useState } from 'react';
import {
  AIR_DENSITY,
  computeDecayTimes,
  computeDirectionSweep,
  computeFrequencyResponse,
  computeGrid2x2,
  computeStaticPhysics,
  computeVortexSlices,
  getActiveBuildingFreqHz,
} from '../physics/windPhysics';
import { SHAPE_PRESETS, SimParams, SwaySample } from '../types/simulator';

interface SeriesDef {
  key: string;
  label: string;
  color: string;
  dashed?: boolean;
}

interface ChartProps {
  title: string;
  subtitle?: string;
  xLabel: string;
  yLabel: string;
  data: Record<string, number>[];
  xKey: string;
  series: SeriesDef[];
  hLines?: { value: number; label: string; color: string }[];
  tableColumns?: { key: string; label: string; fmt?: (v: number) => string }[];
}

/**
 * Reusable single-axis interactive SVG line chart with legend, hover crosshair tooltip, and Table View.
 */
function SingleAxisChart({
  title,
  subtitle,
  xLabel,
  yLabel,
  data,
  xKey,
  series,
  hLines = [],
  tableColumns,
}: ChartProps) {
  const [showTable, setShowTable] = useState(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const W = 440;
  const H = 190;
  const pad = { l: 48, r: 16, t: 16, b: 32 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;

  const { xMin, xMax, yMin, yMax } = useMemo(() => {
    if (data.length === 0) return { xMin: 0, xMax: 1, yMin: 0, yMax: 1 };
    const xs = data.map((d) => d[xKey]);
    const ys: number[] = [];
    data.forEach((d) => series.forEach((s) => ys.push(d[s.key] ?? 0)));
    hLines.forEach((h) => {
      if (Number.isFinite(h.value) && h.value < 1000) ys.push(h.value);
    });
    const minY = Math.min(0, ...ys);
    const maxY = Math.max(1e-4, ...ys) * 1.12;
    return {
      xMin: Math.min(...xs),
      xMax: Math.max(...xs) === Math.min(...xs) ? Math.min(...xs) + 1 : Math.max(...xs),
      yMin: minY,
      yMax: maxY,
    };
  }, [data, xKey, series, hLines]);

  const toX = (x: number) => pad.l + ((x - xMin) / (xMax - xMin)) * innerW;
  const toY = (y: number) => pad.t + innerH - ((y - yMin) / (yMax - yMin)) * innerH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => yMin + f * (yMax - yMin));
  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => xMin + f * (xMax - xMin));

  const formatNum = (v: number) => {
    if (!Number.isFinite(v)) return '∞';
    if (Math.abs(v) >= 100) return v.toFixed(0);
    if (Math.abs(v) >= 10) return v.toFixed(1);
    if (Math.abs(v) >= 1) return v.toFixed(2);
    return v.toFixed(3);
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (data.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * W;
    const clamped = Math.max(pad.l, Math.min(W - pad.r, mx));
    const targetX = xMin + ((clamped - pad.l) / innerW) * (xMax - xMin);
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < data.length; i++) {
      const dist = Math.abs(data[i][xKey] - targetX);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    setHoverIdx(best);
  };

  const cols =
    tableColumns ||
    [
      { key: xKey, label: xLabel },
      ...series.map((s) => ({ key: s.key, label: s.label })),
    ];

  return (
    <div className="bg-slate-900/95 border border-slate-700/80 rounded-lg p-3 flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-slate-100 leading-tight">{title}</h4>
          {subtitle && <p className="text-[11px] text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={() => setShowTable((v) => !v)}
          className="text-[11px] font-medium px-2 py-1 rounded border border-slate-700 text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          {showTable ? 'Chart' : 'Table'}
        </button>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span
              className="inline-block w-3 h-0.5"
              style={{
                background: s.dashed ? 'transparent' : s.color,
                borderTop: s.dashed ? `2px dashed ${s.color}` : undefined,
              }}
            />
            {s.label}
          </span>
        ))}
        {hLines.map((hl) => (
          <span key={hl.label} className="inline-flex items-center gap-1.5 text-slate-400">
            <span className="inline-block w-3 h-0 border-t border-dashed" style={{ borderColor: hl.color }} />
            {hl.label}
          </span>
        ))}
      </div>

      {showTable ? (
        <div className="max-h-44 overflow-auto thin-scroll border border-slate-800 rounded">
          <table className="w-full text-[11px] tabular-nums font-mono text-left">
            <thead className="sticky top-0 bg-slate-800 text-slate-300">
              <tr>
                {cols.map((c) => (
                  <th key={c.key} className="px-2 py-1 font-medium whitespace-nowrap">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-slate-300">
              {data.slice(0, 60).map((row, i) => (
                <tr key={i} className="hover:bg-slate-800/50">
                  {cols.map((c) => (
                    <td key={c.key} className="px-2 py-1 whitespace-nowrap">
                      {c.fmt ? c.fmt(row[c.key]) : formatNum(row[c.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-auto block select-none"
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoverIdx(null)}
          >
            {/* Horizontal grid */}
            {yTicks.map((yt, i) => (
              <g key={i}>
                <line
                  x1={pad.l}
                  x2={W - pad.r}
                  y1={toY(yt)}
                  y2={toY(yt)}
                  stroke="#334155"
                  strokeWidth="0.7"
                />
                <text x={pad.l - 5} y={toY(yt) + 3} textAnchor="end" fill="#94a3b8" fontSize="9" fontFamily="IBM Plex Mono">
                  {formatNum(yt)}
                </text>
              </g>
            ))}

            {/* X ticks */}
            {xTicks.map((xt, i) => (
              <text key={i} x={toX(xt)} y={H - 14} textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="IBM Plex Mono">
                {formatNum(xt)}
              </text>
            ))}

            {/* Axis labels */}
            <text x={pad.l + innerW / 2} y={H - 2} textAnchor="middle" fill="#cbd5e1" fontSize="9.5">
              {xLabel}
            </text>
            <text
              transform={`translate(11, ${pad.t + innerH / 2}) rotate(-90)`}
              textAnchor="middle"
              fill="#cbd5e1"
              fontSize="9.5"
            >
              {yLabel}
            </text>

            {/* Dashed threshold lines */}
            {hLines.map((hl) =>
              Number.isFinite(hl.value) && hl.value <= yMax ? (
                <g key={hl.label}>
                  <line
                    x1={pad.l}
                    x2={W - pad.r}
                    y1={toY(hl.value)}
                    y2={toY(hl.value)}
                    stroke={hl.color}
                    strokeWidth="1.2"
                    strokeDasharray="4 3"
                  />
                </g>
              ) : null
            )}

            {/* Data series lines */}
            {series.map((s) => {
              if (data.length < 2) return null;
              const dStr = data
                .map((row, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(row[xKey]).toFixed(1)} ${toY(row[s.key] ?? 0).toFixed(1)}`)
                .join(' ');
              return (
                <path
                  key={s.key}
                  d={dStr}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="1.8"
                  strokeDasharray={s.dashed ? '4 3' : undefined}
                />
              );
            })}

            {/* Hover crosshair */}
            {hoverIdx !== null && data[hoverIdx] && (
              <g>
                <line
                  x1={toX(data[hoverIdx][xKey])}
                  x2={toX(data[hoverIdx][xKey])}
                  y1={pad.t}
                  y2={pad.t + innerH}
                  stroke="#f59e0b"
                  strokeWidth="0.9"
                  strokeDasharray="2 2"
                />
                {series.map((s) => (
                  <circle
                    key={s.key}
                    cx={toX(data[hoverIdx][xKey])}
                    cy={toY(data[hoverIdx][s.key] ?? 0)}
                    r="3.2"
                    fill={s.color}
                  />
                ))}
              </g>
            )}
          </svg>

          {hoverIdx !== null && data[hoverIdx] && (
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] font-mono tabular-nums text-amber-200 bg-slate-950/90 border border-slate-700/80 rounded px-2 py-1">
              <span>
                {xLabel}: {formatNum(data[hoverIdx][xKey])}
              </span>
              {series.map((s) => (
                <span key={s.key} style={{ color: s.color }}>
                  {s.label}: {formatNum(data[hoverIdx][s.key])}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ChartsPanel({
  params,
  history,
}: {
  params: SimParams;
  history: SwaySample[];
}) {
  const staticRes = useMemo(
    () => computeStaticPhysics(params.wind.speedMs, params.wind.directionDeg, params.model, params.shape),
    [params.wind.speedMs, params.wind.directionDeg, params.model, params.shape]
  );

  // 1. Drag Force vs Wind Speed (0..15 m/s)
  const dragVsSpeedData = useMemo(() => {
    const out: Record<string, number>[] = [];
    const prismShape = { ...SHAPE_PRESETS.prism.shape, includeCrown: params.shape.includeCrown };
    for (let v = 0; v <= 15; v += 0.5) {
      const cur = computeStaticPhysics(v, params.wind.directionDeg, params.model, params.shape);
      const pr = computeStaticPhysics(v, params.wind.directionDeg, { ...params.model, cdOverride: null }, prismShape);
      out.push({ v, curN: cur.dragForceN, prismN: pr.dragForceN });
    }
    return out;
  }, [params.wind.directionDeg, params.model, params.shape]);

  const tipForceAtHcp = staticRes.hCpM > 0 ? staticRes.restoreMomentNm / staticRes.hCpM : Infinity;

  // 2. Direction Sweep (0..360 deg)
  const sweepData = useMemo(
    () => computeDirectionSweep(params.wind.speedMs, params.model, params.shape, 10),
    [params.wind.speedMs, params.model, params.shape]
  );
  const sweepStats = useMemo(() => {
    const c = sweepData.map((r) => r.currentN);
    const p = sweepData.map((r) => r.prismN);
    const cVar = Math.max(...c) > 0 ? ((Math.max(...c) - Math.min(...c)) / Math.max(...c)) * 100 : 0;
    const pVar = Math.max(...p) > 0 ? ((Math.max(...p) - Math.min(...p)) / Math.max(...p)) * 100 : 0;
    return { cVar: cVar.toFixed(1), pVar: pVar.toFixed(1) };
  }, [sweepData]);

  // 3. Vortex Shedding Frequency vs Height (20 slices)
  const vortexData = useMemo(() => {
    const curSlices = computeVortexSlices(params.shape, params.model.heightCm, params.model.baseWidthCm, params.wind.speedMs, params.wind.directionDeg);
    const prSlices = computeVortexSlices({ ...SHAPE_PRESETS.prism.shape, includeCrown: true }, params.model.heightCm, params.model.baseWidthCm, params.wind.speedMs, params.wind.directionDeg);
    return curSlices.map((s, i) => ({
      heightCm: s.heightCm,
      curHz: s.freqHz,
      prismHz: prSlices[i].freqHz,
    }));
  }, [params.shape, params.model.heightCm, params.model.baseWidthCm, params.wind.speedMs, params.wind.directionDeg]);

  // 4. Frequency Response |H(f)|
  const frfData = useMemo(() => computeFrequencyResponse(params.damper, 70), [params.damper]);
  const fB = getActiveBuildingFreqHz(params.damper);

  // 5. Free Sway Decay (damper on vs locked)
  const decay = useMemo(() => computeDecayTimes(params.damper), [params.damper]);

  // 6. 2x2 Result Grid
  const grid = useMemo(
    () => computeGrid2x2(params.wind.speedMs, params.wind.directionDeg, params.model, params.damper),
    [params.wind.speedMs, params.wind.directionDeg, params.model, params.damper]
  );

  // Resonance wind speed estimate at mid-height slice
  const midSliceWidthM = (params.model.baseWidthCm * 0.78) * 1e-2;
  const st = 0.13 + 0.07 * params.shape.rounding;
  const vResMs = (fB * midSliceWidthM) / st;

  // Live sway & coherence data mapped to plain objects
  const liveSwayData = history.map((s) => ({
    t: s.t,
    onMm: s.xOn * 1000,
    offMm: s.xOff * 1000,
  }));
  const liveCohData = history.map((s) => ({
    t: s.t,
    curN: s.coherenceForceN,
    prismN: s.prismCoherenceForceN,
  }));

  return (
    <div className="flex flex-col gap-3">
      {/* 2 x 2 Result Grid: {Prism, Shanghai} x {Damper Off, On} */}
      <div className="bg-slate-900/95 border border-slate-700/80 rounded-lg p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div>
            <h4 className="text-xs font-semibold text-slate-100">
              Combined Effect Matrix — Peak Cross-Wind Sway (mm) at {params.wind.speedMs.toFixed(1)} m/s
            </h4>
            <p className="text-[11px] text-slate-400">
              Both concepts separated and combined · Approx. resonance speed v_res ≈ {vResMs.toFixed(1)} m/s
            </p>
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-300">
            20% Decay: <span className="text-amber-300">{decay.timeTo20OnS}s on</span> /{' '}
            <span className="text-slate-400">{decay.timeTo20OffS}s locked</span>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-px bg-slate-700/70 rounded overflow-hidden text-xs tabular-nums">
          <div className="bg-slate-800/90 p-2 font-medium text-slate-400">Shape \ Damper</div>
          <div className="bg-slate-800/90 p-2 font-medium text-slate-300 text-center">Damper Locked</div>
          <div className="bg-slate-800/90 p-2 font-medium text-amber-300 text-center">Damper On</div>

          <div className="bg-slate-900 p-2 font-medium text-slate-300">Plain prism</div>
          <div className="bg-slate-900 p-2 font-mono text-center text-rose-300">{grid.prismOffMm.toFixed(2)} mm</div>
          <div className="bg-slate-900 p-2 font-mono text-center text-slate-200">{grid.prismOnMm.toFixed(2)} mm</div>

          <div className="bg-slate-900 p-2 font-medium text-sky-300">Shanghai Tower</div>
          <div className="bg-slate-900 p-2 font-mono text-center text-slate-200">{grid.shanghaiOffMm.toFixed(2)} mm</div>
          <div className="bg-slate-900 p-2 font-mono text-center text-emerald-300 font-semibold">{grid.shanghaiOnMm.toFixed(2)} mm</div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <SingleAxisChart
          title="Drag Force vs Wind Speed"
          subtitle={`C_D = ${staticRes.cd.toFixed(2)} (assumed, check with fan test) · ρ = ${AIR_DENSITY} kg/m³`}
          xLabel="Wind speed (m/s)"
          yLabel="Drag force (N)"
          data={dragVsSpeedData}
          xKey="v"
          series={[
            { key: 'curN', label: 'Current shape', color: '#38bdf8' },
            { key: 'prismN', label: 'Plain prism', color: '#f87171', dashed: true },
          ]}
          hLines={[
            { value: staticRes.frictionForceN, label: 'Slide force', color: '#f59e0b' },
            { value: tipForceAtHcp, label: 'Tip force', color: '#fb7185' },
          ]}
        />

        <SingleAxisChart
          title="Direction Sweep (0–360°)"
          subtitle={`Variation: Current ${sweepStats.cVar}% vs Prism ${sweepStats.pVar}% (flatter = steadier)`}
          xLabel="Wind direction (°)"
          yLabel="Drag force (N)"
          data={sweepData}
          xKey="dirDeg"
          series={[
            { key: 'currentN', label: 'Current shape', color: '#38bdf8' },
            { key: 'prismN', label: 'Plain prism', color: '#f87171', dashed: true },
          ]}
        />

        <SingleAxisChart
          title="Vortex Shedding Frequency vs Height (20 Slices)"
          subtitle="Prism sheds near one frequency; twisted taper spreads energy across heights"
          xLabel="Slice height (cm)"
          yLabel="Frequency (Hz)"
          data={vortexData}
          xKey="heightCm"
          series={[
            { key: 'curHz', label: 'Current shape', color: '#34d399' },
            { key: 'prismHz', label: 'Plain prism', color: '#f87171', dashed: true },
          ]}
          hLines={[{ value: fB, label: `f_b = ${fB.toFixed(2)} Hz`, color: '#fbbf24' }]}
        />

        <SingleAxisChart
          title="Live Vortex Coherence (Summed Side Force)"
          subtitle="Prism slice forces add constructively; twisted phases partially cancel"
          xLabel="Sim time (s)"
          yLabel="Side force (N)"
          data={liveCohData}
          xKey="t"
          series={[
            { key: 'curN', label: 'Current shape', color: '#38bdf8' },
            { key: 'prismN', label: 'Plain prism', color: '#f87171', dashed: true },
          ]}
        />

        <SingleAxisChart
          title="Live Top Sway Over Time"
          subtitle="Roof along-wind displacement comparing damper active vs locked"
          xLabel="Sim time (s)"
          yLabel="Roof sway (mm)"
          data={liveSwayData}
          xKey="t"
          series={[
            { key: 'onMm', label: 'Damper on', color: '#f59e0b' },
            { key: 'offMm', label: 'Damper locked', color: '#94a3b8', dashed: true },
          ]}
        />

        <SingleAxisChart
          title="Frequency Response (Resonance Peak)"
          subtitle={`Building natural frequency f_b = ${fB.toFixed(2)} Hz · Mass ratio μ = ${params.damper.massRatioPct}%`}
          xLabel="Forcing frequency (Hz)"
          yLabel="Amplitude gain |H|"
          data={frfData}
          xKey="freqHz"
          series={[
            { key: 'ampOn', label: 'Damper on', color: '#f59e0b' },
            { key: 'ampOff', label: 'Damper locked', color: '#f87171', dashed: true },
          ]}
        />
      </div>
    </div>
  );
}
