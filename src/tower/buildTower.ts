import type * as ThreeTypes from 'three';
import {
  computeTaperScale,
  computeTwistRad,
  computeVolumeScale,
  CROWN_TOP_FRAC,
  DAMPER_HALL_BOTTOM_FRAC,
  DAMPER_HALL_TOP_FRAC,
  generatePlanOutline,
  OBS_DECK_BOTTOM_FRAC,
  OBS_DECK_TOP_FRAC,
  PODIUM_HEIGHT_FRAC,
  SKIN_TOP_FRAC,
} from '../physics/windPhysics';
import { buildTowerInteriors, InteriorBuildResult } from './buildInteriors';

export interface TowerBuildParams {
  height: number; // total height H in scene units (or mm for export, e.g. 215)
  baseWidth: number; // base tower width at podium top
  twistDeg: number; // 0..180
  taperPct: number; // 40..100
  rounding: number; // 0..1
  groove: boolean;
  includeCrown: boolean;
  preserveVolume?: boolean;
  cutaway?: boolean;
  night?: boolean;
  printable?: boolean; // when true: closed manifold solids only, no transparent city/people/elevators
  splitPart?: 'full' | 'bottom' | 'top' | 'damper'; // for split 3D-print exports
  outerGlassMat?: ThreeTypes.Material;
  innerCoreMat?: ThreeTypes.Material;
  podiumMat?: ThreeTypes.Material;
  metalTrimMat?: ThreeTypes.Material;
  goldMat?: ThreeTypes.Material;
  darkSteelMat?: ThreeTypes.Material;
}

export interface TowerBuildResult {
  root: ThreeTypes.Group;
  buildingGroup: ThreeTypes.Group; // outer/inner shaft, podium, crown (bends smoothly during sway)
  printableGroup: ThreeTypes.Group; // closed manifold meshes only (building + damper parts)
  damperPivot: ThreeTypes.Group; // pivot at ceiling of damper hall (0.86 H)
  damperSphere: ThreeTypes.Mesh;
  damperPistons: {
    group: ThreeTypes.Group;
    anchorHall: ThreeTypes.Vector3;
    anchorSphereLocal: ThreeTypes.Vector3;
    rod: ThreeTypes.Mesh;
    cylinder: ThreeTypes.Mesh;
  }[];
  cutawayPanels: ThreeTypes.Object3D[];
  skyLobbyBands: ThreeTypes.Mesh[];
  grooveLedLine: ThreeTypes.Line | null;
  beaconMesh: ThreeTypes.Mesh | null;
  elevatorCars: ThreeTypes.Mesh[];
  peopleGroup: ThreeTypes.Group;
  elevatorGroup: ThreeTypes.Group;
  interiors: InteriorBuildResult | null;
  bendableMeshes: {
    mesh: ThreeTypes.Mesh;
    basePositions: Float32Array;
  }[];
  damperHallY: number;
  damperPivotY: number;
  unitScale: number;
  volumeScale: number;
}

/**
 * Computes signed volume of a closed BufferGeometry (positive = outward normals).
 * Works for both indexed and non-indexed geometries.
 */
export function computeSignedVolume(geometry: ThreeTypes.BufferGeometry): number {
  const pos = geometry.attributes.position;
  if (!pos) return 0;
  const index = geometry.index;
  let vol = 0;

  const triCount = index ? index.count / 3 : pos.count / 3;
  for (let i = 0; i < triCount; i++) {
    const a = index ? index.getX(i * 3) : i * 3;
    const b = index ? index.getX(i * 3 + 1) : i * 3 + 1;
    const c = index ? index.getX(i * 3 + 2) : i * 3 + 2;

    const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
    const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
    const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);

    // v0 . (v1 x v2) / 6
    vol +=
      (ax * (by * cz - bz * cy) +
        bx * (cy * az - cz * ay) +
        cx * (ay * bz - az * by)) /
      6;
  }
  return vol;
}

/**
 * Checks whether a closed mesh has positive signed volume; if inverted, flips winding order
 * and recomputes vertex normals so every part is guaranteed outward-facing.
 */
export function ensureOutwardNormals(geometry: ThreeTypes.BufferGeometry): ThreeTypes.BufferGeometry {
  const vol = computeSignedVolume(geometry);
  if (vol < 0) {
    if (geometry.index) {
      const idx = geometry.index.array;
      for (let i = 0; i < idx.length; i += 3) {
        const tmp = idx[i + 1];
        (idx as Uint16Array | Uint32Array)[i + 1] = idx[i + 2];
        (idx as Uint16Array | Uint32Array)[i + 2] = tmp;
      }
      geometry.index.needsUpdate = true;
    } else {
      const pos = geometry.attributes.position.array as Float32Array;
      for (let i = 0; i < pos.length; i += 9) {
        for (let k = 0; k < 3; k++) {
          const tmp = pos[i + 3 + k];
          pos[i + 3 + k] = pos[i + 6 + k];
          pos[i + 6 + k] = tmp;
        }
      }
      geometry.attributes.position.needsUpdate = true;
    }
    geometry.computeVertexNormals();
  }
  return geometry;
}

/**
 * Builds a closed lofted solid BufferGeometry from stacked 2D rings (with optional top slant for crown).
 * Always produces outward-facing normals (verified positive signed volume).
 */
export function buildLoftedSolid(
  THREE: typeof ThreeTypes,
  options: {
    yBottom: number;
    yTop: number;
    heightSteps: number;
    segmentsPerSide?: number;
    rounding: number;
    groove: boolean;
    twistDeg: number;
    taperPct: number;
    totalHeight: number;
    unitScale: number;
    radiusMultiplier?: number;
    crownSlant?: boolean;
    sculptedTwistShading?: boolean;
    angleStart?: number;
    angleEnd?: number;
  }
): ThreeTypes.BufferGeometry {
  const {
    yBottom,
    yTop,
    heightSteps,
    segmentsPerSide = 20,
    rounding,
    groove,
    twistDeg,
    taperPct,
    totalHeight,
    unitScale,
    radiusMultiplier = 1.0,
    crownSlant = false,
    sculptedTwistShading = false,
  } = options;

  const outline = generatePlanOutline(rounding, groove, segmentsPerSide);
  const ringCount = outline.length;
  const shaftStart = PODIUM_HEIGHT_FRAC * totalHeight;
  const shaftSpan = (SKIN_TOP_FRAC - PODIUM_HEIGHT_FRAC) * totalHeight;

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= heightSteps; iy++) {
    const v = iy / heightSteps;
    const baseY = yBottom + (yTop - yBottom) * v;
    const uShaft = (baseY - shaftStart) / shaftSpan;
    const taper = computeTaperScale(uShaft, taperPct) * radiusMultiplier;
    const twist = computeTwistRad(uShaft, twistDeg);
    const cosT = Math.cos(twist);
    const sinT = Math.sin(twist);

    for (let ix = 0; ix < ringCount; ix++) {
      const p = outline[ix];
      const rx = (p.x * cosT - p.z * sinT) * unitScale * taper;
      const rz = (p.x * sinT + p.z * cosT) * unitScale * taper;

      // Crown rises gracefully toward the groove side (theta ≈ 0 in local frame)
      let y = baseY;
      const theta = (ix / ringCount) * Math.PI * 2;
      if (crownSlant && v > 0) {
        const rise = 0.5 + 0.5 * Math.cos(theta);
        y += v * rise * (totalHeight * 0.032);
      }

      positions.push(rx, y, rz);
      uvs.push(ix / ringCount, v);

      if (sculptedTwistShading) {
        // Sculptural V-groove valley shadow + subtle rounded ridge brightening so the spiral reads cleanly
        let dTheta = theta;
        if (dTheta > Math.PI) dTheta -= Math.PI * 2;
        const gHalf = 0.30;
        let shade = 0.88 + 0.18 * Math.cos(3 * theta);
        if (groove && Math.abs(dTheta) < gHalf) {
          const u = Math.abs(dTheta) / gHalf;
          // Deep cool architectural shadow inside the V-channel
          const valley = Math.pow(1 - u, 1.25);
          shade = 0.90 * (1 - valley) + 0.20 * valley;
        }
        // Subtle cool tint in shadows, pearl white on crests
        const cr = Math.min(1.04, shade * (groove && Math.abs(dTheta) < gHalf ? 0.82 : 0.96));
        const cg = Math.min(1.04, shade * (groove && Math.abs(dTheta) < gHalf ? 0.92 : 1.0));
        const cb = Math.min(1.06, shade * 1.05);
        colors.push(cr, cg, cb);
      }
    }
  }

  // Side walls (CCW outward when viewed from outside)
  for (let iy = 0; iy < heightSteps; iy++) {
    const rowA = iy * ringCount;
    const rowB = (iy + 1) * ringCount;
    for (let ix = 0; ix < ringCount; ix++) {
      const next = (ix + 1) % ringCount;
      const a = rowA + ix;
      const b = rowA + next;
      const c = rowB + next;
      const d = rowB + ix;
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  // Bottom cap
  const bottomCenterIdx = positions.length / 3;
  positions.push(0, yBottom, 0);
  uvs.push(0.5, 0.5);
  if (sculptedTwistShading) colors.push(0.85, 0.9, 0.95);
  for (let ix = 0; ix < ringCount; ix++) {
    const next = (ix + 1) % ringCount;
    indices.push(bottomCenterIdx, ix, next);
  }

  // Top cap
  const topCenterIdx = positions.length / 3;
  let topCenterY = yTop;
  if (crownSlant) topCenterY += totalHeight * 0.016;
  positions.push(0, topCenterY, 0);
  uvs.push(0.5, 0.5);
  if (sculptedTwistShading) colors.push(0.95, 0.97, 1.0);
  const topRow = heightSteps * ringCount;
  for (let ix = 0; ix < ringCount; ix++) {
    const next = (ix + 1) % ringCount;
    indices.push(topCenterIdx, topRow + next, topRow + ix);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (sculptedTwistShading) {
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return ensureOutwardNormals(geo);
}

/**
 * Builds a closed hollow cylindrical tube (with inner wall, outer wall, top & bottom ring caps)
 * for printing the hollow damper hall / podium ballast cavity as a watertight solid.
 */
function buildHollowLoftRing(
  THREE: typeof ThreeTypes,
  options: {
    yBottom: number;
    yTop: number;
    heightSteps: number;
    segmentsPerSide?: number;
    rounding: number;
    groove: boolean;
    twistDeg: number;
    taperPct: number;
    totalHeight: number;
    unitScale: number;
    outerMult: number;
    innerMult: number;
    crownSlant?: boolean;
  }
): ThreeTypes.BufferGeometry {
  const {
    yBottom,
    yTop,
    heightSteps,
    segmentsPerSide = 20,
    rounding,
    groove,
    twistDeg,
    taperPct,
    totalHeight,
    unitScale,
    outerMult,
    innerMult,
    crownSlant = false,
  } = options;

  const outline = generatePlanOutline(rounding, groove, segmentsPerSide);
  const ringCount = outline.length;
  const shaftStart = PODIUM_HEIGHT_FRAC * totalHeight;
  const shaftSpan = (SKIN_TOP_FRAC - PODIUM_HEIGHT_FRAC) * totalHeight;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushLayer = (mult: number) => {
    for (let iy = 0; iy <= heightSteps; iy++) {
      const v = iy / heightSteps;
      const baseY = yBottom + (yTop - yBottom) * v;
      const uShaft = (baseY - shaftStart) / shaftSpan;
      const taper = computeTaperScale(uShaft, taperPct) * mult;
      const twist = computeTwistRad(uShaft, twistDeg);
      const cosT = Math.cos(twist);
      const sinT = Math.sin(twist);
      for (let ix = 0; ix < ringCount; ix++) {
        const p = outline[ix];
        const rx = (p.x * cosT - p.z * sinT) * unitScale * taper;
        const rz = (p.x * sinT + p.z * cosT) * unitScale * taper;
        let y = baseY;
        if (crownSlant && v > 0) {
          const theta = (ix / ringCount) * Math.PI * 2;
          const rise = 0.5 + 0.5 * Math.cos(theta);
          y += v * rise * (totalHeight * 0.032);
        }
        positions.push(rx, y, rz);
        uvs.push(ix / ringCount, v);
      }
    }
  };

  pushLayer(outerMult);
  const innerOffset = (heightSteps + 1) * ringCount;
  pushLayer(innerMult);

  // Outer wall
  for (let iy = 0; iy < heightSteps; iy++) {
    const rA = iy * ringCount;
    const rB = (iy + 1) * ringCount;
    for (let ix = 0; ix < ringCount; ix++) {
      const nx = (ix + 1) % ringCount;
      indices.push(rA + ix, rB + ix, rA + nx);
      indices.push(rA + nx, rB + ix, rB + nx);
    }
  }

  // Inner wall (reversed winding)
  for (let iy = 0; iy < heightSteps; iy++) {
    const rA = innerOffset + iy * ringCount;
    const rB = innerOffset + (iy + 1) * ringCount;
    for (let ix = 0; ix < ringCount; ix++) {
      const nx = (ix + 1) % ringCount;
      indices.push(rA + ix, rA + nx, rB + ix);
      indices.push(rA + nx, rB + nx, rB + ix);
    }
  }

  // Bottom ring cap
  for (let ix = 0; ix < ringCount; ix++) {
    const nx = (ix + 1) % ringCount;
    indices.push(ix, nx, innerOffset + ix);
    indices.push(nx, innerOffset + nx, innerOffset + ix);
  }

  // Top ring cap
  const topO = heightSteps * ringCount;
  const topI = innerOffset + heightSteps * ringCount;
  for (let ix = 0; ix < ringCount; ix++) {
    const nx = (ix + 1) % ringCount;
    indices.push(topO + ix, topI + ix, topO + nx);
    indices.push(topO + nx, topI + ix, topI + nx);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return ensureOutwardNormals(geo);
}

/**
 * Shared procedural tower builder used by both the web simulator and Node STL/GLB export script.
 */
export function buildTower(THREE: typeof ThreeTypes, params: TowerBuildParams): TowerBuildResult {
  const {
    height: H,
    baseWidth,
    twistDeg,
    taperPct,
    rounding,
    groove,
    includeCrown,
    preserveVolume = true,
    cutaway = false,
    night = false,
    printable = false,
    splitPart = 'full',
  } = params;

  const volScale = preserveVolume ? computeVolumeScale({ taperPct, rounding, groove }) : 1;
  const unitScale = (baseWidth / 1.84) * volScale;
  const segsPerSide = printable ? 14 : 18;

  const root = new THREE.Group();
  root.name = 'ShanghaiTowerRoot';

  const buildingGroup = new THREE.Group();
  buildingGroup.name = 'BuildingAssembly';
  root.add(buildingGroup);

  const printableGroup = new THREE.Group();
  printableGroup.name = 'PrintableBuildingAndDamper';

  const cutawayPanels: ThreeTypes.Object3D[] = [];
  const skyLobbyBands: ThreeTypes.Mesh[] = [];
  const bendableMeshes: { mesh: ThreeTypes.Mesh; basePositions: Float32Array }[] = [];
  const elevatorCars: ThreeTypes.Mesh[] = [];

  const registerBendable = (mesh: ThreeTypes.Mesh) => {
    const pos = mesh.geometry.attributes.position as ThreeTypes.BufferAttribute;
    if (pos) {
      bendableMeshes.push({
        mesh,
        basePositions: new Float32Array(pos.array as Float32Array),
      });
    }
  };

  // Materials (caller can supply rich textured PBR materials, otherwise clean defaults for export)
  const outerGlassMat =
    params.outerGlassMat ||
    new THREE.MeshPhysicalMaterial({
      color: 0xaad4ec,
      metalness: 0.15,
      roughness: 0.14,
      transparent: !printable,
      opacity: printable ? 1.0 : 0.42,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
      depthWrite: printable,
      side: THREE.FrontSide,
    });

  // Dedicated vertex-colored clone for the sculpted outer tower skin (leaves flat podium canopy clean)
  const towerGlassMat = !printable
    ? (() => {
        const m = outerGlassMat.clone() as ThreeTypes.MeshPhysicalMaterial;
        m.vertexColors = true;
        return m;
      })()
    : outerGlassMat;
  if (!printable) {
    root.userData.towerGlassMat = towerGlassMat;
  }

  const innerCoreMat =
    params.innerCoreMat ||
    new THREE.MeshStandardMaterial({
      color: 0x3b5870,
      metalness: 0.45,
      roughness: 0.42,
      transparent: !printable,
      opacity: printable ? 1.0 : 0.88,
    });

  const podiumMat =
    params.podiumMat ||
    new THREE.MeshStandardMaterial({
      color: 0x9c6b45, // bronze/copper tone
      metalness: 0.58,
      roughness: 0.36,
    });

  const metalTrimMat =
    params.metalTrimMat ||
    new THREE.MeshStandardMaterial({
      color: 0xd1dae3,
      metalness: 0.82,
      roughness: 0.24,
      emissive: night ? new THREE.Color(0xbad4f0) : new THREE.Color(0x000000),
      emissiveIntensity: night ? 0.14 : 0,
    });

  const goldMat =
    params.goldMat ||
    new THREE.MeshStandardMaterial({
      color: 0xe6b422,
      metalness: 0.94,
      roughness: 0.18,
      emissive: night ? new THREE.Color(0x6b4b08) : new THREE.Color(0x000000),
      emissiveIntensity: night ? 0.16 : 0,
    });

  const darkSteelMat =
    params.darkSteelMat ||
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.78,
      roughness: 0.32,
    });

  const podiumH = PODIUM_HEIGHT_FRAC * H;
  const skinTopY = SKIN_TOP_FRAC * H;
  const damperBottomY = DAMPER_HALL_BOTTOM_FRAC * H;
  const damperPivotY = DAMPER_HALL_TOP_FRAC * H;
  const obsBottomY = OBS_DECK_BOTTOM_FRAC * H;
  const obsTopY = OBS_DECK_TOP_FRAC * H;

  const includeBottom = splitPart === 'full' || splitPart === 'bottom';
  const includeTop = splitPart === 'full' || splitPart === 'top';
  const includeDamperOnly = splitPart === 'damper';

  // === 1. PODIUM (0 .. 0.03 H) ===
  if (includeBottom && !includeDamperOnly) {
    // Wide curved bronze/copper podium (approx 2x tower base width)
    const podiumRadius = baseWidth * 0.98;
    const podiumGeo = printable
      ? (() => {
          // Hollow ring so sand/coins can be added as ballast in printed model
          const outer = podiumRadius;
          const inner = podiumRadius * 0.55;
          const shape = new THREE.Shape();
          shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
          const hole = new THREE.Path();
          hole.absarc(0, 0, inner, 0, Math.PI * 2, true);
          shape.holes.push(hole);
          const g = new THREE.ExtrudeGeometry(shape, { depth: podiumH, bevelEnabled: false, curveSegments: 32 });
          g.rotateX(-Math.PI / 2);
          g.computeVertexNormals();
          return ensureOutwardNormals(g);
        })()
      : new THREE.CylinderGeometry(podiumRadius * 0.95, podiumRadius, podiumH, 36);

    if (!printable) podiumGeo.translate(0, podiumH * 0.5, 0);
    const podiumMesh = new THREE.Mesh(podiumGeo, podiumMat);
    podiumMesh.name = 'Podium';
    podiumMesh.castShadow = true;
    podiumMesh.receiveShadow = true;
    podiumMesh.userData.inspect = {
      title: 'Bronze Podium Base',
      category: 'Anti-Tipping Foundation',
      summary: 'Wide, heavy bronze-toned podium (~2× tower width) designed to increase the tipping lever arm L and hold ballast.',
      details: [
        { label: 'Height', value: '0 – 0.03 H' },
        { label: 'Footprint', value: '~2× base width' },
        { label: 'Model Feature', value: 'Hollow cavity for sand/coins' },
      ],
    };
    buildingGroup.add(podiumMesh);
    printableGroup.add(podiumMesh.clone());

    if (!printable) {
      // Podium roof rim ring
      const rimGeo = new THREE.TorusGeometry(podiumRadius * 0.95, H * 0.0022, 8, 48);
      rimGeo.rotateX(Math.PI / 2);
      const rimMesh = new THREE.Mesh(rimGeo, metalTrimMat);
      rimMesh.position.y = podiumH;
      buildingGroup.add(rimMesh);

      // Cantilevered glass entrance canopy with diagonal steel tie-rods
      const canopyGroup = new THREE.Group();
      canopyGroup.name = 'EntranceCanopy';
      const canopyZ = podiumRadius * 1.02;
      const canopyY = podiumH * 0.72;
      const canopyW = podiumRadius * 0.75;
      const canopyD = podiumRadius * 0.36;

      const canopySlabGeo = new THREE.BoxGeometry(canopyW, H * 0.002, canopyD);
      const canopyGlass = new THREE.Mesh(canopySlabGeo, outerGlassMat);
      canopyGlass.position.set(0, canopyY, canopyZ);
      canopyGroup.add(canopyGlass);

      // Diagonal steel tie-rods from podium top out to canopy edge
      for (const side of [-1, 1]) {
        const start = new THREE.Vector3(side * canopyW * 0.38, podiumH * 1.02, podiumRadius * 0.92);
        const end = new THREE.Vector3(side * canopyW * 0.38, canopyY + H * 0.001, canopyZ + canopyD * 0.42);
        const dir = new THREE.Vector3().subVectors(end, start);
        const len = dir.length();
        const rodGeo = new THREE.CylinderGeometry(H * 0.0008, H * 0.0008, len, 6);
        const rod = new THREE.Mesh(rodGeo, darkSteelMat);
        rod.position.copy(start).addScaledVector(dir, 0.5);
        rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
        canopyGroup.add(rod);
      }

      // Revolving glass entrance door with vertical transom bars
      const doorRadius = podiumH * 0.32;
      const doorH = podiumH * 0.68;
      const doorGeo = new THREE.CylinderGeometry(doorRadius, doorRadius, doorH, 16, 1, true);
      const doorMesh = new THREE.Mesh(doorGeo, outerGlassMat);
      doorMesh.position.set(0, doorH * 0.5, podiumRadius * 0.96);
      canopyGroup.add(doorMesh);

      const doorCapGeo = new THREE.CylinderGeometry(doorRadius * 1.06, doorRadius * 1.06, H * 0.0018, 16);
      const doorCap = new THREE.Mesh(doorCapGeo, darkSteelMat);
      doorCap.position.set(0, doorH, podiumRadius * 0.96);
      canopyGroup.add(doorCap);

      // Warm glowing lobby interior backdrop behind revolving door
      const lobbyGlowGeo = new THREE.BoxGeometry(canopyW * 0.85, doorH * 0.95, H * 0.003);
      const lobbyGlowMat = new THREE.MeshStandardMaterial({
        color: 0xffe4b5,
        emissive: 0xffb85c,
        emissiveIntensity: night ? 0.55 : 0.35,
        roughness: 0.4,
      });
      const lobbyGlow = new THREE.Mesh(lobbyGlowGeo, lobbyGlowMat);
      lobbyGlow.position.set(0, doorH * 0.48, podiumRadius * 0.90);
      canopyGroup.add(lobbyGlow);

      buildingGroup.add(canopyGroup);

      // Subtle warm podium rim uplight strip around upper cornice (low glare at night)
      const uplightGeo = new THREE.TorusGeometry(podiumRadius * 0.96, H * 0.0012, 6, 48);
      uplightGeo.rotateX(Math.PI / 2);
      const uplightMat = new THREE.MeshStandardMaterial({
        color: 0xffdfad,
        emissive: 0xf4c273,
        emissiveIntensity: night ? 0.36 : 0.08,
        roughness: 0.35,
      });
      const uplightStrip = new THREE.Mesh(uplightGeo, uplightMat);
      uplightStrip.position.y = podiumH - H * 0.0015;
      buildingGroup.add(uplightStrip);

      // Podium rooftop planter ring with low sculptural greenery (skipping front canopy arc)
      const roofPlanterMat = new THREE.MeshStandardMaterial({ color: 0x3b7a4f, roughness: 0.86, metalness: 0.02 });
      const planterBedMat = new THREE.MeshStandardMaterial({ color: 0x5d4a3a, roughness: 0.82 });
      for (let pi = 0; pi < 12; pi++) {
        const ang = (pi / 12) * Math.PI * 2;
        // Skip front entrance canopy sector (~PI/2 in Z-forward coords: cos(ang)≈0, sin(ang)≈1)
        if (Math.sin(ang) > 0.72) continue;
        const px = Math.cos(ang) * podiumRadius * 0.82;
        const pz = Math.sin(ang) * podiumRadius * 0.82;
        const bed = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.011, H * 0.012, H * 0.004, 10), planterBedMat);
        bed.position.set(px, podiumH + H * 0.002, pz);
        buildingGroup.add(bed);
        const shrub = new THREE.Mesh(new THREE.SphereGeometry(H * 0.009, 8, 6), roofPlanterMat);
        shrub.scale.set(1.2, 0.55, 1.2);
        shrub.position.set(px, podiumH + H * 0.006, pz);
        buildingGroup.add(shrub);
      }

      // Shallow reflecting pool water ring & brushed bronze apron rim around base (two clean arcs flanking front walk)
      const plazaTopY = H * 0.004 + 0.004; // matches innerPlaza CylinderGeometry top surface
      const poolWaterMat = new THREE.MeshPhysicalMaterial({
        color: 0x26748e,
        roughness: 0.1,
        metalness: 0.28,
        clearcoat: 0.95,
      });
      for (const side of [-1, 1]) {
        const arcGeo = new THREE.RingGeometry(podiumRadius * 1.03, podiumRadius * 1.15, 22, 1, side > 0 ? -Math.PI * 0.42 : Math.PI * 0.58, Math.PI * 0.84);
        arcGeo.rotateX(-Math.PI / 2);
        const poolArc = new THREE.Mesh(arcGeo, poolWaterMat);
        poolArc.position.y = plazaTopY + 0.008;
        buildingGroup.add(poolArc);
      }

      // Entrance bollards framing the front glass canopy walkway
      const bollardGeo = new THREE.CylinderGeometry(H * 0.002, H * 0.0024, H * 0.012, 8);
      const bollardCapMat = new THREE.MeshStandardMaterial({
        color: 0xffe4b5,
        emissive: 0xf4c273,
        emissiveIntensity: night ? 0.55 : 0.12,
        roughness: 0.3,
      });
      for (const side of [-1, 1]) {
        for (let bi = 0; bi < 3; bi++) {
          const bx = side * (canopyW * 0.42);
          const bz = podiumRadius * 1.04 + bi * H * 0.022;
          const bol = new THREE.Mesh(bollardGeo, darkSteelMat);
          bol.position.set(bx, plazaTopY + H * 0.006, bz);
          buildingGroup.add(bol);
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.0021, H * 0.0021, H * 0.002, 8), bollardCapMat);
          cap.position.set(bx, plazaTopY + H * 0.013, bz);
          buildingGroup.add(cap);
        }
      }

      // Clean wind-angle compass tick marks every 30 deg on podium outer apron rim
      const tickMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.7 });
      for (let deg = 0; deg < 360; deg += 30) {
        const rad = (deg * Math.PI) / 180;
        const isMajor = deg % 90 === 0;
        const tickLen = isMajor ? H * 0.018 : H * 0.01;
        const tick = new THREE.Mesh(new THREE.BoxGeometry(tickLen, H * 0.0018, isMajor ? H * 0.0036 : H * 0.002), tickMat);
        const tr = podiumRadius * 1.19;
        tick.position.set(Math.cos(rad) * tr, plazaTopY + 0.01, Math.sin(rad) * tr);
        tick.rotation.y = -rad;
        buildingGroup.add(tick);
      }
    }

    // Closed solid base cap inside podium for printable STL stability (bottom flange)
    if (printable) {
      const capGeo = new THREE.CylinderGeometry(podiumRadius * 0.99, podiumRadius * 0.99, H * 0.006, 36);
      capGeo.translate(0, H * 0.003, 0);
      const capMesh = new THREE.Mesh(capGeo, podiumMat);
      printableGroup.add(capMesh);
    }
  }

  // === 2. MAIN SHAFT (0.03 H .. 0.80 H or 0.93 H) ===
  if (includeBottom && !includeDamperOnly) {
    const shaftBottomY = podiumH;
    const shaftTopY = splitPart === 'bottom' ? damperBottomY : damperBottomY;

    // Outer twisting double-skin glass facade (0.03H .. 0.80H)
    const lowerOuterGeo = buildLoftedSolid(THREE, {
      yBottom: shaftBottomY,
      yTop: shaftTopY,
      heightSteps: printable ? 26 : 42,
      segmentsPerSide: segsPerSide,
      rounding,
      groove,
      twistDeg,
      taperPct,
      totalHeight: H,
      unitScale,
      radiusMultiplier: 1.0,
      sculptedTwistShading: !printable,
    });
    const lowerOuterMesh = new THREE.Mesh(lowerOuterGeo, towerGlassMat);
    lowerOuterMesh.name = 'TowerOuterSkinLower';
    lowerOuterMesh.renderOrder = 3;
    lowerOuterMesh.castShadow = true;
    lowerOuterMesh.receiveShadow = true;
    lowerOuterMesh.userData.inspect = {
      title: 'Double-Skin Glass Facade',
      category: 'Aerodynamic Envelope',
      summary: `Twists ${twistDeg}° and tapers to ${taperPct}% width with rounded corners${groove ? ' and a spiral V-groove' : ''} to disrupt vortex shedding and reduce wind load.`,
      details: [
        { label: 'Height Zone', value: '0.03 – 0.93 H (9 zones)' },
        { label: 'Twist Angle', value: `${twistDeg}°` },
        { label: 'Taper Ratio', value: `${taperPct}%` },
        { label: 'Corner Rounding', value: rounding.toFixed(2) },
      ],
    };
    buildingGroup.add(lowerOuterMesh);
    registerBendable(lowerOuterMesh);
    printableGroup.add(lowerOuterMesh.clone());

    if (!printable) {
      // Slightly darker twisted inner building core visible through outer glass (reinforces the spiral twist!)
      const innerLowerGeo = buildLoftedSolid(THREE, {
        yBottom: shaftBottomY,
        yTop: shaftTopY,
        heightSteps: 28,
        segmentsPerSide: 14,
        rounding: Math.max(0.25, rounding),
        groove,
        twistDeg,
        taperPct,
        totalHeight: H,
        unitScale,
        radiusMultiplier: 0.72,
      });
      const innerLowerMesh = new THREE.Mesh(innerLowerGeo, innerCoreMat);
      innerLowerMesh.name = 'InnerBuildingCore';
      innerLowerMesh.renderOrder = 1;
      buildingGroup.add(innerLowerMesh);
      registerBendable(innerLowerMesh);

      // Service core tube (concrete/steel interior)
      const coreTubeGeo = new THREE.CylinderGeometry(
        unitScale * 0.3,
        unitScale * 0.34,
        damperBottomY - shaftBottomY,
        14,
        10
      );
      coreTubeGeo.translate(0, shaftBottomY + (damperBottomY - shaftBottomY) * 0.5, 0);
      const coreTubeMat = new THREE.MeshStandardMaterial({
        color: 0x475569,
        roughness: 0.78,
        metalness: 0.15,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      root.userData.coreTubeMat = coreTubeMat;
      const coreTube = new THREE.Mesh(coreTubeGeo, coreTubeMat);
      coreTube.renderOrder = 0;
      buildingGroup.add(coreTube);
      registerBendable(coreTube);

      // 8 Sky-Lobby Bands dividing the shaft into 9 zones (with sky gardens inside)
      const bandOutline = generatePlanOutline(rounding, groove, 16);
      const gardenMat = new THREE.MeshStandardMaterial({
        color: 0x2f6f44,
        roughness: 0.85,
        metalness: 0.02,
      });
      const floorPlateMat = new THREE.MeshStandardMaterial({
        color: night ? 0xffe0a3 : 0xd8cbb8,
        emissive: night ? 0xffb347 : 0xffe4b5,
        emissiveIntensity: night ? 0.16 : 0.04,
        roughness: 0.6,
      });

      const shaftTotalSpan = skinTopY - shaftBottomY;
      for (let zIdx = 1; zIdx <= 8; zIdx++) {
        const u = zIdx / 9;
        const yBand = shaftBottomY + u * shaftTotalSpan;
        const taper = computeTaperScale(u, taperPct);
        const twist = computeTwistRad(u, twistDeg);
        const cosT = Math.cos(twist);
        const sinT = Math.sin(twist);

        // Single sleek flush satin-titanium ring marking each of the 9 zones
        const ringPts = bandOutline.map(
          (p) =>
            new THREE.Vector3(
              (p.x * cosT - p.z * sinT) * unitScale * taper * 1.002,
              yBand,
              (p.x * sinT + p.z * cosT) * unitScale * taper * 1.002
            )
        );
        const curve = new THREE.CatmullRomCurve3(ringPts, true);
        const tubeGeo = new THREE.TubeGeometry(curve, 52, H * 0.0014, 6, true);
        const bandMesh = new THREE.Mesh(tubeGeo, metalTrimMat);
        bandMesh.renderOrder = 4;
        if (yBand >= damperBottomY - H * 0.01) {
          bandMesh.visible = !cutaway;
          cutawayPanels.push(bandMesh);
        }
        buildingGroup.add(bandMesh);
        skyLobbyBands.push(bandMesh);
        registerBendable(bandMesh);

        // Tinted horizontal refuge-floor glazing strip recessed behind sky-lobby flange
        if (yBand < damperBottomY - H * 0.02) {
          const refugeGeo = new THREE.CylinderGeometry(
            unitScale * taper * 0.745,
            unitScale * taper * 0.745,
            H * 0.0085,
            24,
            1,
            true
          );
          const refugeMat = new THREE.MeshStandardMaterial({
            color: 0x3a4d5c,
            metalness: 0.75,
            roughness: 0.28,
            transparent: true,
            opacity: 0.72,
          });
          const refugeStrip = new THREE.Mesh(refugeGeo, refugeMat);
          refugeStrip.position.y = yBand + H * 0.002;
          refugeStrip.renderOrder = 2;
          buildingGroup.add(refugeStrip);
          registerBendable(refugeStrip);
        }

        // Visible diagonal outrigger bracing trusses at mechanical zones 3 & 6 (structural storytelling)
        if (zIdx === 3 || zIdx === 6) {
          const rIn = unitScale * taper * 0.34;
          const rOut = unitScale * taper * 0.62;
          for (let ti = 0; ti < 6; ti++) {
            const ang = (ti / 6) * Math.PI * 2 + twist;
            for (const dirSign of [-1, 1]) {
              const pA = new THREE.Vector3(Math.cos(ang) * rIn, yBand - H * 0.011, Math.sin(ang) * rIn);
              const pB = new THREE.Vector3(Math.cos(ang + dirSign * 0.28) * rOut, yBand + H * 0.011, Math.sin(ang + dirSign * 0.28) * rOut);
              const vec = new THREE.Vector3().subVectors(pB, pA);
              const strut = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.0014, H * 0.0014, vec.length(), 6), darkSteelMat);
              strut.position.copy(pA).addScaledVector(vec, 0.5);
              strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vec.clone().normalize());
              strut.renderOrder = 2;
              buildingGroup.add(strut);
              registerBendable(strut);
            }
          }
        }

        // Atrium sky garden planter trees between the two skins
        if (yBand < damperBottomY - H * 0.02) {
          for (let t = 0; t < 4; t++) {
            const ang = twist + (t * Math.PI) / 2 + 0.3;
            const rPos = unitScale * taper * 0.72;
            const treeGeo = new THREE.ConeGeometry(H * 0.0045, H * 0.011, 6);
            const tree = new THREE.Mesh(treeGeo, gardenMat);
            tree.position.set(Math.cos(ang) * rPos, yBand + H * 0.006, Math.sin(ang) * rPos);
            buildingGroup.add(tree);
          }
          // Recessed twisted office floor plate visible through glass (matches outer triangle twist)
          const plateGeo = buildLoftedSolid(THREE, {
            yBottom: yBand - H * 0.0025,
            yTop: yBand + H * 0.0008,
            heightSteps: 1,
            segmentsPerSide: 12,
            rounding: Math.max(0.25, rounding),
            groove,
            twistDeg,
            taperPct,
            totalHeight: H,
            unitScale,
            radiusMultiplier: 0.78,
          });
          const plate = new THREE.Mesh(plateGeo, floorPlateMat);
          plate.renderOrder = 1;
          buildingGroup.add(plate);
          registerBendable(plate);
        }
      }
    }

    // Printable split-model alignment pins (3 small closed pegs at damper floor joint)
    if (printable && splitPart === 'bottom') {
      const jointU = (damperBottomY - shaftBottomY) / (skinTopY - shaftBottomY);
      const pinR = unitScale * computeTaperScale(jointU, taperPct) * 0.56;
      for (let pi = 0; pi < 3; pi++) {
        const a = (pi / 3) * Math.PI * 2;
        const pegGeo = new THREE.CylinderGeometry(H * 0.0065, H * 0.0075, H * 0.014, 10);
        const peg = new THREE.Mesh(pegGeo, darkSteelMat);
        peg.position.set(Math.cos(a) * pinR, damperBottomY + H * 0.006, Math.sin(a) * pinR);
        printableGroup.add(peg);
      }
    }
  }

  // === 3. UPPER SECTION: DAMPER HALL (0.80–0.86 H), OBS DECK (0.87–0.92 H), CROWN (0.93–1.0 H) ===
  if (includeTop && !includeDamperOnly) {
    // Structural floor slab under damper hall (0.80 H)
    const floorU = (damperBottomY - podiumH) / (skinTopY - podiumH);
    const floorGeo = buildLoftedSolid(THREE, {
      yBottom: damperBottomY - H * 0.004,
      yTop: damperBottomY + H * 0.005,
      heightSteps: 1,
      segmentsPerSide: segsPerSide,
      rounding,
      groove,
      twistDeg,
      taperPct,
      totalHeight: H,
      unitScale,
      radiusMultiplier: printable ? 1.0 : 0.99,
    });
    const damperFloorMesh = new THREE.Mesh(floorGeo, darkSteelMat);
    damperFloorMesh.name = 'DamperHallFloor';
    buildingGroup.add(damperFloorMesh);
    registerBendable(damperFloorMesh);
    if (printable) printableGroup.add(damperFloorMesh.clone());

    if (printable && splitPart === 'top') {
      // Hollow, open damper hall wall for real pendulum hanging in split print!
      const hollowWallGeo = buildHollowLoftRing(THREE, {
        yBottom: damperBottomY,
        yTop: skinTopY,
        heightSteps: 10,
        segmentsPerSide: segsPerSide,
        rounding,
        groove,
        twistDeg,
        taperPct,
        totalHeight: H,
        unitScale,
        outerMult: 1.0,
        innerMult: 0.78,
      });
      const hollowMesh = new THREE.Mesh(hollowWallGeo, outerGlassMat);
      hollowMesh.name = 'HollowDamperHallWall';
      printableGroup.add(hollowMesh);
      buildingGroup.add(hollowMesh.clone());
    } else if (!printable) {
      // Damper hall clear 360° glass wall (cutaway removes front section)
      const hallWallGeo = buildLoftedSolid(THREE, {
        yBottom: damperBottomY,
        yTop: obsTopY,
        heightSteps: 10,
        segmentsPerSide: segsPerSide,
        rounding,
        groove,
        twistDeg,
        taperPct,
        totalHeight: H,
        unitScale,
        radiusMultiplier: 1.0,
        sculptedTwistShading: true,
      });
      const hallWallMesh = new THREE.Mesh(hallWallGeo, towerGlassMat);
      hallWallMesh.name = 'UpperFacadeGlass';
      hallWallMesh.renderOrder = 3;
      hallWallMesh.visible = !cutaway;
      buildingGroup.add(hallWallMesh);
      cutawayPanels.push(hallWallMesh);
      registerBendable(hallWallMesh);

      // Golden accent rim rings around damper hall floor & ceiling
      const hallRadius = unitScale * computeTaperScale(floorU, taperPct) * 0.72;
      const hallRimGeo = new THREE.TorusGeometry(hallRadius, H * 0.0022, 8, 36);
      hallRimGeo.rotateX(Math.PI / 2);
      const bottomRim = new THREE.Mesh(hallRimGeo, goldMat);
      bottomRim.position.y = damperBottomY + H * 0.005;
      buildingGroup.add(bottomRim);
      registerBendable(bottomRim);

      const ceilingRim = new THREE.Mesh(hallRimGeo.clone(), goldMat);
      ceilingRim.position.y = damperPivotY;
      buildingGroup.add(ceilingRim);
      registerBendable(ceilingRim);

      // Observation deck floor slab (0.87 H) with curved glass safety railing and warm ceiling light
      const obsFloorGeo = new THREE.CylinderGeometry(hallRadius * 0.94, hallRadius * 0.96, H * 0.006, 28);
      obsFloorGeo.translate(0, obsBottomY, 0);
      const obsFloor = new THREE.Mesh(obsFloorGeo, metalTrimMat);
      obsFloor.name = 'ObservationDeckFloor';
      obsFloor.userData.inspect = {
        title: 'Observation Deck',
        category: '0.87 – 0.92 H',
        summary: '360° glass observation deck positioned directly above the tuned mass damper hall with curved safety railings.',
        details: [
          { label: 'Height', value: '0.87 – 0.92 H' },
          { label: 'Capacity', value: 'Visitors visible at railing' },
        ],
      };
      buildingGroup.add(obsFloor);
      registerBendable(obsFloor);

      // 4 Continuous champagne-titanium structural megacolumns tying damper hall, obs deck & roof crown together (always visible even in cutaway, front view wide open!)
      const megaAngles = [Math.PI * 0.72, Math.PI * 1.05, Math.PI * 1.42, Math.PI * 1.78];
      const topFloorU = 1.0;
      const topColR = unitScale * computeTaperScale(topFloorU, taperPct) * 0.71;
      for (let ci = 0; ci < megaAngles.length; ci++) {
        const a = megaAngles[ci];
        const pBot = new THREE.Vector3(Math.cos(a) * hallRadius * 0.94, damperBottomY + H * 0.004, Math.sin(a) * hallRadius * 0.94);
        const pTop = new THREE.Vector3(Math.cos(a) * topColR * 0.98, skinTopY + H * 0.002, Math.sin(a) * topColR * 0.98);
        const dir = new THREE.Vector3().subVectors(pTop, pBot);
        const colGeo = new THREE.CylinderGeometry(H * 0.0032, H * 0.0042, dir.length(), 8);
        const colMesh = new THREE.Mesh(colGeo, metalTrimMat);
        colMesh.position.copy(pBot).addScaledVector(dir, 0.5);
        colMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
        colMesh.renderOrder = 4;
        buildingGroup.add(colMesh);
        registerBendable(colMesh);
      }

      // Thin structural dark soffit collar directly under the observation deck & pivot gantry
      const pivotSlabGeo = new THREE.CylinderGeometry(hallRadius * 0.96, hallRadius * 0.98, H * 0.004, 32);
      const pivotSlab = new THREE.Mesh(pivotSlabGeo, darkSteelMat);
      pivotSlab.position.y = damperPivotY + H * 0.002;
      buildingGroup.add(pivotSlab);
      registerBendable(pivotSlab);

      // Curved glass safety railing on observation deck
      const obsRailGeo = new THREE.TorusGeometry(hallRadius * 0.88, H * 0.0012, 6, 36);
      obsRailGeo.rotateX(Math.PI / 2);
      const obsRail = new THREE.Mesh(obsRailGeo, metalTrimMat);
      obsRail.position.y = obsBottomY + H * 0.009;
      buildingGroup.add(obsRail);
      registerBendable(obsRail);

      // Observation deck vertical railing stanchions
      for (let ri = 0; ri < 12; ri++) {
        const a = (ri / 12) * Math.PI * 2;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.0007, H * 0.0007, H * 0.009, 5), darkSteelMat);
        post.position.set(Math.cos(a) * hallRadius * 0.88, obsBottomY + H * 0.0045, Math.sin(a) * hallRadius * 0.88);
        buildingGroup.add(post);
        registerBendable(post);
      }

      // Vertical architectural louvers framing the 360° observation deck glass (hidden on cutaway)
      const obsLouverH = obsTopY - obsBottomY;
      for (let li = 0; li < 12; li++) {
        const ang = (li / 12) * Math.PI * 2;
        const louver = new THREE.Mesh(new THREE.BoxGeometry(H * 0.0012, obsLouverH, H * 0.0028), metalTrimMat);
        louver.position.set(Math.cos(ang) * hallRadius * 0.96, obsBottomY + obsLouverH * 0.5, Math.sin(ang) * hallRadius * 0.96);
        louver.rotation.y = -ang;
        louver.visible = !cutaway;
        buildingGroup.add(louver);
        cutawayPanels.push(louver);
        registerBendable(louver);
      }

      // Stylized warm ceiling cove + 6 radial ribs framing the observation deck skylight disc
      const obsLightDiscGeo = new THREE.CylinderGeometry(hallRadius * 0.56, hallRadius * 0.56, H * 0.0022, 28);
      const obsLightDiscMat = new THREE.MeshStandardMaterial({
        color: 0xfff3c4,
        emissive: 0xffd27a,
        emissiveIntensity: night ? 0.52 : 0.25,
        roughness: 0.3,
      });
      const obsLightDisc = new THREE.Mesh(obsLightDiscGeo, obsLightDiscMat);
      obsLightDisc.position.y = obsTopY;
      buildingGroup.add(obsLightDisc);
      registerBendable(obsLightDisc);

      for (let ri = 0; ri < 6; ri++) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(hallRadius * 1.44, H * 0.0022, H * 0.0022), darkSteelMat);
        rib.rotation.y = (ri * Math.PI) / 6;
        rib.position.y = obsTopY + H * 0.001;
        buildingGroup.add(rib);
        registerBendable(rib);
      }
    }

    // Slatted crown (0.93 H .. 1.0 H)
    if (includeCrown) {
      const crownGeo = printable
        ? buildHollowLoftRing(THREE, {
            yBottom: skinTopY - H * 0.004,
            yTop: H * 0.97,
            heightSteps: 6,
            segmentsPerSide: segsPerSide,
            rounding,
            groove,
            twistDeg,
            taperPct,
            totalHeight: H,
            unitScale,
            outerMult: 1.0,
            innerMult: 0.8,
            crownSlant: true,
          })
        : buildLoftedSolid(THREE, {
            yBottom: skinTopY - H * 0.002,
            yTop: H * 0.968,
            heightSteps: 6,
            segmentsPerSide: segsPerSide,
            rounding,
            groove,
            twistDeg,
            taperPct,
            totalHeight: H,
            unitScale,
            radiusMultiplier: 1.0,
            crownSlant: true,
            sculptedTwistShading: true,
          });
      const crownMesh = new THREE.Mesh(crownGeo, towerGlassMat);
      crownMesh.name = 'TowerCrown';
      crownMesh.renderOrder = 3;
      crownMesh.visible = !cutaway || printable;
      buildingGroup.add(crownMesh);
      if (!printable) cutawayPanels.push(crownMesh);
      registerBendable(crownMesh);
      if (printable) printableGroup.add(crownMesh.clone());

      // 18 Slatted architectural crown fins following twist & slanted crown crest (hidden on cutaway)
      if (!printable) {
        const finOutline = generatePlanOutline(rounding, groove, 16);
        const finCount = 18;
        const finMat = new THREE.MeshStandardMaterial({
          color: 0xc2d0de,
          metalness: 0.85,
          roughness: 0.22,
        });
        for (let f = 0; f < finCount; f++) {
          const idx = Math.floor((f / finCount) * finOutline.length);
          const fp = finOutline[idx];
          const theta = (idx / finOutline.length) * Math.PI * 2;
          const rise = 0.5 + 0.5 * Math.cos(theta);
          const uTop = 1.0 + (H * 0.968 + rise * H * 0.032 - skinTopY) / (skinTopY - podiumH);
          const taperB = computeTaperScale(1.0, taperPct);
          const twistB = computeTwistRad(1.0, twistDeg);
          const taperT = computeTaperScale(uTop, taperPct);
          const twistT = computeTwistRad(uTop, twistDeg);
          const pBot = new THREE.Vector3(
            (fp.x * Math.cos(twistB) - fp.z * Math.sin(twistB)) * unitScale * taperB * 1.008,
            skinTopY - H * 0.002,
            (fp.x * Math.sin(twistB) + fp.z * Math.cos(twistB)) * unitScale * taperB * 1.008
          );
          const pTop = new THREE.Vector3(
            (fp.x * Math.cos(twistT) - fp.z * Math.sin(twistT)) * unitScale * taperT * 1.008,
            H * 0.968 + rise * H * 0.032,
            (fp.x * Math.sin(twistT) + fp.z * Math.cos(twistT)) * unitScale * taperT * 1.008
          );
          const dir = new THREE.Vector3().subVectors(pTop, pBot);
          const finGeo = new THREE.BoxGeometry(H * 0.0018, dir.length(), H * 0.0038);
          const fin = new THREE.Mesh(finGeo, finMat);
          fin.position.copy(pBot).addScaledVector(dir, 0.5);
          fin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
          fin.renderOrder = 4;
          fin.visible = !cutaway;
          buildingGroup.add(fin);
          cutawayPanels.push(fin);
          registerBendable(fin);
        }
      }

      // Flat roof plate
      const roofRadius = unitScale * computeTaperScale(1.0, taperPct) * 0.72;
      const roofGeo = new THREE.CylinderGeometry(roofRadius, roofRadius * 1.02, H * 0.008, 24);
      roofGeo.translate(0, skinTopY + H * 0.002, 0);
      const roofMesh = new THREE.Mesh(roofGeo, darkSteelMat);
      buildingGroup.add(roofMesh);
      registerBendable(roofMesh);
      if (printable) printableGroup.add(roofMesh.clone());

      // Rooftop window-washing maintenance unit (BMU) + wind-speed anemometer sensor mast
      const bmuGeo = new THREE.BoxGeometry(roofRadius * 0.42, H * 0.012, roofRadius * 0.25);
      const bmuMesh = new THREE.Mesh(bmuGeo, metalTrimMat);
      bmuMesh.position.set(0, skinTopY + H * 0.012, 0);
      buildingGroup.add(bmuMesh);
      registerBendable(bmuMesh);

      if (!printable) {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.0009, H * 0.0012, H * 0.016, 6), metalTrimMat);
        mast.position.set(roofRadius * 0.26, skinTopY + H * 0.016, -roofRadius * 0.12);
        buildingGroup.add(mast);
        registerBendable(mast);
        const crossBar = new THREE.Mesh(new THREE.BoxGeometry(H * 0.014, H * 0.001, H * 0.001), metalTrimMat);
        crossBar.position.set(roofRadius * 0.26, skinTopY + H * 0.0235, -roofRadius * 0.12);
        buildingGroup.add(crossBar);
        registerBendable(crossBar);
        for (const side of [-1, 1]) {
          const cup = new THREE.Mesh(new THREE.SphereGeometry(H * 0.0018, 6, 6), darkSteelMat);
          cup.position.set(roofRadius * 0.26 + side * H * 0.007, skinTopY + H * 0.0235, -roofRadius * 0.12);
          buildingGroup.add(cup);
          registerBendable(cup);
        }

        // Subtle glowing champagne-gold crown parapet edge line following slanted crown crest
        const rimOutline = generatePlanOutline(rounding, groove, 16);
        const crownRimPts: ThreeTypes.Vector3[] = [];
        for (let i = 0; i <= rimOutline.length; i++) {
          const idx = i % rimOutline.length;
          const rp = rimOutline[idx];
          const theta = (idx / rimOutline.length) * Math.PI * 2;
          const rise = 0.5 + 0.5 * Math.cos(theta);
          const uTop = 1.0 + (H * 0.968 + rise * H * 0.032 - skinTopY) / (skinTopY - podiumH);
          const tScale = computeTaperScale(uTop, taperPct);
          const tw = computeTwistRad(uTop, twistDeg);
          crownRimPts.push(
            new THREE.Vector3(
              (rp.x * Math.cos(tw) - rp.z * Math.sin(tw)) * unitScale * tScale * 1.01,
              H * 0.968 + rise * H * 0.032,
              (rp.x * Math.sin(tw) + rp.z * Math.cos(tw)) * unitScale * tScale * 1.01
            )
          );
        }
        const crownGlowMat = new THREE.LineBasicMaterial({
          color: 0xf5d69b,
          transparent: true,
          opacity: night ? 0.55 : 0.16,
        });
        const crownGlowLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(crownRimPts), crownGlowMat);
        crownGlowLine.visible = !cutaway;
        buildingGroup.add(crownGlowLine);
        cutawayPanels.push(crownGlowLine);
        root.userData.crownGlowMat = crownGlowMat;

        // 3 Corner aviation warning beacons around upper crown tips
        const cornerBeacons: ThreeTypes.Mesh[] = [];
        for (let ci = 0; ci < 3; ci++) {
          const idx = Math.floor((ci / 3) * rimOutline.length);
          const rp = crownRimPts[idx];
          const cbMat = new THREE.MeshStandardMaterial({
            color: 0xef4444,
            emissive: 0xdc2626,
            emissiveIntensity: 1.5,
            roughness: 0.2,
          });
          const cb = new THREE.Mesh(new THREE.SphereGeometry(H * 0.0024, 6, 6), cbMat);
          cb.position.set(rp.x, rp.y + H * 0.002, rp.z);
          cb.visible = !cutaway;
          buildingGroup.add(cb);
          cutawayPanels.push(cb);
          registerBendable(cb);
          cornerBeacons.push(cb);
        }
        root.userData.cornerBeacons = cornerBeacons;
      }

      // Tapered titanium spire collar & blinking red aviation beacon anchored solidly into roof plate
      const poleBaseY = skinTopY + H * 0.004;
      const poleTopY = H - H * 0.0045;
      const poleH = Math.max(H * 0.025, poleTopY - poleBaseY);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.0045, H * 0.008, H * 0.009, 12), metalTrimMat);
      collar.position.set(0, skinTopY + H * 0.017, 0);
      buildingGroup.add(collar);
      registerBendable(collar);

      const poleGeo = new THREE.CylinderGeometry(H * 0.0018, H * 0.0032, poleH, 8);
      const pole = new THREE.Mesh(poleGeo, darkSteelMat);
      pole.position.set(0, poleBaseY + poleH * 0.5, 0);
      buildingGroup.add(pole);
      registerBendable(pole);

      const beaconGeo = new THREE.SphereGeometry(H * 0.0045, 10, 10);
      const beaconMat = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xdc2626,
        emissiveIntensity: 1.8,
        roughness: 0.2,
      });
      const beaconMesh = new THREE.Mesh(beaconGeo, beaconMat);
      beaconMesh.position.set(0, poleTopY, 0);
      buildingGroup.add(beaconMesh);
      registerBendable(beaconMesh);
      if (printable) printableGroup.add(pole.clone());

      // Keep reference to beacon
      root.userData.beaconMesh = beaconMesh;
    }
  }

  // === 4. SPIRAL GROOVE LINE (removed per clean facade preference) ===
  const grooveLedLine: ThreeTypes.Line | null = null;

  // === 5. TUNED MASS DAMPER (PENDULUM) GROUP — pivot at top of cables (0.86 H) ===
  const damperPivot = new THREE.Group();
  damperPivot.name = 'TunedMassDamperPivot';
  damperPivot.position.set(0, damperPivotY, 0);

  const hallU = (damperBottomY - podiumH) / (skinTopY - podiumH);
  const hallInnerR = unitScale * computeTaperScale(hallU, taperPct) * 0.62;
  const sphereR = hallInnerR * 0.56;
  const cableLen = (damperPivotY - damperBottomY) * 0.54;

  // Stacked metallic gold rings forming the sphere (like welded steel plates)
  const sphereGroup = new THREE.Group();
  const sphereBaseGeo = new THREE.SphereGeometry(sphereR, 24, 18);
  const damperSphere = new THREE.Mesh(sphereBaseGeo, goldMat);
  damperSphere.name = 'DamperGoldSphere';
  damperSphere.position.set(0, -cableLen, 0);
  damperSphere.castShadow = true;
  damperSphere.userData.inspect = {
    title: 'Golden Tuned Mass Damper',
    category: 'Vibration Absorber (0.80–0.86 H)',
    summary: 'Heavy golden pendulum hung from 8 steel cables near the top of the tower, where wind sway is largest. Swings opposite to the building and dissipates energy via 8 diagonal hydraulic pistons.',
    details: [
      { label: 'Pivot Height', value: '0.86 H (~18.5 cm model)' },
      { label: 'Real Equivalent', value: '~1,000 t steel sphere' },
      { label: 'Damping', value: '8 hydraulic oil pistons' },
    ],
  };

  // Stacked metallic welded plate ring grooves around the gold sphere (alternating satin gold & recessed dark bronze)
  const bronzeSeamMat = new THREE.MeshStandardMaterial({
    color: 0x7c5318,
    metalness: 0.88,
    roughness: 0.34,
  });
  for (let ri = -4; ri <= 4; ri++) {
    const frac = ri / 4.8;
    const ringY = frac * sphereR * 0.92;
    const ringRad = Math.sqrt(Math.max(0.005, sphereR * sphereR - ringY * ringY)) * 1.022;
    const isMajor = ri % 2 === 0;
    const plateRingGeo = new THREE.TorusGeometry(ringRad, sphereR * (isMajor ? 0.05 : 0.028), 8, 32);
    plateRingGeo.rotateX(Math.PI / 2);
    const plateRing = new THREE.Mesh(plateRingGeo, isMajor ? goldMat : bronzeSeamMat);
    plateRing.position.y = ringY;
    damperSphere.add(plateRing);
  }

  // Dark steel equatorial clamping band + 8 bronze clevis lugs + top spider collar + bottom turned counterweight cone
  if (!printable) {
    const eqBandGeo = new THREE.TorusGeometry(sphereR * 1.04, sphereR * 0.07, 10, 36);
    eqBandGeo.rotateX(Math.PI / 2);
    const eqBand = new THREE.Mesh(eqBandGeo, darkSteelMat);
    damperSphere.add(eqBand);

    for (let li = 0; li < 8; li++) {
      const a = (li * Math.PI) / 4;
      const lug = new THREE.Mesh(new THREE.BoxGeometry(sphereR * 0.17, sphereR * 0.14, sphereR * 0.12), bronzeSeamMat);
      lug.position.set(Math.cos(a) * sphereR * 1.06, 0, Math.sin(a) * sphereR * 1.06);
      lug.rotation.y = -a;
      damperSphere.add(lug);
    }

    const topCollar = new THREE.Mesh(new THREE.CylinderGeometry(sphereR * 0.56, sphereR * 0.64, sphereR * 0.17, 18), darkSteelMat);
    topCollar.position.y = sphereR * 0.78;
    damperSphere.add(topCollar);

    const topHubCap = new THREE.Mesh(new THREE.CylinderGeometry(sphereR * 0.42, sphereR * 0.52, sphereR * 0.09, 18), goldMat);
    topHubCap.position.y = sphereR * 0.89;
    damperSphere.add(topHubCap);

    const botBoss = new THREE.Mesh(new THREE.ConeGeometry(sphereR * 0.34, sphereR * 0.28, 16), darkSteelMat);
    botBoss.rotation.x = Math.PI;
    botBoss.position.y = -sphereR * 1.02;
    damperSphere.add(botBoss);
  }

  sphereGroup.add(damperSphere);
  damperPivot.add(sphereGroup);

  // Upper steel truss gantry ring, radial cross-beams & museum-lit recessed ceiling halo ring (0.86 H)
  const frameGeo = new THREE.CylinderGeometry(sphereR * 0.76, sphereR * 0.76, H * 0.0045, 20);
  const frameMesh = new THREE.Mesh(frameGeo, darkSteelMat);
  frameMesh.position.y = -H * 0.0022;
  damperPivot.add(frameMesh);

  if (!printable) {
    const gantryRingGeo = new THREE.TorusGeometry(sphereR * 0.88, H * 0.0018, 6, 28);
    gantryRingGeo.rotateX(Math.PI / 2);
    const gantryRing = new THREE.Mesh(gantryRingGeo, metalTrimMat);
    gantryRing.position.y = -H * 0.004;
    damperPivot.add(gantryRing);

    const haloGeo = new THREE.TorusGeometry(sphereR * 1.18, H * 0.0016, 6, 36);
    haloGeo.rotateX(Math.PI / 2);
    const damperHaloMat = new THREE.MeshStandardMaterial({
      color: 0xffe8b5,
      emissive: 0xf4c273,
      emissiveIntensity: night ? 0.65 : 0.32,
      roughness: 0.25,
    });
    const haloRing = new THREE.Mesh(haloGeo, damperHaloMat);
    haloRing.position.y = damperPivotY - H * 0.0025;
    buildingGroup.add(haloRing);
    registerBendable(haloRing);
    root.userData.damperHaloMat = damperHaloMat;

    // Gold floor center target ring directly underneath the pendulum sphere (visual sway gauge!)
    const targetRingGeo = new THREE.TorusGeometry(sphereR * 0.62, H * 0.0012, 6, 32);
    targetRingGeo.rotateX(Math.PI / 2);
    const targetRing = new THREE.Mesh(targetRingGeo, goldMat);
    targetRing.position.y = damperBottomY + H * 0.0062;
    buildingGroup.add(targetRing);
    registerBendable(targetRing);

    for (let bi = 0; bi < 4; bi++) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(sphereR * 1.8, H * 0.0024, H * 0.0022), darkSteelMat);
      beam.rotation.y = (bi * Math.PI) / 4;
      beam.position.y = -H * 0.0035;
      damperPivot.add(beam);
    }
  }

  // 8 steel cables in 4 pairs with turnbuckle tension sleeves
  const cableMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.92, roughness: 0.18 });
  const turnbuckleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.82, roughness: 0.28 });
  for (let p = 0; p < 4; p++) {
    const baseAng = (p * Math.PI) / 2;
    for (const pairOff of [-0.14, 0.14]) {
      const a = baseAng + pairOff;
      const topPt = new THREE.Vector3(Math.cos(a) * sphereR * 0.68, -H * 0.002, Math.sin(a) * sphereR * 0.68);
      const botPt = new THREE.Vector3(Math.cos(a) * sphereR * 0.48, -cableLen + sphereR * 0.8, Math.sin(a) * sphereR * 0.48);
      const dir = new THREE.Vector3().subVectors(botPt, topPt);
      const cLen = dir.length();
      const cGeo = new THREE.CylinderGeometry(H * 0.00095, H * 0.00095, cLen, 6);
      const cable = new THREE.Mesh(cGeo, cableMat);
      const normDir = dir.clone().normalize();
      cable.position.copy(topPt).addScaledVector(dir, 0.5);
      cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normDir);
      damperPivot.add(cable);

      if (!printable) {
        const tbGeo = new THREE.CylinderGeometry(H * 0.0019, H * 0.0019, cLen * 0.18, 6);
        const tb = new THREE.Mesh(tbGeo, turnbuckleMat);
        tb.position.copy(topPt).addScaledVector(dir, 0.24);
        tb.quaternion.copy(cable.quaternion);
        damperPivot.add(tb);
      }
    }
  }

  // Double-flanged steel bumper ring with 8 red shock-absorber contact pads around sphere equator
  const bumperGeo = new THREE.TorusGeometry(sphereR * 1.48, H * 0.0026, 8, 32);
  bumperGeo.rotateX(Math.PI / 2);
  const bumperRing = new THREE.Mesh(bumperGeo, darkSteelMat);
  bumperRing.position.set(0, -cableLen, 0);

  if (!printable) {
    const bumperCenterY = damperPivotY - cableLen;
    const upperBumper = new THREE.Mesh(bumperGeo.clone(), darkSteelMat);
    upperBumper.position.y = bumperCenterY + H * 0.002;
    buildingGroup.add(upperBumper);
    registerBendable(upperBumper);

    const lowerBumper = new THREE.Mesh(bumperGeo.clone(), darkSteelMat);
    lowerBumper.position.y = bumperCenterY - H * 0.002;
    buildingGroup.add(lowerBumper);
    registerBendable(lowerBumper);

    // 4 Radial steel bumper tie-struts connecting bumper ring solidly to the rear/side perimeter megacolumns
    const tieAngles = [Math.PI * 0.72, Math.PI * 1.05, Math.PI * 1.42, Math.PI * 1.78];
    const outerAnchorR = unitScale * computeTaperScale((damperBottomY - podiumH) / (skinTopY - podiumH), taperPct) * 0.68;
    for (let ti = 0; ti < tieAngles.length; ti++) {
      const a = tieAngles[ti];
      const pIn = new THREE.Vector3(Math.cos(a) * sphereR * 1.48, bumperCenterY, Math.sin(a) * sphereR * 1.48);
      const pOut = new THREE.Vector3(Math.cos(a) * outerAnchorR, bumperCenterY, Math.sin(a) * outerAnchorR);
      const v = new THREE.Vector3().subVectors(pOut, pIn);
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.0016, H * 0.0016, Math.max(0.01, v.length()), 6), darkSteelMat);
      strut.position.copy(pIn).addScaledVector(v, 0.5);
      strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize());
      buildingGroup.add(strut);
      registerBendable(strut);
    }

    const padMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45, metalness: 0.2 });
    for (let si = 0; si < 8; si++) {
      const a = (si * Math.PI) / 4 + Math.PI / 8;
      const pad = new THREE.Mesh(new THREE.BoxGeometry(H * 0.004, H * 0.0055, H * 0.0028), padMat);
      pad.position.set(Math.cos(a) * sphereR * 1.41, bumperCenterY, Math.sin(a) * sphereR * 1.41);
      pad.rotation.y = -a + Math.PI / 2;
      buildingGroup.add(pad);
      registerBendable(pad);
    }

    // Circular safety railing around damper hall perimeter
    const railR = hallInnerR * 1.12;
    const hallRailGeo = new THREE.TorusGeometry(railR, H * 0.001, 6, 36);
    hallRailGeo.rotateX(Math.PI / 2);
    const hallRailTop = new THREE.Mesh(hallRailGeo, metalTrimMat);
    hallRailTop.position.y = damperBottomY + H * 0.015;
    buildingGroup.add(hallRailTop);
    registerBendable(hallRailTop);

    const hallRailMid = new THREE.Mesh(hallRailGeo.clone(), metalTrimMat);
    hallRailMid.position.y = damperBottomY + H * 0.0095;
    buildingGroup.add(hallRailMid);
    registerBendable(hallRailMid);

    for (let pi = 0; pi < 12; pi++) {
      const a = (pi / 12) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.0008, H * 0.0008, H * 0.011, 5), darkSteelMat);
      post.position.set(Math.cos(a) * railR, damperBottomY + H * 0.01, Math.sin(a) * railR);
      buildingGroup.add(post);
      registerBendable(post);
    }
  }

  // 8 diagonal hydraulic pistons (thick anodized cylinder + gold end collar + bright chrome rod + floor pedestals)
  const damperPistons: TowerBuildResult['damperPistons'] = [];
  const cylMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.78, roughness: 0.28 });
  const rodMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.94, roughness: 0.1 });

  if (!printable) {
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      const anchorSphereLocal = new THREE.Vector3(
        Math.cos(ang) * sphereR * 1.04,
        -cableLen,
        Math.sin(ang) * sphereR * 1.04
      );
      const anchorHall = new THREE.Vector3(
        Math.cos(ang) * hallInnerR * 1.06,
        damperBottomY + H * 0.007,
        Math.sin(ang) * hallInnerR * 1.06
      );

      // Chamfered steel floor anchor pedestal bolted to structural damper slab
      const clevis = new THREE.Mesh(new THREE.BoxGeometry(H * 0.0068, H * 0.0065, H * 0.0068), darkSteelMat);
      clevis.position.set(anchorHall.x, damperBottomY + H * 0.0055, anchorHall.z);
      clevis.rotation.y = -ang;
      buildingGroup.add(clevis);
      registerBendable(clevis);

      const pGroup = new THREE.Group();
      const cylGeo = new THREE.CylinderGeometry(H * 0.003, H * 0.003, 1, 10);
      const cyl = new THREE.Mesh(cylGeo, cylMat);
      const rodGeo = new THREE.CylinderGeometry(H * 0.0014, H * 0.0014, 1, 8);
      const rod = new THREE.Mesh(rodGeo, rodMat);
      // Warm gold collar ring on cylinder head
      const capGeo = new THREE.CylinderGeometry(H * 0.0037, H * 0.0037, 0.08, 10);
      const cap = new THREE.Mesh(capGeo, goldMat);
      cap.position.y = 0.46;
      cyl.add(cap);
      pGroup.add(cyl);
      pGroup.add(rod);
      buildingGroup.add(pGroup);
      damperPistons.push({
        group: pGroup,
        anchorHall,
        anchorSphereLocal,
        rod,
        cylinder: cyl,
      });
    }
  }

  if (includeDamperOnly) {
    const dClone = damperSphere.clone();
    dClone.position.set(0, sphereR, 0);
    printableGroup.add(dClone);
    const fClone = frameMesh.clone();
    fClone.position.set(sphereR * 2.2, H * 0.002, 0);
    printableGroup.add(fClone);
    const bClone = bumperRing.clone();
    bClone.position.set(-sphereR * 2.2, H * 0.0025, 0);
    printableGroup.add(bClone);
  } else if (includeTop && !printable) {
    buildingGroup.add(damperPivot);
  }

  if (printable && (splitPart === 'full')) {
    const pSphere = damperSphere.clone();
    pSphere.position.set(0, damperPivotY - cableLen, 0);
    printableGroup.add(pSphere);
  }

  // === 6. PANORAMIC GLASS ELEVATORS (replaced by 4-shaft lift & stair core inside buildTowerInteriors) ===
  const elevatorGroup = new THREE.Group();
  elevatorGroup.name = 'PanoramicElevators';

  // === 7. PEOPLE (lobby, office silhouettes, observation deck — NONE in damper hall!) ===
  const peopleGroup = new THREE.Group();
  peopleGroup.name = 'PeopleFigures';
  if (!printable) {
    const personGeo = new THREE.CylinderGeometry(H * 0.0014, H * 0.0018, H * 0.0065, 6);
    const headGeo = new THREE.SphereGeometry(H * 0.0014, 6, 6);
    const visitorColors = [0x334155, 0x0f766e, 0x1d4ed8, 0xb45309, 0x64748b];

    const addFigure = (x: number, y: number, z: number, colorHex: number) => {
      const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.75 });
      const fig = new THREE.Group();
      const body = new THREE.Mesh(personGeo, mat);
      body.position.y = H * 0.00325;
      const head = new THREE.Mesh(headGeo, mat);
      head.position.y = H * 0.0078;
      fig.add(body, head);
      fig.position.set(x, y, z);
      peopleGroup.add(fig);
    };

    // Lobby arrivals & departures (around front entrance)
    const pRad = baseWidth * 1.06;
    for (let i = 0; i < 6; i++) {
      const ang = (i - 2.5) * 0.22;
      addFigure(Math.sin(ang) * pRad * 0.38, 0, pRad + (i % 2) * H * 0.015, visitorColors[i % visitorColors.length]);
    }

    // Observation deck visitors (0.87 H — NOT inside damper hall!)
    const obsR = unitScale * computeTaperScale(0.92, taperPct) * 0.52;
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 + 0.3;
      addFigure(Math.cos(ang) * obsR, obsBottomY + H * 0.003, Math.sin(ang) * obsR, visitorColors[i % visitorColors.length]);
    }

    // Office worker silhouettes behind select glazed mid-floors
    for (let fi = 0; fi < 4; fi++) {
      const u = 0.2 + fi * 0.16;
      const fy = podiumH + u * (damperBottomY - podiumH);
      const fr = unitScale * computeTaperScale(u, taperPct) * 0.56;
      const ang = u * Math.PI * 2;
      addFigure(Math.cos(ang) * fr, fy, Math.sin(ang) * fr, 0x1e293b);
    }
    buildingGroup.add(peopleGroup);
  }

  // === 8. DETAILED INTERIOR BUILDING SECTIONS (floors, lobby, classrooms, offices, MEP, 4 lifts, stairs, sky garden, obs deck) ===
  let interiors: InteriorBuildResult | null = null;
  if (!printable) {
    interiors = buildTowerInteriors(THREE, {
      height: H,
      unitScale,
      taperPct,
      twistDeg,
      night,
      metalTrimMat,
      darkSteelMat,
      goldMat,
    });
    buildingGroup.add(interiors.group);
    for (let i = 0; i < interiors.bendableMeshes.length; i++) {
      bendableMeshes.push(interiors.bendableMeshes[i]);
    }
  }

  if (printable) {
    root.clear();
    root.add(printableGroup);
  }

  return {
    root,
    buildingGroup,
    printableGroup,
    damperPivot,
    damperSphere,
    damperPistons,
    cutawayPanels,
    skyLobbyBands,
    grooveLedLine,
    beaconMesh: (root.userData.beaconMesh as ThreeTypes.Mesh) || null,
    elevatorCars,
    peopleGroup,
    elevatorGroup,
    interiors,
    bendableMeshes,
    damperHallY: damperBottomY,
    damperPivotY,
    unitScale,
    volumeScale: volScale,
  };
}
