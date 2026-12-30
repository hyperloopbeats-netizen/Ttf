import * as THREE from 'three';
import type { ProceduralTexturePack } from './textures';
import type { EnemyArchetype, TitanClassId } from './types';

export interface TitanLegRig {
  hip: THREE.Group;
  knee: THREE.Group;
  hock: THREE.Group;
  ankle: THREE.Group;
}

export interface TitanArmRig {
  shoulder: THREE.Group;
  elbow: THREE.Group;
  wrist: THREE.Group;
}

export interface PlayerMechRig {
  titanClass: TitanClassId;
  root: THREE.Group;
  pelvis: THREE.Group;
  frontSkirt: THREE.Group;
  waistPivot: THREE.Group;
  torso: THREE.Group;
  headOptic: THREE.Group;
  leftLeg: TitanLegRig;
  rightLeg: TitanLegRig;
  rightArm: TitanArmRig;
  leftArm: TitanArmRig;
  rifleGroup: THREE.Group;
  rifleMuzzle: THREE.Object3D;
  rifleMuzzleFlash: THREE.Mesh;
  rifleMuzzleLight: THREE.PointLight;
  barrelSpinner?: THREE.Object3D;
  missileArmL: THREE.Group;
  missilePodL: THREE.Group;
  missileMuzzleL: THREE.Object3D;
  missileFlashL: THREE.Mesh;
  missileArmR: THREE.Group;
  missilePodR: THREE.Group;
  missileMuzzleR: THREE.Object3D;
  missileFlashR: THREE.Mesh;
  opticGlowMat: THREE.MeshStandardMaterial;
  plasmaGlowMat: THREE.MeshStandardMaterial;
  reactorVentMat: THREE.MeshStandardMaterial;
  // Legacy alias hooks kept minimal for easy reference
  leftGun: THREE.Group;
  rightGun: THREE.Group;
  plasmaMount: THREE.Group;
}

export interface EnemyMeshRig {
  group: THREE.Group;
  bodyMaterials: THREE.MeshStandardMaterial[];
  crackMat: THREE.MeshBasicMaterial;
  crackMesh: THREE.Mesh;
  crackCanvas: HTMLCanvasElement;
  crackTex: THREE.CanvasTexture;
  eyeMesh: THREE.Mesh;
  legL?: THREE.Mesh;
  legR?: THREE.Mesh;
  turretHead?: THREE.Group;
  laserLine?: THREE.Line;
  mortarRing?: THREE.Mesh;
  hpBarFill: THREE.Mesh;
  hpBarGroup: THREE.Group;
}

export function createContactShadow(tex: THREE.CanvasTexture, radius: number): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.06;
  return mesh;
}

// Helper to add a box centered at (x, y, z) with optional castShadow
function addPart(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  castShadow = true,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

interface TitanPalette {
  primary: number;
  primaryDark: number;
  secondary: number;
  accent: number;
  kneeAccent: number;
  waist: number;
  pod: number;
  opticColor: number;
  opticEmissive: number;
  ventColor: number;
  ventEmissive: number;
  flashColor: number;
  legSlim: number;
  torsoW: number;
  torsoH: number;
  torsoD: number;
  bicepRightColor?: number;
}

const TITAN_PALETTES: Record<TitanClassId, TitanPalette> = {
  vanguard: {
    primary: 0x5c6b45,
    primaryDark: 0x414c32,
    secondary: 0xdcd5be,
    accent: 0xea8b1a,
    kneeAccent: 0xea8b1a,
    waist: 0x7c2622,
    pod: 0x353b42,
    opticColor: 0x38bdf8,
    opticEmissive: 0x0ea5e9,
    ventColor: 0xff8a1e,
    ventEmissive: 0xd9480f,
    flashColor: 0xffd27a,
    legSlim: 1.0,
    torsoW: 2.52,
    torsoH: 2.38,
    torsoD: 2.24,
  },
  northstar: {
    primary: 0xb58b52,
    primaryDark: 0x7e5f36,
    secondary: 0xd8ccb4,
    accent: 0xf28d18,
    kneeAccent: 0xd9791a,
    waist: 0x343a40,
    pod: 0x3e454d,
    opticColor: 0x60a5fa,
    opticEmissive: 0x2563eb,
    ventColor: 0x38bdf8,
    ventEmissive: 0x0284c7,
    flashColor: 0x7dd3fc,
    legSlim: 0.72,
    torsoW: 2.32,
    torsoH: 2.18,
    torsoD: 2.12,
  },
  scorch: {
    primary: 0xc86228,
    primaryDark: 0x914217,
    secondary: 0xe6dcc4,
    accent: 0xe89b2d,
    kneeAccent: 0x36393d,
    waist: 0x38322d,
    pod: 0x33373b,
    opticColor: 0x93c5fd,
    opticEmissive: 0x3b82f6,
    ventColor: 0xff7b24,
    ventEmissive: 0xea580c,
    flashColor: 0xff9248,
    legSlim: 1.24,
    torsoW: 2.95,
    torsoH: 2.52,
    torsoD: 2.56,
  },
  ronin: {
    primary: 0xe5e3dc,
    primaryDark: 0xc6c3b8,
    secondary: 0x8d2326,
    accent: 0x8d2326,
    kneeAccent: 0x454a50,
    waist: 0x2e3136,
    pod: 0x3a3f46,
    opticColor: 0x60a5fa,
    opticEmissive: 0x2563eb,
    ventColor: 0x38bdf8,
    ventEmissive: 0x0284c7,
    flashColor: 0xfb7185,
    legSlim: 0.78,
    torsoW: 2.28,
    torsoH: 2.22,
    torsoD: 2.04,
  },
  tone: {
    primary: 0xe8e5db,
    primaryDark: 0xc9c3b4,
    secondary: 0xd96824,
    accent: 0xd96824,
    kneeAccent: 0xb83328,
    waist: 0x6e2420,
    pod: 0x2f343a,
    opticColor: 0x38bdf8,
    opticEmissive: 0x0284c7,
    ventColor: 0xf59e0b,
    ventEmissive: 0xd97706,
    flashColor: 0xfde68a,
    legSlim: 0.96,
    torsoW: 2.48,
    torsoH: 2.34,
    torsoD: 2.18,
  },
  legion: {
    primary: 0xb3a07d,
    primaryDark: 0x7c6e55,
    secondary: 0x3e454c,
    accent: 0x4a9ee0,
    kneeAccent: 0xdf7b24,
    waist: 0x32363b,
    pod: 0x353b42,
    opticColor: 0xbae6fd,
    opticEmissive: 0x38bdf8,
    ventColor: 0x38bdf8,
    ventEmissive: 0x0284c7,
    flashColor: 0x93c5fd,
    legSlim: 1.18,
    torsoW: 2.9,
    torsoH: 2.55,
    torsoD: 2.52,
    bicepRightColor: 0x3b76a8,
  },
};

/**
 * Builds any of the 6 articulated Titan classes matching the user's Stage 1/2/3 drawings.
 * All classes share the same linked PlayerMechRig joint hierarchy and exact ground contact at y=0.
 */
export function buildPlayerMechRig(
  textures: ProceduralTexturePack,
  titanClass: TitanClassId = 'vanguard',
): PlayerMechRig {
  const pal = TITAN_PALETTES[titanClass] ?? TITAN_PALETTES.vanguard;
  const slim = pal.legSlim;
  const tw = pal.torsoW;
  const th = pal.torsoH;
  const td = pal.torsoD;

  const matPrimary = new THREE.MeshStandardMaterial({
    color: pal.primary,
    roughness: 0.6,
    metalness: 0.32,
  });
  const matPrimaryDark = new THREE.MeshStandardMaterial({
    color: pal.primaryDark,
    roughness: 0.66,
    metalness: 0.36,
  });
  const matSecondary = new THREE.MeshStandardMaterial({
    color: pal.secondary,
    roughness: 0.56,
    metalness: 0.24,
  });
  const matAccent = new THREE.MeshStandardMaterial({
    color: pal.accent,
    roughness: 0.42,
    metalness: 0.28,
  });
  const matKnee = new THREE.MeshStandardMaterial({
    color: pal.kneeAccent,
    roughness: 0.44,
    metalness: 0.3,
  });
  const matDark = new THREE.MeshStandardMaterial({
    color: 0x232629,
    roughness: 0.44,
    metalness: 0.72,
  });
  const matSteel = new THREE.MeshStandardMaterial({
    color: 0x50575e,
    roughness: 0.38,
    metalness: 0.76,
  });
  const matWaist = new THREE.MeshStandardMaterial({
    color: pal.waist,
    roughness: 0.48,
    metalness: 0.45,
  });
  const matPodSlate = new THREE.MeshStandardMaterial({
    color: pal.pod,
    roughness: 0.5,
    metalness: 0.6,
  });
  const matBronze = new THREE.MeshStandardMaterial({
    color: 0xa47944,
    roughness: 0.42,
    metalness: 0.55,
  });
  const matOliveGun = new THREE.MeshStandardMaterial({
    color: 0x82845d,
    roughness: 0.58,
    metalness: 0.36,
  });
  const matRightBicep = pal.bicepRightColor
    ? new THREE.MeshStandardMaterial({ color: pal.bicepRightColor, roughness: 0.5, metalness: 0.38 })
    : matPrimary;

  const opticGlowMat = new THREE.MeshStandardMaterial({
    color: pal.opticColor,
    emissive: pal.opticEmissive,
    emissiveIntensity: 1.85,
    roughness: 0.12,
    metalness: 0.2,
  });
  const plasmaGlowMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.2,
  });
  const reactorVentMat = new THREE.MeshStandardMaterial({
    color: pal.ventColor,
    emissive: pal.ventEmissive,
    emissiveIntensity: 0.65,
    roughness: 0.34,
    metalness: 0.3,
  });
  const matHeadlight = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });

  const root = new THREE.Group();
  root.add(createContactShadow(textures.contactShadow, titanClass === 'scorch' || titanClass === 'legion' ? 4.2 : 3.7));

  const pelvis = new THREE.Group();
  root.add(pelvis);

  // ---------- PELVIS & WAIST COLLAR ----------
  const pelvW = 2.15 + slim * 0.32;
  addPart(pelvis, pelvW, 0.94, 1.88, matDark, 0, 3.38, -0.05);
  addPart(pelvis, pelvW + 0.58, 0.44, 2.12, matPrimary, 0, 3.74, -0.04);
  addPart(pelvis, pelvW + 0.64, 0.18, 1.38, matSecondary, 0, 3.8, -0.35, 0, 0, 0, false);
  addPart(pelvis, pelvW - 0.28, 0.82, 0.82, matPrimaryDark, 0, 3.45, 1.02, 0.22);

  // Articulated Front Skirt Apron
  const frontSkirt = new THREE.Group();
  frontSkirt.position.set(0, 3.68, -1.04);
  if (titanClass === 'northstar' || titanClass === 'ronin') {
    // Sleek open front roll-bar skirt (matches Stryder & Blade drawings!)
    addPart(frontSkirt, 0.96, 0.82, 0.32, matSecondary, 0, -0.38, -0.1, 0.14);
    addPart(frontSkirt, 0.92, 0.16, 0.14, matDark, 0, -0.92, -0.12, 0.14, 0, 0, false);
    addPart(frontSkirt, 0.12, 0.56, 0.12, matDark, -0.44, -0.68, -0.12, 0.14, 0, 0, false);
    addPart(frontSkirt, 0.12, 0.56, 0.12, matDark, 0.44, -0.68, -0.12, 0.14, 0, 0, false);
  } else {
    addPart(frontSkirt, 1.12 * Math.min(1.15, slim), 1.16, 0.56, matSecondary, 0, -0.52, -0.14, 0.12);
    addPart(frontSkirt, 1.18 * Math.min(1.15, slim), 0.46, 0.62, matPrimary, 0, -0.92, -0.22, 0.18);
    addPart(frontSkirt, 0.55, 0.24, 0.14, matDark, 0, -0.24, -0.44, 0.12, 0, 0, false);
  }
  pelvis.add(frontSkirt);

  const hipOffsetX = titanClass === 'scorch' || titanClass === 'legion' ? 1.72 : titanClass === 'northstar' || titanClass === 'ronin' ? 1.44 : 1.56;
  [-1, 1].forEach((side) => {
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.95, 14), matDark);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(side * (hipOffsetX - 0.34), 3.36, -0.08);
    pelvis.add(axle);
  });

  // ---------- 3-SEGMENT REVERSE-JOINT (DIGITIGRADE) LEGS ----------
  const createTitanLeg = (isLeft: boolean): TitanLegRig => {
    const side = isLeft ? -1 : 1;
    const hip = new THREE.Group();
    hip.position.set(side * hipOffsetX, 3.40, -0.10);

    // Armored hip drum + accent arch
    const hipDrumR = 0.56 + slim * 0.12;
    const hipDrum = new THREE.Mesh(new THREE.CylinderGeometry(hipDrumR, hipDrumR, 0.78 + slim * 0.12, 16), matPrimary);
    hipDrum.rotation.z = Math.PI / 2;
    hipDrum.castShadow = true;
    hip.add(hipDrum);
    const hipDrumCap = new THREE.Mesh(new THREE.CylinderGeometry(hipDrumR * 0.72, hipDrumR * 0.72, 0.86 + slim * 0.12, 14), matPrimaryDark);
    hipDrumCap.rotation.z = Math.PI / 2;
    hip.add(hipDrumCap);
    const hipArch = new THREE.Mesh(
      new THREE.TorusGeometry(hipDrumR * 0.94, 0.12, 8, 14, Math.PI * 0.72),
      matAccent,
    );
    hipArch.rotation.y = Math.PI / 2;
    hipArch.rotation.z = -0.35;
    hipArch.position.x = side * 0.15;
    hip.add(hipArch);

    // Thigh segment (length 1.55 along local -Y)
    addPart(hip, 0.94 * slim, 1.55, 1.12 * slim, matPrimary, 0, -0.78, 0.02);
    addPart(hip, 1.0 * slim, 0.58, 1.18 * slim, matSecondary, side * 0.02, -1.04, -0.02);
    addPart(hip, 0.24, 1.24, 0.72 * slim, matDark, -side * (0.42 * slim), -0.74, 0.16, 0, 0, 0, false);

    // Knee pivot
    const knee = new THREE.Group();
    knee.position.set(0, -1.55, 0);
    const kneeAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.84 * slim, 12), matDark);
    kneeAxle.rotation.z = Math.PI / 2;
    knee.add(kneeAxle);

    if (titanClass === 'northstar') {
      // Signature spiked Stryder knee cap!
      addPart(knee, 0.62, 0.62, 0.5, matKnee, 0, 0.04, -0.46, 0.16);
      [-0.18, 0, 0.18].forEach((sx) => {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.38, 6), matSteel);
        spike.rotation.x = -Math.PI / 2 + 0.16;
        spike.position.set(sx, 0.08, -0.82);
        knee.add(spike);
      });
    } else if (titanClass === 'scorch' || titanClass === 'legion') {
      // Heavy armored box shin guard & side bumper
      addPart(knee, 1.02 * slim, 0.86, 0.68, matKnee, 0, 0.04, -0.58, 0.12);
      addPart(knee, 0.68, 0.52, 0.18, matAccent, 0, 0.08, -0.94, 0.12, 0, 0, false);
    } else {
      addPart(knee, 0.84 * slim, 0.78, 0.6, matKnee, 0, 0.04, -0.56, 0.16);
      addPart(knee, 0.52 * slim, 0.48, 0.14, matAccent, 0, 0.04, -0.88, 0.16, 0, 0, false);
    }

    // Reverse-shin upper segment (length 1.12 along local -Y)
    addPart(knee, 0.72 * slim, 1.12, 0.82 * slim, titanClass === 'scorch' ? matDark : matPrimary, 0, -0.56, 0.0);
    addPart(knee, 0.76 * slim, 0.36, 0.52 * slim, matSteel, 0, -0.58, 0.26, 0, 0, 0, false);

    // Hock pivot
    const hock = new THREE.Group();
    hock.position.set(0, -1.12, 0);
    const hockAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.68 * slim, 12), matDark);
    hockAxle.rotation.z = Math.PI / 2;
    hock.add(hockAxle);
    addPart(hock, 0.4 * slim, 0.4, 0.44, matPrimaryDark, 0, 0.08, 0.24, 0, 0, 0, false);

    // Lower shin (length 1.18 along local -Y)
    addPart(hock, 0.6 * slim, 1.18, 0.66 * slim, matPrimary, 0, -0.59, 0.0);
    addPart(hock, 0.66 * slim, 0.3, 0.72 * slim, titanClass === 'scorch' ? matKnee : matSecondary, 0, -0.94, 0.0);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.1, 8), matSteel);
    rod.position.set(0, -0.56, 0.36 * slim);
    hock.add(rod);

    // Ankle pivot (rests at world y = 0.214 -> claw sole flush at y = 0.000!)
    const ankle = new THREE.Group();
    ankle.position.set(0, -1.18, 0);
    const ankleBall = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.58 * slim, 10), matDark);
    ankleBall.rotation.z = Math.PI / 2;
    ankle.add(ankleBall);

    // 3-toe articulated gunmetal claw foot (bottom strictly at local y = -0.214)
    addPart(ankle, 0.68 * Math.min(1.18, Math.max(0.86, slim)), 0.22, 0.86, matDark, 0, -0.104, -0.02);
    addPart(ankle, 0.32, 0.16, 0.86, matDark, -0.34, -0.134, -0.54, 0, 0.22);
    addPart(ankle, 0.32, 0.16, 0.86, matDark, 0.34, -0.134, -0.54, 0, -0.22);
    addPart(ankle, 0.28, 0.14, 0.56, matSteel, 0, -0.144, -0.58);
    addPart(ankle, 0.66, 0.18, 0.56, matDark, 0, -0.124, 0.58);

    // Default stance matching drawings
    hip.rotation.x = 0.52;
    knee.rotation.x = -1.34;
    hock.rotation.x = 1.24;
    ankle.rotation.x = -0.42;

    hock.add(ankle);
    knee.add(hock);
    hip.add(knee);
    pelvis.add(hip);
    return { hip, knee, hock, ankle };
  };

  const leftLeg = createTitanLeg(true);
  const rightLeg = createTitanLeg(false);

  // ---------- ABDOMEN & HYDRAULIC SPINE ----------
  const abdomen = new THREE.Group();
  abdomen.position.set(0, 3.88, -0.04);
  const spineCore = new THREE.Mesh(new THREE.CylinderGeometry(0.68 * Math.min(1.15, slim), 0.8 * Math.min(1.15, slim), 1.0, 12), matDark);
  spineCore.position.y = 0.35;
  spineCore.castShadow = true;
  abdomen.add(spineCore);
  [
    [-0.78, -0.34, 0.14],
    [0.78, -0.34, -0.14],
    [-0.86, 0.22, 0.08],
    [0.86, 0.22, -0.08],
  ].forEach(([px, pz, tiltZ]) => {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.92, 8), matWaist);
    cyl.position.set(px, 0.36, pz);
    cyl.rotation.z = tiltZ;
    abdomen.add(cyl);
  });
  pelvis.add(abdomen);

  // ---------- INDEPENDENT WAIST TURRET & CLASS-SPECIFIC TORSO ----------
  const waistPivot = new THREE.Group();
  waistPivot.position.set(0, 4.42, -0.04);
  pelvis.add(waistPivot);

  const torso = new THREE.Group();
  waistPivot.add(torso);

  // Core hull block
  addPart(torso, tw, th, td, matDark, 0, 1.24, 0.0);

  const headOptic = new THREE.Group();

  if (titanClass === 'northstar') {
    // STRYDER / NORTHSTAR: Rounded oval dome chest with large glowing blue circular optic!
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.36, 18, 16), matPrimary);
    dome.scale.set(0.95, 1.08, 0.94);
    dome.position.set(0, 1.56, -0.58);
    dome.castShadow = true;
    torso.add(dome);
    // Bold safety-orange belly band wrapping lower dome
    const bellyBand = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.18, 0.42, 18), matAccent);
    bellyBand.position.set(0, 1.22, -0.58);
    bellyBand.scale.set(1.06, 1, 0.96);
    torso.add(bellyBand);
    // Top roof hatch bar
    addPart(torso, 1.48, 0.36, 1.22, matSecondary, 0, 2.74, -0.18, 0.32);
    addPart(torso, 0.68, 0.1, 0.24, opticGlowMat, 0, 2.94, -0.56, 0.32, 0, 0, false);

    // Side cheek frame panels
    addPart(torso, 0.46, 1.72, 1.22, matSecondary, -1.16, 1.48, -0.35, 0, 0, 0.1);
    addPart(torso, 0.46, 1.72, 1.22, matSecondary, 1.16, 1.48, -0.35, 0, 0, -0.1);

    // Large glowing circular optic recessed right into front of the dome
    headOptic.position.set(0, 1.56, -1.68);
    const outerRing = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.72, 0.28, 22), matDark);
    outerRing.rotation.x = Math.PI / 2;
    headOptic.add(outerRing);
    const midRing = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.08, 10, 22), opticGlowMat);
    midRing.position.z = -0.14;
    headOptic.add(midRing);
    const coreEye = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 18), opticGlowMat);
    coreEye.rotation.x = Math.PI / 2;
    coreEye.position.z = -0.1;
    headOptic.add(coreEye);
    addPart(headOptic, 0.1, 0.42, 0.06, matDark, 0, 0, -0.22, 0, 0, 0, false);
    torso.add(headOptic);
  } else if (titanClass === 'scorch') {
    // SCORCH / FURNACE: Heavy burnt-orange faceted armor + cream center shield + multi-port cluster eye!
    addPart(torso, 2.86, 0.92, 0.78, matPrimary, 0, 0.56, -1.26, -0.14);
    addPart(torso, 2.94, 1.38, 0.76, matPrimary, 0, 1.56, -1.28, -0.06);
    // Cream-ivory octagonal front cockpit shield panel
    addPart(torso, 1.66, 1.68, 0.34, matSecondary, 0, 1.58, -1.58, -0.05);
    addPart(torso, 1.18, 0.32, 0.36, matPrimaryDark, 0, 2.52, -1.32, 0.36);
    addPart(torso, 2.52, 0.62, 1.85, matPrimary, 0, 2.74, -0.44, 0.44);
    // Heavy side shoulder cheek armor
    addPart(torso, 0.66, 1.92, 1.68, matPrimary, -1.42, 1.6, -0.46, 0, 0, 0.1);
    addPart(torso, 0.66, 1.92, 1.68, matPrimary, 1.42, 1.6, -0.46, 0, 0, -0.1);

    // Recessed hexagonal multi-port blue-white optic cluster!
    headOptic.position.set(0, 1.68, -1.78);
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.6, 0.24, 6), matDark);
    bezel.rotation.x = Math.PI / 2;
    headOptic.add(bezel);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 8), opticGlowMat);
      dot.position.set(Math.cos(a) * 0.24, Math.sin(a) * 0.24, -0.14);
      headOptic.add(dot);
    }
    const centerDot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), matHeadlight);
    centerDot.position.set(0, 0, -0.16);
    headOptic.add(centerDot);
    torso.add(headOptic);
  } else if (titanClass === 'ronin') {
    // RONIN / BLADE: Sleek white-ivory hull with dark crimson stripes & vertical glowing blue slit optic!
    addPart(torso, 2.18, 0.78, 0.62, matPrimary, 0, 0.56, -1.04, -0.14);
    addPart(torso, 2.26, 1.46, 0.7, matPrimary, 0, 1.48, -1.08, -0.06);
    // Signature dark crimson side diagonal stripes
    addPart(torso, 0.42, 1.68, 1.54, matSecondary, -1.04, 1.52, -0.38, 0, 0, 0.14);
    addPart(torso, 0.42, 1.68, 1.54, matSecondary, 1.04, 1.52, -0.38, 0, 0, -0.14);
    addPart(torso, 1.72, 0.56, 1.58, matPrimary, 0, 2.54, -0.36, 0.46);
    addPart(torso, 0.46, 0.1, 1.38, matSecondary, -0.62, 2.66, -0.34, 0.46, 0, 0, false);
    addPart(torso, 0.46, 0.1, 1.38, matSecondary, 0.62, 2.66, -0.34, 0.46, 0, 0, false);

    // Sleek vertical glowing blue slit optic housing
    headOptic.position.set(0, 1.56, -1.48);
    addPart(headOptic, 0.86, 0.96, 0.42, matDark, 0, 0, 0.08);
    addPart(headOptic, 0.62, 0.76, 0.22, matSteel, 0, 0, -0.08);
    addPart(headOptic, 0.22, 0.52, 0.14, opticGlowMat, 0, 0, -0.2, 0, 0, 0, false);
    torso.add(headOptic);
  } else if (titanClass === 'tone') {
    // TONE / TRACKER: White-ivory boxy hull with burnt-orange racing stripes & round blue optic!
    addPart(torso, 2.34, 0.72, 0.62, matPrimary, 0, 0.5, -1.12, -0.12);
    addPart(torso, 2.48, 1.44, 0.72, matPrimary, 0, 1.44, -1.18, -0.06);
    // Bold vertical burnt-orange racing stripe up the forehead hatch!
    addPart(torso, 0.54, 0.56, 1.62, matAccent, 0, 2.62, -0.44, 0.46);
    addPart(torso, 1.98, 0.58, 1.64, matPrimary, 0, 2.58, -0.42, 0.46);
    // Side orange flank accents
    addPart(torso, 0.46, 1.56, 1.24, matPrimary, -1.16, 1.42, -0.36, 0, 0, 0.08);
    addPart(torso, 0.46, 1.56, 1.24, matPrimary, 1.16, 1.42, -0.36, 0, 0, -0.08);
    addPart(torso, 0.52, 0.34, 0.68, matAccent, -1.2, 1.72, -0.82, 0, 0, 0.08, false);
    addPart(torso, 0.52, 0.34, 0.68, matAccent, 1.2, 1.72, -0.82, 0, 0, -0.08, false);

    // Glowing blue circular optic eye
    headOptic.position.set(0, 1.74, -1.56);
    const lensRim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.24, 18), matDark);
    lensRim.rotation.x = Math.PI / 2;
    headOptic.add(lensRim);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.26, 18), opticGlowMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.z = -0.04;
    headOptic.add(lens);
    torso.add(headOptic);
  } else if (titanClass === 'legion') {
    // LEGION / BULWARK: Tan-camo bulky angled chest with DUAL glowing blue-white eyes & blue chest vent matrix!
    addPart(torso, 2.82, 0.88, 0.74, matSecondary, 0, 0.58, -1.22, -0.14);
    addPart(torso, 2.88, 1.52, 0.78, matPrimary, 0, 1.62, -1.24, -0.06);
    addPart(torso, 2.38, 0.66, 1.82, matPrimary, 0, 2.74, -0.44, 0.44);
    addPart(torso, 0.56, 0.14, 0.48, opticGlowMat, 0, 2.94, -0.78, 0.44, 0, 0, false);
    // Tan camo side flanks with dark slate trim
    addPart(torso, 0.64, 1.88, 1.58, matSecondary, -1.38, 1.56, -0.44, 0, 0, 0.08);
    addPart(torso, 0.64, 1.88, 1.58, matSecondary, 1.38, 1.56, -0.44, 0, 0, -0.08);

    // Lower chest glowing BLUE vent matrix (signature Legion front!)
    addPart(torso, 1.24, 0.76, 0.24, matDark, 0, 0.92, -1.62);
    for (let cx = -1; cx <= 1; cx++) {
      for (let cy = 0; cy < 2; cy++) {
        addPart(torso, 0.26, 0.2, 0.1, opticGlowMat, cx * 0.34, 0.78 + cy * 0.28, -1.74, 0, 0, 0, false);
      }
    }

    // Dual glowing white-blue eye headlights inside recessed brow
    headOptic.position.set(0, 1.94, -1.62);
    addPart(headOptic, 1.56, 0.66, 0.42, matDark, 0, 0, 0.06);
    [-0.44, 0.44].forEach((ex) => {
      addPart(headOptic, 0.44, 0.22, 0.18, opticGlowMat, ex, 0.02, -0.16, 0, 0, 0, false);
    });
    torso.add(headOptic);
  } else {
    // VANGUARD (exact Stage 1/2/3 olive-sage + ivory + orange + cyan optic camera pod!)
    addPart(torso, 2.28, 0.72, 0.62, matSecondary, 0, 0.48, -1.16, -0.14);
    addPart(torso, 2.48, 1.06, 0.72, matPrimary, 0, 1.18, -1.24, -0.08);
    addPart(torso, 0.56, 1.78, 1.44, matSecondary, -1.14, 1.56, -0.58, 0, 0, 0.12);
    addPart(torso, 0.56, 1.78, 1.44, matSecondary, 1.14, 1.56, -0.58, 0, 0, -0.12);
    addPart(torso, 0.62, 1.62, 1.18, matPrimary, -1.22, 1.38, -0.34, 0, 0, 0.1);
    addPart(torso, 0.62, 1.62, 1.18, matPrimary, 1.22, 1.38, -0.34, 0, 0, -0.1);

    [-0.78, 0.78].forEach((hx) => {
      addPart(torso, 0.42, 0.24, 0.42, matAccent, hx, 1.58, -1.52, 0.14, hx < 0 ? 0.25 : -0.25);
    });

    addPart(torso, 2.02, 0.68, 1.74, matPrimary, 0, 2.66, -0.44, 0.48);
    addPart(torso, 1.88, 0.42, 1.15, matPrimaryDark, 0, 2.86, 0.42, 0.08);
    addPart(torso, 0.78, 0.12, 0.26, opticGlowMat, 0, 2.94, -0.68, 0.48, 0, 0, false);

    const hl1 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 10), matHeadlight);
    hl1.rotation.x = Math.PI / 2;
    hl1.position.set(1.18, 2.26, -1.28);
    torso.add(hl1);
    const hl2 = hl1.clone();
    hl2.position.y = 2.0;
    torso.add(hl2);

    const roofDome = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.34, 12), matPrimaryDark);
    roofDome.position.set(-0.92, 3.04, 0.22);
    torso.add(roofDome);
    const roofEye = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), opticGlowMat);
    roofEye.position.set(-0.92, 3.08, 0.02);
    torso.add(roofEye);

    headOptic.position.set(0, 1.98, -1.44);
    addPart(headOptic, 1.12, 0.88, 0.56, matDark, 0, 0, 0.16);
    addPart(headOptic, 0.84, 0.64, 0.72, matSteel, 0, -0.02, -0.22);
    addPart(headOptic, 0.92, 0.2, 0.52, matDark, 0, 0.24, -0.2);
    const lensRim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.16, 16), matDark);
    lensRim.rotation.x = Math.PI / 2;
    lensRim.position.set(0, -0.03, -0.56);
    headOptic.add(lensRim);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.18, 16), opticGlowMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, -0.03, -0.58);
    headOptic.add(lens);
    torso.add(headOptic);
  }

  // ---------- SIDE SHOULDER INTAKES / EXHAUST FINS / THRUSTERS ----------
  [-1, 1].forEach((side) => {
    const pod = new THREE.Group();
    const sx = side * (tw * 0.5 + 0.42);
    pod.position.set(sx, 2.28, 0.36);

    if (titanClass === 'scorch') {
      // Wide swept-back sloped burnt-orange thermal shoulder vents!
      addPart(pod, 1.38, 0.96, 2.38, matPrimary, side * 0.24, 0.14, 0.08, 0, 0, -side * 0.18);
      addPart(pod, 0.98, 0.64, 0.24, matDark, side * 0.32, 0.08, -1.12, 0, 0, -side * 0.18);
      addPart(pod, 0.72, 0.46, 0.12, reactorVentMat, side * 0.32, 0.08, -1.24, 0, 0, -side * 0.18, false);
      addPart(pod, 0.22, 0.58, 1.48, matDark, side * 0.96, 0.08, 0.12, 0, 0, -side * 0.18, false);
    } else if (titanClass === 'legion') {
      // Bulky sloped slate shoulder thruster blocks with glowing BLUE side vents!
      addPart(pod, 1.34, 1.06, 2.18, matSecondary, side * 0.22, 0.16, 0.14, 0.08, 0, -side * 0.12);
      addPart(pod, 0.92, 0.62, 0.24, matDark, side * 0.24, 0.16, -0.96, 0, 0, -side * 0.12);
      addPart(pod, 0.68, 0.38, 0.14, opticGlowMat, side * 0.24, 0.16, -1.08, 0, 0, -side * 0.12, false);
      addPart(pod, 0.2, 0.5, 1.15, matPrimary, side * 0.9, 0.2, 0.22, 0, 0, -side * 0.12, false);
    } else if (titanClass === 'ronin') {
      // Sleek rounded shoulder cuffs + dorsal blade fins
      addPart(pod, 0.78, 0.96, 1.72, matPrimary, 0, -0.08, 0.05);
      addPart(pod, 0.24, 0.78, 1.1, matSecondary, side * 0.42, -0.08, 0.15, 0, 0, -side * 0.1);
      // Twin short angled rear blade fins
      addPart(pod, 0.18, 1.55, 0.52, matPrimary, -side * 0.08, 1.18, 0.78, -0.45, 0, -side * 0.24);
      addPart(pod, 0.2, 0.55, 0.54, matSecondary, -side * 0.08, 1.58, 0.96, -0.45, 0, -side * 0.24, false);
    } else {
      // Vanguard / Stryder / Tone signature vertical intake pods with glowing radiators
      addPart(pod, 0.94, 1.12, 2.12, matPrimary, 0, 0, 0);
      addPart(pod, 1.0, 0.7, 0.92, matSecondary, 0, -0.18, 0.68);
      addPart(pod, 0.84, 0.26, 1.54, matPrimaryDark, 0, 0.64, 0.18);
      addPart(pod, 0.74, 0.98, 0.22, titanClass === 'tone' ? matDark : matAccent, 0, 0, -1.1);
      addPart(pod, 0.52, 0.78, 0.26, matDark, 0, 0, -1.12);
      addPart(pod, 0.4, 0.64, 0.12, reactorVentMat, 0, 0, -1.18, 0, 0, 0, false);
    }
    torso.add(pod);
  });

  // ---------- DORSAL REACTOR PACK & CLASS-SPECIFIC GEAR ----------
  addPart(torso, tw * 0.84, 1.62, 1.02, matDark, 0, 1.56, td * 0.5 + 0.32);
  addPart(torso, tw * 0.72, 0.24, 0.9, matPrimaryDark, 0, 2.4, td * 0.5 + 0.3);
  addPart(torso, 1.12, 1.32, 0.72, matPodSlate, 0.52, 1.98, td * 0.5 + 1.04);
  [-0.58, 0.58].forEach((ex) => {
    const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.92, 10), matSteel);
    exh.position.set(ex, 0.72, td * 0.5 + 0.62);
    exh.rotation.x = 0.78;
    torso.add(exh);
  });
  addPart(torso, 0.92, 0.84, 0.16, reactorVentMat, -0.35, 1.48, td * 0.5 + 0.86, 0, 0, 0, false);
  for (let i = 0; i < 3; i++) {
    addPart(torso, 1.04, 0.1, 0.22, matDark, -0.35, 1.2 + i * 0.26, td * 0.5 + 0.92, 0.25, 0, 0, false);
  }

  // Class-specific dorsal antennae / A-frame cranes
  if (titanClass === 'vanguard' || titanClass === 'northstar') {
    const makeLink = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => {
      const p1 = new THREE.Vector3(x1, y1, z1);
      const p2 = new THREE.Vector3(x2, y2, z2);
      const dir = p2.clone().sub(p1);
      const len = dir.length();
      const mid = p1.clone().add(p2).multiplyScalar(0.5);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.2, len, 0.24), matPodSlate);
      bar.position.copy(mid);
      bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      bar.castShadow = true;
      torso.add(bar);
    };
    const aSide = titanClass === 'northstar' ? -1 : 1;
    makeLink(aSide * 1.18, 2.86, 0.82, aSide * 1.0, 4.25, 1.54);
    makeLink(aSide * 1.0, 4.25, 1.54, aSide * 0.84, 2.68, 2.18);
  }
  if (titanClass === 'tone' || titanClass === 'legion') {
    [-0.95, 0.95].forEach((ax) => {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.95, 6), matDark);
      ant.position.set(ax, 3.45, 0.92);
      torso.add(ant);
    });
    if (titanClass === 'tone') {
      addPart(torso, 0.72, 1.48, 0.95, matDark, -1.55, 2.38, 1.18);
    }
  }

  // ---------- TWIN HINGED SECONDARY AUTO-CANNON / MISSILE PODS ----------
  const buildMissilePod = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    const isTallStrut = titanClass === 'vanguard' || titanClass === 'northstar';
    const isCompact = titanClass === 'ronin' || titanClass === 'scorch';
    armPivot.position.set(side * (tw * 0.5 + 0.56), isTallStrut ? 2.82 : 2.68, 0.34);

    if (isTallStrut) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.66, 0.28), matDark);
      strut.position.set(side * 0.42, 0.7, 0.08);
      strut.rotation.z = -side * 0.44;
      strut.castShadow = true;
      armPivot.add(strut);
      const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.48, 8), matSteel);
      brace.position.set(side * 0.32, 0.66, -0.06);
      brace.rotation.z = -side * 0.44;
      armPivot.add(brace);
    } else if (!isCompact) {
      const stub = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.85, 0.26), matDark);
      stub.position.set(side * 0.22, 0.34, 0.04);
      stub.rotation.z = -side * 0.35;
      armPivot.add(stub);
    }

    const podGroup = new THREE.Group();
    if (isTallStrut) {
      podGroup.position.set(side * 0.86, 1.46, -0.04);
    } else if (titanClass === 'ronin') {
      podGroup.position.set(side * 0.02, 0.72, -0.34);
    } else if (titanClass === 'scorch') {
      podGroup.position.set(side * 0.44, 0.54, -0.22);
    } else {
      podGroup.position.set(side * 0.46, 0.62, -0.26);
    }

    const podW = titanClass === 'ronin' ? 0.62 : titanClass === 'northstar' ? 1.18 : 1.48;
    const podH = titanClass === 'northstar' ? 0.96 : titanClass === 'ronin' ? 0.52 : 0.56;
    addPart(podGroup, podW * 0.62, 0.22, 0.74, titanClass === 'vanguard' ? matWaist : matDark, 0, -0.22, 0.04);
    addPart(podGroup, podW, podH, 1.02, matPodSlate, 0, 0.14, 0);
    addPart(podGroup, podW - 0.1, podH - 0.12, 0.14, matDark, 0, 0.14, -0.48);

    // Launch tube glow cells
    const cols = titanClass === 'ronin' ? 1 : titanClass === 'northstar' ? 2 : 4;
    const rows = titanClass === 'ronin' ? 1 : 2;
    for (let cx = 0; cx < cols; cx++) {
      for (let cy = 0; cy < rows; cy++) {
        const hole = new THREE.Mesh(
          new THREE.BoxGeometry(cols === 1 ? 0.34 : 0.26, 0.14, 0.08),
          (cx === Math.floor(cols / 2) || cols <= 2) ? plasmaGlowMat : matSteel,
        );
        const startX = cols === 1 ? 0 : -((cols - 1) * 0.3) / 2;
        const startY = rows === 1 ? 0.14 : 0.04 + cy * 0.22;
        hole.position.set(startX + cx * 0.3, startY, -0.56);
        podGroup.add(hole);
      }
    }

    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 0.14, -0.78);
    podGroup.add(muzzle);

    const flash = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.72, 0),
      new THREE.MeshBasicMaterial({
        color: pal.flashColor,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    flash.position.set(0, 0.14, -0.92);
    flash.visible = false;
    podGroup.add(flash);

    armPivot.add(podGroup);
    torso.add(armPivot);
    return { armPivot, podGroup, muzzle, flash };
  };

  const podL = buildMissilePod(-1);
  const podR = buildMissilePod(1);

  // ---------- LINKED ARMS ----------
  const armOffsetX = tw * 0.5 + 0.72;
  const buildTitanArm = (side: -1 | 1): TitanArmRig => {
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.56, 16), matSteel);
    collar.rotation.z = Math.PI / 2;
    collar.position.set(side * (tw * 0.5 + 0.16), 1.56, 0.12);
    torso.add(collar);
    const innerRing = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.76, 14), matDark);
    innerRing.rotation.z = Math.PI / 2;
    innerRing.position.set(side * (tw * 0.5 + 0.38), 1.56, 0.12);
    torso.add(innerRing);

    const shoulder = new THREE.Group();
    shoulder.position.set(side * armOffsetX, 1.56, 0.12);
    shoulder.add(new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 12), matSteel));

    const bicepMat = side > 0 ? matRightBicep : matPrimary;
    addPart(shoulder, 0.84, 1.36, 0.9, bicepMat, side * 0.18, -0.78, 0);
    addPart(shoulder, 0.28, 0.82, 0.84, matAccent, side * 0.62, -0.62, -0.02);
    addPart(shoulder, 0.88, 0.32, 0.94, matSecondary, side * 0.18, -1.16, 0);

    const elbow = new THREE.Group();
    elbow.position.set(side * 0.18, -1.48, 0);
    const ePin = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.74, 12), matDark);
    ePin.rotation.z = Math.PI / 2;
    elbow.add(ePin);

    addPart(elbow, 0.74, 1.34, 0.8, titanClass === 'legion' && side < 0 ? matSecondary : matPrimary, 0, -0.74, 0);
    addPart(elbow, 0.78, 0.36, 0.84, matSecondary, 0, -1.22, 0);
    addPart(elbow, 0.24, 0.7, 0.64, matAccent, side * 0.4, -0.62, -0.06);
    addPart(elbow, 0.22, 0.88, 0.4, matDark, 0, -0.58, 0.46, 0, 0, 0, false);

    const wrist = new THREE.Group();
    wrist.position.set(0, -1.48, 0);
    addPart(wrist, 0.44, 0.36, 0.54, matSteel, 0, -0.18, 0);
    addPart(wrist, 0.46, 0.28, 0.4, matSecondary, side * 0.08, -0.22, 0.08, 0, 0, 0, false);
    for (let f = 0; f < 4; f++) {
      addPart(wrist, 0.1, 0.32, 0.13, matDark, side * -0.18, -0.44, -0.2 + f * 0.13, 0, 0, side * 0.45, false);
    }
    addPart(wrist, 0.13, 0.22, 0.13, matDark, side * 0.2, -0.34, -0.26, -0.45, 0, 0, false);

    elbow.add(wrist);
    shoulder.add(elbow);
    torso.add(shoulder);
    return { shoulder, elbow, wrist };
  };

  const rightArm = buildTitanArm(1);
  const leftArm = buildTitanArm(-1);

  // ---------- CLASS-SPECIFIC PRIMARY WEAPON LINKED TO RIGHT WRIST ----------
  const rifleGroup = new THREE.Group();
  rifleGroup.position.set(-0.08, -0.36, -0.05);
  let barrelSpinner: THREE.Object3D | undefined;
  let muzzleZ = -3.95;

  if (titanClass === 'northstar') {
    // Dual-Rail Plasma Railgun (long twin parallel magnetic rails + blue charge glow!)
    addPart(rifleGroup, 0.52, 0.72, 2.25, matDark, 0, 0, -0.55);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.76, 12), matPodSlate);
    drum.rotation.z = Math.PI / 2;
    drum.position.set(0, -0.1, -0.82);
    rifleGroup.add(drum);
    // Upper & lower glowing parallel rail blades
    addPart(rifleGroup, 0.28, 0.24, 3.85, matSteel, 0, 0.24, -2.55);
    addPart(rifleGroup, 0.28, 0.24, 3.85, matSteel, 0, -0.22, -2.55);
    addPart(rifleGroup, 0.14, 0.16, 3.4, opticGlowMat, 0, 0.01, -2.4, 0, 0, 0, false);
    // Yellow tip stripe
    addPart(rifleGroup, 0.34, 0.32, 0.32, matAccent, 0, 0.24, -3.55, 0, 0, 0, false);
    // Rear stock frame
    addPart(rifleGroup, 0.34, 0.28, 1.35, matDark, 0, 0.14, 1.05);
    muzzleZ = -4.65;
  } else if (titanClass === 'scorch') {
    // Heavy Thermal Launcher (thick bronze-guarded cannon barrel!)
    addPart(rifleGroup, 0.62, 0.88, 2.55, matDark, 0, 0.04, -0.68);
    addPart(rifleGroup, 0.72, 0.62, 1.68, matBronze, 0, 0.16, -2.18);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 2.25, 14), matPodSlate);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.12, -2.55);
    rifleGroup.add(tube);
    // Signature bronze underslung guard rail truss
    addPart(rifleGroup, 0.44, 0.14, 2.75, matBronze, 0, -0.44, -2.25);
    addPart(rifleGroup, 0.44, 0.42, 0.18, matBronze, 0, -0.26, -3.52);
    // Heat core ring inside muzzle
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.24, 12), reactorVentMat);
    core.rotation.x = Math.PI / 2;
    core.position.set(0, 0.12, -3.65);
    rifleGroup.add(core);
    muzzleZ = -3.88;
  } else if (titanClass === 'ronin') {
    // Triple-Barrel Leadwall Rotary Shotgun with cylindrical drum & truss under-rail!
    addPart(rifleGroup, 0.54, 0.76, 1.9, matDark, 0, 0, -0.42);
    addPart(rifleGroup, 0.62, 0.28, 1.68, matOliveGun, 0, 0.44, -1.05);
    // Big round rotary drum magazine
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.92, 14), matPodSlate);
    drum.rotation.x = Math.PI / 2;
    drum.position.set(0, -0.14, -1.12);
    rifleGroup.add(drum);
    // Underslung truss frame
    addPart(rifleGroup, 0.34, 0.22, 1.88, matDark, 0, -0.58, -2.18);
    // Spinning triple-barrel cluster
    const spinner = new THREE.Group();
    spinner.position.set(0, 0.08, -2.42);
    for (let b = 0; b < 3; b++) {
      const a = (b / 3) * Math.PI * 2 + Math.PI / 2;
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.95, 10), matSteel);
      br.rotation.x = Math.PI / 2;
      br.position.set(Math.cos(a) * 0.22, Math.sin(a) * 0.22, 0);
      spinner.add(br);
    }
    rifleGroup.add(spinner);
    barrelSpinner = spinner;
    muzzleZ = -3.55;
  } else if (titanClass === 'tone') {
    // 40mm Precision Tri-Prong Tracker Rifle with curved top carry-handle!
    addPart(rifleGroup, 0.48, 0.72, 2.38, matDark, 0, 0, -0.62);
    addPart(rifleGroup, 0.54, 0.5, 1.88, matPrimary, 0, 0.18, -1.48);
    // Curved tubular top carry-handle
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.09, 8, 14, Math.PI), matSteel);
    handle.rotation.y = Math.PI / 2;
    handle.position.set(0, 0.46, -0.32);
    rifleGroup.add(handle);
    // Tri-prong open muzzle rail forks
    addPart(rifleGroup, 0.14, 0.12, 1.85, matDark, -0.22, 0.18, -3.15);
    addPart(rifleGroup, 0.14, 0.12, 1.85, matDark, 0.22, 0.18, -3.15);
    addPart(rifleGroup, 0.16, 0.16, 2.05, matSteel, 0, 0.02, -3.28);
    muzzleZ = -4.4;
  } else if (titanClass === 'legion') {
    // Massive Predator Rotary Minigun with huge cylindrical belly ammo drum!
    addPart(rifleGroup, 0.68, 0.92, 2.6, matDark, 0, 0.02, -0.65);
    // Huge vertical-axis cylindrical ammo drum under the receiver!
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 1.05, 16), matPrimary);
    drum.rotation.z = Math.PI / 2;
    drum.position.set(0, -0.78, -0.92);
    drum.castShadow = true;
    rifleGroup.add(drum);
    const drumRim = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.18, 16), matDark);
    drumRim.rotation.z = Math.PI / 2;
    drumRim.position.set(0.46, -0.78, -0.92);
    rifleGroup.add(drumRim);
    const drumCap = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.21, 16), matSteel);
    drumCap.rotation.z = Math.PI / 2;
    drumCap.position.set(0.49, -0.78, -0.92);
    rifleGroup.add(drumCap);
    const drumBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.25, 10), matAccent);
    drumBolt.rotation.z = Math.PI / 2;
    drumBolt.position.set(0.52, -0.78, -0.92);
    rifleGroup.add(drumBolt);
    // Heavy U-handle grip on top
    const topGrip = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.09, 8, 12, Math.PI), matSteel);
    topGrip.rotation.y = Math.PI / 2;
    topGrip.position.set(0, 0.52, -0.65);
    rifleGroup.add(topGrip);
    // Underslung rail guard
    addPart(rifleGroup, 0.48, 0.18, 2.95, matDark, 0, -0.46, -2.55);
    // Spinning 6-barrel rotary cluster!
    const spinner = new THREE.Group();
    spinner.position.set(0, 0.06, -2.72);
    for (let b = 0; b < 6; b++) {
      const a = (b / 6) * Math.PI * 2;
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 2.55, 8), matSteel);
      br.rotation.x = Math.PI / 2;
      br.position.set(Math.cos(a) * 0.28, Math.sin(a) * 0.28, 0);
      spinner.add(br);
    }
    const clamp = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.24, 12), matDark);
    clamp.rotation.x = Math.PI / 2;
    clamp.position.z = 0.25;
    spinner.add(clamp);
    rifleGroup.add(spinner);
    barrelSpinner = spinner;
    muzzleZ = -4.18;
  } else {
    // VANGUARD Heavy XO-16 Rifle with crimson ammo drum & skeletal stock
    addPart(rifleGroup, 0.48, 0.72, 2.35, matDark, 0, 0, -0.62);
    addPart(rifleGroup, 0.34, 0.36, 3.0, matSteel, 0, 0.22, -1.58);
    addPart(rifleGroup, 0.22, 0.22, 3.65, matDark, 0, 0.12, -2.05);
    addPart(rifleGroup, 0.38, 0.46, 1.55, matPodSlate, 0, -0.42, -1.05);
    const ammoDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.62, 12), matWaist);
    ammoDrum.rotation.x = Math.PI / 2;
    ammoDrum.position.set(0.24, -0.34, -0.92);
    ammoDrum.castShadow = true;
    rifleGroup.add(ammoDrum);
    addPart(rifleGroup, 0.26, 0.24, 0.85, matSteel, 0.28, 0.24, -0.42, 0, 0, 0, false);
    addPart(rifleGroup, 0.36, 0.32, 1.45, matDark, 0, 0.16, 1.15);
    addPart(rifleGroup, 0.36, 0.22, 1.15, matPodSlate, 0, -0.42, 1.05, -0.18);
    addPart(rifleGroup, 0.38, 0.82, 0.36, matDark, 0, -0.12, 1.78);
    muzzleZ = -3.95;
  }

  const rifleMuzzle = new THREE.Object3D();
  rifleMuzzle.position.set(0, 0.1, muzzleZ);
  rifleGroup.add(rifleMuzzle);

  const rifleMuzzleFlash = new THREE.Mesh(
    new THREE.OctahedronGeometry(titanClass === 'scorch' ? 0.92 : 0.72, 0),
    new THREE.MeshBasicMaterial({
      color: pal.flashColor,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  rifleMuzzleFlash.position.set(0, 0.1, muzzleZ - 0.15);
  rifleMuzzleFlash.visible = false;
  rifleGroup.add(rifleMuzzleFlash);

  const rifleMuzzleLight = new THREE.PointLight(pal.flashColor, 0, 16);
  rifleMuzzleLight.position.set(0, 0.1, muzzleZ - 0.25);
  rifleGroup.add(rifleMuzzleLight);

  rightArm.wrist.add(rifleGroup);

  return {
    titanClass,
    root,
    pelvis,
    frontSkirt,
    waistPivot,
    torso,
    headOptic,
    leftLeg,
    rightLeg,
    rightArm,
    leftArm,
    rifleGroup,
    rifleMuzzle,
    rifleMuzzleFlash,
    rifleMuzzleLight,
    barrelSpinner,
    missileArmL: podL.armPivot,
    missilePodL: podL.podGroup,
    missileMuzzleL: podL.muzzle,
    missileFlashL: podL.flash,
    missileArmR: podR.armPivot,
    missilePodR: podR.podGroup,
    missileMuzzleR: podR.muzzle,
    missileFlashR: podR.flash,
    opticGlowMat,
    plasmaGlowMat,
    reactorVentMat,
    leftGun: leftArm.elbow,
    rightGun: rightArm.elbow,
    plasmaMount: podR.podGroup,
  };
}

/**
 * Builds composite enemy mech rigs with distinct silhouettes, weapon telegraph emitters,
 * diegetic floating armor bars, and live fractal crack overlay planes.
 */
export function buildEnemyMeshRig(
  type: EnemyArchetype,
  textures: ProceduralTexturePack,
): EnemyMeshRig {
  const group = new THREE.Group();
  const isBoss = type === 'boss';
  const isScout = type === 'scout';
  const isCharger = type === 'charger';

  const shadowRadius = isBoss ? 5.6 : isCharger ? 2.8 : 2.3;
  group.add(createContactShadow(textures.contactShadow, shadowRadius));

  const primaryColor = isBoss ? 0x2c2420 : isScout ? 0x7e2a28 : isCharger ? 0x8d491e : 0x423e39;
  const bodyMat = new THREE.MeshStandardMaterial({
    color: primaryColor,
    roughness: 0.48,
    metalness: 0.56,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1f1e1c,
    roughness: 0.42,
    metalness: 0.72,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: isBoss ? 0xff453a : isCharger ? 0xf59e0b : 0xb93832,
    roughness: 0.36,
    metalness: 0.32,
  });
  const eyeMat = new THREE.MeshBasicMaterial({
    color: isBoss ? 0xff2d20 : isCharger ? 0xffa62b : 0xff3b3b,
  });

  // Live fractal crack overlay decal attached to the front hull
  const crackCanvas = document.createElement('canvas');
  crackCanvas.width = 128;
  crackCanvas.height = 128;
  const crackTex = new THREE.CanvasTexture(crackCanvas);
  crackTex.colorSpace = THREE.SRGBColorSpace;
  const crackMat = new THREE.MeshBasicMaterial({
    map: crackTex,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

  let legL: THREE.Mesh | undefined;
  let legR: THREE.Mesh | undefined;
  let turretHead: THREE.Group | undefined;
  let eyeMesh: THREE.Mesh;
  let crackMesh: THREE.Mesh;
  let laserLine: THREE.Line | undefined;
  let mortarRing: THREE.Mesh | undefined;

  if (isScout) {
    // Fast bipedal flanker silhouette
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.45, 2.2), bodyMat);
    hull.position.y = 2.7;
    hull.castShadow = true;
    group.add(hull);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.72, 1.05), darkMat);
    canopy.position.set(0, 3.05, -0.82);
    canopy.rotation.x = 0.28;
    group.add(canopy);

    eyeMesh = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.26, 0.2), eyeMat);
    eyeMesh.position.set(0, 2.98, -1.32);
    group.add(eyeMesh);

    const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.2, 8), darkMat);
    gun.rotation.x = Math.PI / 2;
    gun.position.set(1.38, 2.45, -1.1);
    group.add(gun);

    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.4, 6), trimMat);
    ant.position.set(-0.9, 3.85, 0.6);
    group.add(ant);

    legL = new THREE.Mesh(new THREE.BoxGeometry(0.58, 2.25, 0.72), darkMat);
    legL.position.set(-0.82, 1.12, 0);
    legL.castShadow = true;
    group.add(legL);

    legR = new THREE.Mesh(new THREE.BoxGeometry(0.58, 2.25, 0.72), darkMat);
    legR.position.set(0.82, 1.12, 0);
    legR.castShadow = true;
    group.add(legR);

    crackMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.4), crackMat);
    crackMesh.position.set(0, 2.65, -1.16);
    crackMesh.rotation.y = Math.PI;
    group.add(crackMesh);
  } else if (isCharger) {
    // Broad ram-prow armored bruiser
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.9, 2.8), bodyMat);
    hull.position.y = 2.55;
    hull.castShadow = true;
    group.add(hull);

    const prow = new THREE.Mesh(new THREE.ConeGeometry(1.85, 1.8, 4), trimMat);
    prow.rotation.x = -Math.PI / 2;
    prow.rotation.z = Math.PI / 4;
    prow.position.set(0, 2.25, -2.05);
    prow.castShadow = true;
    group.add(prow);

    eyeMesh = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.34, 0.22), eyeMat);
    eyeMesh.position.set(0, 3.0, -1.48);
    group.add(eyeMesh);

    const pipeL = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.4, 8), darkMat);
    pipeL.position.set(-1.35, 3.7, 0.85);
    group.add(pipeL);
    const pipeR = pipeL.clone();
    pipeR.position.x = 1.35;
    group.add(pipeR);

    legL = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.1, 1.05), darkMat);
    legL.position.set(-1.05, 1.05, 0);
    legL.castShadow = true;
    group.add(legL);

    legR = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.1, 1.05), darkMat);
    legR.position.set(1.05, 1.05, 0);
    legR.castShadow = true;
    group.add(legR);

    crackMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.7), crackMat);
    crackMesh.position.set(0, 2.6, -1.46);
    crackMesh.rotation.y = Math.PI;
    group.add(crackMesh);
  } else if (isBoss) {
    // GOLIATH COMMAND DREADNOUGHT (Massive Multi-Part Boss)
    const waist = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.9, 1.3, 12), darkMat);
    waist.position.y = 3.9;
    waist.castShadow = true;
    group.add(waist);

    legL = new THREE.Mesh(new THREE.BoxGeometry(1.85, 4.1, 2.2), darkMat);
    legL.position.set(-2.35, 2.05, 0);
    legL.castShadow = true;
    group.add(legL);
    legR = new THREE.Mesh(new THREE.BoxGeometry(1.85, 4.1, 2.2), darkMat);
    legR.position.set(2.35, 2.05, 0);
    legR.castShadow = true;
    group.add(legR);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(5.8, 3.6, 4.4), bodyMat);
    torso.position.y = 6.2;
    torso.castShadow = true;
    group.add(torso);

    const chestTrim = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.72, 4.6), trimMat);
    chestTrim.position.y = 7.65;
    group.add(chestTrim);

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 1), eyeMat);
    core.position.set(0, 6.2, -2.35);
    group.add(core);
    eyeMesh = core;

    // Dual massive arm cannons
    [-3.75, 3.75].forEach((sx) => {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.8, 3.6), darkMat);
      pod.position.set(sx, 6.0, -1.2);
      pod.castShadow = true;
      group.add(pod);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 4.2, 10), bodyMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(sx, 5.95, -4.1);
      group.add(barrel);
    });

    // Dorsal mortar rack
    const rack = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.35, 2.1), darkMat);
    rack.position.set(0, 8.6, 0.8);
    rack.castShadow = true;
    group.add(rack);

    crackMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 3.3), crackMat);
    crackMesh.position.set(0, 6.2, -2.26);
    crackMesh.rotation.y = Math.PI;
    group.add(crackMesh);

    const laserGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 6.2, -2.5),
      new THREE.Vector3(0, 3.2, -55),
    ]);
    laserLine = new THREE.Line(
      laserGeo,
      new THREE.LineBasicMaterial({ color: 0xff2d20, transparent: true, opacity: 0.9 }),
    );
    laserLine.visible = false;
    group.add(laserLine);

    mortarRing = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 5.0, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xff3b3b, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    );
    mortarRing.visible = false;
  } else {
    // Heavy Siege Bastion Turret (armored tripod + targeting laser telegraph)
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 2.15, 1.1, 8), darkMat);
    base.position.y = 0.55;
    base.castShadow = true;
    group.add(base);

    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.45, 2.4), trimMat);
      strut.position.set(Math.sin(a) * 1.45, 0.25, Math.cos(a) * 1.45);
      strut.rotation.y = a;
      group.add(strut);
    }

    turretHead = new THREE.Group();
    turretHead.position.y = 2.05;
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.45, 2.35), bodyMat);
    body.castShadow = true;
    turretHead.add(body);

    const shieldL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.6, 1.8), darkMat);
    shieldL.position.set(-1.32, 0.05, -0.3);
    turretHead.add(shieldL);
    const shieldR = shieldL.clone();
    shieldR.position.x = 1.32;
    turretHead.add(shieldR);

    eyeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 10), eyeMat);
    eyeMesh.position.set(0, 0.1, -1.18);
    turretHead.add(eyeMesh);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 2.6, 10), darkMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, -0.22, -1.8);
    turretHead.add(barrel);

    // Targeting telegraph laser sightline
    const laserGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.1, -1.5),
      new THREE.Vector3(0, 0.1, -60),
    ]);
    laserLine = new THREE.Line(
      laserGeo,
      new THREE.LineBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.9 }),
    );
    laserLine.visible = false;
    turretHead.add(laserLine);

    group.add(turretHead);

    crackMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.4), crackMat);
    crackMesh.position.set(0, 2.05, -1.24);
    crackMesh.rotation.y = Math.PI;
    group.add(crackMesh);
  }

  // Diegetic floating micro-health bar (compact, crisp)
  const hpBarGroup = new THREE.Group();
  hpBarGroup.position.y = isBoss ? 10.6 : 4.4;
  const barW = isBoss ? 6.0 : 2.6;
  const barH = isBoss ? 0.34 : 0.2;
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(barW, barH),
    new THREE.MeshBasicMaterial({ color: 0x14110f, side: THREE.DoubleSide }),
  );
  hpBarGroup.add(bg);
  const hpBarFill = new THREE.Mesh(
    new THREE.PlaneGeometry(barW - 0.1, barH - 0.06),
    new THREE.MeshBasicMaterial({ color: isBoss ? 0xff453a : 0xff6b2b, side: THREE.DoubleSide }),
  );
  hpBarFill.position.z = 0.02;
  hpBarGroup.add(hpBarFill);
  group.add(hpBarGroup);

  return {
    group,
    bodyMaterials: [bodyMat, trimMat],
    crackMat,
    crackMesh,
    crackCanvas,
    crackTex,
    eyeMesh,
    legL,
    legR,
    turretHead,
    laserLine,
    mortarRing,
    hpBarFill,
    hpBarGroup,
  };
}

/**
 * Builds the towering Central Relay Spire landmark visible directly from Spawn.
 */
export function buildRelaySpireLandmark(): { group: THREE.Group; dish: THREE.Group; beaconMat: THREE.MeshBasicMaterial } {
  const group = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2d2925, roughness: 0.55, metalness: 0.65 });
  const armorMat = new THREE.MeshStandardMaterial({ color: 0x696054, roughness: 0.72, metalness: 0.25 });
  const amberMat = new THREE.MeshStandardMaterial({ color: 0xe69128, roughness: 0.4, metalness: 0.3 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffa63d });

  // Heavy concrete octagon base
  const base = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 5.2, 4.2, 8), armorMat);
  base.position.y = 2.1;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  // Mid hazard ring
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.0, 0.8, 8), amberMat);
  ring.position.y = 4.2;
  group.add(ring);

  // 4 tapered truss legs rising 24m
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.68, 22, 0.68), darkMat);
    leg.position.set(Math.cos(a) * 1.9, 14.5, Math.sin(a) * 1.9);
    leg.rotation.z = Math.cos(a) * 0.08;
    leg.rotation.x = -Math.sin(a) * 0.08;
    leg.castShadow = true;
    group.add(leg);
  }

  // Horizontal cross-platforms
  [10, 16, 22].forEach((y, idx) => {
    const s = 4.2 - idx * 0.75;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(s, 0.65, s), armorMat);
    deck.position.y = y;
    deck.castShadow = true;
    group.add(deck);
  });

  // Top rotating radar dish assembly
  const dish = new THREE.Group();
  dish.position.y = 24.4;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.48, 5.8, 8), darkMat);
  mast.position.y = 2.2;
  dish.add(mast);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.45, 0.85), amberMat);
  arm.position.y = 1.4;
  dish.add(arm);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.72, 12, 12), beaconMat);
  beacon.position.y = 5.2;
  dish.add(beacon);

  group.add(dish);
  return { group, dish, beaconMat };
}

/**
 * Builds an objective Jammer Relay Pylon with rotating capacitor ring & live damage glow.
 */
export function buildObjectiveRelay(): {
  group: THREE.Group;
  ring: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  beam: THREE.Mesh;
  crackCanvas: HTMLCanvasElement;
  crackTex: THREE.CanvasTexture;
} {
  const group = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x262422, roughness: 0.48, metalness: 0.7 });
  const armorMat = new THREE.MeshStandardMaterial({ color: 0x61594f, roughness: 0.72, metalness: 0.3 });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xff5a36,
    emissive: 0xff3b1f,
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.2,
  });

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 1.4, 8), armorMat);
  plinth.position.y = 0.7;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.58, 5.2, 1.45), darkMat);
    fin.position.set(Math.sin(a) * 1.45, 3.6, Math.cos(a) * 1.45);
    fin.rotation.y = a;
    fin.castShadow = true;
    group.add(fin);
  }

  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 4.6, 12), coreMat);
  core.position.y = 3.8;
  group.add(core);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.2, 8, 24), coreMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 4.6;
  group.add(ring);

  // Crisp vertical radio uplink beacon reading clearly against warm desert sky
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.42, 46, 8, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xff3b1f,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  beam.position.y = 26;
  group.add(beam);

  const crackCanvas = document.createElement('canvas');
  crackCanvas.width = 128;
  crackCanvas.height = 128;
  const crackTex = new THREE.CanvasTexture(crackCanvas);
  crackTex.colorSpace = THREE.SRGBColorSpace;

  return { group, ring, coreMat, beam, crackCanvas, crackTex };
}

/**
 * Builds environmental storytelling prop: downed reconnaissance walker wreck.
 */
export function buildWreckedWalker(): THREE.Group {
  const g = new THREE.Group();
  const rust = new THREE.MeshStandardMaterial({ color: 0x4b3c31, roughness: 0.88, metalness: 0.35 });
  const scorch = new THREE.MeshStandardMaterial({ color: 0x262220, roughness: 0.9, metalness: 0.45 });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.8, 2.7), rust);
  hull.position.set(0, 1.15, 0);
  hull.rotation.set(0.32, 0.15, -0.45);
  hull.castShadow = true;
  hull.receiveShadow = true;
  g.add(hull);

  const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.6, 0.8), scorch);
  leg1.position.set(-1.5, 0.6, 1.1);
  leg1.rotation.set(1.25, 0.4, 0.2);
  g.add(leg1);

  const leg2 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.6, 0.8), scorch);
  leg2.position.set(1.8, 0.5, -0.8);
  leg2.rotation.set(-1.15, -0.2, 0.5);
  g.add(leg2);

  return g;
}
