import * as THREE from 'three';
import { createPlazaTexture } from './textures';

export interface AnimatedCar {
  group: THREE.Group;
  type: 'loop' | 'avenue';
  angle: number;
  speed: number;
  laneRadius: number;
  zOffset: number;
  dir: number;
  headlightCones: THREE.Mesh[];
  headlights: THREE.Mesh[];
}

export interface AnimatedPedestrian {
  group: THREE.Group;
  pathType: 'promenade' | 'plaza';
  phase: number;
  speed: number;
  baseX: number;
  baseZ: number;
  radius: number;
}

export interface StreetLamp {
  bulbMat: THREE.MeshStandardMaterial;
  poolMat: THREE.MeshBasicMaterial;
}

export interface TrafficSignal {
  redMat: THREE.MeshStandardMaterial;
  yellowMat: THREE.MeshStandardMaterial;
  greenMat: THREE.MeshStandardMaterial;
  phaseOffset: number;
}

export interface CityHandles {
  group: THREE.Group;
  waterMesh: THREE.Mesh;
  cars: AnimatedCar[];
  pedestrians: AnimatedPedestrian[];
  lamps: StreetLamp[];
  signals: TrafficSignal[];
  neighborBeacons: THREE.MeshStandardMaterial[];
  ferryGroup: THREE.Group;
  ferryNavLights: THREE.Mesh[];
  neighborWindowMats: THREE.MeshStandardMaterial[];
  stars: THREE.Points;
  inspectables: THREE.Object3D[];
}

export function buildCityEnvironment(sceneScale: number, maxAnisotropy: number): CityHandles {
  const S = sceneScale; // tower height H ≈ 21.5 units
  const group = new THREE.Group();
  group.name = 'WaterfrontCity';

  const cars: AnimatedCar[] = [];
  const pedestrians: AnimatedPedestrian[] = [];
  const lamps: StreetLamp[] = [];
  const signals: TrafficSignal[] = [];
  const neighborBeacons: THREE.MeshStandardMaterial[] = [];
  const neighborWindowMats: THREE.MeshStandardMaterial[] = [];
  const inspectables: THREE.Object3D[] = [];

  // === GROUND & PLAZA ===
  const plazaTex = createPlazaTexture(maxAnisotropy);
  const groundGeo = new THREE.CylinderGeometry(S * 7.5, S * 7.5, S * 0.16, 48);
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: plazaTex,
    roughness: 0.88,
    metalness: 0.04,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.position.y = -S * 0.08;
  ground.receiveShadow = true;
  group.add(ground);

  // Inner circular granite plaza around the podium
  const innerPlazaGeo = new THREE.CylinderGeometry(S * 0.65, S * 0.66, S * 0.008, 48);
  const innerPlazaMat = new THREE.MeshStandardMaterial({ color: 0x8f9ba8, roughness: 0.88, metalness: 0.04 });
  const innerPlaza = new THREE.Mesh(innerPlazaGeo, innerPlazaMat);
  innerPlaza.position.y = 0.004;
  innerPlaza.receiveShadow = true;
  group.add(innerPlaza);

  // === LOOP ROAD & CROSS AVENUE ===
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9, metalness: 0.05 });
  const loopRoadGeo = new THREE.RingGeometry(S * 0.42, S * 0.62, 48);
  loopRoadGeo.rotateX(-Math.PI / 2);
  const loopRoad = new THREE.Mesh(loopRoadGeo, roadMat);
  loopRoad.position.y = 0.022;
  loopRoad.receiveShadow = true;
  group.add(loopRoad);

  const aveGeo = new THREE.PlaneGeometry(S * 6.5, S * 0.28);
  aveGeo.rotateX(-Math.PI / 2);
  const aveMesh = new THREE.Mesh(aveGeo, roadMat);
  aveMesh.position.set(0, 0.02, S * 0.78);
  aveMesh.receiveShadow = true;
  group.add(aveMesh);

  // === RIVER & WATERFRONT PROMENADE ===
  const riverGeo = new THREE.PlaneGeometry(S * 12, S * 2.8);
  riverGeo.rotateX(-Math.PI / 2);
  const riverMat = new THREE.MeshPhysicalMaterial({
    color: 0x1a5f82,
    roughness: 0.18,
    metalness: 0.25,
    clearcoat: 0.85,
  });
  const waterMesh = new THREE.Mesh(riverGeo, riverMat);
  waterMesh.position.set(0, -S * 0.006, -S * 2.55);
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  // Promenade seawall separating city plaza from river
  const promGeo = new THREE.BoxGeometry(S * 8.5, S * 0.03, S * 0.28);
  const promMat = new THREE.MeshStandardMaterial({ color: 0xc8d0d9, roughness: 0.78 });
  const prom = new THREE.Mesh(promGeo, promMat);
  prom.position.set(0, 0.015, -S * 1.12);
  prom.receiveShadow = true;
  group.add(prom);

  // === NEIGHBORING MODERN GLASS SKYLINE (clustered tightly, framing main tower) ===
  type TowerStyle = 'archCrown' | 'stepped' | 'curved' | 'chamfered';
  const skylineSpecs: {
    x: number;
    z: number;
    w: number;
    d: number;
    h: number;
    hue: number;
    rotY: number;
    style: TowerStyle;
    hasSpire?: boolean;
  }[] = [
    // West / left flanking cluster (close together)
    { x: -S * 0.96, z: -S * 0.28, w: S * 0.30, d: S * 0.26, h: S * 0.62, hue: 0x8bb6d4, rotY: 0.28, style: 'stepped', hasSpire: true },
    { x: -S * 1.28, z: S * 0.08, w: S * 0.28, d: S * 0.24, h: S * 0.48, hue: 0x739fbe, rotY: -0.22, style: 'chamfered' },
    { x: -S * 1.02, z: S * 0.48, w: S * 0.27, d: S * 0.27, h: S * 0.40, hue: 0x82adc9, rotY: 0.5, style: 'curved' },
    { x: -S * 1.38, z: -S * 0.44, w: S * 0.32, d: S * 0.24, h: S * 0.52, hue: 0x6f98b5, rotY: 0.12, style: 'archCrown' },
    { x: -S * 0.86, z: -S * 0.72, w: S * 0.25, d: S * 0.25, h: S * 0.44, hue: 0x7ca7c4, rotY: 0.4, style: 'curved' },

    // East / right flanking cluster (close together, iconic height variation)
    { x: S * 0.94, z: -S * 0.34, w: S * 0.30, d: S * 0.26, h: S * 0.66, hue: 0x87b3d1, rotY: -0.25, style: 'archCrown' },
    { x: S * 1.26, z: -S * 0.04, w: S * 0.28, d: S * 0.25, h: S * 0.50, hue: 0x749fbe, rotY: 0.2, style: 'stepped', hasSpire: true },
    { x: S * 1.04, z: S * 0.36, w: S * 0.26, d: S * 0.26, h: S * 0.38, hue: 0x85b0cc, rotY: 0.15, style: 'chamfered' },
    { x: S * 1.36, z: -S * 0.48, w: S * 0.29, d: S * 0.24, h: S * 0.54, hue: 0x6d96b2, rotY: -0.35, style: 'curved' },
    { x: S * 0.78, z: -S * 0.74, w: S * 0.26, d: S * 0.24, h: S * 0.42, hue: 0x7ba5c2, rotY: -0.1, style: 'chamfered' },

    // Rear / riverfront edge mid-rise glass accents
    { x: -S * 0.32, z: -S * 0.84, w: S * 0.26, d: S * 0.22, h: S * 0.34, hue: 0x83aecb, rotY: 0.08, style: 'stepped' },
    { x: S * 0.30, z: -S * 0.82, w: S * 0.28, d: S * 0.22, h: S * 0.37, hue: 0x77a3c2, rotY: -0.12, style: 'curved' },
  ];

  // Crisp modern curtain-wall glass texture (matching the main twisting tower aesthetic)
  const nColCanvas = document.createElement('canvas');
  nColCanvas.width = 256;
  nColCanvas.height = 512;
  const ncctx = nColCanvas.getContext('2d')!;
  const nGrad = ncctx.createLinearGradient(0, 0, 0, 512);
  nGrad.addColorStop(0, '#c8e0f0');
  nGrad.addColorStop(0.5, '#96bdd8');
  nGrad.addColorStop(1, '#6f97b5');
  ncctx.fillStyle = nGrad;
  ncctx.fillRect(0, 0, 256, 512);
  for (let row = 0; row < 32; row++) {
    for (let col = 0; col < 12; col++) {
      const shade = ((row * 13 + col * 29) % 9) * 3 - 12;
      ncctx.fillStyle = shade > 0 ? `rgba(255,255,255,${shade / 255})` : `rgba(12,35,60,${-shade / 255})`;
      ncctx.fillRect(col * 21.33, row * 16, 21.33, 16);
    }
  }
  ncctx.fillStyle = 'rgba(226, 236, 245, 0.72)';
  for (let row = 0; row < 32; row++) ncctx.fillRect(0, row * 16, 256, 1.5);
  ncctx.fillStyle = 'rgba(210, 224, 238, 0.58)';
  for (let col = 0; col < 12; col++) ncctx.fillRect(col * 21.33, 0, 1.5, 512);

  const neighborGlassColorTex = new THREE.CanvasTexture(nColCanvas);
  neighborGlassColorTex.colorSpace = THREE.SRGBColorSpace;
  neighborGlassColorTex.wrapS = THREE.RepeatWrapping;
  neighborGlassColorTex.wrapT = THREE.RepeatWrapping;
  neighborGlassColorTex.repeat.set(1, 1);
  neighborGlassColorTex.anisotropy = maxAnisotropy;

  // Calm restrained night window emissive map (warm/cool subtle dots, low glare)
  const nCanvas = document.createElement('canvas');
  nCanvas.width = 256;
  nCanvas.height = 512;
  const nctx = nCanvas.getContext('2d')!;
  nctx.fillStyle = '#070d16';
  nctx.fillRect(0, 0, 256, 512);
  let nSeed = 137;
  const nRand = () => {
    nSeed = (nSeed * 16807) % 2147483647;
    return (nSeed - 1) / 2147483646;
  };
  for (let ry = 0; ry < 32; ry++) {
    const floorBias = nRand() * 0.22 + 0.04;
    for (let cx = 0; cx < 12; cx++) {
      if (nRand() < floorBias) {
        const isWarm = nRand() < 0.7;
        nctx.fillStyle = isWarm
          ? `rgb(${135 + Math.floor(nRand() * 35)}, ${100 + Math.floor(nRand() * 30)}, ${60 + Math.floor(nRand() * 25)})`
          : `rgb(${85 + Math.floor(nRand() * 25)}, ${115 + Math.floor(nRand() * 25)}, ${145 + Math.floor(nRand() * 30)})`;
        nctx.fillRect(cx * 21.33 + 3, ry * 16 + 3, 15, 10);
      }
    }
  }
  const winEmissiveTex = new THREE.CanvasTexture(nCanvas);
  winEmissiveTex.colorSpace = THREE.SRGBColorSpace;
  winEmissiveTex.wrapS = THREE.RepeatWrapping;
  winEmissiveTex.wrapT = THREE.RepeatWrapping;

  const neighborTrimMat = new THREE.MeshStandardMaterial({
    color: 0xc2ceda,
    metalness: 0.85,
    roughness: 0.24,
  });
  const neighborDarkMat = new THREE.MeshStandardMaterial({
    color: 0x263445,
    metalness: 0.72,
    roughness: 0.36,
  });
  const neighborPodiumMat = new THREE.MeshStandardMaterial({
    color: 0x5c6978,
    metalness: 0.55,
    roughness: 0.42,
  });

  for (let i = 0; i < skylineSpecs.length; i++) {
    const sp = skylineSpecs[i];
    const tGroup = new THREE.Group();
    tGroup.position.set(sp.x, 0, sp.z);
    tGroup.rotation.y = sp.rotY;

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: sp.hue,
      map: neighborGlassColorTex,
      metalness: 0.28,
      roughness: 0.16,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08,
      emissive: 0xffffff,
      emissiveMap: winEmissiveTex,
      emissiveIntensity: 0.05,
    });
    neighborWindowMats.push(glassMat);

    // Sleek podium base plinth
    const podH = sp.h * 0.07;
    const podGeo = new THREE.BoxGeometry(sp.w * 1.14, podH, sp.d * 1.14);
    const pod = new THREE.Mesh(podGeo, neighborPodiumMat);
    pod.position.y = podH * 0.5;
    pod.castShadow = true;
    pod.receiveShadow = true;
    tGroup.add(pod);
    const podTrim = new THREE.Mesh(
      new THREE.BoxGeometry(sp.w * 1.16, S * 0.004, sp.d * 1.16),
      neighborTrimMat
    );
    podTrim.position.y = podH;
    tGroup.add(podTrim);

    let apexY = sp.h;

    if (sp.style === 'stepped') {
      // Three-tier setback glass tower with dark reveal floors & silver corner trims
      const tiers = [
        { hFrac: 0.46, wScale: 1.0, dScale: 1.0 },
        { hFrac: 0.30, wScale: 0.8, dScale: 0.82 },
        { hFrac: 0.17, wScale: 0.58, dScale: 0.62 },
      ];
      let curY = podH;
      for (let ti = 0; ti < tiers.length; ti++) {
        const tier = tiers[ti];
        const th = sp.h * tier.hFrac;
        const tw = sp.w * tier.wScale;
        const td = sp.d * tier.dScale;
        const body = new THREE.Mesh(new THREE.BoxGeometry(tw, th, td), glassMat);
        body.position.y = curY + th * 0.5;
        body.castShadow = true;
        body.receiveShadow = true;
        tGroup.add(body);

        // Dark recessed reveal cap + crisp aluminum edge ring
        const band = new THREE.Mesh(new THREE.BoxGeometry(tw * 1.025, S * 0.006, td * 1.025), neighborDarkMat);
        band.position.y = curY + th;
        tGroup.add(band);
        const rim = new THREE.Mesh(new THREE.BoxGeometry(tw * 1.04, S * 0.0035, td * 1.04), neighborTrimMat);
        rim.position.y = curY + th + S * 0.004;
        tGroup.add(rim);

        // Corner silver mullions
        for (const sx of [-0.5, 0.5]) {
          for (const sz of [-0.5, 0.5]) {
            const mullion = new THREE.Mesh(
              new THREE.BoxGeometry(S * 0.0045, th, S * 0.0045),
              neighborTrimMat
            );
            mullion.position.set(sx * tw, curY + th * 0.5, sz * td);
            tGroup.add(mullion);
          }
        }
        curY += th + S * 0.005;
      }
      apexY = curY;
    } else if (sp.style === 'curved') {
      // Elliptical sleek glass skyscraper with horizontal aluminum louvers
      const shaftH = sp.h - podH;
      const cylGeo = new THREE.CylinderGeometry(sp.w * 0.36, sp.w * 0.52, shaftH, 24);
      const cyl = new THREE.Mesh(cylGeo, glassMat);
      cyl.scale.set(1, 1, sp.d / sp.w);
      cyl.position.y = podH + shaftH * 0.5;
      cyl.castShadow = true;
      cyl.receiveShadow = true;
      tGroup.add(cyl);

      // 4 crisp architectural louver bands tapering up the elliptical tower
      for (let li = 1; li <= 4; li++) {
        const f = li / 5;
        const r = sp.w * (0.52 - 0.16 * f) * 1.015;
        const ringGeo = new THREE.TorusGeometry(r, S * 0.0028, 6, 28);
        ringGeo.rotateX(Math.PI / 2);
        const ring = new THREE.Mesh(ringGeo, neighborTrimMat);
        ring.scale.set(1, 1, sp.d / sp.w);
        ring.position.y = podH + shaftH * f;
        tGroup.add(ring);
      }

      // Slanted dark mechanical cap crown
      const capGeo = new THREE.CylinderGeometry(sp.w * 0.33, sp.w * 0.36, S * 0.022, 24);
      const cap = new THREE.Mesh(capGeo, neighborDarkMat);
      cap.scale.set(1, 1, sp.d / sp.w);
      cap.position.y = sp.h + S * 0.008;
      tGroup.add(cap);
      apexY = sp.h + S * 0.019;
    } else if (sp.style === 'archCrown') {
      // Tapered trapezoid glass tower with modern open skybridge crown portal
      const lowerH = (sp.h - podH) * 0.84;
      const topH = (sp.h - podH) * 0.16;
      const shaftGeo = new THREE.CylinderGeometry(sp.w * 0.44, sp.w * 0.58, lowerH, 4);
      shaftGeo.rotateY(Math.PI / 4);
      const shaft = new THREE.Mesh(shaftGeo, glassMat);
      shaft.scale.set(1.05, 1, (sp.d / sp.w) * 1.05);
      shaft.position.y = podH + lowerH * 0.5;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      tGroup.add(shaft);

      // Two side legs framing an open modern portal notch at the top
      const bridgeY = podH + lowerH;
      const legW = sp.w * 0.18;
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(
          new THREE.BoxGeometry(legW, topH, sp.d * 0.72),
          glassMat
        );
        leg.position.set(side * sp.w * 0.24, bridgeY + topH * 0.5, 0);
        tGroup.add(leg);
        const legTrim = new THREE.Mesh(
          new THREE.BoxGeometry(legW * 1.08, topH * 1.02, S * 0.006),
          neighborTrimMat
        );
        legTrim.position.set(side * sp.w * 0.24, bridgeY + topH * 0.5, sp.d * 0.36);
        tGroup.add(legTrim);
      }
      // Top steel lintel bridge connecting the crown legs
      const lintel = new THREE.Mesh(
        new THREE.BoxGeometry(sp.w * 0.64, S * 0.008, sp.d * 0.72),
        neighborTrimMat
      );
      lintel.position.y = bridgeY + topH;
      tGroup.add(lintel);

      // Vertical silver center fins
      for (const sz of [-1, 1]) {
        const fin = new THREE.Mesh(
          new THREE.BoxGeometry(S * 0.005, lowerH, S * 0.008),
          neighborTrimMat
        );
        fin.position.set(0, podH + lowerH * 0.5, sz * sp.d * 0.36);
        tGroup.add(fin);
      }
      apexY = bridgeY + topH + S * 0.006;
    } else {
      // Chamfered octagonal modern glass tower with external vertical silver fins & slanted roof
      const shaftH = sp.h - podH;
      const octGeo = new THREE.CylinderGeometry(sp.w * 0.44, sp.w * 0.5, shaftH, 8);
      octGeo.rotateY(Math.PI / 8);
      const oct = new THREE.Mesh(octGeo, glassMat);
      oct.scale.set(1.05, 1, sp.d / sp.w);
      oct.position.y = podH + shaftH * 0.5;
      oct.castShadow = true;
      oct.receiveShadow = true;
      tGroup.add(oct);

      // 8 vertical silver curtain-wall fins along the chamfered corners
      for (let fi = 0; fi < 8; fi++) {
        const ang = (fi / 8) * Math.PI * 2 + Math.PI / 8;
        const finR = sp.w * 0.47;
        const fin = new THREE.Mesh(
          new THREE.BoxGeometry(S * 0.004, shaftH * 1.03, S * 0.008),
          neighborTrimMat
        );
        fin.position.set(
          Math.cos(ang) * finR * 1.05,
          podH + shaftH * 0.515,
          Math.sin(ang) * finR * (sp.d / sp.w)
        );
        fin.rotation.y = -ang;
        tGroup.add(fin);
      }

      // Recessed penthouse cap & metallic parapet
      const roofCap = new THREE.Mesh(
        new THREE.CylinderGeometry(sp.w * 0.38, sp.w * 0.44, S * 0.018, 8),
        neighborDarkMat
      );
      roofCap.rotation.y = Math.PI / 8;
      roofCap.scale.set(1.05, 1, sp.d / sp.w);
      roofCap.position.y = sp.h + S * 0.009;
      tGroup.add(roofCap);
      apexY = sp.h + S * 0.018;
    }

    // Optional slender rooftop spire
    if (sp.hasSpire) {
      const spireH = S * 0.095;
      const spire = new THREE.Mesh(
        new THREE.CylinderGeometry(S * 0.0018, S * 0.0055, spireH, 6),
        neighborTrimMat
      );
      spire.position.y = apexY + spireH * 0.5;
      tGroup.add(spire);
      apexY += spireH;
    }

    // Blinking red rooftop aviation beacon
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 1.4,
    });
    neighborBeacons.push(beaconMat);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(S * 0.007, 8, 8), beaconMat);
    beacon.position.y = apexY + S * 0.007;
    tGroup.add(beacon);

    group.add(tGroup);
  }

  // === STREETLAMPS WITH WARM POOLS ===
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.38 });
  const lampPositions: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    lampPositions.push([Math.cos(ang) * S * 0.66, Math.sin(ang) * S * 0.66]);
  }
  for (let x = -3; x <= 3; x++) {
    lampPositions.push([x * S * 0.55, -S * 1.02]);
  }

  for (let i = 0; i < lampPositions.length; i++) {
    const [lx, lz] = lampPositions[i];
    const lampGroup = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(S * 0.005, S * 0.007, S * 0.11, 6), poleMat);
    pole.position.y = S * 0.055;
    lampGroup.add(pole);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xffc666,
      emissiveIntensity: 0.25,
      roughness: 0.2,
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(S * 0.011, 8, 8), bulbMat);
    bulb.position.y = S * 0.115;
    bulb.userData.inspect = {
      title: 'Promenade Streetlamp',
      category: 'City Lighting',
      summary: 'Warm-spectrum LED lamp lighting the plaza loop and waterfront promenade. Adjustable with the Lamps brightness toggle.',
      details: [{ label: 'Color Temp', value: '3000 K Warm' }],
    };
    inspectables.push(bulb);
    lampGroup.add(bulb);

    const poolMat = new THREE.MeshBasicMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    const pool = new THREE.Mesh(new THREE.CircleGeometry(S * 0.095, 18), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.032;
    lampGroup.add(pool);

    lampGroup.position.set(lx, 0, lz);
    group.add(lampGroup);
    lamps.push({ bulbMat, poolMat });
  }

  // === PARK BENCHES & TREES (InstancedMesh foliage for performance) ===
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x784421, roughness: 0.8 });
  for (let i = -3; i <= 3; i += 2) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(S * 0.09, S * 0.016, S * 0.032), benchMat);
    bench.position.set(i * S * 0.4, 0.035, -S * 1.07);
    group.add(bench);
  }

  const treeCoords: [number, number][] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + 0.15;
    treeCoords.push([Math.cos(a) * S * 0.72, Math.sin(a) * S * 0.72]);
  }
  for (let x = -4; x <= 4; x++) {
    if (Math.abs(x) > 0) treeCoords.push([x * S * 0.36, -S * 0.98]);
  }
  const trunkGeo = new THREE.CylinderGeometry(S * 0.008, S * 0.012, S * 0.06, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.92 });
  const crownGeo = new THREE.DodecahedronGeometry(S * 0.042, 0);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x3b7a4f, roughness: 0.85 });

  const trunksInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
  const crownsInst = new THREE.InstancedMesh(crownGeo, crownMat, treeCoords.length);
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();

  treeCoords.forEach(([tx, tz], idx) => {
    const sc = 0.85 + (idx % 4) * 0.1;
    dummy.position.set(tx, S * 0.03 * sc, tz);
    dummy.scale.set(sc, sc, sc);
    dummy.rotation.set(0, idx * 0.7, 0);
    dummy.updateMatrix();
    trunksInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tx, S * 0.08 * sc, tz);
    dummy.updateMatrix();
    crownsInst.setMatrixAt(idx, dummy.matrix);
    cTmp.setHSL(0.36 + (idx % 3) * 0.02, 0.35, 0.34 + (idx % 4) * 0.03);
    crownsInst.setColorAt(idx, cTmp);
  });
  trunksInst.computeBoundingSphere();
  crownsInst.computeBoundingSphere();
  group.add(trunksInst, crownsInst);

  // === TRAFFIC SIGNALS ===
  const sigPositions: [number, number][] = [
    [-S * 0.55, S * 0.64],
    [S * 0.55, S * 0.64],
  ];
  sigPositions.forEach(([sx, sz], idx) => {
    const sg = new THREE.Group();
    const p = new THREE.Mesh(new THREE.CylinderGeometry(S * 0.005, S * 0.006, S * 0.095, 6), poleMat);
    p.position.y = S * 0.0475;
    sg.add(p);
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(S * 0.018, S * 0.042, S * 0.018),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 })
    );
    box.position.y = S * 0.095;
    sg.add(box);
    const rMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0 });
    const yMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0 });
    const gMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0 });
    const lightGeo = new THREE.SphereGeometry(S * 0.005, 6, 6);
    const rL = new THREE.Mesh(lightGeo, rMat); rL.position.set(0, S * 0.108, S * 0.01);
    const yL = new THREE.Mesh(lightGeo, yMat); yL.position.set(0, S * 0.095, S * 0.01);
    const gL = new THREE.Mesh(lightGeo, gMat); gL.position.set(0, S * 0.082, S * 0.01);
    sg.add(rL, yL, gL);
    sg.position.set(sx, 0, sz);
    group.add(sg);
    signals.push({ redMat: rMat, yellowMat: yMat, greenMat: gMat, phaseOffset: idx * 3.0 });
  });

  // === ANIMATED CARS (with glowing headlights, beam cones, and red taillights) ===
  const carColors = [0xe2e8f0, 0x334155, 0x991b1b, 0x1d4ed8, 0xd97706, 0x0f766e, 0x64748b];
  const makeCar = (colorHex: number, idx: number): AnimatedCar => {
    const cg = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, metalness: 0.6, roughness: 0.28 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(S * 0.042, S * 0.02, S * 0.082), bodyMat);
    body.position.y = S * 0.015;
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(S * 0.036, S * 0.016, S * 0.044),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.18, metalness: 0.8 })
    );
    cabin.position.set(0, S * 0.03, -S * 0.004);
    cg.add(body, cabin);

    // Headlights + beam cones
    const hlMat = new THREE.MeshStandardMaterial({ color: 0xfff8dc, emissive: 0xfff4c2, emissiveIntensity: 1.2 });
    const coneMat = new THREE.MeshBasicMaterial({ color: 0xfff4c2, transparent: true, opacity: 0.0, depthWrite: false });
    const hlCones: THREE.Mesh[] = [];
    const hLights: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(S * 0.008, S * 0.005, S * 0.003), hlMat);
      hl.position.set(side * S * 0.013, S * 0.015, S * 0.042);
      cg.add(hl);
      hLights.push(hl);

      const coneGeo = new THREE.ConeGeometry(S * 0.028, S * 0.14, 10, 1, true);
      coneGeo.rotateX(-Math.PI / 2);
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(side * S * 0.013, S * 0.013, S * 0.11);
      cg.add(cone);
      hlCones.push(cone);

      const tl = new THREE.Mesh(
        new THREE.BoxGeometry(S * 0.008, S * 0.005, S * 0.003),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.2 })
      );
      tl.position.set(side * S * 0.013, S * 0.015, -S * 0.042);
      cg.add(tl);
    }

    body.userData.inspect = {
      title: `City Vehicle #${idx + 1}`,
      category: 'Animated Traffic',
      summary: 'Electric sedan looping the tower drop-off plaza or cruising the main avenue with headlights and red taillights.',
      details: [
        { label: 'Speed', value: idx < 5 ? '18 km/h loop' : '42 km/h avenue' },
        { label: 'Lighting', value: 'Auto beams in Night mode' },
      ],
    };
    inspectables.push(body);
    group.add(cg);

    return {
      group: cg,
      type: idx < 5 ? 'loop' : 'avenue',
      angle: (idx / 5) * Math.PI * 2,
      speed: idx < 5 ? 0.24 + (idx % 2) * 0.04 : 0.45 + (idx % 3) * 0.12,
      laneRadius: S * (idx % 2 === 0 ? 0.48 : 0.56),
      zOffset: S * (idx % 2 === 0 ? 0.72 : 0.84),
      dir: idx % 2 === 0 ? 1 : -1,
      headlightCones: hlCones,
      headlights: hLights,
    };
  };

  for (let i = 0; i < 11; i++) {
    cars.push(makeCar(carColors[i % carColors.length], i));
  }

  // === PEDESTRIANS ===
  const pedColors = [0x1e40af, 0x0f766e, 0xb45309, 0x6d28d9, 0x475569, 0xbe123c];
  for (let i = 0; i < 12; i++) {
    const pg = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: pedColors[i % pedColors.length], roughness: 0.75 });
    const pBody = new THREE.Mesh(new THREE.CylinderGeometry(S * 0.008, S * 0.01, S * 0.036, 6), mat);
    pBody.position.y = S * 0.018;
    const pHead = new THREE.Mesh(new THREE.SphereGeometry(S * 0.008, 6, 6), new THREE.MeshStandardMaterial({ color: 0xe2c4a8, roughness: 0.7 }));
    pHead.position.y = S * 0.044;
    pBody.userData.inspect = {
      title: `Pedestrian #${i + 1}`,
      category: 'Living City',
      summary: i < 6 ? 'Walking along the riverfront promenade.' : 'Strolling across the circular tower plaza.',
      details: [{ label: 'Scale', value: 'Architectural figure' }],
    };
    inspectables.push(pBody);
    pg.add(pBody, pHead);
    group.add(pg);
    pedestrians.push({
      group: pg,
      pathType: i < 6 ? 'promenade' : 'plaza',
      phase: i * 1.1,
      speed: 0.16 + (i % 3) * 0.05,
      baseX: (i - 2.5) * S * 0.45,
      baseZ: i < 6 ? -S * 1.12 : 0,
      radius: S * (0.32 + (i % 3) * 0.04),
    });
  }

  // === RIVER FERRY WITH NAVIGATION LIGHTS ===
  const ferryGroup = new THREE.Group();
  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(S * 0.46, S * 0.048, S * 0.14),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4, metalness: 0.15 })
  );
  hull.position.y = S * 0.02;
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(S * 0.28, S * 0.055, S * 0.105),
    new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.3, metalness: 0.4 })
  );
  deck.position.y = S * 0.068;
  hull.userData.inspect = {
    title: 'River Ferry',
    category: 'Waterfront Transit',
    summary: 'Passenger ferry cruising along the riverfront with port (red), starboard (green), and cabin deck lights.',
    details: [{ label: 'Waterway', value: 'City Riverfront' }],
  };
  inspectables.push(hull);
  ferryGroup.add(hull, deck);

  const portLight = new THREE.Mesh(
    new THREE.SphereGeometry(S * 0.011, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.5 })
  );
  portLight.position.set(S * 0.2, S * 0.05, S * 0.072);
  const starLight = new THREE.Mesh(
    new THREE.SphereGeometry(S * 0.011, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.5 })
  );
  starLight.position.set(S * 0.2, S * 0.05, -S * 0.072);
  ferryGroup.add(portLight, starLight);
  ferryGroup.position.set(-S * 1.6, 0, -S * 2.45);
  group.add(ferryGroup);

  // === NIGHT SKY STARS ===
  const starCount = 260;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const r = S * 5.2;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI * 0.44;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi) + S * 0.5;
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xe2e8f0,
    size: S * 0.032,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  group.add(stars);

  return {
    group,
    waterMesh,
    cars,
    pedestrians,
    lamps,
    signals,
    neighborBeacons,
    ferryGroup,
    ferryNavLights: [portLight, starLight],
    neighborWindowMats,
    stars,
    inspectables,
  };
}

/**
 * Builds a scaled desk-fan prop that faces the tower from the active wind direction.
 */
export function buildDeskFan(towerHeight: number): { group: THREE.Group; blades: THREE.Group } {
  const S = towerHeight;
  const group = new THREE.Group();
  group.name = 'DeskFanModel';

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.32 });
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x0369a1, metalness: 0.45, roughness: 0.28 });
  const cageMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.28, wireframe: false });

  // Heavy base & stem
  const base = new THREE.Mesh(new THREE.CylinderGeometry(S * 0.14, S * 0.17, S * 0.04, 24), bodyMat);
  base.position.y = S * 0.02;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(S * 0.025, S * 0.032, S * 0.42, 12), bodyMat);
  stem.position.y = S * 0.25;
  group.add(base, stem);

  // Motor housing pointing along +X
  const motor = new THREE.Mesh(new THREE.CylinderGeometry(S * 0.06, S * 0.055, S * 0.14, 16), bodyMat);
  motor.rotation.z = Math.PI / 2;
  motor.position.set(-S * 0.02, S * 0.46, 0);
  group.add(motor);

  // Outer cage ring
  const cageRing = new THREE.Mesh(new THREE.TorusGeometry(S * 0.26, S * 0.012, 8, 28), cageMat);
  cageRing.rotation.y = Math.PI / 2;
  cageRing.position.set(S * 0.06, S * 0.46, 0);
  group.add(cageRing);

  // Spinning blades
  const blades = new THREE.Group();
  blades.position.set(S * 0.055, S * 0.46, 0);
  const hub = new THREE.Mesh(new THREE.SphereGeometry(S * 0.04, 12, 12), bodyMat);
  blades.add(hub);
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(S * 0.012, S * 0.2, S * 0.075), bladeMat);
    blade.position.set(0, Math.cos(ang) * S * 0.12, Math.sin(ang) * S * 0.12);
    blade.rotation.x = ang + 0.35;
    blades.add(blade);
  }
  group.add(blades);

  return { group, blades };
}
