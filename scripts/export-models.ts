import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { buildTower, computeSignedVolume } from '../src/tower/buildTower';
import { SHAPE_PRESETS } from '../src/types/simulator';

const EXPORT_DIR = path.resolve(process.cwd(), 'export');
fs.mkdirSync(EXPORT_DIR, { recursive: true });

const stlExporter = new STLExporter();

/**
 * Verifies every mesh in a printable group has positive signed volume (outward normals)
 * and total height is strictly <= 220 mm.
 */
function verifyPrintableGroup(group: THREE.Group, label: string, maxHeightMm = 220) {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const heightMm = box.max.y - box.min.y;
  if (heightMm > maxHeightMm) {
    throw new Error(`[FAIL] ${label} height ${heightMm.toFixed(2)} mm exceeds ${maxHeightMm} mm limit!`);
  }
  let meshCount = 0;
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      meshCount++;
      const vol = computeSignedVolume(obj.geometry);
      if (!(vol > 0)) {
        throw new Error(`[FAIL] ${label} mesh "${obj.name}" has non-positive signed volume: ${vol}`);
      }
    }
  });
  if (meshCount === 0) {
    throw new Error(`[FAIL] ${label} has no printable meshes!`);
  }
  console.log(`[PASS] ${label}: ${meshCount} closed outward meshes, height ${heightMm.toFixed(2)} mm`);
}

function writeSTL(group: THREE.Group, filename: string) {
  const zUp = group.clone(true);
  zUp.rotation.x = Math.PI / 2; // Y-up -> Z-up for 3D slicers
  zUp.updateMatrixWorld(true);
  const dv = stlExporter.parse(zUp, { binary: true });
  const outPath = path.join(EXPORT_DIR, filename);
  fs.writeFileSync(outPath, Buffer.from(dv.buffer));
  console.log(`  wrote ${outPath} (${(dv.byteLength / 1024).toFixed(1)} KB)`);
}

/**
 * Minimal pure-Node GLB 2.0 binary exporter so Blender imports the exact shared buildTower() meshes
 * with PBR colors & hierarchy without requiring browser FileReader APIs.
 */
function writeGLB(root: THREE.Group, filename: string) {
  root.updateMatrixWorld(true);
  const meshes: { name: string; geo: THREE.BufferGeometry; color: [number, number, number, number]; metalness: number; roughness: number }[] = [];

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) {
      const geo = obj.geometry.clone();
      geo.applyMatrix4(obj.matrixWorld);
      const nonIdx = geo.index ? geo.toNonIndexed() : geo;
      if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();
      const mat = obj.material as THREE.MeshStandardMaterial;
      const col = mat && mat.color ? mat.color : new THREE.Color(0x9ec4de);
      meshes.push({
        name: obj.name || `Part_${meshes.length}`,
        geo: nonIdx,
        color: [col.r, col.g, col.b, mat && mat.transparent ? mat.opacity : 1.0],
        metalness: mat && typeof mat.metalness === 'number' ? mat.metalness : 0.2,
        roughness: mat && typeof mat.roughness === 'number' ? mat.roughness : 0.5,
      });
    }
  });

  const binChunks: Buffer[] = [];
  let binOffset = 0;
  const bufferViews: Record<string, unknown>[] = [];
  const accessors: Record<string, unknown>[] = [];
  const gltfMeshes: Record<string, unknown>[] = [];
  const gltfMaterials: Record<string, unknown>[] = [];
  const nodes: Record<string, unknown>[] = [];

  for (let i = 0; i < meshes.length; i++) {
    const m = meshes[i];
    const posArr = new Float32Array(m.geo.attributes.position.array);
    const nrmArr = new Float32Array(m.geo.attributes.normal.array);

    // Compute min/max for POSITION accessor (required by glTF 2.0 spec)
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let j = 0; j < posArr.length; j += 3) {
      min[0] = Math.min(min[0], posArr[j]);
      min[1] = Math.min(min[1], posArr[j + 1]);
      min[2] = Math.min(min[2], posArr[j + 2]);
      max[0] = Math.max(max[0], posArr[j]);
      max[1] = Math.max(max[1], posArr[j + 1]);
      max[2] = Math.max(max[2], posArr[j + 2]);
    }

    const posBuf = Buffer.from(posArr.buffer);
    const posViewIdx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: binOffset, byteLength: posBuf.length, target: 34962 });
    binChunks.push(posBuf);
    binOffset += posBuf.length;

    const posAccIdx = accessors.length;
    accessors.push({
      bufferView: posViewIdx,
      componentType: 5126,
      count: posArr.length / 3,
      type: 'VEC3',
      min,
      max,
    });

    const nrmBuf = Buffer.from(nrmArr.buffer);
    const nrmViewIdx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: binOffset, byteLength: nrmBuf.length, target: 34962 });
    binChunks.push(nrmBuf);
    binOffset += nrmBuf.length;

    const nrmAccIdx = accessors.length;
    accessors.push({
      bufferView: nrmViewIdx,
      componentType: 5126,
      count: nrmArr.length / 3,
      type: 'VEC3',
    });

    const matIdx = gltfMaterials.length;
    gltfMaterials.push({
      name: `${m.name}_Mat`,
      pbrMetallicRoughness: {
        baseColorFactor: m.color,
        metallicFactor: m.metalness,
        roughnessFactor: m.roughness,
      },
      alphaMode: m.color[3] < 0.99 ? 'BLEND' : 'OPAQUE',
    });

    gltfMeshes.push({
      name: m.name,
      primitives: [
        {
          attributes: { POSITION: posAccIdx, NORMAL: nrmAccIdx },
          material: matIdx,
        },
      ],
    });

    nodes.push({ name: m.name, mesh: i });
  }

  // Pad binary buffer to 4-byte boundary
  const padBin = (4 - (binOffset % 4)) % 4;
  if (padBin > 0) {
    binChunks.push(Buffer.alloc(padBin));
    binOffset += padBin;
  }
  const binData = Buffer.concat(binChunks);

  const gltf = {
    asset: { version: '2.0', generator: 'Twist & Damper Tower Exporter' },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, idx) => idx) }],
    nodes,
    meshes: gltfMeshes,
    materials: gltfMaterials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binData.length }],
  };

  let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const padJson = (4 - (jsonBuf.length % 4)) % 4;
  if (padJson > 0) {
    jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(padJson, 0x20)]);
  }

  const totalLen = 12 + 8 + jsonBuf.length + 8 + binData.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // 'glTF'
  header.writeUInt32LE(2, 4); // version 2
  header.writeUInt32LE(totalLen, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binData.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

  const glb = Buffer.concat([header, jsonHeader, jsonBuf, binHeader, binData]);
  const outPath = path.join(EXPORT_DIR, filename);
  fs.writeFileSync(outPath, glb);
  console.log(`  wrote ${outPath} (${(glb.length / 1024).toFixed(1)} KB)`);
}

function run() {
  const H = 215; // mm
  const baseW = 44; // mm

  // 1. Full Shanghai Tower 215 mm
  const shanghaiFull = buildTower(THREE, {
    height: H,
    baseWidth: baseW,
    ...SHAPE_PRESETS.shanghai.shape,
    includeCrown: true,
    printable: true,
    splitPart: 'full',
  });
  verifyPrintableGroup(shanghaiFull.printableGroup, 'Shanghai Tower Full (215 mm)');
  writeSTL(shanghaiFull.printableGroup, 'twist_damper_tower_print_215mm.stl');

  // 2. Split at 0.80 H (bottom 0..172 mm, top hollow damper hall 172..215 mm)
  const splitBottom = buildTower(THREE, {
    height: H,
    baseWidth: baseW,
    ...SHAPE_PRESETS.shanghai.shape,
    includeCrown: true,
    printable: true,
    splitPart: 'bottom',
  });
  verifyPrintableGroup(splitBottom.printableGroup, 'Split Bottom (0–0.80 H)');
  writeSTL(splitBottom.printableGroup, 'twist_damper_tower_split_bottom_172mm.stl');

  const splitTop = buildTower(THREE, {
    height: H,
    baseWidth: baseW,
    ...SHAPE_PRESETS.shanghai.shape,
    includeCrown: true,
    printable: true,
    splitPart: 'top',
  });
  verifyPrintableGroup(splitTop.printableGroup, 'Split Top (0.80–1.00 H hollow hall)');
  writeSTL(splitTop.printableGroup, 'twist_damper_tower_split_top_43mm.stl');

  // 3. Comparison shapes (same height & volume!)
  for (const key of ['prism', 'twist', 'taper'] as const) {
    const built = buildTower(THREE, {
      height: H,
      baseWidth: baseW,
      ...SHAPE_PRESETS[key].shape,
      includeCrown: true,
      printable: true,
      splitPart: 'full',
    });
    const nameMap = {
      prism: 'plain_prism_print_215mm.stl',
      twist: 'twist_only_print_215mm.stl',
      taper: 'taper_only_print_215mm.stl',
    };
    verifyPrintableGroup(built.printableGroup, SHAPE_PRESETS[key].label);
    writeSTL(built.printableGroup, nameMap[key]);
  }

  // 4. Printable damper parts
  const damperParts = buildTower(THREE, {
    height: H,
    baseWidth: baseW,
    ...SHAPE_PRESETS.shanghai.shape,
    includeCrown: true,
    printable: true,
    splitPart: 'damper',
  });
  verifyPrintableGroup(damperParts.printableGroup, 'Damper Parts (sphere, frame, bumper)');
  writeSTL(damperParts.printableGroup, 'damper_parts.stl');

  // 5. Full GLB for Blender (rest position)
  const blenderTower = buildTower(THREE, {
    height: H,
    baseWidth: baseW,
    ...SHAPE_PRESETS.shanghai.shape,
    includeCrown: true,
    printable: false,
    splitPart: 'full',
  });
  writeGLB(blenderTower.buildingGroup, 'twist_damper_tower.glb');
}

run();
