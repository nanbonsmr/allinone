import type * as ThreeTypes from 'three';
import {
  computeTaperScale,
  computeTwistRad,
  DAMPER_HALL_BOTTOM_FRAC,
  OBS_DECK_BOTTOM_FRAC,
  OBS_DECK_TOP_FRAC,
  PODIUM_HEIGHT_FRAC,
  SKIN_TOP_FRAC,
} from '../physics/windPhysics';

export interface TowerSectionDef {
  id:
    | 'lobby'
    | 'classrooms'
    | 'mep'
    | 'offices'
    | 'skygarden'
    | 'lifts'
    | 'damper'
    | 'obsdeck';
  label: string;
  heightRange: string;
  yFrac: number;
  zoomDistFrac: number;
  angleRad: number;
  summary: string;
  features: string[];
}

export const TOWER_SECTIONS: TowerSectionDef[] = [
  {
    id: 'lobby',
    label: 'Lobby & Atrium',
    heightRange: '0.03 – 0.09 H',
    yFrac: 0.055,
    zoomDistFrac: 0.28,
    angleRad: Math.PI * 0.42,
    summary: 'Grand double-height entrance hall with reception desk, security turnstiles, twin escalators, seating pods, and indoor palms.',
    features: ['Curved marble reception', 'Twin escalators', 'Turnstile gates', 'Glass mezzanine rail'],
  },
  {
    id: 'classrooms',
    label: 'Classrooms & Labs',
    heightRange: '0.16 – 0.25 H',
    yFrac: 0.21,
    zoomDistFrac: 0.24,
    angleRad: Math.PI * 0.38,
    summary: 'Glass-walled seminar classrooms and engineering studios fitted with desks, chairs, presentation screens, and warm linear lighting.',
    features: ['Glass partition walls', 'Desk & chair rows', 'Whiteboard screen', 'Ceiling light strips'],
  },
  {
    id: 'mep',
    label: 'MEP & Outriggers',
    heightRange: '0.28 – 0.33 H',
    yFrac: 0.305,
    zoomDistFrac: 0.23,
    angleRad: Math.PI * 0.32,
    summary: 'Refuge mechanical zone combining steel diagonal outrigger trusses with chilled-water tanks, air-handling units, and riser pipes.',
    features: ['Outrigger steel trusses', 'Chilled-water tanks', 'HVAC ducts & risers', 'Safety catwalk'],
  },
  {
    id: 'offices',
    label: 'Glass Offices',
    heightRange: '0.43 – 0.51 H',
    yFrac: 0.468,
    zoomDistFrac: 0.23,
    angleRad: Math.PI * 0.42,
    summary: 'Flexible open-plan office suites and glass-enclosed conference rooms overlooking the spiral atrium cavity.',
    features: ['Conference tables', 'Glass office bays', 'Lounge seating', 'Acoustic ceiling grid'],
  },
  {
    id: 'lifts',
    label: 'Lift & Stair Core',
    heightRange: '0.03 – 0.92 H',
    yFrac: 0.54,
    zoomDistFrac: 0.24,
    angleRad: Math.PI * 0.85,
    summary: 'Central concrete-and-steel core housing 4 panoramic glass lift shafts with guide rails, cables, and crisscrossing fire-stair flights.',
    features: ['4 moving lift cars', 'Brushed guide rails', 'Counterweight cables', 'Zig-zag fire stairs'],
  },
  {
    id: 'skygarden',
    label: 'Sky Garden Atrium',
    heightRange: '0.60 – 0.68 H',
    yFrac: 0.625,
    zoomDistFrac: 0.23,
    angleRad: Math.PI * 0.45,
    summary: 'Double-height landscaped atrium nestled between the inner core and outer twisted glass skin for passive cooling and daylight.',
    features: ['Planter trees & shrubs', 'Timber benches', 'Café kiosk', 'Glass balustrade'],
  },
  {
    id: 'damper',
    label: 'Damper Hall',
    heightRange: '0.80 – 0.86 H',
    yFrac: 0.828,
    zoomDistFrac: 0.19,
    angleRad: Math.PI * 0.34,
    summary: 'Golden tuned mass damper hung from 8 steel cables above hydraulic oil pistons and a double-flanged bumper ring.',
    features: ['1,000 t eq. gold sphere', '8 tension cables', '8 hydraulic pistons', 'Ceiling halo light'],
  },
  {
    id: 'obsdeck',
    label: 'Observation Deck',
    heightRange: '0.87 – 0.92 H',
    yFrac: 0.892,
    zoomDistFrac: 0.20,
    angleRad: Math.PI * 0.34,
    summary: '360° panoramic glass deck directly above the damper hall with benches, brass scenic telescopes, and radial skylight ribs.',
    features: ['Brass scenic telescopes', 'Viewing benches', 'Safety glass railing', 'Skylight ceiling ribs'],
  },
];

export interface InteriorBuildParams {
  height: number;
  unitScale: number;
  taperPct: number;
  twistDeg: number;
  night: boolean;
  metalTrimMat: ThreeTypes.Material;
  darkSteelMat: ThreeTypes.Material;
  goldMat: ThreeTypes.Material;
}

export interface InteriorBuildResult {
  group: ThreeTypes.Group;
  detailGroup: ThreeTypes.Group; // high-detail furniture, partitions, stairs, MEP revealed on zoom
  elevatorCars: {
    mesh: ThreeTypes.Mesh;
    speed: number;
    phase: number;
    minFrac: number;
    maxFrac: number;
  }[];
  inspectables: ThreeTypes.Object3D[];
  bendableMeshes: { mesh: ThreeTypes.Mesh; basePositions: Float32Array }[];
  fadeMaterials: { mat: ThreeTypes.MeshStandardMaterial | ThreeTypes.MeshPhysicalMaterial; maxOpacity: number }[];
}

export function buildTowerInteriors(
  THREE: typeof ThreeTypes,
  params: InteriorBuildParams
): InteriorBuildResult {
  const { height: H, unitScale, taperPct, twistDeg, night, metalTrimMat, darkSteelMat, goldMat } = params;

  const group = new THREE.Group();
  group.name = 'TowerInteriors';

  const detailGroup = new THREE.Group();
  detailGroup.name = 'TowerInteriorDetails';
  group.add(detailGroup);

  const inspectables: ThreeTypes.Object3D[] = [];
  const bendableMeshes: { mesh: ThreeTypes.Mesh; basePositions: Float32Array }[] = [];
  const fadeMaterials: InteriorBuildResult['fadeMaterials'] = [];
  const elevatorCars: InteriorBuildResult['elevatorCars'] = [];

  const registerBendable = (mesh: ThreeTypes.Mesh) => {
    const pos = mesh.geometry?.attributes?.position as ThreeTypes.BufferAttribute | undefined;
    if (pos) {
      bendableMeshes.push({
        mesh,
        basePositions: new Float32Array(pos.array as Float32Array),
      });
    }
  };

  const trackFade = <T extends ThreeTypes.MeshStandardMaterial | ThreeTypes.MeshPhysicalMaterial>(
    mat: T,
    maxOpacity: number
  ): T => {
    mat.transparent = true;
    mat.opacity = maxOpacity;
    fadeMaterials.push({ mat, maxOpacity });
    return mat;
  };

  const podiumH = PODIUM_HEIGHT_FRAC * H;
  const skinTopY = SKIN_TOP_FRAC * H;
  const damperBottomY = DAMPER_HALL_BOTTOM_FRAC * H;
  const obsBottomY = OBS_DECK_BOTTOM_FRAC * H;
  const obsTopY = OBS_DECK_TOP_FRAC * H;
  const shaftSpan = skinTopY - podiumH;

  const radiusAt = (y: number, mult = 0.62) => {
    const u = Math.max(0, Math.min(1, (y - podiumH) / shaftSpan));
    return unitScale * computeTaperScale(u, taperPct) * mult;
  };

  const twistAt = (y: number) => {
    const u = Math.max(0, Math.min(1, (y - podiumH) / shaftSpan));
    return computeTwistRad(u, twistDeg);
  };

  // Shared high-craft interior PBR materials (roughness contrast >= 0.25 across adjacent parts)
  const slabMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.72,
    metalness: 0.12,
  });
  const partitionGlassMat = trackFade(
    new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      roughness: 0.12,
      metalness: 0.08,
      clearcoat: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    0.42
  );
  const woodMat = trackFade(
    new THREE.MeshStandardMaterial({ color: 0xa47148, roughness: 0.68, metalness: 0.04 }),
    1.0
  );
  const darkDeskMat = trackFade(
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.52, metalness: 0.25 }),
    1.0
  );
  const chairMat = trackFade(
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.78, metalness: 0.04 }),
    1.0
  );
  const whiteBoardMat = trackFade(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xdbeafe,
      emissiveIntensity: night ? 0.42 : 0.14,
      roughness: 0.28,
    }),
    1.0
  );
  const warmCeilingMat = trackFade(
    new THREE.MeshStandardMaterial({
      color: 0xfff7dc,
      emissive: 0xffd27a,
      emissiveIntensity: night ? 0.65 : 0.25,
      roughness: 0.3,
    }),
    0.92
  );
  const marbleMat = trackFade(
    new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.22, metalness: 0.1 }),
    1.0
  );
  const chillerMat = trackFade(
    new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.38, metalness: 0.55 }),
    1.0
  );
  const ductMat = trackFade(
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.32, metalness: 0.72 }),
    1.0
  );
  const foliageMat = trackFade(
    new THREE.MeshStandardMaterial({ color: 0x2f7a49, roughness: 0.86, metalness: 0.02 }),
    1.0
  );
  const liftGlassMat = trackFade(
    new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.14, metalness: 0.2, depthWrite: false }),
    0.26
  );

  // === 1. INDIVIDUAL STACKED FLOOR SLABS (skip heights reserved for dedicated furnished/MEP/garden floors) ===
  const reservedFracs = [0.06, 0.19, 0.225, 0.305, 0.45, 0.485, 0.545, 0.618];
  const addFloorSlab = (yPos: number, rMult = 0.64, withCeilingStrip = false) => {
    const fr = radiusAt(yPos, rMult);
    const floorGeo = new THREE.CylinderGeometry(fr, fr, H * 0.0028, 22);
    const floorMesh = new THREE.Mesh(floorGeo, slabMat);
    floorMesh.position.y = yPos;
    floorMesh.renderOrder = 1;
    group.add(floorMesh);
    registerBendable(floorMesh);

    // Subtle dark architectural slab edge rim so stacked stories read sharply
    const edgeGeo = new THREE.TorusGeometry(fr, H * 0.0008, 4, 24);
    edgeGeo.rotateX(Math.PI / 2);
    const edge = new THREE.Mesh(edgeGeo, darkSteelMat);
    edge.position.y = yPos;
    edge.renderOrder = 1;
    group.add(edge);
    registerBendable(edge);

    if (withCeilingStrip) {
      const stripGeo = new THREE.TorusGeometry(fr * 0.78, H * 0.00075, 5, 20);
      stripGeo.rotateX(Math.PI / 2);
      const strip = new THREE.Mesh(stripGeo, warmCeilingMat);
      strip.position.y = yPos - H * 0.002;
      strip.renderOrder = 1;
      detailGroup.add(strip);
      registerBendable(strip);
    }
  };

  const floorCount = 24;
  for (let fi = 1; fi <= floorCount; fi++) {
    const frac = fi / (floorCount + 1);
    const fy = podiumH + frac * (damperBottomY - podiumH - H * 0.015);
    const fyFrac = fy / H;
    if (reservedFracs.some((rf) => Math.abs(fyFrac - rf) < 0.02)) continue;
    addFloorSlab(fy, 0.64, fi % 2 === 0);
  }

  // === 2. GRAND LOBBY, RECEPTION, TURNSTILES, ESCALATORS & MEZZANINE (0.03 – 0.09 H) ===
  const lobbyFloorY = podiumH + H * 0.002;
  const lobbyR = radiusAt(lobbyFloorY, 0.64);
  const lobbyGroup = new THREE.Group();
  lobbyGroup.name = 'LobbyDetailGroup';

  // Curved marble reception desk facing front entrance (+Z)
  const deskGeo = new THREE.CylinderGeometry(lobbyR * 0.26, lobbyR * 0.28, H * 0.009, 14, 1, false, -Math.PI * 0.35, Math.PI * 0.7);
  const receptionDesk = new THREE.Mesh(deskGeo, marbleMat);
  receptionDesk.position.set(0, lobbyFloorY + H * 0.0045, lobbyR * 0.48);
  receptionDesk.userData.inspect = {
    title: 'Grand Lobby & Reception',
    category: 'Section 0.03 – 0.09 H',
    summary: 'Double-height main entrance hall with a curved marble reception desk, security turnstiles, twin escalators to the mezzanine, and lounge seating.',
    features: undefined,
    details: [
      { label: 'Height', value: '0.03 – 0.09 H' },
      { label: 'Key Elements', value: 'Reception, escalators, turnstiles' },
    ],
  };
  inspectables.push(receptionDesk);
  lobbyGroup.add(receptionDesk);

  // Security turnstiles flanking the desk
  for (let ti = 0; ti < 4; ti++) {
    const gate = new THREE.Mesh(new THREE.BoxGeometry(H * 0.0018, H * 0.006, H * 0.008), darkSteelMat);
    gate.position.set((ti - 1.5) * H * 0.011, lobbyFloorY + H * 0.003, lobbyR * 0.7);
    lobbyGroup.add(gate);
  }

  // Twin angled escalators rising to the mezzanine level
  const mezY = lobbyFloorY + H * 0.03;
  for (const side of [-1, 1]) {
    const pBot = new THREE.Vector3(side * lobbyR * 0.34, lobbyFloorY, lobbyR * 0.15);
    const pTop = new THREE.Vector3(side * lobbyR * 0.34, mezY, -lobbyR * 0.22);
    const dir = new THREE.Vector3().subVectors(pTop, pBot);
    const escGeo = new THREE.BoxGeometry(H * 0.007, H * 0.003, dir.length());
    const esc = new THREE.Mesh(escGeo, metalTrimMat);
    esc.position.copy(pBot).addScaledVector(dir, 0.5);
    esc.lookAt(pTop);
    lobbyGroup.add(esc);
  }

  // Mezzanine balcony slab & glass railing
  const mezGeo = new THREE.RingGeometry(lobbyR * 0.42, lobbyR * 0.88, 20, 1, Math.PI * 0.15, Math.PI * 1.7);
  mezGeo.rotateX(-Math.PI / 2);
  const mezSlab = new THREE.Mesh(mezGeo, slabMat);
  mezSlab.position.y = mezY;
  lobbyGroup.add(mezSlab);

  const mezRailGeo = new THREE.TorusGeometry(lobbyR * 0.43, H * 0.001, 5, 24, Math.PI * 1.7);
  mezRailGeo.rotateX(Math.PI / 2);
  mezRailGeo.rotateY(Math.PI * 0.15);
  const mezRail = new THREE.Mesh(mezRailGeo, partitionGlassMat);
  mezRail.position.y = mezY + H * 0.006;
  lobbyGroup.add(mezRail);

  detailGroup.add(lobbyGroup);

  // === 3. CLASSROOMS / SEMINAR LABS (zones around 0.18–0.24 H) & GLASS OFFICES (around 0.44–0.50 H) ===
  const addFurnishedFloor = (
    yBase: number,
    mode: 'classroom' | 'office',
    inspectTitle: string,
    inspectSummary: string,
    heightLabel: string
  ) => {
    const floorR = radiusAt(yBase, 0.62);
    const tw = twistAt(yBase);
    // Dedicated structural floor slab directly under every furnished room so furniture sits 100% flush
    addFloorSlab(yBase - H * 0.0014, 0.64, false);
    const floorGrp = new THREE.Group();
    floorGrp.name = mode === 'classroom' ? 'ClassroomFloor' : 'GlassOfficeFloor';

    const roomCount = 4;
    for (let ri = 0; ri < roomCount; ri++) {
      const ang = tw + (ri / roomCount) * Math.PI * 2 + Math.PI * 0.25;
      const roomR = floorR * 0.64;
      const roomGrp = new THREE.Group();
      roomGrp.position.set(Math.cos(ang) * roomR, yBase, Math.sin(ang) * roomR);
      roomGrp.rotation.y = -ang + Math.PI / 2;

      const roomW = floorR * 0.48;
      const roomD = floorR * 0.34;
      const roomH = H * 0.022;

      // Frosted glass partition box around classroom / office bay
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(roomW, roomH, H * 0.0012), partitionGlassMat);
      backWall.position.set(0, roomH * 0.5, -roomD * 0.5);
      roomGrp.add(backWall);

      for (const s of [-1, 1]) {
        const sideWall = new THREE.Mesh(new THREE.BoxGeometry(H * 0.0012, roomH, roomD), partitionGlassMat);
        sideWall.position.set(s * roomW * 0.5, roomH * 0.5, 0);
        roomGrp.add(sideWall);
        // Slim vertical corner mullion framing the glass bay
        const cornerPost = new THREE.Mesh(new THREE.BoxGeometry(H * 0.0016, roomH, H * 0.0016), metalTrimMat);
        cornerPost.position.set(s * roomW * 0.5, roomH * 0.5, roomD * 0.5);
        roomGrp.add(cornerPost);
      }

      // Slim brushed-aluminium door & base tracks framing the glass room
      const topFrame = new THREE.Mesh(new THREE.BoxGeometry(roomW, H * 0.0016, H * 0.0016), metalTrimMat);
      topFrame.position.set(0, roomH, roomD * 0.5);
      roomGrp.add(topFrame);
      const botFrame = new THREE.Mesh(new THREE.BoxGeometry(roomW, H * 0.0014, H * 0.0014), darkSteelMat);
      botFrame.position.set(0, H * 0.0007, roomD * 0.5);
      roomGrp.add(botFrame);

      // Warm linear LED ceiling bar
      const led = new THREE.Mesh(new THREE.BoxGeometry(roomW * 0.72, H * 0.0012, H * 0.0028), warmCeilingMat);
      led.position.set(0, roomH * 0.94, 0);
      roomGrp.add(led);

      if (mode === 'classroom') {
        // Whiteboard / lecture screen on back wall
        const board = new THREE.Mesh(new THREE.BoxGeometry(roomW * 0.55, roomH * 0.42, H * 0.0014), whiteBoardMat);
        board.position.set(0, roomH * 0.56, -roomD * 0.46);
        roomGrp.add(board);

        // 2 rows of student desks + chairs
        for (let row = 0; row < 2; row++) {
          const dz = -roomD * 0.05 + row * roomD * 0.28;
          const desk = new THREE.Mesh(new THREE.BoxGeometry(roomW * 0.68, H * 0.0016, roomD * 0.16), woodMat);
          desk.position.set(0, H * 0.0065, dz);
          desk.userData.inspect = {
            title: inspectTitle,
            category: heightLabel,
            summary: inspectSummary,
            details: [
              { label: 'Partitions', value: 'Acoustic glass walls' },
              { label: 'Furnishing', value: 'Desks, chairs, screen' },
            ],
          };
          if (ri === 0 && row === 0) inspectables.push(desk);
          roomGrp.add(desk);

          for (let ci = 0; ci < 3; ci++) {
            const chair = new THREE.Mesh(new THREE.BoxGeometry(H * 0.0042, H * 0.0045, H * 0.0042), chairMat);
            chair.position.set((ci - 1) * roomW * 0.22, H * 0.0038, dz + roomD * 0.12);
            roomGrp.add(chair);
          }
        }
      } else {
        // Long conference / executive table + surrounding chairs
        const table = new THREE.Mesh(new THREE.BoxGeometry(roomW * 0.62, H * 0.0018, roomD * 0.34), darkDeskMat);
        table.position.set(0, H * 0.0065, 0);
        table.userData.inspect = {
          title: inspectTitle,
          category: heightLabel,
          summary: inspectSummary,
          details: [
            { label: 'Partitions', value: 'Full-height glass bays' },
            { label: 'Layout', value: 'Conference tables & seating' },
          ],
        };
        if (ri === 0) inspectables.push(table);
        roomGrp.add(table);

        for (const zs of [-1, 1]) {
          for (let ci = 0; ci < 2; ci++) {
            const chair = new THREE.Mesh(new THREE.BoxGeometry(H * 0.004, H * 0.0045, H * 0.004), chairMat);
            chair.position.set((ci - 0.5) * roomW * 0.28, H * 0.0038, zs * roomD * 0.26);
            roomGrp.add(chair);
          }
        }
      }

      floorGrp.add(roomGrp);
    }

    detailGroup.add(floorGrp);
  };

  // Two classroom / seminar floors & two glass office / conference floors
  addFurnishedFloor(
    H * 0.19,
    'classroom',
    'Classrooms & Seminar Labs',
    'Glass-walled classrooms and studio spaces equipped with desk rows, chairs, presentation whiteboards, and overhead lighting.',
    'Section 0.16 – 0.25 H'
  );
  addFurnishedFloor(
    H * 0.225,
    'classroom',
    'Classrooms & Seminar Labs',
    'Upper teaching lab tier with open glass walls to let daylight pass between the core and outer twisted envelope.',
    'Section 0.16 – 0.25 H'
  );
  addFurnishedFloor(
    H * 0.45,
    'office',
    'Glass Offices & Conference Suites',
    'Open-plan glass-enclosed conference suites and workstations arrayed around the service core.',
    'Section 0.43 – 0.51 H'
  );
  addFurnishedFloor(
    H * 0.485,
    'office',
    'Glass Offices & Conference Suites',
    'Upper corporate office bay featuring full-height acoustic glass partitions and warm linear ceiling lights.',
    'Section 0.43 – 0.51 H'
  );

  // === 4. MEP MECHANICAL EQUIPMENT ON REFUGE TRUSS FLOORS (Zones 3 & 6) ===
  for (const frac of [0.305, 0.545]) {
    const my = H * frac;
    addFloorSlab(my - H * 0.0014, 0.64, false);
    const mr = radiusAt(my, 0.56);
    const tw = twistAt(my);
    const mepGrp = new THREE.Group();

    // 4 cylindrical chilled-water tanks + rectangular HVAC air-handlers + vertical pipes
    for (let i = 0; i < 4; i++) {
      const ang = tw + (i * Math.PI) / 2 + 0.4;
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.006, H * 0.006, H * 0.017, 10), chillerMat);
      tank.position.set(Math.cos(ang) * mr * 0.72, my + H * 0.009, Math.sin(ang) * mr * 0.72);
      if (i === 0 && frac < 0.4) {
        tank.userData.inspect = {
          title: 'MEP & Outrigger Truss Floor',
          category: 'Section 0.28 – 0.33 H',
          summary: 'Mechanical refuge zone combining diagonal steel outrigger trusses with chilled-water tanks, HVAC units, and safety catwalks.',
          details: [
            { label: 'Equipment', value: 'Chillers, HVAC, risers' },
            { label: 'Structure', value: 'Core-to-frame outriggers' },
          ],
        };
        inspectables.push(tank);
      }
      mepGrp.add(tank);

      const duct = new THREE.Mesh(new THREE.BoxGeometry(H * 0.013, H * 0.009, H * 0.009), ductMat);
      duct.position.set(Math.cos(ang + 0.65) * mr * 0.72, my + H * 0.0055, Math.sin(ang + 0.65) * mr * 0.72);
      duct.rotation.y = -ang;
      mepGrp.add(duct);
    }

    // Amber safety catwalk ring around equipment bay
    const catGeo = new THREE.TorusGeometry(mr * 0.9, H * 0.001, 5, 24);
    catGeo.rotateX(Math.PI / 2);
    const catwalk = new THREE.Mesh(catGeo, goldMat);
    catwalk.position.y = my + H * 0.009;
    mepGrp.add(catwalk);

    detailGroup.add(mepGrp);
  }

  // === 5. CENTRAL LIFT BANK (4 PANORAMIC SHAFTS, RAILS, CABLES & CARS) + FIRE STAIRS ===
  const liftGrp = new THREE.Group();
  liftGrp.name = 'LiftAndStairCore';
  const shaftBotY = podiumH;
  const shaftTopY = obsTopY - H * 0.012;
  const liftH = shaftTopY - shaftBotY;

  const liftSpecs = [
    { angle: Math.PI * 0.55, rFrac: 0.22, speed: 0.32, phase: 0.0, minF: 0.05, maxF: 0.88 },
    { angle: Math.PI * 0.95, rFrac: 0.24, speed: 0.24, phase: 1.5, minF: 0.05, maxF: 0.88 },
    { angle: Math.PI * 1.15, rFrac: 0.24, speed: 0.42, phase: 3.1, minF: 0.05, maxF: 0.62 },
    { angle: Math.PI * 1.65, rFrac: 0.22, speed: 0.28, phase: 4.4, minF: 0.28, maxF: 0.88 },
  ];

  const carMat = new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: 0xffd27a,
    emissiveIntensity: night ? 0.68 : 0.45,
    roughness: 0.2,
  });

  liftSpecs.forEach((spec, idx) => {
    const lr = unitScale * computeTaperScale(0.7, taperPct) * spec.rFrac;
    const lx = Math.cos(spec.angle) * lr;
    const lz = Math.sin(spec.angle) * lr;

    // Glass lift shaft enclosure
    const shaftMesh = new THREE.Mesh(
      new THREE.BoxGeometry(H * 0.0082, liftH, H * 0.0082),
      liftGlassMat
    );
    shaftMesh.position.set(lx, shaftBotY + liftH * 0.5, lz);
    shaftMesh.renderOrder = 2;
    if (idx === 0) {
      shaftMesh.userData.inspect = {
        title: 'Express Lift Core',
        category: 'Section 0.03 – 0.92 H',
        summary: '4 glass lift shafts with brushed-steel guide rails, hoist cables, and double-deck cars serving lobbies, classrooms, offices, and the observation deck.',
        details: [
          { label: 'Shafts', value: '4 panoramic / express' },
          { label: 'Travel', value: '0.05 – 0.88 H' },
        ],
      };
      inspectables.push(shaftMesh);
    }
    liftGrp.add(shaftMesh);

    // Twin vertical guide rails + hoist cable
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(H * 0.0009, liftH, H * 0.0009), metalTrimMat);
      rail.position.set(lx + side * H * 0.0038, shaftBotY + liftH * 0.5, lz);
      detailGroup.add(rail);
    }
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.00045, H * 0.00045, liftH, 4), darkSteelMat);
    cable.position.set(lx, shaftBotY + liftH * 0.5, lz);
    detailGroup.add(cable);

    // Double-deck glowing lift car
    const car = new THREE.Mesh(new THREE.BoxGeometry(H * 0.0062, H * 0.012, H * 0.0062), carMat);
    car.position.set(lx, H * 0.35, lz);
    const carCap = new THREE.Mesh(new THREE.BoxGeometry(H * 0.0068, H * 0.0018, H * 0.0068), darkSteelMat);
    carCap.position.y = H * 0.0062;
    car.add(carCap);
    liftGrp.add(car);

    elevatorCars.push({
      mesh: car,
      speed: spec.speed,
      phase: spec.phase,
      minFrac: spec.minF,
      maxFrac: spec.maxF,
    });
  });

  // Crisscrossing steel fire-stair flights rising up the side of the core
  const stairFlights = 14;
  const stairX = -unitScale * 0.14;
  const stairZ = unitScale * 0.08;
  const stairStepH = (damperBottomY - podiumH - H * 0.03) / stairFlights;
  for (let si = 0; si < stairFlights; si++) {
    const sy = podiumH + H * 0.015 + si * stairStepH;
    const dirSign = si % 2 === 0 ? 1 : -1;
    const flight = new THREE.Mesh(new THREE.BoxGeometry(H * 0.0055, H * 0.0016, stairStepH * 1.15), ductMat);
    flight.position.set(stairX, sy + stairStepH * 0.5, stairZ);
    flight.rotation.x = dirSign * 0.72;
    detailGroup.add(flight);
  }
  group.add(liftGrp);

  // === 6. SKY GARDEN LOUNGES (Trees, Benches, Café Kiosk at zone 6 atrium around 0.625 H) ===
  const gardenY = H * 0.618;
  addFloorSlab(gardenY - H * 0.0014, 0.64, false);
  const gardenR = radiusAt(gardenY, 0.61);
  const gardenGrp = new THREE.Group();
  for (let gi = 0; gi < 4; gi++) {
    const a = twistAt(gardenY) + (gi / 4) * Math.PI * 2 + 0.15;
    const gx = Math.cos(a) * gardenR * 0.72;
    const gz = Math.sin(a) * gardenR * 0.72;

    // Bench
    const bench = new THREE.Mesh(new THREE.BoxGeometry(H * 0.014, H * 0.0032, H * 0.0055), woodMat);
    bench.position.set(gx, gardenY + H * 0.0022, gz);
    bench.rotation.y = -a + Math.PI / 2;
    gardenGrp.add(bench);

    // Sculpted broadleaf atrium tree beside bench
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.0012, H * 0.0016, H * 0.011, 5), woodMat);
    trunk.position.set(gx + Math.cos(a + 0.35) * H * 0.01, gardenY + H * 0.0055, gz + Math.sin(a + 0.35) * H * 0.01);
    gardenGrp.add(trunk);
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(H * 0.0068, 7, 6), foliageMat);
    canopy.scale.set(1.1, 0.82, 1.1);
    canopy.position.set(trunk.position.x, gardenY + H * 0.012, trunk.position.z);
    if (gi === 0) {
      canopy.userData.inspect = {
        title: 'Sky Garden Atrium',
        category: 'Section 0.60 – 0.68 H',
        summary: 'Landscaped garden terrace tucked between the inner core and outer glass skin with trees, benches, and warm daylight.',
        details: [
          { label: 'Climate', value: 'Passive solar buffer' },
          { label: 'Amenities', value: 'Trees, timber benches, café' },
        ],
      };
      inspectables.push(canopy);
    }
    gardenGrp.add(canopy);
  }
  detailGroup.add(gardenGrp);

  // === 7. OBSERVATION DECK BENCHES & BRASS TELESCOPES (0.87 – 0.92 H) ===
  const obsR = radiusAt(obsBottomY, 0.62);
  const obsGrp = new THREE.Group();
  for (let bi = 0; bi < 4; bi++) {
    const a = (bi / 4) * Math.PI * 2 + Math.PI * 0.25;
    const bench = new THREE.Mesh(new THREE.BoxGeometry(H * 0.012, H * 0.0032, H * 0.0046), woodMat);
    bench.position.set(Math.cos(a) * obsR * 0.64, obsBottomY + H * 0.0048, Math.sin(a) * obsR * 0.64);
    bench.rotation.y = -a + Math.PI / 2;
    obsGrp.add(bench);
  }
  for (const a of [Math.PI * 0.2, Math.PI * 0.52]) {
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.001, H * 0.0014, H * 0.011, 6), darkSteelMat);
    stand.position.set(Math.cos(a) * obsR * 0.8, obsBottomY + H * 0.0085, Math.sin(a) * obsR * 0.8);
    obsGrp.add(stand);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.0012, H * 0.0018, H * 0.0085, 6), goldMat);
    scope.position.set(stand.position.x, obsBottomY + H * 0.0145, stand.position.z);
    scope.rotation.z = Math.PI * 0.5 - 0.15;
    scope.rotation.y = -a;
    obsGrp.add(scope);
  }
  detailGroup.add(obsGrp);

  return {
    group,
    detailGroup,
    elevatorCars,
    inspectables,
    bendableMeshes,
    fadeMaterials,
  };
}
