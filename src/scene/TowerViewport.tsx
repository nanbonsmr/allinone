import React, { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import {
  AIR_DENSITY,
  BUILDING_ZETA,
  computeEarthquakeAccel,
  computeStaticPhysics,
  computeVortexSideForceN,
  computeVortexSlices,
  CoupledAxisState,
  getActiveBuildingFreqHz,
  getModalParticipationFactor,
  GRAVITY,
  stepCoupledAxis,
} from '../physics/windPhysics';
import { buildTower, TowerBuildResult } from '../tower/buildTower';
import { TOWER_SECTIONS, TowerSectionDef } from '../tower/buildInteriors';
import { buildCityEnvironment, CityHandles } from './cityBuilder';
import {
  createBronzeTexture,
  createContactShadowTexture,
  createFacadeTextures,
  createInnerOfficeTextures,
} from './textures';
import {
  InspectInfo,
  REAL_BUILDING_CONSTANTS,
  SHAPE_PRESETS,
  SimParams,
  SwaySample,
} from '../types/simulator';

export interface LiveTelemetry {
  swayAmpMm: number;
  pendAngleDeg: number;
  coherenceForceN: number;
  sample: SwaySample;
}

export interface TowerViewportHandle {
  focusDamper: () => void;
  focusInside: () => void;
  focusSection: (id: TowerSectionDef['id']) => void;
  resetCamera: () => void;
  pushTop1Cm: () => void;
  triggerShake: () => void;
}

interface TowerViewportProps {
  params: SimParams;
  onInspect: (info: InspectInfo | null) => void;
  onTelemetry: (data: LiveTelemetry) => void;
  onActiveSectionChange?: (section: TowerSectionDef | null) => void;
}

const SCENE_HEIGHT = 21.5; // 1 scene unit = 1 cm at default model scale!

export const TowerViewport = forwardRef<TowerViewportHandle, TowerViewportProps>(
  ({ params, onInspect, onTelemetry, onActiveSectionChange }, ref) => {
    const mountRef = useRef<HTMLDivElement>(null);
    const paramsRef = useRef(params);
    const onInspectRef = useRef(onInspect);
    const onTelemetryRef = useRef(onTelemetry);
    const onActiveSectionRef = useRef(onActiveSectionChange);

    paramsRef.current = params;
    onInspectRef.current = onInspect;
    onTelemetryRef.current = onTelemetry;
    onActiveSectionRef.current = onActiveSectionChange;

    // Mutable physics / animation refs shared with imperative handle
    const camGoalRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
    const rebuildTowerRef = useRef<(() => void) | null>(null);
    const simRef = useRef<{
      t: number;
      ax: CoupledAxisState;
      axOff: CoupledAxisState;
      az: CoupledAxisState;
      quakeStart: number;
      quakeActive: boolean;
      tipAngle: number;
      slideOffset: number;
    }>({
      t: 0,
      ax: { x: 0, vx: 0, y: 0, vy: 0 },
      axOff: { x: 0, vx: 0, y: 0, vy: 0 },
      az: { x: 0, vx: 0, y: 0, vy: 0 },
      quakeStart: -100,
      quakeActive: false,
      tipAngle: 0,
      slideOffset: 0,
    });

    useImperativeHandle(ref, () => ({
      focusDamper: () => {
        const yPivot = SCENE_HEIGHT * 0.832;
        const dist = SCENE_HEIGHT * 0.215;
        camGoalRef.current = {
          pos: new THREE.Vector3(dist * 0.72, yPivot + SCENE_HEIGHT * 0.032, dist * 0.92),
          target: new THREE.Vector3(0, yPivot - SCENE_HEIGHT * 0.012, 0),
        };
      },
      focusInside: () => {
        const yCenter = SCENE_HEIGHT * 0.822;
        const dist = SCENE_HEIGHT * 0.135;
        camGoalRef.current = {
          pos: new THREE.Vector3(dist * 0.55, yCenter + SCENE_HEIGHT * 0.008, dist * 1.02),
          target: new THREE.Vector3(0, yCenter, 0),
        };
      },
      focusSection: (id: TowerSectionDef['id']) => {
        const sec = TOWER_SECTIONS.find((s) => s.id === id);
        if (!sec) return;
        const y = SCENE_HEIGHT * sec.yFrac;
        const d = SCENE_HEIGHT * sec.zoomDistFrac;
        camGoalRef.current = {
          pos: new THREE.Vector3(Math.cos(sec.angleRad) * d, y + SCENE_HEIGHT * 0.018, Math.sin(sec.angleRad) * d),
          target: new THREE.Vector3(0, y, 0),
        };
      },
      resetCamera: () => {
        camGoalRef.current = {
          pos: new THREE.Vector3(SCENE_HEIGHT * 1.28, SCENE_HEIGHT * 0.72, SCENE_HEIGHT * 1.65),
          target: new THREE.Vector3(0, SCENE_HEIGHT * 0.43, 0),
        };
      },
      pushTop1Cm: () => {
        const p = paramsRef.current;
        const phi = getModalParticipationFactor(p.damper.heightPct);
        const pushM = p.damper.mode === 'real' ? 0.5 : 0.01;
        simRef.current.ax = { x: pushM, vx: 0, y: phi * pushM, vy: 0 };
        simRef.current.axOff = { x: pushM, vx: 0, y: phi * pushM, vy: 0 };
      },
      triggerShake: () => {
        simRef.current.quakeStart = simRef.current.t;
        simRef.current.quakeActive = true;
      },
    }));

    // Track shape/crown/cutaway/compare changes to trigger tower rebuild
    const shapeKey = `${params.shape.twistDeg}|${params.shape.taperPct}|${params.shape.rounding}|${params.shape.groove}|${params.shape.includeCrown}|${params.model.baseWidthCm}|${params.model.heightCm}|${params.toggles.compareMode}`;
    const prevShapeKeyRef = useRef(shapeKey);

    useEffect(() => {
      if (prevShapeKeyRef.current !== shapeKey && rebuildTowerRef.current) {
        prevShapeKeyRef.current = shapeKey;
        rebuildTowerRef.current();
      }
    }, [shapeKey]);

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      // Software-WebGL guard (detect from renderer string, never userAgent)
      const isSoftwareGl = (() => {
        try {
          const probe = document.createElement('canvas').getContext('webgl2');
          if (!probe) return true;
          const ext = probe.getExtension('WEBGL_debug_renderer_info');
          const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
          const gpu = String(probe.getParameter(param));
          probe.getExtension('WEBGL_lose_context')?.loseContext();
          return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
        } catch {
          return true;
        }
      })();

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const dayBg = new THREE.Color('#b6d1e8');
      const nightBg = new THREE.Color('#060c18');
      scene.background = dayBg.clone();
      scene.fog = new THREE.Fog(dayBg.clone(), SCENE_HEIGHT * 3.1, SCENE_HEIGHT * 11.0);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      scene.environmentIntensity = 0.92;
      pmrem.dispose();

      const camera = new THREE.PerspectiveCamera(
        38,
        (container.clientWidth || 1280) / (container.clientHeight || 720),
        0.2,
        SCENE_HEIGHT * 24
      );
      camera.position.set(SCENE_HEIGHT * 1.28, SCENE_HEIGHT * 0.72, SCENE_HEIGHT * 1.65);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(0, SCENE_HEIGHT * 0.43, 0);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.06;
      controls.minDistance = SCENE_HEIGHT * 0.04;
      controls.maxDistance = SCENE_HEIGHT * 4.2;
      controls.maxPolarAngle = Math.PI * 0.485;
      controls.update();

      controls.addEventListener('start', () => {
        camGoalRef.current = null;
      });

      // Post-processing bloom (GPU only, enabled cleanly in Night mode)
      let composer: EffectComposer | null = null;
      let bloomPass: UnrealBloomPass | null = null;
      if (!isSoftwareGl) {
        composer = new EffectComposer(renderer);
        composer.addPass(new RenderPass(scene, camera));
        bloomPass = new UnrealBloomPass(
          new THREE.Vector2(container.clientWidth || 1280, container.clientHeight || 720),
          0.16,
          0.4,
          0.94
        );
        bloomPass.enabled = false;
        composer.addPass(bloomPass);
      }

      // === LIGHTING RIG (warm key + cool hemi + rim + damper spotlight) ===
      const hemiLight = new THREE.HemisphereLight(0xdceeff, 0x5c6873, 0.85);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight(0xfff4dc, 2.2);
      keyLight.position.set(SCENE_HEIGHT * 1.4, SCENE_HEIGHT * 2.1, SCENE_HEIGHT * 1.2);
      keyLight.castShadow = !isSoftwareGl;
      if (keyLight.castShadow) {
        keyLight.shadow.mapSize.set(1024, 1024);
        const d = SCENE_HEIGHT * 1.3;
        keyLight.shadow.camera.left = -d;
        keyLight.shadow.camera.right = d;
        keyLight.shadow.camera.top = d * 1.4;
        keyLight.shadow.camera.bottom = -d * 0.5;
        keyLight.shadow.camera.near = 2;
        keyLight.shadow.camera.far = SCENE_HEIGHT * 6;
        keyLight.shadow.bias = -0.0005;
        keyLight.shadow.normalBias = 0.025;
      }
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0x8ec5ff, 0.75);
      rimLight.position.set(-SCENE_HEIGHT * 1.2, SCENE_HEIGHT * 1.0, -SCENE_HEIGHT * 1.4);
      scene.add(rimLight);

      const damperLight = new THREE.PointLight(0xffd27a, 4.5, SCENE_HEIGHT * 0.45, 1.5);
      damperLight.position.set(0, SCENE_HEIGHT * 0.835, 0);
      scene.add(damperLight);

      // === PROCEDURAL TEXTURES & SHARED MATERIALS ===
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const facadeTex = createFacadeTextures(maxAniso);
      const innerTex = createInnerOfficeTextures(maxAniso);
      const bronzeTex = createBronzeTexture(maxAniso);
      const shadowDiscTex = createContactShadowTexture();

      const outerGlassMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: facadeTex.colorTex,
        roughnessMap: facadeTex.roughTex,
        metalness: 0.22,
        roughness: 0.22,
        transparent: true,
        opacity: 0.52,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        depthWrite: false,
      });

      const innerCoreMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: innerTex.dayTex,
        emissive: 0xffffff,
        emissiveMap: innerTex.nightEmissiveTex,
        emissiveIntensity: 0.08,
        metalness: 0.35,
        roughness: 0.48,
        transparent: true,
        opacity: 0.88,
      });

      const podiumMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: bronzeTex,
        metalness: 0.58,
        roughness: 0.36,
      });

      const metalTrimMat = new THREE.MeshStandardMaterial({
        color: 0xe3e9ef,
        metalness: 0.88,
        roughness: 0.2,
        emissive: new THREE.Color(0xf3dcb0),
        emissiveIntensity: 0,
      });

      const goldMat = new THREE.MeshPhysicalMaterial({
        color: 0xe2ad28,
        metalness: 0.92,
        roughness: 0.21,
        clearcoat: 0.35,
        emissive: new THREE.Color(0x8a5f08),
        emissiveIntensity: 0.04,
      });

      const darkSteelMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        metalness: 0.78,
        roughness: 0.32,
      });

      // === CITY ENVIRONMENT ===
      const city: CityHandles = buildCityEnvironment(SCENE_HEIGHT, maxAniso);
      scene.add(city.group);

      // Soft contact shadow directly under main tower podium
      const contactShadow = new THREE.Mesh(
        new THREE.CircleGeometry(SCENE_HEIGHT * 0.46, 36),
        new THREE.MeshBasicMaterial({ map: shadowDiscTex, transparent: true, opacity: 0.55, depthWrite: false })
      );
      contactShadow.rotation.x = -Math.PI / 2;
      contactShadow.position.y = 0.025;
      scene.add(contactShadow);

      // === TOWER ANCHOR (shakes during earthquake, slides/tips during failure) ===
      const shakeGroup = new THREE.Group();
      scene.add(shakeGroup);

      let mainTower: TowerBuildResult | null = null;
      let compareTower: TowerBuildResult | null = null;
      const towerAnchor = new THREE.Group();
      const compareAnchor = new THREE.Group();
      shakeGroup.add(towerAnchor);
      shakeGroup.add(compareAnchor);

      // === FORCE ARROWS & LEVER ARM LINE ===
      const arrowGroup = new THREE.Group();
      const dragArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, SCENE_HEIGHT * 0.45, 0), SCENE_HEIGHT * 0.35, 0xef4444, SCENE_HEIGHT * 0.06, SCENE_HEIGHT * 0.035);
      const weightArrow = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, SCENE_HEIGHT * 0.35, 0), SCENE_HEIGHT * 0.25, 0x22c55e, SCENE_HEIGHT * 0.05, SCENE_HEIGHT * 0.03);
      const leverGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.08, 0), new THREE.Vector3(SCENE_HEIGHT * 0.22, 0.08, 0)]);
      const leverLine = new THREE.Line(leverGeo, new THREE.LineBasicMaterial({ color: 0xf59e0b }));
      arrowGroup.add(dragArrow, weightArrow, leverLine);
      scene.add(arrowGroup);

      const cmpArrowGroup = new THREE.Group();
      const cmpDragArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, SCENE_HEIGHT * 0.45, 0), SCENE_HEIGHT * 0.42, 0xef4444, SCENE_HEIGHT * 0.06, SCENE_HEIGHT * 0.035);
      const cmpWeightArrow = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, SCENE_HEIGHT * 0.35, 0), SCENE_HEIGHT * 0.25, 0x22c55e, SCENE_HEIGHT * 0.05, SCENE_HEIGHT * 0.03);
      cmpArrowGroup.add(cmpDragArrow, cmpWeightArrow);
      scene.add(cmpArrowGroup);

      // === WIND STREAM PARTICLES ===
      const windCount = 220;
      const windPos = new Float32Array(windCount * 3);
      const windSeed = new Float32Array(windCount * 3);
      for (let i = 0; i < windCount; i++) {
        windSeed[i * 3] = Math.random(); // x progress 0..1
        windSeed[i * 3 + 1] = 0.05 + Math.random() * 0.92; // y frac
        windSeed[i * 3 + 2] = (Math.random() - 0.5) * 2.0; // z lateral offset
      }
      const windGeo = new THREE.BufferGeometry();
      windGeo.setAttribute('position', new THREE.BufferAttribute(windPos, 3));
      const windMat = new THREE.PointsMaterial({
        color: 0xe0f2fe,
        size: SCENE_HEIGHT * 0.022,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      });
      const windPoints = new THREE.Points(windGeo, windMat);
      scene.add(windPoints);

      // === VORTEX SHEDDING SPHERES (colored by 20 slices) ===
      const vortexGroup = new THREE.Group();
      const vortexSpheres: { mesh: THREE.Mesh; sliceIdx: number; side: number; age: number }[] = [];
      const vortexGeo = new THREE.SphereGeometry(SCENE_HEIGHT * 0.0095, 8, 8);
      for (let s = 0; s < 20; s++) {
        for (const side of [-1, 1]) {
          const vm = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.55,
          });
          const mesh = new THREE.Mesh(vortexGeo, vm);
          vortexGroup.add(mesh);
          vortexSpheres.push({ mesh, sliceIdx: s, side, age: Math.random() });
        }
      }
      scene.add(vortexGroup);

      // Tower builder function
      const inspectablesTower: THREE.Object3D[] = [];
      const rebuildTowers = () => {
        const p = paramsRef.current;
        towerAnchor.clear();
        compareAnchor.clear();
        inspectablesTower.length = 0;

        mainTower = buildTower(THREE, {
          height: SCENE_HEIGHT,
          baseWidth: p.model.baseWidthCm,
          twistDeg: p.shape.twistDeg,
          taperPct: p.shape.taperPct,
          rounding: p.shape.rounding,
          groove: p.shape.groove,
          includeCrown: p.shape.includeCrown,
          preserveVolume: true,
          cutaway: p.toggles.cutaway,
          night: p.toggles.night,
          outerGlassMat,
          innerCoreMat,
          podiumMat,
          metalTrimMat,
          goldMat,
          darkSteelMat,
        });
        towerAnchor.add(mainTower.root);
        mainTower.root.traverse((obj) => {
          if (obj.userData?.inspect) inspectablesTower.push(obj);
        });
        if (mainTower.interiors) {
          for (let i = 0; i < mainTower.interiors.inspectables.length; i++) {
            const obj = mainTower.interiors.inspectables[i];
            if (!inspectablesTower.includes(obj)) inspectablesTower.push(obj);
          }
        }

        // Side-by-side Compare Mode (Plain prism next to active shape)
        if (p.toggles.compareMode) {
          const sep = p.model.baseWidthCm * 2.8;
          towerAnchor.position.set(-sep * 0.5, 0, 0);
          compareAnchor.position.set(sep * 0.5, 0, 0);
          const pr = SHAPE_PRESETS.prism.shape;
          compareTower = buildTower(THREE, {
            height: SCENE_HEIGHT,
            baseWidth: p.model.baseWidthCm,
            twistDeg: pr.twistDeg,
            taperPct: pr.taperPct,
            rounding: pr.rounding,
            groove: pr.groove,
            includeCrown: p.shape.includeCrown,
            preserveVolume: true,
            cutaway: p.toggles.cutaway,
            night: p.toggles.night,
            outerGlassMat,
            innerCoreMat,
            podiumMat,
            metalTrimMat,
            goldMat,
            darkSteelMat,
          });
          compareAnchor.add(compareTower.root);
          compareAnchor.visible = true;
          cmpArrowGroup.visible = p.toggles.showArrows;
        } else {
          towerAnchor.position.set(0, 0, 0);
          compareTower = null;
          compareAnchor.visible = false;
          cmpArrowGroup.visible = false;
        }
      };

      rebuildTowerRef.current = rebuildTowers;
      rebuildTowers();

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // === RAYCASTING FOR CLICK-TO-INSPECT ===
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      let downPos = { x: 0, y: 0 };

      const onPointerDown = (e: PointerEvent) => {
        downPos = { x: e.clientX, y: e.clientY };
      };
      const onPointerUp = (e: PointerEvent) => {
        const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
        if (dist > 6) return; // drag orbit, not click
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const targets = [...inspectablesTower, ...city.inspectables];
        const hits = raycaster.intersectObjects(targets, false);
        if (hits.length > 0 && hits[0].object.userData?.inspect) {
          onInspectRef.current(hits[0].object.userData.inspect as InspectInfo);
        } else {
          onInspectRef.current(null);
        }
      };
      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointerup', onPointerUp);

      // === RESIZE HANDLER ===
      const onResize = () => {
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        if (composer) composer.setSize(w, h);
        if (bloomPass) bloomPass.resolution.set(w, h);
      };
      window.addEventListener('resize', onResize);

      // Pre-allocated scratch helpers (zero GC inside render loop)
      const _vA = new THREE.Vector3();
      const _vB = new THREE.Vector3();
      const _vDir = new THREE.Vector3();
      const _up = new THREE.Vector3(0, 1, 0);
      const _targetColor = new THREE.Color();

      let frameId = 0;
      let lastTime = performance.now();
      let lastTelemetryAt = 0;
      let lastSectionId: string | null = null;
      let disposed = false;

      const applyTowerBend = (
        tower: TowerBuildResult | null,
        bendXUnits: number,
        bendZUnits: number
      ) => {
        if (!tower) return;
        for (let i = 0; i < tower.bendableMeshes.length; i++) {
          const item = tower.bendableMeshes[i];
          const posAttr = item.mesh.geometry.attributes.position as THREE.BufferAttribute;
          const arr = posAttr.array as Float32Array;
          const base = item.basePositions;
          for (let j = 0; j < arr.length; j += 3) {
            const by = base[j + 1];
            const frac = Math.max(0, by / SCENE_HEIGHT);
            const curve = Math.pow(frac, 1.65);
            arr[j] = base[j] + bendXUnits * curve;
            arr[j + 2] = base[j + 2] + bendZUnits * curve;
          }
          posAttr.needsUpdate = true;
        }
      };

      const renderScene = () => {
        if (composer && bloomPass && bloomPass.enabled && !isSoftwareGl) {
          composer.render();
        } else {
          renderer.render(scene, camera);
        }
      };

      const tick = () => {
        if (disposed) return;
        const now = performance.now();
        const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
        lastTime = now;

        const p = paramsRef.current;
        const sim = simRef.current;
        sim.t += rawDt;

        // Smooth camera transitions
        if (camGoalRef.current) {
          const g = camGoalRef.current;
          const k = 5.5;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, g.pos.x, k, rawDt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, g.pos.y, k, rawDt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, g.pos.z, k, rawDt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, g.target.x, k, rawDt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, g.target.y, k, rawDt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, g.target.z, k, rawDt);
          if (camera.position.distanceTo(g.pos) < 0.15) {
            camGoalRef.current = null;
          }
        }
        controls.update();

        // Day / Night atmosphere
        const isNight = p.toggles.night;
        const envLerp = isSoftwareGl ? 0.65 : 0.16;
        const dampRate = isSoftwareGl ? 14 : 6;
        _targetColor.copy(isNight ? nightBg : dayBg);
        (scene.background as THREE.Color).lerp(_targetColor, envLerp);
        if (scene.fog) scene.fog.color.copy(scene.background as THREE.Color);

        // Auto-fade outer glass, inner shell & core smoothly when zooming close so ALL interior sections display in crisp detail
        const camDist = camera.position.distanceTo(controls.target);
        const closeFactor = THREE.MathUtils.clamp((camDist - SCENE_HEIGHT * 0.22) / (SCENE_HEIGHT * 0.50), 0, 1);
        const baseGlassOpacity = isNight ? 0.50 : 0.68;
        const targetGlassOpacity = p.toggles.cutaway
          ? Math.min(0.18, THREE.MathUtils.lerp(0.08, 0.24, closeFactor))
          : THREE.MathUtils.lerp(0.09, baseGlassOpacity, closeFactor);
        const targetInnerOpacity = p.toggles.cutaway
          ? Math.min(0.18, THREE.MathUtils.lerp(0.06, 0.24, closeFactor))
          : THREE.MathUtils.lerp(0.08, 0.88, closeFactor);
        const targetCoreOpacity = p.toggles.cutaway
          ? 0.16
          : THREE.MathUtils.lerp(0.16, 0.85, closeFactor);
        const detailReveal = p.toggles.cutaway ? 1.0 : THREE.MathUtils.lerp(1.0, 0.25, closeFactor);

        scene.environmentIntensity = THREE.MathUtils.damp(scene.environmentIntensity, isNight ? 0.14 : 0.92, dampRate, rawDt);
        outerGlassMat.opacity = THREE.MathUtils.damp(outerGlassMat.opacity, targetGlassOpacity, dampRate, rawDt);
        innerCoreMat.opacity = THREE.MathUtils.damp(innerCoreMat.opacity, targetInnerOpacity, dampRate, rawDt);
        if (mainTower?.root.userData?.towerGlassMat) {
          (mainTower.root.userData.towerGlassMat as THREE.MeshPhysicalMaterial).opacity = outerGlassMat.opacity;
        }
        if (mainTower?.root.userData?.coreTubeMat) {
          const ctm = mainTower.root.userData.coreTubeMat as THREE.MeshStandardMaterial;
          ctm.opacity = THREE.MathUtils.damp(ctm.opacity, targetCoreOpacity, dampRate, rawDt);
        }
        if (mainTower?.interiors) {
          const fms = mainTower.interiors.fadeMaterials;
          for (let i = 0; i < fms.length; i++) {
            const targetOp = fms[i].maxOpacity * detailReveal;
            fms[i].mat.opacity = THREE.MathUtils.damp(fms[i].mat.opacity, targetOp, dampRate, rawDt);
          }
          mainTower.interiors.detailGroup.visible = detailReveal > 0.28 || p.toggles.cutaway;
        }
        if (compareTower?.root.userData?.towerGlassMat) {
          (compareTower.root.userData.towerGlassMat as THREE.MeshPhysicalMaterial).opacity = outerGlassMat.opacity;
        }

        // Emit active zoomed-in section for clean Section Inspector card
        if (onActiveSectionRef.current) {
          let nextSec: TowerSectionDef | null = null;
          if (camDist < SCENE_HEIGHT * 0.62) {
            const yFrac = controls.target.y / SCENE_HEIGHT;
            let bestDist = Infinity;
            for (let i = 0; i < TOWER_SECTIONS.length; i++) {
              const s = TOWER_SECTIONS[i];
              const d = Math.abs(yFrac - s.yFrac);
              if (d < bestDist) {
                bestDist = d;
                nextSec = s;
              }
            }
          }
          const nextId = nextSec ? nextSec.id : null;
          if (nextId !== lastSectionId) {
            lastSectionId = nextId;
            onActiveSectionRef.current(nextSec);
          }
        }
        renderer.toneMappingExposure = THREE.MathUtils.damp(renderer.toneMappingExposure, isNight ? 0.62 : 1.08, dampRate, rawDt);
        hemiLight.intensity = THREE.MathUtils.damp(hemiLight.intensity, isNight ? 0.12 : 0.85, dampRate, rawDt);
        keyLight.intensity = THREE.MathUtils.damp(keyLight.intensity, isNight ? 0.16 : 2.2, dampRate, rawDt);
        rimLight.intensity = THREE.MathUtils.damp(rimLight.intensity, isNight ? 0.12 : 0.75, dampRate, rawDt);
        innerCoreMat.emissiveIntensity = THREE.MathUtils.damp(innerCoreMat.emissiveIntensity, isNight ? 0.28 : 0.06, dampRate, rawDt);
        metalTrimMat.emissiveIntensity = THREE.MathUtils.damp(metalTrimMat.emissiveIntensity, isNight ? 0.12 : 0.0, dampRate, rawDt);
        goldMat.emissiveIntensity = THREE.MathUtils.damp(goldMat.emissiveIntensity, isNight ? 0.16 : 0.04, dampRate, rawDt);
        damperLight.intensity = THREE.MathUtils.damp(damperLight.intensity, isNight ? 2.4 : 4.2, dampRate, rawDt);
        (city.stars.material as THREE.PointsMaterial).opacity = THREE.MathUtils.damp(
          (city.stars.material as THREE.PointsMaterial).opacity,
          isNight ? 0.85 : 0.0,
          dampRate,
          rawDt
        );
        if (bloomPass) {
          bloomPass.enabled = isNight;
        }
        city.neighborWindowMats.forEach((m) => {
          m.emissiveIntensity = isNight ? 0.22 : 0.05;
        });

        // Lamps & headlight cones
        const lampFactor = p.toggles.lampsBright ? (isNight ? 1.0 : 0.25) : 0.08;
        city.lamps.forEach((l) => {
          l.bulbMat.emissiveIntensity = isNight ? 1.8 * lampFactor : 0.25 * lampFactor;
          l.poolMat.opacity = isNight ? 0.32 * lampFactor : 0.0;
        });

        // Animate traffic signals cycling red -> green -> yellow
        city.signals.forEach((sig) => {
          const cycle = (sim.t + sig.phaseOffset) % 9;
          sig.redMat.emissiveIntensity = cycle < 4 ? 1.8 : 0.05;
          sig.greenMat.emissiveIntensity = cycle >= 4 && cycle < 7.5 ? 1.8 : 0.05;
          sig.yellowMat.emissiveIntensity = cycle >= 7.5 ? 1.8 : 0.05;
        });

        // Animate cars
        city.cars.forEach((car) => {
          if (car.type === 'loop') {
            car.angle += car.speed * rawDt;
            const cx = Math.cos(car.angle) * car.laneRadius;
            const cz = Math.sin(car.angle) * car.laneRadius;
            car.group.position.set(cx, 0.02, cz);
            car.group.rotation.y = -car.angle;
          } else {
            car.angle += car.speed * rawDt * car.dir;
            if (car.angle > 3.2) car.angle = -3.2;
            if (car.angle < -3.2) car.angle = 3.2;
            car.group.position.set(car.angle * SCENE_HEIGHT * 0.9, 0.02, car.zOffset);
            car.group.rotation.y = car.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
          }
          car.headlightCones.forEach((cone) => {
            (cone.material as THREE.MeshBasicMaterial).opacity = isNight ? 0.16 * lampFactor : 0.0;
          });
        });

        // Animate pedestrians
        city.pedestrians.forEach((ped) => {
          if (ped.pathType === 'promenade') {
            const px = Math.sin(sim.t * ped.speed + ped.phase) * SCENE_HEIGHT * 1.4;
            ped.group.position.set(px, 0.03, ped.baseZ);
          } else {
            const ang = sim.t * ped.speed + ped.phase;
            ped.group.position.set(Math.cos(ang) * ped.radius, 0.02, Math.sin(ang) * ped.radius);
          }
        });

        // Animate river ferry
        const ferryX = ((sim.t * 0.45) % (SCENE_HEIGHT * 6)) - SCENE_HEIGHT * 3;
        city.ferryGroup.position.set(ferryX, 0.02 + Math.sin(sim.t * 1.4) * 0.02, -SCENE_HEIGHT * 2.45);
        city.ferryGroup.rotation.y = 0;

        // Blinking beacons (main + corner crown beacons + neighbors)
        const beaconOn = Math.sin(sim.t * 3.8) > 0.2;
        city.neighborBeacons.forEach((bm) => {
          bm.emissiveIntensity = beaconOn ? 1.8 : 0.1;
        });
        if (mainTower?.beaconMesh) {
          (mainTower.beaconMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = beaconOn ? 2.4 : 0.15;
        }
        if (mainTower?.root.userData?.cornerBeacons) {
          const cbs = mainTower.root.userData.cornerBeacons as THREE.Mesh[];
          cbs.forEach((cb) => {
            (cb.material as THREE.MeshStandardMaterial).emissiveIntensity = beaconOn ? 1.8 : 0.12;
          });
        }
        if (mainTower?.root.userData?.crownGlowMat) {
          (mainTower.root.userData.crownGlowMat as THREE.LineBasicMaterial).opacity = isNight ? 0.55 : 0.16;
        }
        if (mainTower?.root.userData?.damperHaloMat) {
          (mainTower.root.userData.damperHaloMat as THREE.MeshStandardMaterial).emissiveIntensity = isNight ? 0.65 : 0.3;
        }

        // Panoramic & express lift cars gliding smoothly across their floor ranges
        if (mainTower?.interiors && mainTower.interiors.elevatorCars.length > 0) {
          const cars = mainTower.interiors.elevatorCars;
          for (let ci = 0; ci < cars.length; ci++) {
            const c = cars[ci];
            const yMin = SCENE_HEIGHT * c.minFrac;
            const yMax = SCENE_HEIGHT * c.maxFrac;
            c.mesh.position.y = yMin + (yMax - yMin) * (0.5 + 0.5 * Math.sin(sim.t * c.speed + c.phase));
          }
        }

        // Cutaway visibility sync
        if (mainTower) {
          mainTower.cutawayPanels.forEach((panel) => {
            panel.visible = !p.toggles.cutaway;
          });
          if (mainTower.grooveLedLine) {
            (mainTower.grooveLedLine.material as THREE.LineBasicMaterial).opacity = isNight ? 0.42 : 0.16;
          }
        }
        if (compareTower) {
          compareTower.cutawayPanels.forEach((panel) => {
            panel.visible = !p.toggles.cutaway;
          });
        }

        // === PHYSICS STEP ===
        const windRad = (p.wind.directionDeg * Math.PI) / 180;
        const windDirX = Math.cos(windRad);
        const windDirZ = Math.sin(windRad);
        const crossX = -windDirZ;
        const crossZ = windDirX;

        const statics = computeStaticPhysics(p.wind.speedMs, p.wind.directionDeg, p.model, p.shape);
        const slices = computeVortexSlices(p.shape, p.model.heightCm, p.model.baseWidthCm, p.wind.speedMs, p.wind.directionDeg);
        const prismSlices = computeVortexSlices(
          { ...SHAPE_PRESETS.prism.shape, includeCrown: true },
          p.model.heightCm,
          p.model.baseWidthCm,
          p.wind.speedMs,
          p.wind.directionDeg
        );

        const fSide = computeVortexSideForceN(slices, p.model.heightCm, p.wind.speedMs, sim.t);
        const fSidePrism = computeVortexSideForceN(prismSlices, p.model.heightCm, p.wind.speedMs, sim.t);

        // Earthquake acceleration
        const quakeDur = p.damper.mode === 'real' ? 12.0 : 3.2;
        const qElapsed = sim.t - sim.quakeStart;
        const aGround =
          sim.quakeActive && qElapsed <= quakeDur
            ? computeEarthquakeAccel(qElapsed, quakeDur, p.quakeFreqHz, p.quakeType, p.damper.mode)
            : 0;
        if (sim.quakeActive && qElapsed > quakeDur) sim.quakeActive = false;

        // Coupled 2-DOF pendulum dynamics
        const fB = getActiveBuildingFreqHz(p.damper);
        const omegaB = 2 * Math.PI * fB;
        const lenM = Math.max(0.002, p.damper.lengthCm * 1e-2);
        const omegaP = Math.sqrt(GRAVITY / lenM);
        const mu = p.damper.massRatioPct / 100;
        const phi = getModalParticipationFactor(p.damper.heightPct);
        const effMassKg = p.damper.mode === 'real' ? REAL_BUILDING_CONSTANTS.massKg : Math.max(0.05, p.model.massG * 1e-3);

        // Gusting along-wind forcing
        const gust = 1 + 0.16 * Math.sin(sim.t * 1.9) + 0.08 * Math.sin(sim.t * 4.3);
        const forceScale = p.damper.mode === 'real' ? 8e4 : 1.0;
        const fxPerMass = ((statics.dragForceN * gust) / effMassKg) * forceScale * 0.12;
        const fzPerMass = (fSide / effMassKg) * forceScale * 0.85;

        const dtPhys = p.damper.mode === 'real' ? Math.min(0.08, rawDt * 2.5) : rawDt * 0.35; // slight slow-mo in model mode so 5 Hz sway is gorgeous to watch!

        sim.ax = stepCoupledAxis(sim.ax, dtPhys, omegaB, BUILDING_ZETA, omegaP, p.damper.dampingZeta, mu, phi, p.damper.enabled, fxPerMass, aGround);
        sim.axOff = stepCoupledAxis(sim.axOff, dtPhys, omegaB, BUILDING_ZETA, omegaP, p.damper.dampingZeta, mu, phi, false, fxPerMass, aGround);
        sim.az = stepCoupledAxis(sim.az, dtPhys, omegaB, BUILDING_ZETA, omegaP, p.damper.dampingZeta, mu, phi, p.damper.enabled, fzPerMass, 0);

        // Earthquake ground shake visual
        const shakeUnits = (aGround * 0.16) * (p.damper.mode === 'real' ? 0.8 : 0.45);
        shakeGroup.position.x = shakeUnits * windDirX;
        shakeGroup.position.z = shakeUnits * windDirZ;

        // Animate tipping / sliding failure
        const targetTip = statics.status === 'TIPPING' ? 0.38 : 0;
        const targetSlide = statics.status === 'SLIDING' ? SCENE_HEIGHT * 0.14 : 0;
        sim.tipAngle = THREE.MathUtils.damp(sim.tipAngle, targetTip, 2.5, rawDt);
        sim.slideOffset = THREE.MathUtils.damp(sim.slideOffset, targetSlide, 2.5, rawDt);
        towerAnchor.rotation.set(0, 0, 0);
        if (sim.tipAngle > 0.001) {
          // Rotate leeward perpendicular to wind
          towerAnchor.rotateOnAxis(_vDir.set(-windDirZ, 0, windDirX), sim.tipAngle);
        }
        const baseShiftX = p.toggles.compareMode ? -p.model.baseWidthCm * 1.4 : 0;
        towerAnchor.position.set(baseShiftX + sim.slideOffset * windDirX, 0, sim.slideOffset * windDirZ);

        // Apply smooth bending deformation + pendulum swing + pistons
        const exag = p.damper.exaggeration;
        const scaleMtoScene = p.damper.mode === 'real' ? 0.8 : 100; // 1 cm = 1 scene unit
        const bx = (sim.ax.x * windDirX + sim.az.x * crossX) * scaleMtoScene * exag;
        const bz = (sim.ax.x * windDirZ + sim.az.x * crossZ) * scaleMtoScene * exag;
        const clampedBx = Math.max(-SCENE_HEIGHT * 0.18, Math.min(SCENE_HEIGHT * 0.18, bx));
        const clampedBz = Math.max(-SCENE_HEIGHT * 0.18, Math.min(SCENE_HEIGHT * 0.18, bz));

        applyTowerBend(mainTower, clampedBx, clampedBz);

        // Pendulum swings relative to building floor at 0.86 H
        if (mainTower) {
          const relX = ((sim.ax.y - phi * sim.ax.x) * windDirX + (sim.az.y - phi * sim.az.x) * crossX) * scaleMtoScene * exag;
          const relZ = ((sim.ax.y - phi * sim.ax.x) * windDirZ + (sim.az.y - phi * sim.az.x) * crossZ) * scaleMtoScene * exag;
          const maxAng = 0.42;
          const angZ = Math.max(-maxAng, Math.min(maxAng, Math.atan2(relX, SCENE_HEIGHT * 0.08)));
          const angX = Math.max(-maxAng, Math.min(maxAng, -Math.atan2(relZ, SCENE_HEIGHT * 0.08)));

          const floorFrac = Math.pow(0.86, 1.65);
          mainTower.damperPivot.position.set(clampedBx * floorFrac, mainTower.damperPivotY, clampedBz * floorFrac);
          mainTower.damperPivot.rotation.set(angX, 0, angZ);
          mainTower.damperPivot.updateMatrixWorld(true);

          // Update 8 diagonal hydraulic pistons connecting sphere equator to hall floor
          const hallShiftX = clampedBx * Math.pow(0.80, 1.65);
          const hallShiftZ = clampedBz * Math.pow(0.80, 1.65);
          for (let i = 0; i < mainTower.damperPistons.length; i++) {
            const pst = mainTower.damperPistons[i];
            _vA.copy(pst.anchorHall);
            _vA.x += hallShiftX;
            _vA.z += hallShiftZ;
            _vB.copy(pst.anchorSphereLocal).applyMatrix4(mainTower.damperPivot.matrixWorld);
            // Transform back into buildingGroup local coords
            mainTower.buildingGroup.worldToLocal(_vB);
            _vDir.subVectors(_vB, _vA);
            const dist = Math.max(0.05, _vDir.length());
            const norm = _vDir.clone().normalize();
            pst.group.position.copy(_vA).addScaledVector(_vDir, 0.5);
            pst.group.quaternion.setFromUnitVectors(_up, norm);
            pst.cylinder.scale.set(1, dist * 0.55, 1);
            pst.cylinder.position.y = -dist * 0.22;
            pst.rod.scale.set(1, dist * 0.85, 1);
            pst.rod.position.y = dist * 0.08;
          }
        }

        // === FORCE ARROWS & LEVER ARM ===
        arrowGroup.visible = p.toggles.showArrows;
        if (p.toggles.showArrows) {
          const arrowOriginY = statics.hCpCm;
          const dragLen = Math.max(1.2, Math.min(SCENE_HEIGHT * 0.55, statics.dragForceN * 28));
          arrowGroup.position.set(towerAnchor.position.x, 0, towerAnchor.position.z);
          dragArrow.position.set(0, arrowOriginY, 0);
          dragArrow.setDirection(_vDir.set(windDirX, 0, windDirZ));
          dragArrow.setLength(dragLen, Math.min(1.4, dragLen * 0.28), Math.min(0.85, dragLen * 0.16));

          const weightLen = Math.max(1.5, Math.min(SCENE_HEIGHT * 0.42, statics.totalMassKg * 16));
          weightArrow.position.set(0, SCENE_HEIGHT * 0.36, 0);
          weightArrow.setLength(weightLen, 1.0, 0.6);

          const lp = leverLine.geometry.attributes.position as THREE.BufferAttribute;
          lp.setXYZ(0, 0, 0.09, 0);
          lp.setXYZ(1, windDirX * statics.leverArmCm, 0.09, windDirZ * statics.leverArmCm);
          lp.needsUpdate = true;
        }

        if (p.toggles.compareMode && p.toggles.showArrows) {
          const prismStatics = computeStaticPhysics(
            p.wind.speedMs,
            p.wind.directionDeg,
            { ...p.model, cdOverride: null },
            { ...SHAPE_PRESETS.prism.shape, includeCrown: p.shape.includeCrown }
          );
          cmpArrowGroup.visible = true;
          cmpArrowGroup.position.set(compareAnchor.position.x, 0, compareAnchor.position.z);
          const pLen = Math.max(1.2, Math.min(SCENE_HEIGHT * 0.6, prismStatics.dragForceN * 28));
          cmpDragArrow.position.set(0, prismStatics.hCpCm, 0);
          cmpDragArrow.setDirection(_vDir.set(windDirX, 0, windDirZ));
          cmpDragArrow.setLength(pLen, Math.min(1.4, pLen * 0.28), Math.min(0.85, pLen * 0.16));
        } else {
          cmpArrowGroup.visible = false;
        }

        // === WIND PARTICLES ===
        const wArr = (windPoints.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
        const speedMult = 0.08 + p.wind.speedMs * 0.075;
        for (let i = 0; i < windCount; i++) {
          let prog = windSeed[i * 3] + speedMult * rawDt;
          if (prog > 1) prog -= 1;
          windSeed[i * 3] = prog;
          const along = (prog - 0.5) * SCENE_HEIGHT * 1.9;
          const yFrac = windSeed[i * 3 + 1];
          let lat = windSeed[i * 3 + 2] * SCENE_HEIGHT * 0.34;
          // Deflect streamlines smoothly around the tower cylinder
          if (Math.abs(along) < SCENE_HEIGHT * 0.24 && Math.abs(lat) < SCENE_HEIGHT * 0.16) {
            const push = Math.sign(lat || 1) * (1 - Math.abs(along) / (SCENE_HEIGHT * 0.24)) * SCENE_HEIGHT * 0.12;
            lat += push;
          }
          wArr[i * 3] = along * windDirX + lat * crossX;
          wArr[i * 3 + 1] = yFrac * SCENE_HEIGHT * 0.96;
          wArr[i * 3 + 2] = along * windDirZ + lat * crossZ;
        }
        (windPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        windMat.opacity = Math.min(0.85, 0.18 + p.wind.speedMs * 0.045);

        // === VORTEX SHEDDING SPHERES ===
        vortexGroup.visible = p.toggles.showVortices && p.wind.speedMs > 0.3;
        if (vortexGroup.visible) {
          for (let i = 0; i < vortexSpheres.length; i++) {
            const v = vortexSpheres[i];
            const sl = slices[v.sliceIdx];
            v.age = (v.age + rawDt * (0.28 + p.wind.speedMs * 0.045)) % 1;
            const wakeAlong = SCENE_HEIGHT * 0.1 + v.age * SCENE_HEIGHT * 0.42;
            const waveOffset = Math.sin(sim.t * 4.5 + sl.phaseRad + v.age * 5.0 + (v.side > 0 ? 0 : Math.PI)) * SCENE_HEIGHT * 0.04;
            const lat = v.side * (sl.widthCm * 0.48 + 0.35) + waveOffset;
            v.mesh.position.set(
              towerAnchor.position.x + wakeAlong * windDirX + lat * crossX,
              sl.heightCm,
              towerAnchor.position.z + wakeAlong * windDirZ + lat * crossZ
            );
            const sc = 0.65 + v.age * 1.15;
            v.mesh.scale.setScalar(sc);
            const mat = v.mesh.material as THREE.MeshBasicMaterial;
            mat.color.set(sl.color);
            mat.opacity = (1 - v.age) * 0.62;
          }
        }

        // Throttled React telemetry callback (~8 Hz)
        if (now - lastTelemetryAt > 125) {
          lastTelemetryAt = now;
          const swayAmpMm = Math.hypot(sim.ax.x, sim.az.x) * 1000;
          const relY = Math.hypot(sim.ax.y - phi * sim.ax.x, sim.az.y - phi * sim.az.x);
          const pendAngleDeg = (Math.atan2(relY, Math.max(0.01, p.damper.lengthCm * 1e-2)) * 180) / Math.PI;
          onTelemetryRef.current({
            swayAmpMm,
            pendAngleDeg,
            coherenceForceN: fSide,
            sample: {
              t: sim.t,
              xOn: sim.ax.x,
              xOff: sim.axOff.x,
              zCross: sim.az.x,
              pendAngleDeg,
              coherenceForceN: fSide,
              prismCoherenceForceN: fSidePrism,
            },
          });
        }

        renderScene();
        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || !gl.fenceSync) {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      };

      tick();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        window.removeEventListener('resize', onResize);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        controls.dispose();
        envTex.dispose();
        renderer.dispose();
      };
    }, []);

    return (
      <div
        ref={mountRef}
        data-testid="tower-webgl-canvas"
        className="w-full h-full relative cursor-grab active:cursor-grabbing"
        aria-label="Interactive 3D wind and earthquake simulator canvas showing the twisting tower, tuned mass damper, and waterfront skyline"
      />
    );
  }
);

TowerViewport.displayName = 'TowerViewport';
