import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  computeAssumedCd,
  computeDecayTimes,
  computeDirectionSweep,
  computeEarthquakeAccel,
  computeFrequencyResponse,
  computePolygonArea,
  computeStaticPhysics,
  computeVolumeScale,
  computeVortexSlices,
  generatePlanOutline,
  measureSilhouette,
  stepCoupledAxis,
  tunePendulumLengthCm,
} from './windPhysics';
import { buildTower, computeSignedVolume } from '../tower/buildTower';
import { DEFAULT_SIM_PARAMS, SHAPE_PRESETS } from '../types/simulator';

test('drag coefficient scales smoothly from sharp prism to rounded grooved tower', () => {
  assert.equal(computeAssumedCd(0, false), 1.3);
  assert.equal(computeAssumedCd(1, false), 0.9);
  assert.equal(computeAssumedCd(1, true), 0.85);
  assert.equal(computeAssumedCd(0.6, true), 1.01);
});

test('volume preservation keeps normalized material volume equal across shape presets', () => {
  const volumes = Object.values(SHAPE_PRESETS).map((preset) => {
    const s = { ...preset.shape, includeCrown: true };
    const vs = computeVolumeScale(s);
    const outline = generatePlanOutline(s.rounding, s.groove, 20);
    const area = computePolygonArea(outline) * vs * vs;
    assert.ok(area > 0 && Number.isFinite(area));
    return vs;
  });
  // Shanghai default should have volume scale ~1.0
  assert.ok(Math.abs(volumes[3] - 1.0) < 1e-4);
  // Plain prism (no taper) should shrink in width to keep same total volume
  assert.ok(volumes[0] < volumes[3]);
});

test('static wind physics computes drag, v_tip, v_slide, and stability badge accurately', () => {
  const resLow = computeStaticPhysics(3, 0, DEFAULT_SIM_PARAMS.model, DEFAULT_SIM_PARAMS.shape);
  assert.equal(resLow.status, 'STABLE');
  assert.ok(resLow.dragForceN > 0);
  assert.ok(resLow.vTipMs > resLow.vSlideMs || resLow.vSlideMs > 0);
  assert.ok(resLow.hCpCm > 5 && resLow.hCpCm < 15);

  const resHigh = computeStaticPhysics(15, 0, { ...DEFAULT_SIM_PARAMS.model, ballastG: 0, massG: 25 }, DEFAULT_SIM_PARAMS.shape);
  assert.ok(resHigh.status === 'TIPPING' || resHigh.status === 'SLIDING');

  const resStop = computeStaticPhysics(15, 0, { ...DEFAULT_SIM_PARAMS.model, slidingStop: true }, DEFAULT_SIM_PARAMS.shape);
  assert.equal(resStop.vSlideMs, Infinity);
});

test('direction sweep shows lower max/min drag variation for twisted tower than plain prism', () => {
  const sweep = computeDirectionSweep(8, DEFAULT_SIM_PARAMS.model, DEFAULT_SIM_PARAMS.shape, 10);
  const curVals = sweep.map((d) => d.currentN);
  const prVals = sweep.map((d) => d.prismN);
  const curSpread = (Math.max(...curVals) - Math.min(...curVals)) / Math.max(...curVals);
  const prSpread = (Math.max(...prVals) - Math.min(...prVals)) / Math.max(...prVals);
  assert.ok(curSpread < prSpread, `Expected twisted spread (${curSpread}) < prism spread (${prSpread})`);
  assert.ok(Math.max(...curVals) < Math.max(...prVals));
});

test('20 vortex slices show spread frequencies for Shanghai Tower and tighter band for prism', () => {
  const sTower = computeVortexSlices(DEFAULT_SIM_PARAMS.shape, 21.5, 4.4, 5, 0);
  const sPrism = computeVortexSlices({ ...SHAPE_PRESETS.prism.shape, includeCrown: true }, 21.5, 4.4, 5, 0);
  assert.equal(sTower.length, 20);
  assert.equal(sPrism.length, 20);
  const tMin = Math.min(...sTower.map((s) => s.freqHz));
  const tMax = Math.max(...sTower.map((s) => s.freqHz));
  const pMin = Math.min(...sPrism.map((s) => s.freqHz));
  const pMax = Math.max(...sPrism.map((s) => s.freqHz));
  assert.ok(tMax - tMin > pMax - pMin + 5, 'Twisted tapered tower should spread vortex shedding frequencies');
});

test('pendulum tuning matches L = g / (2*pi*f)^2', () => {
  const l5Hz = tunePendulumLengthCm(5);
  assert.ok(Math.abs(l5Hz - 0.994) < 0.02, `Expected ~0.994 cm for 5 Hz, got ${l5Hz}`);
  const lReal = tunePendulumLengthCm(1 / 9);
  assert.ok(lReal > 1900 && lReal < 2100, `Expected ~20.1 m for 9 s period, got ${lReal} cm`);
});

test('tuned mass damper reduces free sway decay time and flattens resonance peak', () => {
  const decay = computeDecayTimes(DEFAULT_SIM_PARAMS.damper);
  assert.ok(decay.timeTo20OnS < decay.timeTo20OffS, `Expected damped decay (${decay.timeTo20OnS}s) < locked (${decay.timeTo20OffS}s)`);

  const frf = computeFrequencyResponse(DEFAULT_SIM_PARAMS.damper, 80);
  const peakOn = Math.max(...frf.map((p) => p.ampOn));
  const peakOff = Math.max(...frf.map((p) => p.ampOff));
  assert.ok(peakOn < peakOff * 0.6, `Expected resonance peak with TMD (${peakOn}) well below locked (${peakOff})`);
});

test('earthquake acceleration responds inside burst window and returns to zero outside', () => {
  assert.equal(computeEarthquakeAccel(-0.1, 3, 5, 'sine', 'model'), 0);
  assert.equal(computeEarthquakeAccel(3.5, 3, 5, 'sine', 'model'), 0);
  assert.ok(Math.abs(computeEarthquakeAccel(0.75, 3, 5, 'sine', 'model')) > 0);
  assert.ok(Math.abs(computeEarthquakeAccel(1.2, 3, 5, 'record', 'model')) > 0);
});

test('buildTower produces closed printable meshes with positive signed volume and height <= 220 mm', () => {
  const presets = Object.entries(SHAPE_PRESETS);
  for (const [key, preset] of presets) {
    const built = buildTower(THREE, {
      height: 215,
      baseWidth: 44,
      twistDeg: preset.shape.twistDeg,
      taperPct: preset.shape.taperPct,
      rounding: preset.shape.rounding,
      groove: preset.shape.groove,
      includeCrown: true,
      printable: true,
      splitPart: 'full',
    });
    const box = new THREE.Box3().setFromObject(built.printableGroup);
    const heightMm = box.max.y - box.min.y;
    assert.ok(heightMm <= 220, `${key} height ${heightMm} mm exceeds 220 mm limit`);
    assert.ok(heightMm >= 205, `${key} height ${heightMm} mm unexpectedly short`);

    let meshCount = 0;
    built.printableGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshCount++;
        const vol = computeSignedVolume(obj.geometry);
        assert.ok(vol > 0, `${key} mesh "${obj.name}" has non-positive signed volume: ${vol}`);
      }
    });
    assert.ok(meshCount >= 2, `${key} should have multiple closed printable parts`);
  }

  // Verify split parts
  const bottom = buildTower(THREE, {
    height: 215, baseWidth: 44, twistDeg: 120, taperPct: 55, rounding: 0.6, groove: true,
    includeCrown: true, printable: true, splitPart: 'bottom',
  });
  const top = buildTower(THREE, {
    height: 215, baseWidth: 44, twistDeg: 120, taperPct: 55, rounding: 0.6, groove: true,
    includeCrown: true, printable: true, splitPart: 'top',
  });
  const bBox = new THREE.Box3().setFromObject(bottom.printableGroup);
  const tBox = new THREE.Box3().setFromObject(top.printableGroup);
  assert.ok(bBox.max.y <= 176 && bBox.max.y >= 168);
  assert.ok(tBox.max.y <= 220 && tBox.min.y >= 168);
});
