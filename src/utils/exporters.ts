import * as THREE from 'three';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { buildTower } from '../tower/buildTower';
import { ModelParams, ShapeParams } from '../types/simulator';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Exports the current tower design as a 3D-printable binary STL (millimetres, Z-up).
 * When fitPrinter is true, scales total height to exactly 215 mm.
 */
export function exportTowerSTL(
  shape: ShapeParams,
  model: ModelParams,
  options: { fitPrinter: boolean; splitPart?: 'full' | 'bottom' | 'top' | 'damper' }
) {
  const heightMm = options.fitPrinter ? 215 : model.heightCm * 10;
  const scaleFactor = heightMm / (model.heightCm * 10);
  const baseWidthMm = model.baseWidthCm * 10 * scaleFactor;

  const built = buildTower(THREE, {
    height: heightMm,
    baseWidth: baseWidthMm,
    twistDeg: shape.twistDeg,
    taperPct: shape.taperPct,
    rounding: shape.rounding,
    groove: shape.groove,
    includeCrown: shape.includeCrown,
    preserveVolume: true,
    printable: true,
    splitPart: options.splitPart || 'full',
  });

  // Rotate from Three.js Y-up to 3D printer Z-up
  const exportGroup = built.printableGroup.clone();
  exportGroup.rotation.x = Math.PI / 2;
  exportGroup.updateMatrixWorld(true);

  const exporter = new STLExporter();
  const dataView = exporter.parse(exportGroup, { binary: true });
  const blob = new Blob([dataView.buffer as ArrayBuffer], { type: 'application/octet-stream' });

  const suffix =
    options.splitPart === 'bottom'
      ? 'split_bottom_172mm'
      : options.splitPart === 'top'
        ? 'split_top_43mm'
        : options.splitPart === 'damper'
          ? 'damper_parts'
          : `print_${Math.round(heightMm)}mm`;

  triggerDownload(blob, `twist_damper_tower_${suffix}.stl`);
}

/**
 * Exports the full tower + damper assembly as a GLB file for Blender.
 */
export function exportTowerGLB(shape: ShapeParams, model: ModelParams): Promise<void> {
  return new Promise((resolve, reject) => {
    const heightMm = model.heightCm * 10;
    const baseWidthMm = model.baseWidthCm * 10;

    const built = buildTower(THREE, {
      height: heightMm,
      baseWidth: baseWidthMm,
      twistDeg: shape.twistDeg,
      taperPct: shape.taperPct,
      rounding: shape.rounding,
      groove: shape.groove,
      includeCrown: shape.includeCrown,
      preserveVolume: true,
      printable: false,
      splitPart: 'full',
    });

    const exporter = new GLTFExporter();
    exporter.parse(
      built.buildingGroup,
      (result) => {
        if (result instanceof ArrayBuffer) {
          const blob = new Blob([result], { type: 'model/gltf-binary' });
          triggerDownload(blob, 'twist_damper_tower.glb');
          resolve();
        } else {
          const json = JSON.stringify(result);
          const blob = new Blob([json], { type: 'application/json' });
          triggerDownload(blob, 'twist_damper_tower.gltf');
          resolve();
        }
      },
      (err) => reject(err),
      { binary: true }
    );
  });
}
