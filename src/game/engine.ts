import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MechAudio } from './audio';
import {
  classifyDamageTier,
  generateCockpitCanopyCracks,
} from './fractalDamage';
import {
  createSector04Blueprint,
  findObstacleAtPoint,
  findZoneAt,
  groundHeightAt,
  lineOfSightClear,
  resolveObstacleCollision,
} from './levelData';
import {
  buildEnemyMeshRig,
  buildObjectiveRelay,
  buildPlayerMechRig,
  buildRelaySpireLandmark,
  buildWreckedWalker,
  type EnemyMeshRig,
  type PlayerMechRig,
} from './models';
import { ParticleAndFractureVFX } from './particles';
import {
  buildNavGrid,
  computeFlankTarget,
  computeSeparationForce,
  findPath,
  refreshNavGridObstacles,
  type NavGrid,
} from './pathfinding';
import {
  applyAutocannonHeat,
  AttackTokenPool,
  calculateSplashDamage,
  computeCompassHeading,
  computeDirectionalMoveVelocity,
  computeTwistDegrees,
  getWaveComposition,
  pickNearestProximityTarget,
  rayHitSphereDistance,
  SCORE_VALUES,
  stepLegYawTowardVelocity,
  stepWeaponHeat,
} from './rules';
import { getTitanClass } from './titanClasses';
import {
  createProceduralTexturePack,
  drawFractalCrackSurface,
  type ProceduralTexturePack,
} from './textures';
import type {
  DamageTier,
  EndRunSnapshot,
  EnemyAIState,
  EnemyArchetype,
  GamePhase,
  HazardDef,
  HudSnapshot,
  ObstacleDef,
  OutcomeType,
  PickupDef,
  RelayDef,
  StageBlueprint,
  TitanClassDef,
  TitanClassId,
  Vec2,
  ViewMode,
} from './types';

interface ObstacleVisual {
  def: ObstacleDef;
  mesh: THREE.Group;
  crackCanvas?: HTMLCanvasElement;
  crackTex?: THREE.CanvasTexture;
  lastTier: DamageTier;
}

interface RelayVisual {
  def: RelayDef;
  group: THREE.Group;
  ring: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  beam: THREE.Mesh;
  crackCanvas: HTMLCanvasElement;
  crackTex: THREE.CanvasTexture;
  lastTier: DamageTier;
}

interface HazardVisual {
  def: HazardDef;
  mesh: THREE.Group;
}

interface PickupVisual {
  def: PickupDef;
  mesh: THREE.Group;
}

interface ActiveProjectile {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  isPlasma: boolean;
  splashRadius: number;
  life: number;
  fromPlayer: boolean;
  speedBoost?: number;
}

interface ActiveEnemy {
  id: string;
  type: EnemyArchetype;
  rig: EnemyMeshRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  radius: number;
  speed: number;
  aiState: EnemyAIState;
  patrolLoopIdx: number;
  patrolWpIdx: number;
  path: Vec2[];
  pathIndex: number;
  repathTimer: number;
  fireCooldown: number;
  telegraphTimer: number;
  chargeTimer: number;
  chargeDirX: number;
  chargeDirZ: number;
  flankSide: number;
  hitFlashTimer: number;
  koTimer: number;
  slowTimer: number;
  walkCycle: number;
  lastTier: DamageTier;
  mortarActive?: boolean;
  mortarTarget?: Vec2;
  mortarTimer?: number;
}

const BEST_SCORE_KEY = 'iron_waist_best_score_v1';

// Pre-allocated scratch vectors (zero-GC in render loop)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class IronWaistEngine {
  private readonly container: HTMLElement;
  private readonly onHudUpdate: (snap: HudSnapshot) => void;
  private radarCanvas: HTMLCanvasElement | null = null;
  private radarTerrainCache: HTMLCanvasElement | null = null;

  private readonly isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTexturePack;
  private vfx: ParticleAndFractureVFX;
  private audio = new MechAudio();

  private stage: StageBlueprint;
  private navGrid: NavGrid;
  private playerRig: PlayerMechRig;
  private spireDish!: THREE.Group;
  private citadelShieldMesh!: THREE.Mesh;

  private obstacleVisuals: ObstacleVisual[] = [];
  private relayVisuals: RelayVisual[] = [];
  private hazardVisuals: HazardVisual[] = [];
  private pickupVisuals: PickupVisual[] = [];
  private enemies: ActiveEnemy[] = [];
  private projectiles: ActiveProjectile[] = [];
  private attackTokens = new AttackTokenPool(3);

  // Shared projectile geometries/materials
  private tracerGeo: THREE.CylinderGeometry;
  private tracerMat: THREE.MeshBasicMaterial;
  private plasmaGeo: THREE.SphereGeometry;
  private plasmaMat: THREE.MeshBasicMaterial;
  private enemyBoltGeo: THREE.SphereGeometry;
  private enemyBoltMat: THREE.MeshBasicMaterial;
  private bossBoltGeo: THREE.SphereGeometry;

  // Game State
  private phase: GamePhase = 'title';
  private outcome: OutcomeType = null;
  private viewMode: ViewMode = '3rd';
  private score = 0;
  private bestScore = 0;
  private wave = 1;
  private waveTimer = 0;
  private wavePending = false;
  private runTimeSec = 0;
  private enemiesEliminated = 0;
  private damageTaken = 0;
  private fracturesCaused = 0;
  private bossSpawned = false;
  private bossDefeated = false;
  private bossEntity: ActiveEnemy | null = null;
  private endRunSnapshot: EndRunSnapshot | null = null;

  // Player state
  private titanClass: TitanClassId = 'vanguard';
  private titanDef: TitanClassDef = getTitanClass('vanguard');
  private px = 0;
  private py = 0;
  private pz = 54;
  private legYaw = 0;
  private torsoYaw = 0;
  private torsoPitch = 0;
  private speed = 0;
  private walkStrideSign = 1;
  private walkCycle = 0;
  private stepParity = 0;
  private hp = 120;
  private maxHp = 120;
  private ghostHp = 120;
  private heat = 0;
  private overheated = false;
  private coolantBuffSec = 0;
  private plasmaCooldown = 0;
  private plasmaMaxCooldown = 2.3;
  private autoCooldown = 0;
  private autoFireLocked = false;
  private secondaryTargetInRange = false;
  private barrelSpinVel = 0;
  private podSide = 1;
  private rifleRecoil = 0;
  private missileRecoilL = 0;
  private missileRecoilR = 0;
  private rifleFlashTimer = 0;
  private missileFlashTimerL = 0;
  private missileFlashTimerR = 0;
  private poseBlend = 0; // 0 = heroic Stage 3 title brace, 1 = combat ready
  private prevTorsoYaw = 0;
  private repairPadActive = false;
  private repairCooldown = 0;
  private hitstopTimer = 0;
  private trauma = 0;

  // Banners & hit feedback
  private bannerTitle: string | null = null;
  private bannerSub: string | null = null;
  private bannerTimer = 0;
  private hitMarkerTick = 0;
  private hitMarkerKill = false;
  private damageFlashTick = 0;

  // Input state (keyboard/mouse + dual mobile thumbsticks)
  private keys = new Set<string>();
  private mouseLeft = false;
  private mouseRight = false;
  private touchMoveTurn = 0;
  private touchMoveForward = 0;
  private touchAimYaw = 0;
  private touchAimPitch = 0;
  private touchFire = false;
  private pointerLocked = false;
  private isDraggingFallback = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private enemySeq = 0;
  private wreckSmokeTimer = 0;
  private stepDustTimer = 0;

  // Loop & lifecycle
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private elapsed = 0;
  private hudEmitAccum = 0;
  private lastPlayerCrackTier: DamageTier = 'intact';
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, onHudUpdate: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    try {
      const saved = localStorage.getItem(BEST_SCORE_KEY);
      if (saved) this.bestScore = parseInt(saved, 10) || 0;
    } catch {
      this.bestScore = 0;
    }

    this.isSoftwareGl = detectSoftwareGl();

    // Modern PBR Renderer setup
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Scene, rich golden-hour desert canyon horizon & fog
    this.scene = new THREE.Scene();
    const horizonColor = new THREE.Color(0xbc9163);
    this.scene.background = horizonColor;
    this.scene.fog = new THREE.FogExp2(horizonColor.getHex(), 0.0058);

    // Zero-dependency studio environment map for metallic PBR highlights
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(60, w / h, 0.25, 420);

    // Balanced warm/cool 3-point lighting rig (1 shadow caster) with crisp desert contrast
    const hemi = new THREE.HemisphereLight(0xf3cf9a, 0x3b332c, 0.65);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffe7ba, 1.65);
    sun.position.set(62, 86, 54);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 15;
    sun.shadow.camera.far = 260;
    const sd = 98;
    sun.shadow.camera.left = -sd;
    sun.shadow.camera.right = sd;
    sun.shadow.camera.top = sd;
    sun.shadow.camera.bottom = -sd;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0x7caad6, 0.48);
    rim.position.set(-70, 35, -60);
    this.scene.add(rim);

    // Procedural Textures & VFX
    this.textures = createProceduralTexturePack(this.renderer);
    this.vfx = new ParticleAndFractureVFX(
      this.scene,
      this.textures.scorchDecal,
      this.textures.cryoDecal,
    );

    // Shared projectile assets
    this.tracerGeo = new THREE.CylinderGeometry(0.11, 0.11, 2.8, 6);
    this.tracerGeo.rotateX(Math.PI / 2);
    this.tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd25e });
    this.plasmaGeo = new THREE.SphereGeometry(0.68, 12, 12);
    this.plasmaMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    this.enemyBoltGeo = new THREE.SphereGeometry(0.46, 10, 10);
    this.enemyBoltMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b });
    this.bossBoltGeo = new THREE.SphereGeometry(0.85, 12, 12);

    // Build Level Blueprint & NavGrid
    this.stage = createSector04Blueprint();
    this.navGrid = buildNavGrid(this.stage.playableHalf, 3.6, this.stage.obstacles, 1.9, 0.44);

    // Build World Geometry
    this.buildTerrain();
    this.buildStageStructures();
    this.buildDynamicStageEntities();

    // Build Player Mech (supports all 6 drawn Titan classes!)
    const paramsEarly = new URLSearchParams(window.location.search);
    const urlTitan = paramsEarly.get('titan') as TitanClassId | null;
    if (urlTitan && ['vanguard', 'northstar', 'scorch', 'ronin', 'tone', 'legion'].includes(urlTitan)) {
      this.titanClass = urlTitan;
      this.titanDef = getTitanClass(urlTitan);
      this.applyTitanStats();
    }
    this.playerRig = buildPlayerMechRig(this.textures, this.titanClass);
    this.scene.add(this.playerRig.root);
    this.tracerMat.color.setHex(this.titanDef.primaryColor);
    this.plasmaMat.color.setHex(this.titanDef.secondaryColor);
    this.syncPlayerTransform();

    // Seed ambient patrol units so even the title camera tour feels alive
    this.spawnInitialPatrols();

    // Pre-compile shaders on real GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Check URL ?autostart=1
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      this.startRun(false);
    } else {
      document.body.dataset.state = 'title';
      this.emitHud();
    }

    this.lastTime = performance.now();
    this.tick();
  }

  public setRadarCanvas(canvas: HTMLCanvasElement | null): void {
    this.radarCanvas = canvas;
    if (canvas) this.drawRadar();
  }

  // ---------- TERRAIN & WORLD BUILDING ----------
  private buildTerrain(): void {
    const size = this.stage.terrainHalf * 2;
    const segs = 128;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = groundHeightAt(x, z);
      pos.setY(i, h);

      // Blend biome vertex colors by elevation, zone, and convoy roads
      let onRoad = false;
      for (const road of this.stage.roads) {
        for (let j = 0; j < road.length - 1; j++) {
          const a = road[j];
          const b = road[j + 1];
          const abx = b.x - a.x;
          const abz = b.z - a.z;
          const abLenSq = abx * abx + abz * abz || 1;
          const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / abLenSq));
          const d = Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t));
          if (d < 4.5) {
            onRoad = true;
            break;
          }
        }
        if (onRoad) break;
      }

      if (h > 9.5) {
        // Outer sandstone canyon cliff mesas (rich rust terracotta)
        const rockMix = Math.min(1, (h - 9.5) / 18);
        col.setRGB(
          0.62 - rockMix * 0.16,
          0.36 - rockMix * 0.12,
          0.22 - rockMix * 0.09,
        );
      } else if (h < -1.0) {
        // West Cooling Trench floor (cool industrial slate contrast)
        col.setRGB(0.38, 0.44, 0.48);
      } else if (h > 3.8) {
        // East Reactor Overwatch Ridge (sun-baked ochre concrete)
        col.setRGB(0.68, 0.56, 0.42);
      } else if (onRoad) {
        // Dark armored service road corridor for unmistakable wayfinding
        col.setRGB(0.32, 0.29, 0.26);
      } else {
        // Main dusty desert basin floor (rich warm sand without wash-out)
        col.setRGB(0.76, 0.64, 0.49);
      }

      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: this.textures.terrainAlbedo,
      bumpMap: this.textures.terrainBump,
      bumpScale: 0.25,
      roughness: 0.94,
      metalness: 0.04,
    });

    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    this.scene.add(terrain);

    // Pre-bake static terrain cache for the tactical radar minimap
    this.bakeRadarTerrainCache();
  }

  private bakeRadarTerrainCache(): void {
    const size = 180;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const half = this.stage.playableHalf;

    ctx.fillStyle = '#181410';
    ctx.fillRect(0, 0, size, size);

    const img = ctx.createImageData(size, size);
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const wx = ((px / size) * 2 - 1) * half;
        const wz = ((py / size) * 2 - 1) * half;
        const h = groundHeightAt(wx, wz);
        let r = 44; let g = 38; let b = 30;
        if (h > 8) {
          r = 92; g = 56; b = 38;
        } else if (h > 3.6) {
          r = 78; g = 66; b = 50;
        } else if (h > 1.8) {
          r = 62; g = 52; b = 40;
        } else if (h < -1.0) {
          r = 34; g = 46; b = 52;
        }
        // Contour line bands
        if (Math.abs((h * 1.4) % 1) < 0.06) {
          r += 14; g += 12; b += 10;
        }
        const i = (py * size + px) * 4;
        img.data[i] = Math.min(255, r);
        img.data[i + 1] = Math.min(255, g);
        img.data[i + 2] = Math.min(255, b);
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Draw convoy roads
    ctx.strokeStyle = 'rgba(230, 145, 40, 0.28)';
    ctx.lineWidth = 2;
    for (const road of this.stage.roads) {
      ctx.beginPath();
      road.forEach((p, idx) => {
        const rx = ((p.x / half) * 0.5 + 0.5) * size;
        const ry = ((p.z / half) * 0.5 + 0.5) * size;
        if (idx === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      });
      ctx.stroke();
    }

    this.radarTerrainCache = c;
  }

  private buildStageStructures(): void {
    // 1. Central Relay Spire Landmark
    const spire = buildRelaySpireLandmark();
    const sy = groundHeightAt(this.stage.landmark.x, this.stage.landmark.z);
    spire.group.position.set(this.stage.landmark.x, sy, this.stage.landmark.z);
    this.scene.add(spire.group);
    this.spireDish = spire.dish;

    // 2. Command Citadel Shield dome (lowers when all 3 Jammer Relays are destroyed)
    const bs = this.stage.bossSpawn;
    const shieldGeo = new THREE.SphereGeometry(11, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    const shieldMat = new THREE.MeshBasicMaterial({
      color: 0xff5a36,
      transparent: true,
      opacity: 0.16,
      wireframe: true,
    });
    this.citadelShieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
    this.citadelShieldMesh.position.set(bs.x, groundHeightAt(bs.x, bs.z), bs.z);
    this.scene.add(this.citadelShieldMesh);

    // 3. Repair / Coolant Staging Pad at Drop Zone Alpha
    const rp = this.stage.repairPad;
    const ry = groundHeightAt(rp.x, rp.z) - 0.025;
    const padOuter = new THREE.Mesh(
      new THREE.CylinderGeometry(rp.radius, rp.radius + 0.5, 0.12, 24),
      new THREE.MeshStandardMaterial({ color: 0x2f332e, roughness: 0.65, metalness: 0.4 }),
    );
    padOuter.position.set(rp.x, ry, rp.z);
    padOuter.receiveShadow = true;
    this.scene.add(padOuter);

    const padRing = new THREE.Mesh(
      new THREE.RingGeometry(rp.radius - 0.9, rp.radius - 0.25, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x34d399, side: THREE.DoubleSide }),
    );
    padRing.position.set(rp.x, ry + 0.075, rp.z);
    this.scene.add(padRing);

    // 4. Overhead Cooling Trench Pipe Gantries
    const gantryMat = new THREE.MeshStandardMaterial({ color: 0x3a3732, roughness: 0.55, metalness: 0.65 });
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0xb97524, roughness: 0.42, metalness: 0.52 });
    for (const g of this.stage.gantries) {
      const gg = new THREE.Group();
      const gy = groundHeightAt(g.x, g.z);
      gg.position.set(g.x, gy, g.z);
      gg.rotation.y = g.rotY;
      [-g.span / 2, g.span / 2].forEach((sx) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, g.height, 1.1), gantryMat);
        leg.position.set(sx, g.height / 2, 0);
        leg.castShadow = true;
        gg.add(leg);
      });
      const beam = new THREE.Mesh(new THREE.BoxGeometry(g.span + 1.8, 0.95, 1.5), gantryMat);
      beam.position.y = g.height;
      beam.castShadow = true;
      gg.add(beam);
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, g.span + 1.2, 10).rotateZ(Math.PI / 2), pipeMat);
      pipe.position.set(0, g.height + 0.85, 0);
      gg.add(pipe);
      this.scene.add(gg);
    }

    // 5. Environmental Storytelling: Downed Recon Walker Wreck
    const wr = this.stage.wreckProp;
    const wreck = buildWreckedWalker();
    wreck.position.set(wr.x, groundHeightAt(wr.x, wr.z), wr.z);
    wreck.rotation.y = wr.yaw;
    this.scene.add(wreck);

    // 6. Instanced desert boulders lining outer mesas (natural framing, ±15% scale variation)
    const rockGeo = new THREE.DodecahedronGeometry(2.6, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.04,
    });
    const rockCount = 46;
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    const dummy = new THREE.Object3D();
    const rCol = new THREE.Color();
    for (let i = 0; i < rockCount; i++) {
      const angle = (i / rockCount) * Math.PI * 2 + (i % 3) * 0.09;
      const dist = 80 + (i % 4) * 4.5;
      const rx = Math.cos(angle) * dist;
      const rz = Math.sin(angle) * dist;
      const ryPos = groundHeightAt(rx, rz);
      const s = 0.85 + ((i * 37) % 100) / 140;
      dummy.position.set(rx, ryPos + s * 0.22, rz);
      dummy.rotation.set(i * 0.4, i * 1.1, i * 0.25);
      dummy.scale.set(s * 1.35, s * (0.75 + (i % 3) * 0.25), s * 1.2);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
      const shade = 0.82 + ((i * 19) % 30) / 150;
      rCol.setRGB(0.66 * shade, 0.44 * shade, 0.31 * shade);
      rocks.setColorAt(i, rCol);
    }
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.computeBoundingSphere();
    this.scene.add(rocks);
  }

  private buildDynamicStageEntities(): void {
    // Clear existing dynamic stage meshes if rebuilding on restart
    for (const ov of this.obstacleVisuals) {
      this.scene.remove(ov.mesh);
      ov.crackTex?.dispose();
    }
    this.obstacleVisuals = [];
    for (const rv of this.relayVisuals) {
      this.scene.remove(rv.group);
      rv.crackTex.dispose();
    }
    this.relayVisuals = [];
    for (const hv of this.hazardVisuals) this.scene.remove(hv.mesh);
    this.hazardVisuals = [];
    for (const pv of this.pickupVisuals) this.scene.remove(pv.mesh);
    this.pickupVisuals = [];

    // Re-create fresh blueprint state
    this.stage = createSector04Blueprint();
    refreshNavGridObstacles(this.navGrid, this.stage.obstacles);

    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.concreteAlbedo,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.16,
      roughness: 0.88,
      metalness: 0.08,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x3b3d3a,
      roughness: 0.44,
      metalness: 0.68,
    });
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x825940,
      roughness: 0.94,
      metalness: 0.04,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.hazardStripe,
      roughness: 0.55,
      metalness: 0.25,
    });

    // Build obstacles (skip spire core mesh since landmark is already drawn)
    for (const o of this.stage.obstacles) {
      if (o.id === 'obs_spire_core') continue;
      const w = o.maxX - o.minX;
      const d = o.maxZ - o.minZ;
      const cx = (o.minX + o.maxX) * 0.5;
      const cz = (o.minZ + o.maxZ) * 0.5;
      const g = new THREE.Group();
      g.position.set(cx, o.baseY, cz);

      const baseMat = o.material === 'steel' ? steelMat : o.material === 'rock' ? rockMat : concreteMat;
      const bodyGeo = o.material === 'rock'
        ? new THREE.DodecahedronGeometry(Math.max(w, d) * 0.56, 0)
        : new THREE.BoxGeometry(w, o.height, d);
      const body = new THREE.Mesh(bodyGeo, baseMat);
      body.position.y = o.material === 'rock' ? o.height * 0.42 : o.height * 0.5;
      if (o.material === 'rock') {
        body.scale.set(w / Math.max(w, d), o.height / Math.max(w, d), d / Math.max(w, d));
      }
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);

      if (o.destructible) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.58, d + 0.16), hazardMat);
        cap.position.y = o.height - 0.35;
        g.add(cap);

        // Dual-sided fractal crack overlay canvas texture for live structural fracturing
        const crackCanvas = document.createElement('canvas');
        crackCanvas.width = 256;
        crackCanvas.height = 128;
        const crackTex = new THREE.CanvasTexture(crackCanvas);
        crackTex.colorSpace = THREE.SRGBColorSpace;
        const cMat = new THREE.MeshBasicMaterial({
          map: crackTex,
          transparent: true,
          opacity: 0.96,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        });

        const addCrackFace = (fx: number, fz: number, fw: number, rotY: number) => {
          const fm = new THREE.Mesh(new THREE.PlaneGeometry(fw, o.height * 0.92), cMat);
          fm.position.set(fx, o.height * 0.48, fz);
          fm.rotation.y = rotY;
          g.add(fm);
        };
        addCrackFace(0, d / 2 + 0.04, w * 0.96, 0);
        addCrackFace(0, -d / 2 - 0.04, w * 0.96, Math.PI);
        addCrackFace(w / 2 + 0.04, 0, d * 0.96, Math.PI / 2);
        addCrackFace(-w / 2 - 0.04, 0, d * 0.96, -Math.PI / 2);

        this.scene.add(g);
        this.obstacleVisuals.push({ def: o, mesh: g, crackCanvas, crackTex, lastTier: 'intact' });
      } else {
        if (o.material === 'steel') {
          const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, 0.72, d + 0.18), hazardMat);
          band.position.y = o.height * 0.65;
          g.add(band);
        }
        this.scene.add(g);
        this.obstacleVisuals.push({ def: o, mesh: g, lastTier: 'intact' });
      }
    }

    // Build Objective Relay Pylons
    for (const r of this.stage.relays) {
      const built = buildObjectiveRelay();
      const ry = groundHeightAt(r.x, r.z);
      built.group.position.set(r.x, ry, r.z);
      this.scene.add(built.group);
      this.relayVisuals.push({
        def: r,
        group: built.group,
        ring: built.ring,
        coreMat: built.coreMat,
        beam: built.beam,
        crackCanvas: built.crackCanvas,
        crackTex: built.crackTex,
        lastTier: 'intact',
      });
    }

    // Build Explosive Fuel Barrels & Cryo Coolant Tanks
    const fuelMat = new THREE.MeshStandardMaterial({ color: 0xc23828, roughness: 0.42, metalness: 0.45 });
    const cryoMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.28, metalness: 0.55 });
    const bandDark = new THREE.MeshStandardMaterial({ color: 0x22201e, roughness: 0.55, metalness: 0.72 });
    for (const hz of this.stage.hazards) {
      const hg = new THREE.Group();
      const hy = groundHeightAt(hz.x, hz.z);
      hg.position.set(hz.x, hy, hz.z);
      const isFuel = hz.type === 'fuel';
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(isFuel ? 0.92 : 0.85, isFuel ? 0.92 : 0.85, isFuel ? 2.5 : 2.9, 12),
        isFuel ? fuelMat : cryoMat,
      );
      cyl.position.y = isFuel ? 1.25 : 1.45;
      cyl.castShadow = true;
      hg.add(cyl);

      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.96, 0.28, 12), bandDark);
      band.position.y = isFuel ? 1.25 : 1.5;
      hg.add(band);

      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 8, 8),
        new THREE.MeshBasicMaterial({ color: isFuel ? 0xff9d2e : 0x7dd3fc }),
      );
      beacon.position.y = isFuel ? 2.62 : 3.05;
      hg.add(beacon);

      this.scene.add(hg);
      this.hazardVisuals.push({ def: hz, mesh: hg });
    }

    // Build Collectible Pickups (Secret Alcove + Tactical Caches)
    for (const pk of this.stage.pickups) {
      const pg = new THREE.Group();
      const py = groundHeightAt(pk.x, pk.z);
      pg.position.set(pk.x, py, pk.z);
      const isRepair = pk.type === 'repair';
      const color = isRepair ? 0x10b981 : 0x38bdf8;
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.92, 0),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.75,
          roughness: 0.2,
          metalness: 0.3,
        }),
      );
      core.position.y = 1.65;
      pg.add(core);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.25, 0.08, 6, 20).rotateX(Math.PI / 2),
        new THREE.MeshBasicMaterial({ color }),
      );
      ring.position.y = 0.25;
      pg.add(ring);
      this.scene.add(pg);
      this.pickupVisuals.push({ def: pk, mesh: pg });
    }

    this.citadelShieldMesh.visible = true;
  }

  // ---------- ENEMIES & A* PATHWAY AI ----------
  private spawnInitialPatrols(): void {
    this.clearEnemies();
    // Place patrolling squads along every zone's authored waypoint loop
    this.spawnEnemy('scout', -14, 18, 0);
    this.spawnEnemy('scout', 14, -22, 0);
    this.spawnEnemy('scout', -45, 22, 1);
    this.spawnEnemy('turret', -48, -16, 1);
    this.spawnEnemy('charger', 42, 18, 2);
    this.spawnEnemy('turret', 44, -18, 2);
    this.spawnEnemy('scout', -22, -52, 3);
    this.spawnEnemy('charger', 22, -52, 3);
  }

  private spawnEnemy(type: EnemyArchetype, x: number, z: number, patrolLoopIdx = 0): ActiveEnemy {
    const pos = { x, z };
    resolveObstacleCollision(pos, type === 'boss' ? 4.4 : 2.1, this.stage.obstacles, this.stage.playableHalf);
    const y = groundHeightAt(pos.x, pos.z);
    const rig = buildEnemyMeshRig(type, this.textures);
    rig.group.position.set(pos.x, y, pos.z);
    this.scene.add(rig.group);
    if (rig.mortarRing) this.scene.add(rig.mortarRing);

    const maxHp =
      type === 'boss' ? 980 :
      type === 'charger' ? 135 + this.wave * 18 :
      type === 'turret' ? 115 + this.wave * 15 :
      75 + this.wave * 12;

    const enemy: ActiveEnemy = {
      id: `enemy_${++this.enemySeq}`,
      type,
      rig,
      x: pos.x,
      y,
      z: pos.z,
      vx: 0,
      vz: 0,
      yaw: Math.random() * Math.PI * 2,
      hp: maxHp,
      maxHp,
      radius: type === 'boss' ? 4.4 : type === 'charger' ? 2.4 : 2.0,
      speed: type === 'boss' ? 6.2 : type === 'scout' ? 8.6 : type === 'charger' ? 7.8 : 0,
      aiState: type === 'boss' ? 'combat' : 'patrol',
      patrolLoopIdx: patrolLoopIdx % this.stage.patrolLoops.length,
      patrolWpIdx: Math.floor(Math.random() * this.stage.patrolLoops[patrolLoopIdx % this.stage.patrolLoops.length].waypoints.length),
      path: [],
      pathIndex: 0,
      repathTimer: 0.1 + Math.random() * 0.4,
      fireCooldown: 1.0 + Math.random() * 1.4,
      telegraphTimer: 0,
      chargeTimer: 0,
      chargeDirX: 0,
      chargeDirZ: -1,
      flankSide: Math.random() > 0.5 ? 1 : -1,
      hitFlashTimer: 0,
      koTimer: 0,
      slowTimer: 0,
      walkCycle: Math.random() * 6,
      lastTier: 'intact',
    };
    this.enemies.push(enemy);
    return enemy;
  }

  private spawnBossDreadnought(): void {
    if (this.bossSpawned) return;
    this.bossSpawned = true;
    this.citadelShieldMesh.visible = false;
    const bs = this.stage.bossSpawn;
    this.bossEntity = this.spawnEnemy('boss', bs.x, bs.z, 3);
    this.vfx.emitExplosionCombo(bs.x, groundHeightAt(bs.x, bs.z) + 2, bs.z, 'boss', 18);
    this.showBanner('SHIELD OFFLINE', 'GOLIATH DREADNOUGHT DEPLOYED');
    this.audio.playBossHorn();
    this.trauma = Math.min(1, this.trauma + 0.65);
  }

  private clearEnemies(): void {
    for (const e of this.enemies) {
      this.scene.remove(e.rig.group);
      if (e.rig.mortarRing) this.scene.remove(e.rig.mortarRing);
      e.rig.crackTex.dispose();
    }
    this.enemies = [];
    this.bossEntity = null;
    this.attackTokens.clear();
  }

  private clearProjectiles(): void {
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles = [];
  }

  // ---------- GAME LIFECYCLE ----------
  public startRun(requestLock = true): void {
    this.audio.init();
    this.clearProjectiles();
    this.vfx.clearTransient();
    this.buildDynamicStageEntities();

    this.phase = 'playing';
    this.outcome = null;
    this.score = 0;
    this.wave = 1;
    this.wavePending = false;
    this.waveTimer = 0;
    this.runTimeSec = 0;
    this.enemiesEliminated = 0;
    this.damageTaken = 0;
    this.fracturesCaused = 0;
    this.bossSpawned = false;
    this.bossDefeated = false;
    this.endRunSnapshot = null;

    this.applyTitanStats();
    this.px = this.stage.spawn.x;
    this.pz = this.stage.spawn.z;
    this.py = groundHeightAt(this.px, this.pz);
    this.legYaw = this.stage.spawn.yaw;
    this.torsoYaw = this.stage.spawn.yaw;
    this.torsoPitch = 0.04;
    this.speed = 0;
    this.walkStrideSign = 1;
    this.hp = this.maxHp;
    this.ghostHp = this.maxHp;
    this.heat = 0;
    this.overheated = false;
    this.coolantBuffSec = 0;
    this.plasmaCooldown = 0.45;
    this.autoCooldown = 0;
    this.autoFireLocked = false;
    this.secondaryTargetInRange = false;
    this.hitstopTimer = 0;
    this.trauma = 0;
    this.lastPlayerCrackTier = 'intact';
    this.keys.clear();
    this.mouseLeft = false;
    this.mouseRight = false;
    this.touchMoveTurn = 0;
    this.touchMoveForward = 0;
    this.touchAimYaw = 0;
    this.touchAimPitch = 0;
    this.touchFire = false;
    this.poseBlend = 1;
    this.prevTorsoYaw = this.torsoYaw;

    this.syncPlayerTransform();
    this.snapGameplayCamera();
    this.spawnInitialPatrols();
    this.showBanner('SECTOR 04 ACTIVE', 'DESTROY 3 JAMMER RELAYS');

    document.body.dataset.state = 'playing';
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();

    if (requestLock && !this.isSoftwareGl) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // Fallback drag aiming works automatically without pointer lock
      }
    }
    this.emitHud();
    this.drawRadar();
  }

  private snapGameplayCamera(): void {
    this.playerRig.root.updateMatrixWorld(true);
    this.playerRig.waistPivot.getWorldPosition(_vA);
    _vA.y += 3.5;
    _euler.set(this.torsoPitch * 0.55, this.torsoYaw, 0, 'YXZ');
    _vB.set(4.6, 3.8, 15.8).applyEuler(_euler);
    _vC.copy(_vA).add(_vB);
    this.camera.position.copy(_vC);
    this.getAimDirection(_vB);
    _vC.copy(_vA).addScaledVector(_vB, 38);
    this.camera.lookAt(_vC);
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.keys.clear();
      this.mouseLeft = false;
      this.mouseRight = false;
      this.touchMoveTurn = 0;
      this.touchMoveForward = 0;
      this.touchAimYaw = 0;
      this.touchAimPitch = 0;
      this.touchFire = false;
      if (document.pointerLockElement) document.exitPointerLock?.();
      document.body.dataset.state = 'paused';
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      document.body.dataset.state = 'playing';
      this.lastTime = performance.now();
      this.emitHud();
    }
  }

  public returnToTitle(): void {
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.phase = 'title';
    this.outcome = null;
    this.keys.clear();
    this.mouseLeft = false;
    this.mouseRight = false;
    this.touchMoveTurn = 0;
    this.touchMoveForward = 0;
    this.touchAimYaw = 0;
    this.touchAimPitch = 0;
    this.touchFire = false;
    this.poseBlend = 0;
    this.buildDynamicStageEntities();
    this.clearProjectiles();
    this.vfx.clearTransient();
    this.spawnInitialPatrols();
    this.px = this.stage.spawn.x;
    this.pz = this.stage.spawn.z;
    this.py = groundHeightAt(this.px, this.pz);
    this.legYaw = 0;
    this.torsoYaw = 0;
    this.syncPlayerTransform();
    document.body.dataset.state = 'title';
    this.emitHud();
  }

  public toggleViewMode(): void {
    this.viewMode = this.viewMode === '3rd' ? '1st' : '3rd';
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.toggleMute();
    this.emitHud();
  }

  public setTitanClass(id: TitanClassId): void {
    if (this.titanClass === id && this.playerRig.titanClass === id) return;
    this.titanClass = id;
    this.titanDef = getTitanClass(id);
    this.applyTitanStats();

    // Swap live 3D Titan rig immediately on Title/pad so the user previews every silhouette
    this.scene.remove(this.playerRig.root);
    this.playerRig = buildPlayerMechRig(this.textures, id);
    this.scene.add(this.playerRig.root);
    this.tracerMat.color.setHex(this.titanDef.primaryColor);
    this.plasmaMat.color.setHex(this.titanDef.secondaryColor);
    this.syncPlayerTransform();
    this.updateTitanKinematics(0.016, 0, this.phase === 'title');
    this.emitHud();
  }

  private applyTitanStats(): void {
    this.maxHp = this.titanDef.maxHp;
    this.plasmaMaxCooldown = this.titanDef.secondaryCooldown;
    if (this.phase !== 'playing') {
      this.hp = this.maxHp;
      this.ghostHp = this.maxHp;
    }
  }

  // ---------- MOBILE DUAL THUMBSTICK & TOUCH API ----------
  public setMoveStick(turn: number, forward: number): void {
    this.touchMoveTurn = Math.max(-1, Math.min(1, turn));
    this.touchMoveForward = Math.max(-1, Math.min(1, forward));
  }

  public setAimStick(yawInput: number, pitchInput: number): void {
    this.touchAimYaw = Math.max(-1, Math.min(1, yawInput));
    this.touchAimPitch = Math.max(-1, Math.min(1, pitchInput));
  }

  public setTouchFire(active: boolean): void {
    this.touchFire = active;
    if (active) this.audio.init();
  }

  public triggerPlasma(): void {
    if (this.phase !== 'playing') return;
    this.audio.init();
    this.firePlasmaAtProximity();
  }

  private finishRun(outcome: Exclude<OutcomeType, null>): void {
    if (this.phase === 'gameover') return;
    this.phase = 'gameover';
    this.outcome = outcome;
    this.mouseLeft = false;
    this.mouseRight = false;
    this.keys.clear();
    if (document.pointerLockElement) document.exitPointerLock?.();

    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      try {
        localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
      } catch {
        // ignore storage restrictions
      }
    }

    const relaysDestroyed = this.stage.relays.filter((r) => r.destroyed).length;
    const bossPct =
      this.bossDefeated ? 0 :
      this.bossEntity ? Math.max(0, Math.round((this.bossEntity.hp / this.bossEntity.maxHp) * 100)) :
      100;

    this.endRunSnapshot = {
      outcome,
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      clearTimeSec: Math.round(this.runTimeSec),
      relaysDestroyed,
      relaysTotal: this.stage.relays.length,
      enemiesEliminated: this.enemiesEliminated,
      damageTaken: Math.round(this.damageTaken),
      fracturesCaused: this.fracturesCaused,
      bossHpPctRemaining: bossPct,
      waveReached: this.wave,
    };

    if (outcome === 'victory') this.audio.playVictory();
    else this.audio.playDefeat();

    document.body.dataset.state = 'gameover';
    this.emitHud();
  }

  private showBanner(title: string, sub: string): void {
    this.bannerTitle = title;
    this.bannerSub = sub;
    this.bannerTimer = 2.8;
    this.emitHud();
  }

  // ---------- WEAPONS & FRACTAL DAMAGE APPLICATION ----------
  private getAimDirection(out: THREE.Vector3): THREE.Vector3 {
    out.set(0, 0, -1);
    _euler.set(this.torsoPitch, this.torsoYaw, 0, 'YXZ');
    return out.applyEuler(_euler).normalize();
  }

  private fireAutocannon(): void {
    if (this.overheated || this.autoCooldown > 0) return;
    const def = this.titanDef;
    this.autoCooldown = def.primaryInterval;
    const hs = applyAutocannonHeat(
      { heat: this.heat, overheated: this.overheated },
      this.coolantBuffSec > 0,
      def.primaryHeat,
    );
    this.heat = hs.heat;
    this.overheated = hs.overheated;

    this.playerRig.root.updateMatrixWorld(true);
    this.playerRig.rifleMuzzle.getWorldPosition(_vA);

    // Primary weapon ALWAYS fires strictly along the player's directional aim vector!
    this.getAimDirection(_vB);
    const pellets = def.primaryPellets;
    for (let i = 0; i < pellets; i++) {
      const spreadX = (Math.random() - 0.5) * def.primarySpread;
      const spreadY = (Math.random() - 0.5) * def.primarySpread * 0.65;
      const dx = _vB.x + spreadX;
      const dy = _vB.y + spreadY;
      const dz = _vB.z - (Math.random() - 0.5) * def.primarySpread;
      const invLen = 1 / (Math.hypot(dx, dy, dz) || 1);
      const ux = dx * invLen;
      const uy = dy * invLen;
      const uz = dz * invLen;

      const mesh = new THREE.Mesh(this.tracerGeo, this.tracerMat);
      mesh.position.copy(_vA);
      _vC.set(_vA.x + ux, _vA.y + uy, _vA.z + uz);
      mesh.lookAt(_vC);
      this.scene.add(mesh);

      this.projectiles.push({
        mesh,
        vx: ux * def.primarySpeed,
        vy: uy * def.primarySpeed,
        vz: uz * def.primarySpeed,
        damage: def.primaryDamage,
        isPlasma: false,
        splashRadius: this.titanClass === 'scorch' ? 4.2 : 0,
        life: 1.95,
        fromPlayer: true,
      });
    }

    this.rifleRecoil = this.titanClass === 'scorch' ? 0.72 : 0.48;
    this.barrelSpinVel = Math.max(this.barrelSpinVel, 18);
    this.playerRig.rifleMuzzleFlash.visible = true;
    this.playerRig.rifleMuzzleFlash.rotation.z = Math.random() * Math.PI;
    this.playerRig.rifleMuzzleLight.intensity = 7;
    this.rifleFlashTimer = 0.055;

    this.trauma = Math.min(1, this.trauma + (this.titanClass === 'legion' ? 0.04 : 0.068));
    this.audio.playAutocannon();
  }

  /**
   * Checks whether the Titan's directional crosshair aim ray is currently pointing at
   * any living enemy (or active Jammer Relay / explosive hazard) with clear line of sight.
   */
  private detectDirectionalAutoFireTarget(): boolean {
    this.getAimDirection(_vB);
    const origin = { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z };
    const dir = { x: _vB.x, y: _vB.y, z: _vB.z };

    for (const e of this.enemies) {
      if (e.aiState === 'ko') continue;
      const targetY = e.y + (e.type === 'boss' ? 5.2 : 2.5);
      const hitDist = rayHitSphereDistance(
        origin,
        dir,
        { id: e.id, x: e.x, y: targetY, z: e.z, radius: e.radius },
        96,
        1.15,
      );
      if (hitDist !== null && lineOfSightClear(this.px, this.pz, e.x, e.z, this.stage.obstacles, 0.3, 3.2)) {
        return true;
      }
    }

    for (const rv of this.relayVisuals) {
      if (rv.def.destroyed) continue;
      const ry = groundHeightAt(rv.def.x, rv.def.z) + 3.4;
      const hitDist = rayHitSphereDistance(
        origin,
        dir,
        { id: rv.def.id, x: rv.def.x, y: ry, z: rv.def.z, radius: 3.1 },
        96,
        0.9,
      );
      if (hitDist !== null && lineOfSightClear(this.px, this.pz, rv.def.x, rv.def.z, this.stage.obstacles, 0.3, 3.2)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Fires secondary shoulder cannon / missile pod automatically toward the nearest
   * enemy or relay within proximity radius (falls back to aim direction on manual tap).
   */
  private firePlasmaAtProximity(forceManual = false): void {
    if (this.plasmaCooldown > 0) return;
    const def = this.titanDef;

    // Collect living enemies with LOS inside proximity range first
    const enemyCandidates = this.enemies
      .filter((e) => e.aiState !== 'ko' && lineOfSightClear(this.px, this.pz, e.x, e.z, this.stage.obstacles, 0.4, 3.5))
      .map((e) => ({
        x: e.x,
        y: e.y + (e.type === 'boss' ? 5.2 : 2.4),
        z: e.z,
      }));

    let target = pickNearestProximityTarget(this.px, this.pz, enemyCandidates, def.secondaryRange);

    if (!target) {
      const relayCandidates = this.relayVisuals
        .filter((rv) => !rv.def.destroyed && lineOfSightClear(this.px, this.pz, rv.def.x, rv.def.z, this.stage.obstacles, 0.4, 3.5))
        .map((rv) => ({
          x: rv.def.x,
          y: groundHeightAt(rv.def.x, rv.def.z) + 3.2,
          z: rv.def.z,
        }));
      target = pickNearestProximityTarget(this.px, this.pz, relayCandidates, def.secondaryRange * 0.85);
    }

    this.secondaryTargetInRange = target !== null;
    if (!target && !forceManual) return;

    this.plasmaCooldown = this.plasmaMaxCooldown;

    const isLeftPod = this.podSide < 0;
    this.podSide *= -1;
    this.playerRig.root.updateMatrixWorld(true);
    const muzzle = isLeftPod ? this.playerRig.missileMuzzleL : this.playerRig.missileMuzzleR;
    muzzle.getWorldPosition(_vA);

    if (target) {
      _vB.set(target.x - _vA.x, target.y - _vA.y, target.z - _vA.z).normalize();
    } else {
      this.getAimDirection(_vB);
    }

    const mesh = new THREE.Mesh(this.plasmaGeo, this.plasmaMat);
    mesh.position.copy(_vA);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      vx: _vB.x * def.secondarySpeed,
      vy: _vB.y * def.secondarySpeed,
      vz: _vB.z * def.secondarySpeed,
      damage: def.secondaryDamage,
      isPlasma: true,
      splashRadius: def.secondarySplash,
      life: 3.1,
      fromPlayer: true,
    });

    if (isLeftPod) {
      this.missileRecoilL = 0.55;
      this.playerRig.missileFlashL.visible = true;
      this.missileFlashTimerL = 0.14;
    } else {
      this.missileRecoilR = 0.55;
      this.playerRig.missileFlashR.visible = true;
      this.missileFlashTimerR = 0.14;
    }
    this.trauma = Math.min(1, this.trauma + 0.24);
    this.vfx.emitSparks(_vA.x, _vA.y, _vA.z, def.secondaryColor, 10, 12, 0.3, 0.95);
    this.audio.playPlasma();
  }

  private applyFractalDamageToObstacle(obs: ObstacleDef, hitX: number, hitY: number, hitZ: number, dmg: number): void {
    if (!obs.destructible || obs.destroyed) return;
    obs.hp -= dmg;
    const vis = this.obstacleVisuals.find((v) => v.def.id === obs.id);
    if (!vis || !vis.crackCanvas || !vis.crackTex) return;

    const tier = classifyDamageTier(obs.hp, obs.maxHp);
    if (tier !== vis.lastTier && tier !== 'shattered') {
      vis.lastTier = tier;
      drawFractalCrackSurface(vis.crackCanvas, tier, obs.id.length * 1337 + Math.round(hitX * 11), '#ff8a2b');
      vis.crackTex.needsUpdate = true;
      this.fracturesCaused++;
      this.audio.playFractureShatter();
    }

    if (obs.hp <= 0) {
      obs.destroyed = true;
      vis.lastTier = 'shattered';
      this.scene.remove(vis.mesh);
      const cx = (obs.minX + obs.maxX) * 0.5;
      const cz = (obs.minZ + obs.maxZ) * 0.5;
      const cy = obs.baseY + obs.height * 0.5;
      this.vfx.spawnFractalShards(
        new THREE.Vector3(cx, cy, cz),
        Math.max(4, obs.maxX - obs.minX),
        Math.max(3, obs.height),
        'concrete',
        14,
        Math.round(Math.abs(cx * 31 + cz * 17)),
      );
      this.vfx.emitSmoke(cx, cy, cz, 0x7d7264, 14, 5, 1.4, 1.8, 3.2);
      this.vfx.emitSparks(hitX, hitY, hitZ, 0xffb443, 14, 14, 0.45, 1.0);
      this.audio.playFractureShatter();
      this.audio.playExplosion(0.8);
      this.fracturesCaused += 2;
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.032);
      // Dynamically reopen A* navgrid cells!
      refreshNavGridObstacles(this.navGrid, this.stage.obstacles);
    }
  }

  private detonateHazard(hz: HazardDef): void {
    if (hz.exploded) return;
    hz.exploded = true;
    const hv = this.hazardVisuals.find((v) => v.def.id === hz.id);
    if (hv) this.scene.remove(hv.mesh);

    const hy = groundHeightAt(hz.x, hz.z) + 1.4;
    const isFuel = hz.type === 'fuel';
    const radius = isFuel ? 14 : 15;
    this.score += SCORE_VALUES.hazard;

    if (isFuel) {
      this.vfx.emitExplosionCombo(hz.x, hy, hz.z, 'fuel', radius);
      this.audio.playExplosion(1.3);
      this.trauma = Math.min(1, this.trauma + 0.52);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.042);
      this.damageArea(hz.x, hz.z, radius, 130, true);
    } else {
      this.vfx.emitExplosionCombo(hz.x, hy, hz.z, 'cryo', radius);
      this.audio.playCryoHiss();
      this.coolantBuffSec = Math.max(this.coolantBuffSec, 6.0);
      this.heat = 0;
      this.overheated = false;
      // Cryo blast slows nearby enemies & fractures them
      for (const e of this.enemies) {
        if (e.aiState === 'ko') continue;
        const d = Math.hypot(e.x - hz.x, e.z - hz.z);
        if (d < radius) {
          e.slowTimer = 5.5;
          this.damageEnemy(e, calculateSplashDamage(55, d, radius), false);
        }
      }
      if (Math.hypot(this.px - hz.x, this.pz - hz.z) < radius) {
        this.showBanner('CRYO VENT ACTIVE', 'WEAPON COOLANT OVERCHARGED');
      }
    }
  }

  private damageArea(x: number, z: number, radius: number, maxDmg: number, chainHazards = false): void {
    // Damage enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.aiState === 'ko') continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d < radius + e.radius) {
        this.damageEnemy(e, calculateSplashDamage(maxDmg, Math.max(0, d - e.radius), radius), true);
      }
    }
    // Damage relays
    for (const rv of this.relayVisuals) {
      if (rv.def.destroyed) continue;
      const d = Math.hypot(rv.def.x - x, rv.def.z - z);
      if (d < radius + 3.0) {
        this.damageRelay(rv, calculateSplashDamage(maxDmg, Math.max(0, d - 2.0), radius));
      }
    }
    // Fracture destructible cover
    for (const obs of this.stage.obstacles) {
      if (!obs.destructible || obs.destroyed) continue;
      const cx = (obs.minX + obs.maxX) * 0.5;
      const cz = (obs.minZ + obs.maxZ) * 0.5;
      const d = Math.hypot(cx - x, cz - z);
      if (d < radius + 4.5) {
        this.applyFractalDamageToObstacle(obs, cx, obs.baseY + obs.height * 0.5, cz, maxDmg * 0.85);
      }
    }
    // Chain explosive barrels
    if (chainHazards) {
      for (const hz of this.stage.hazards) {
        if (hz.exploded) continue;
        if (Math.hypot(hz.x - x, hz.z - z) < radius) {
          this.detonateHazard(hz);
        }
      }
    }
  }

  private damageRelay(rv: RelayVisual, dmg: number): void {
    if (rv.def.destroyed || dmg <= 0) return;
    rv.def.hp -= dmg;
    this.hitMarkerTick++;
    this.hitMarkerKill = rv.def.hp <= 0;
    this.audio.playHit(rv.def.hp <= 0);

    const tier = classifyDamageTier(rv.def.hp, rv.def.maxHp);
    if (tier !== rv.lastTier) {
      rv.lastTier = tier;
      this.fracturesCaused++;
      rv.coreMat.emissiveIntensity = tier === 'critical' ? 2.4 : 1.8;
    }

    if (rv.def.hp <= 0) {
      rv.def.destroyed = true;
      rv.beam.visible = false;
      rv.ring.visible = false;
      rv.coreMat.color.setHex(0x2d2926);
      rv.coreMat.emissive.setHex(0x000000);
      rv.coreMat.emissiveIntensity = 0;

      const ry = groundHeightAt(rv.def.x, rv.def.z) + 3.0;
      this.vfx.emitExplosionCombo(rv.def.x, ry, rv.def.z, 'fuel', 14);
      this.vfx.spawnFractalShards(new THREE.Vector3(rv.def.x, ry, rv.def.z), 4.2, 4.8, 'steel', 15);
      this.score += SCORE_VALUES.relay;
      this.audio.playRelayDown();
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
      this.trauma = Math.min(1, this.trauma + 0.55);

      const destroyedCount = this.stage.relays.filter((r) => r.destroyed).length;
      if (destroyedCount >= this.stage.relays.length) {
        this.spawnBossDreadnought();
      } else {
        this.showBanner(`${rv.def.label.toUpperCase()} DOWN`, `${destroyedCount}/${this.stage.relays.length} RELAYS DISABLED`);
        // Dispatch a reinforcement squad
        this.wave += 1;
        this.spawnWaveReinforcements(this.wave);
      }
    }
  }

  private damageEnemy(e: ActiveEnemy, dmg: number, showMarker = true): void {
    if (e.aiState === 'ko' || dmg <= 0) return;
    e.hp -= dmg;
    e.hitFlashTimer = 0.06;
    if (e.aiState === 'patrol' || e.aiState === 'investigate') {
      e.aiState = e.type === 'scout' ? 'flank' : 'combat';
    }

    const tier = classifyDamageTier(e.hp, e.maxHp);
    if (tier !== e.lastTier && tier !== 'shattered') {
      e.lastTier = tier;
      drawFractalCrackSurface(
        e.rig.crackCanvas,
        tier,
        e.id.length * 913 + Math.round(e.x * 13),
        e.type === 'boss' ? '#ff2d20' : '#ff9d2e',
      );
      e.rig.crackTex.needsUpdate = true;
      this.fracturesCaused++;
    }

    if (showMarker) {
      this.hitMarkerTick++;
      this.hitMarkerKill = e.hp <= 0;
      this.audio.playHit(e.hp <= 0);
    }

    if (e.hp <= 0) {
      e.hp = 0;
      e.aiState = 'ko';
      e.koTimer = 0.42;
      if (e.rig.laserLine) e.rig.laserLine.visible = false;
      if (e.rig.mortarRing) e.rig.mortarRing.visible = false;
      this.attackTokens.release(e.id);
      this.enemiesEliminated++;
      this.score += SCORE_VALUES[e.type];
      this.hitstopTimer = Math.max(this.hitstopTimer, e.type === 'boss' ? 0.08 : 0.038);
      this.trauma = Math.min(1, this.trauma + (e.type === 'boss' ? 0.8 : 0.25));

      const ey = e.y + (e.type === 'boss' ? 5.2 : 2.2);
      this.vfx.emitExplosionCombo(e.x, ey, e.z, e.type === 'boss' ? 'boss' : 'mech', e.type === 'boss' ? 20 : 10);
      this.vfx.spawnFractalShards(
        new THREE.Vector3(e.x, ey, e.z),
        e.type === 'boss' ? 5.4 : 2.5,
        e.type === 'boss' ? 4.4 : 2.2,
        'enemy',
        e.type === 'boss' ? 18 : 13,
      );
      this.audio.playExplosion(e.type === 'boss' ? 1.5 : 0.95);
      this.audio.playFractureShatter();

      if (e.type === 'boss') {
        this.bossDefeated = true;
        setTimeout(() => {
          if (!this.disposed && this.phase === 'playing') {
            this.finishRun('victory');
          }
        }, 680);
      }
    }
  }

  private damagePlayer(dmg: number): void {
    if (this.phase !== 'playing' || dmg <= 0) return;
    this.hp = Math.max(0, this.hp - dmg);
    this.damageTaken += dmg;
    this.damageFlashTick++;
    this.trauma = Math.min(1, this.trauma + 0.34);
    this.audio.playExplosion(0.55);

    const newTier = classifyDamageTier(this.hp, this.maxHp);
    if (newTier !== this.lastPlayerCrackTier && newTier !== 'intact') {
      this.lastPlayerCrackTier = newTier;
      this.audio.playFractureShatter();
    }

    if (this.hp <= 0) {
      this.vfx.emitExplosionCombo(this.px, this.py + 3.2, this.pz, 'boss', 15);
      this.finishRun('defeat');
    }
  }

  private spawnWaveReinforcements(waveNum: number): void {
    const comp = getWaveComposition(waveNum).slice(0, 5);
    const loopCount = this.stage.patrolLoops.length;
    comp.forEach((arch, idx) => {
      const loop = this.stage.patrolLoops[(idx + waveNum) % loopCount];
      const wp = loop.waypoints[idx % loop.waypoints.length];
      this.spawnEnemy(arch, wp.x, wp.z, (idx + waveNum) % loopCount);
    });
  }

  // ---------- SIMULATION STEP & LINKED TITAN KINEMATICS ----------
  private syncPlayerTransform(): void {
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.legYaw;
    this.playerRig.waistPivot.rotation.y = this.torsoYaw - this.legYaw;
    this.playerRig.torso.rotation.x = this.torsoPitch * 0.5;
  }

  private updateTitanKinematics(dt: number, distMoved: number, isTitle: boolean): void {
    const targetPose = isTitle ? 0 : 1;
    this.poseBlend += (targetPose - this.poseBlend) * Math.min(1, dt * 6.5);
    const p = this.poseBlend;
    const breath = Math.sin(this.elapsed * 1.9);

    // 1. Distance-synced 3-segment reverse-joint (digitigrade) leg gait
    const restHip = 0.52;
    const restKnee = -1.34;
    const restHock = 1.24;

    if (!isTitle && distMoved > 0.008) {
      this.walkCycle += distMoved * 0.44 * this.walkStrideSign;
      const s = Math.sin(this.walkCycle);
      const c = Math.cos(this.walkCycle);
      const parity = s >= 0 ? 1 : -1;
      if (parity !== this.stepParity) {
        this.stepParity = parity;
        this.audio.playFootstep(this.py / 6);
        this.trauma = Math.min(1, this.trauma + 0.032);
        this.vfx.emitSmoke(this.px, this.py + 0.3, this.pz, 0xb89c78, 3, 2.4, 0.72, 0.9, 1.2);
      }

      // Left leg swing + coordinated reverse knee/hock flex keeping claw foot flat
      const lh = restHip + s * 0.44;
      const lk = restKnee + Math.max(0, c) * 0.36;
      const lhk = restHock - Math.max(0, c) * 0.42;
      this.playerRig.leftLeg.hip.rotation.x = lh;
      this.playerRig.leftLeg.knee.rotation.x = lk;
      this.playerRig.leftLeg.hock.rotation.x = lhk;
      this.playerRig.leftLeg.ankle.rotation.x = -(lh + lk + lhk);

      // Right leg opposite phase
      const rh = restHip - s * 0.44;
      const rk = restKnee + Math.max(0, -c) * 0.36;
      const rhk = restHock - Math.max(0, -c) * 0.42;
      this.playerRig.rightLeg.hip.rotation.x = rh;
      this.playerRig.rightLeg.knee.rotation.x = rk;
      this.playerRig.rightLeg.hock.rotation.x = rhk;
      this.playerRig.rightLeg.ankle.rotation.x = -(rh + rk + rhk);

      // Front skirt apron lifts dynamically whenever either thigh swings forward
      this.playerRig.frontSkirt.rotation.x = Math.max(0, Math.max(s, -s)) * 0.28 + 0.06;
      // Heavy pelvic weight bob & roll
      this.playerRig.pelvis.position.y = Math.abs(s) * 0.22;
      this.playerRig.pelvis.rotation.z = s * 0.035;
    } else {
      const settle = Math.pow(0.06, dt);
      const strideOff = isTitle ? 0.14 : 0; // Wide heroic Stage 3 title stance
      this.playerRig.leftLeg.hip.rotation.x += ((restHip - strideOff) - this.playerRig.leftLeg.hip.rotation.x) * (1 - settle);
      this.playerRig.leftLeg.knee.rotation.x += ((restKnee + strideOff * 0.5) - this.playerRig.leftLeg.knee.rotation.x) * (1 - settle);
      this.playerRig.leftLeg.hock.rotation.x += ((restHock - strideOff * 0.4) - this.playerRig.leftLeg.hock.rotation.x) * (1 - settle);
      this.playerRig.leftLeg.ankle.rotation.x = -(
        this.playerRig.leftLeg.hip.rotation.x +
        this.playerRig.leftLeg.knee.rotation.x +
        this.playerRig.leftLeg.hock.rotation.x
      );

      this.playerRig.rightLeg.hip.rotation.x += ((restHip + strideOff * 0.65) - this.playerRig.rightLeg.hip.rotation.x) * (1 - settle);
      this.playerRig.rightLeg.knee.rotation.x += ((restKnee - strideOff * 0.35) - this.playerRig.rightLeg.knee.rotation.x) * (1 - settle);
      this.playerRig.rightLeg.hock.rotation.x += ((restHock + strideOff * 0.25) - this.playerRig.rightLeg.hock.rotation.x) * (1 - settle);
      this.playerRig.rightLeg.ankle.rotation.x = -(
        this.playerRig.rightLeg.hip.rotation.x +
        this.playerRig.rightLeg.knee.rotation.x +
        this.playerRig.rightLeg.hock.rotation.x
      );

      this.playerRig.frontSkirt.rotation.x = breath * 0.015;
      this.playerRig.pelvis.position.y = breath * 0.045;
      this.playerRig.pelvis.rotation.z *= settle;
    }

    const walkSwing = !isTitle && distMoved > 0.008 ? Math.sin(this.walkCycle) : 0;

    // 2. Right Arm + Primary Weapon (vertical brace for Vanguard, two-handed across chest for the 5 new Titans!)
    const isTwoHand = this.titanDef.holdPose === 'twohand';
    const rIdleShX = isTwoHand ? 0.56 : 0.78;
    const rIdleShZ = isTwoHand ? 0.14 : 0.24;
    const rIdleElX = isTwoHand ? 0.85 : 0.0;
    const rIdleWrX = isTwoHand ? -1.48 : -2.35;
    const rIdleWrY = isTwoHand ? 0.52 : 0.0;
    const rIdleWrZ = isTwoHand ? -0.1 : -0.14;

    const rAimShX = 0.56 + this.torsoPitch * 0.22 - this.rifleRecoil * 0.14;
    const rAimShZ = 0.06;
    const rAimElX = 1.01 + this.torsoPitch * 0.08 + this.rifleRecoil * 0.18;
    const rAimWrX = -1.57 + this.torsoPitch * 0.20 - this.rifleRecoil * 0.04;
    const rAimWrY = 0.0;
    const rAimWrZ = -0.04;

    this.playerRig.rightArm.shoulder.rotation.set(
      rIdleShX + (rAimShX - rIdleShX) * p + breath * 0.015,
      0,
      rIdleShZ + (rAimShZ - rIdleShZ) * p,
    );
    this.playerRig.rightArm.elbow.rotation.set(
      rIdleElX + (rAimElX - rIdleElX) * p + walkSwing * 0.03,
      0,
      0,
    );
    this.playerRig.rightArm.wrist.rotation.set(
      rIdleWrX + (rAimWrX - rIdleWrX) * p,
      rIdleWrY + (rAimWrY - rIdleWrY) * p,
      rIdleWrZ + (rAimWrZ - rIdleWrZ) * p,
    );
    this.playerRig.rifleGroup.position.z = -0.05 + this.rifleRecoil * 0.55;

    // Spin rotary minigun / leadwall shotgun barrels when firing!
    if (this.playerRig.barrelSpinner) {
      this.barrelSpinVel *= Math.pow(0.08, dt);
      this.playerRig.barrelSpinner.rotation.z += this.barrelSpinVel * dt;
    }

    // 3. Left Arm (Supports weapon cross-body for two-handed Titans on Title; fist brace for Vanguard!)
    const lIdleShX = isTwoHand ? 0.62 : -0.04;
    const lIdleShZ = isTwoHand ? 0.34 : -0.22;
    const lIdleElX = isTwoHand ? 0.92 : 0.16;

    const lCombatShX = 0.18 - walkSwing * 0.34;
    const lCombatShZ = -0.14;
    const lCombatElX = 0.52 + Math.max(0, walkSwing) * 0.18;

    this.playerRig.leftArm.shoulder.rotation.set(
      lIdleShX + (lCombatShX - lIdleShX) * p + breath * 0.018,
      0,
      lIdleShZ + (lCombatShZ - lIdleShZ) * p,
    );
    this.playerRig.leftArm.elbow.rotation.set(
      lIdleElX + (lCombatElX - lIdleElX) * p,
      0,
      0,
    );

    // 4. Twin Hinged Shoulder Secondary Auto-Cannon Pods
    const podPitch = isTitle ? 0.06 + breath * 0.02 : this.torsoPitch * 0.65;
    this.playerRig.missileArmL.rotation.x = -this.missileRecoilL * 0.14 + walkSwing * 0.025;
    this.playerRig.missilePodL.rotation.x = podPitch + this.missileRecoilL * 0.2;
    this.playerRig.missilePodL.position.z = -0.04 + this.missileRecoilL * 0.48;

    this.playerRig.missileArmR.rotation.x = -this.missileRecoilR * 0.14 - walkSwing * 0.025;
    this.playerRig.missilePodR.rotation.x = podPitch + this.missileRecoilR * 0.2;
    this.playerRig.missilePodR.position.z = -0.04 + this.missileRecoilR * 0.48;

    // 5. Central Optic Camera tracks turning velocity & brightens when auto-fire is locked!
    let yawDelta = this.torsoYaw - this.prevTorsoYaw;
    yawDelta = ((yawDelta + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.prevTorsoYaw = this.torsoYaw;
    const opticTargetY = isTitle ? Math.sin(this.elapsed * 0.85) * 0.2 : Math.max(-0.26, Math.min(0.26, yawDelta * 4.5));
    this.playerRig.headOptic.rotation.y += (opticTargetY - this.playerRig.headOptic.rotation.y) * Math.min(1, dt * 8);
    this.playerRig.opticGlowMat.emissiveIntensity = (this.autoFireLocked || this.mouseLeft || this.touchFire ? 2.6 : 1.65) + breath * 0.15;
  }

  private stepSimulation(dt: number): void {
    this.runTimeSec += dt;
    this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    if (this.bannerTimer <= 0 && this.bannerTitle) {
      this.bannerTitle = null;
      this.bannerSub = null;
    }

    // 1. Mobile Right Thumbstick Torso Aiming (completely independent of legs!)
    if (Math.abs(this.touchAimYaw) > 0.02 || Math.abs(this.touchAimPitch) > 0.02) {
      this.torsoYaw -= this.touchAimYaw * 2.15 * dt;
      this.torsoPitch = Math.max(-0.42, Math.min(0.45, this.torsoPitch + this.touchAimPitch * 1.35 * dt));
    }

    // 2. Camera-Relative Directional Movement (Left Thumbstick + WASD) — ZERO leg spinning!
    let moveX = this.touchMoveTurn;     // stick right (+1) -> strafe right relative to torsoYaw
    let moveY = this.touchMoveForward;  // stick up (+1) -> walk forward along torsoYaw
    if (this.keys.has('d') || this.keys.has('arrowright')) moveX += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) moveX -= 1;
    if (this.keys.has('w') || this.keys.has('arrowup')) moveY += 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) moveY -= 1;

    const desired = computeDirectionalMoveVelocity(moveX, moveY, this.torsoYaw, this.titanDef.moveSpeed);
    const prevX = this.px;
    const prevZ = this.pz;
    this.px += desired.vx * dt;
    this.pz += desired.vz * dt;

    // Smoothly orient legs along travel vector (reverses stride cleanly when backing up!)
    const aligned = stepLegYawTowardVelocity(this.legYaw, desired.vx, desired.vz, dt, 6.8);
    this.legYaw = aligned.legYaw;
    this.walkStrideSign = aligned.strideSign;

    const targetSpd = desired.mag * this.titanDef.moveSpeed;
    this.speed += (targetSpd - this.speed) * Math.min(1, dt * 8.5);

    const pPos = { x: this.px, z: this.pz };
    resolveObstacleCollision(pPos, 2.5, this.stage.obstacles, this.stage.playableHalf);
    this.px = pPos.x;
    this.pz = pPos.z;
    const targetY = groundHeightAt(this.px, this.pz);
    this.py += (targetY - this.py) * Math.min(1, dt * 14);

    const distMoved = Math.hypot(this.px - prevX, this.pz - prevZ);
    this.updateTitanKinematics(dt, distMoved, false);

    // Subtle damaged mech smoke trail on low HP
    if (this.hp < this.maxHp * 0.45) {
      this.stepDustTimer -= dt;
      if (this.stepDustTimer <= 0) {
        this.stepDustTimer = 0.14;
        this.vfx.emitSmoke(this.px, this.py + 5.2, this.pz, 0x2f2924, 1, 1.5, 0.9, 0.95, 2.8);
      }
    }

    this.syncPlayerTransform();

    // 3. Repair Pad & Secret Pickups
    const rp = this.stage.repairPad;
    this.repairCooldown = Math.max(0, this.repairCooldown - dt);
    const onPad = Math.hypot(this.px - rp.x, this.pz - rp.z) < rp.radius;
    this.repairPadActive = onPad && this.hp < this.maxHp;
    if (this.repairPadActive) {
      this.hp = Math.min(this.maxHp, this.hp + 16 * dt);
      if (this.hp > this.maxHp * 0.75) this.lastPlayerCrackTier = 'intact';
    }

    for (const pv of this.pickupVisuals) {
      if (pv.def.collected) continue;
      if (Math.hypot(this.px - pv.def.x, this.pz - pv.def.z) < 4.2) {
        pv.def.collected = true;
        this.scene.remove(pv.mesh);
        this.audio.playPickup();
        if (pv.def.type === 'repair') {
          this.hp = Math.min(this.maxHp, this.hp + 55);
          this.lastPlayerCrackTier = classifyDamageTier(this.hp, this.maxHp);
          this.showBanner('REPAIR CORE ACQUIRED', '+55 CHASSIS ARMOR RESTORED');
        } else {
          this.coolantBuffSec = 10.0;
          this.heat = 0;
          this.overheated = false;
          this.showBanner('CRYO COOLANT CELL', '10S LOW-HEAT OVERCHARGE');
        }
        this.vfx.emitSparks(this.px, this.py + 3.0, this.pz, pv.def.type === 'repair' ? 0x34d399 : 0x38bdf8, 16, 12, 0.55, 1.0);
      }
    }

    // 4. Weapons, Heat & Recoil
    this.autoCooldown = Math.max(0, this.autoCooldown - dt);
    this.plasmaCooldown = Math.max(0, this.plasmaCooldown - dt);
    this.coolantBuffSec = Math.max(0, this.coolantBuffSec - dt);
    const cooled = stepWeaponHeat({ heat: this.heat, overheated: this.overheated }, dt);
    this.heat = cooled.heat;
    this.overheated = cooled.overheated;

    // Diegetic reactor vents & radiator grilles glow hotter as weapon heat rises
    this.playerRig.reactorVentMat.emissiveIntensity = 0.25 + (this.heat / 100) * 2.4;
    this.playerRig.plasmaGlowMat.emissiveIntensity = this.plasmaCooldown <= 0 ? 1.65 : 0.22;

    this.autoFireLocked = this.detectDirectionalAutoFireTarget();
    // Primary guns: manual FIRE/LMB OR automatic directional fire whenever aiming at a target!
    if (this.mouseLeft || this.touchFire || this.autoFireLocked) {
      this.fireAutocannon();
    }
    // Secondary shoulder cannon systems: ALWAYS ON AUTO based on proximity (+ optional manual override)
    if (this.plasmaCooldown <= 0) {
      const manualPod = this.mouseRight || this.keys.has(' ') || this.keys.has('e');
      this.firePlasmaAtProximity(manualPod);
    }

    this.rifleRecoil *= Math.pow(0.015, dt);
    this.missileRecoilL *= Math.pow(0.04, dt);
    this.missileRecoilR *= Math.pow(0.04, dt);

    if (this.rifleFlashTimer > 0) {
      this.rifleFlashTimer -= dt;
      if (this.rifleFlashTimer <= 0) {
        this.playerRig.rifleMuzzleFlash.visible = false;
        this.playerRig.rifleMuzzleLight.intensity = 0;
      }
    }
    if (this.missileFlashTimerL > 0) {
      this.missileFlashTimerL -= dt;
      if (this.missileFlashTimerL <= 0) {
        this.playerRig.missileFlashL.visible = false;
      }
    }
    if (this.missileFlashTimerR > 0) {
      this.missileFlashTimerR -= dt;
      if (this.missileFlashTimerR <= 0) {
        this.playerRig.missileFlashR.visible = false;
      }
    }

    // Delayed ghost damage bar drain
    if (this.ghostHp > this.hp) {
      this.ghostHp = Math.max(this.hp, this.ghostHp - 32 * dt);
    } else {
      this.ghostHp = this.hp;
    }

    // 4. Projectiles
    this.stepProjectiles(dt);

    // 5. Enemies Pathway AI
    this.stepEnemies(dt);

    // 6. Wave Reinforcement Pacing (keeps stage lively while relays stand)
    const alive = this.enemies.filter((e) => e.aiState !== 'ko').length;
    if (alive <= 2 && !this.bossSpawned && !this.wavePending) {
      this.wavePending = true;
      this.waveTimer = 3.2;
    }
    if (this.wavePending) {
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) {
        this.wavePending = false;
        if (!this.bossSpawned) {
          this.wave += 1;
          this.spawnWaveReinforcements(this.wave);
          this.showBanner(`REINFORCEMENTS INBOUND`, `WAVE ${String(this.wave).padStart(2, '0')} PATROLS DEPLOYED`);
        }
      }
    }
  }

  private stepProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      const nx = p.mesh.position.x + p.vx * dt;
      const ny = p.mesh.position.y + p.vy * dt;
      const nz = p.mesh.position.z + p.vz * dt;
      p.mesh.position.set(nx, ny, nz);

      let hit = false;
      const gh = groundHeightAt(nx, nz);

      if (p.life <= 0 || ny <= gh + 0.1 || Math.abs(nx) > this.stage.playableHalf || Math.abs(nz) > this.stage.playableHalf) {
        hit = true;
        if (p.isPlasma) {
          this.vfx.emitExplosionCombo(nx, Math.max(gh + 0.5, ny), nz, 'plasma', p.splashRadius);
          this.audio.playExplosion(1.1);
          this.trauma = Math.min(1, this.trauma + 0.36);
          if (p.fromPlayer) this.damageArea(nx, nz, p.splashRadius, p.damage, true);
        } else {
          this.vfx.emitSparks(nx, Math.max(gh + 0.3, ny), nz, p.fromPlayer ? 0xffd27a : 0xff4d4d, 5, 9, 0.25, 0.7);
        }
      }

      if (!hit) {
        const obs = findObstacleAtPoint(nx, ny, nz, this.stage.obstacles);
        if (obs) {
          hit = true;
          if (p.isPlasma) {
            this.vfx.emitExplosionCombo(nx, ny, nz, 'plasma', p.splashRadius);
            this.audio.playExplosion(1.0);
            this.damageArea(nx, nz, p.splashRadius, p.damage, true);
          } else {
            this.vfx.emitSparks(nx, ny, nz, p.fromPlayer ? 0xffb443 : 0xff4d4d, 7, 11, 0.3, 0.8);
            if (p.fromPlayer && obs.destructible) {
              this.applyFractalDamageToObstacle(obs, nx, ny, nz, p.damage);
              this.vfx.emitChunks(nx, ny, nz, 0x827668, 3, 8, 0.8, 0.7);
            }
          }
        }
      }

      if (!hit && p.fromPlayer) {
        // Check explosive fuel / cryo hazards
        for (const hz of this.stage.hazards) {
          if (hz.exploded) continue;
          const hy = groundHeightAt(hz.x, hz.z) + 1.4;
          if (Math.hypot(nx - hz.x, nz - hz.z) < 1.9 && Math.abs(ny - hy) < 2.2) {
            hit = true;
            this.detonateHazard(hz);
            break;
          }
        }
      }

      if (!hit && p.fromPlayer) {
        // Check Objective Relay Pylons
        for (const rv of this.relayVisuals) {
          if (rv.def.destroyed) continue;
          const ry = groundHeightAt(rv.def.x, rv.def.z) + 3.4;
          if (Math.hypot(nx - rv.def.x, nz - rv.def.z) < 3.1 && Math.abs(ny - ry) < 4.5) {
            hit = true;
            if (p.isPlasma) {
              this.vfx.emitExplosionCombo(nx, ny, nz, 'plasma', p.splashRadius);
              this.audio.playExplosion(1.0);
              this.damageArea(nx, nz, p.splashRadius, p.damage, true);
            } else {
              this.vfx.emitSparks(nx, ny, nz, 0xff9d2e, 9, 12, 0.32, 0.9);
              this.damageRelay(rv, p.damage);
            }
            break;
          }
        }
      }

      if (!hit && p.fromPlayer) {
        // Check Enemies
        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const e = this.enemies[j];
          if (e.aiState === 'ko') continue;
          const ey = e.y + (e.type === 'boss' ? 5.2 : 2.3);
          const hitRad = e.radius + (p.isPlasma ? 0.9 : 0.45);
          if (Math.hypot(nx - e.x, nz - e.z) < hitRad && Math.abs(ny - ey) < (e.type === 'boss' ? 5.0 : 2.7)) {
            hit = true;
            if (p.isPlasma) {
              this.vfx.emitExplosionCombo(nx, ny, nz, 'plasma', p.splashRadius);
              this.audio.playExplosion(1.1);
              this.damageArea(nx, nz, p.splashRadius, p.damage, true);
            } else {
              this.vfx.emitSparks(nx, ny, nz, 0xffb443, 9, 12, 0.35, 0.95);
              this.vfx.emitChunks(nx, ny, nz, 0x6f2d28, 3, 9, 0.75, 0.7);
              this.damageEnemy(e, p.damage, true);
            }
            break;
          }
        }
      } else if (!hit && !p.fromPlayer) {
        // Enemy bolt hitting player mech
        if (Math.hypot(nx - this.px, nz - this.pz) < 2.8 && Math.abs(ny - (this.py + 3.4)) < 3.4) {
          hit = true;
          this.vfx.emitSparks(nx, ny, nz, 0xff3b3b, 12, 13, 0.38, 1.0);
          this.damagePlayer(p.damage);
        }
      }

      if (hit) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private stepEnemies(dt: number): void {
    const others = this.enemies
      .filter((o) => o.aiState !== 'ko')
      .map((o) => ({ x: o.x, z: o.z, radius: o.radius }));

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];

      // KO topple transition (no sudden pop-out)
      if (e.aiState === 'ko') {
        e.koTimer -= dt;
        e.rig.group.rotation.x += dt * 2.4;
        e.rig.group.position.y -= dt * 1.4;
        e.rig.group.scale.multiplyScalar(Math.pow(0.28, dt));
        if (e.koTimer <= 0) {
          this.scene.remove(e.rig.group);
          if (e.rig.mortarRing) this.scene.remove(e.rig.mortarRing);
          e.rig.crackTex.dispose();
          this.enemies.splice(i, 1);
        }
        continue;
      }

      // Hit flash decay
      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer -= dt;
        for (const m of e.rig.bodyMaterials) {
          m.emissive.setHex(e.hitFlashTimer > 0 ? 0xffffff : 0x000000);
          m.emissiveIntensity = e.hitFlashTimer > 0 ? 0.65 : 0;
        }
      }

      const slowFactor = e.slowTimer > 0 ? 0.45 : 1.0;
      if (e.slowTimer > 0) e.slowTimer -= dt;

      // Damaged smoke cue
      if (e.hp < e.maxHp * 0.4 && Math.random() < dt * 4.5) {
        this.vfx.emitSmoke(e.x, e.y + (e.type === 'boss' ? 6.5 : 2.8), e.z, 0x2c2520, 1, 1.5, 0.75, 0.8, 2.2);
      }

      const dxP = this.px - e.x;
      const dzP = this.pz - e.z;
      const distP = Math.hypot(dxP, dzP);
      const hasLOS = distP < 64 && lineOfSightClear(e.x, e.z, this.px, this.pz, this.stage.obstacles, 0.35, 3.0);

      // Billboard floating HP bar toward camera
      e.rig.hpBarGroup.lookAt(this.camera.position);
      const hpRatio = Math.max(0.01, e.hp / e.maxHp);
      e.rig.hpBarFill.scale.x = hpRatio;

      // State transitions (only engage aggressively when playing)
      if (this.phase === 'playing') {
        if (e.aiState === 'patrol' && (hasLOS && distP < 48 || distP < 24)) {
          e.aiState = e.type === 'scout' ? 'flank' : 'combat';
          e.repathTimer = 0;
        }
      } else {
        // During title screen camera tour keep enemies patrolling seamlessly!
        e.aiState = 'patrol';
      }

      // Boss mortar telegraph ring resolution
      if (e.type === 'boss' && e.mortarActive && e.mortarTarget && e.rig.mortarRing) {
        e.mortarTimer = (e.mortarTimer ?? 0) - dt;
        const t = Math.max(0, e.mortarTimer / 1.15);
        e.rig.mortarRing.scale.setScalar(0.85 + Math.sin(t * 20) * 0.08);
        if (e.mortarTimer <= 0) {
          e.mortarActive = false;
          e.rig.mortarRing.visible = false;
          const mx = e.mortarTarget.x;
          const mz = e.mortarTarget.z;
          this.vfx.emitExplosionCombo(mx, groundHeightAt(mx, mz) + 0.6, mz, 'fuel', 11);
          this.audio.playExplosion(1.15);
          if (Math.hypot(this.px - mx, this.pz - mz) < 6.2) {
            this.damagePlayer(22);
          }
        }
      }

      // --- Movement & A* Path Following ---
      let moveTarget: Vec2 | null = null;
      e.repathTimer -= dt;

      if (e.type !== 'turret' && e.aiState !== 'charge' && e.aiState !== 'telegraph') {
        if (e.aiState === 'patrol') {
          const loop = this.stage.patrolLoops[e.patrolLoopIdx];
          const wp = loop.waypoints[e.patrolWpIdx];
          if (Math.hypot(e.x - wp.x, e.z - wp.z) < 5.0) {
            e.patrolWpIdx = (e.patrolWpIdx + 1) % loop.waypoints.length;
            e.repathTimer = 0;
          }
          if (e.repathTimer <= 0) {
            e.path = findPath(this.navGrid, { x: e.x, z: e.z }, loop.waypoints[e.patrolWpIdx], true);
            e.pathIndex = e.path.length > 1 ? 1 : 0;
            e.repathTimer = 1.6 + Math.random() * 0.6;
          }
        } else if (e.aiState === 'flank') {
          if (e.repathTimer <= 0) {
            const ft = computeFlankTarget({ x: this.px, z: this.pz }, this.torsoYaw, e.flankSide, 22);
            e.path = findPath(this.navGrid, { x: e.x, z: e.z }, ft, true);
            e.pathIndex = e.path.length > 1 ? 1 : 0;
            e.repathTimer = 1.1 + Math.random() * 0.4;
          }
        } else if (e.aiState === 'combat') {
          const holdRange = e.type === 'boss' ? 24 : e.type === 'charger' ? 14 : 20;
          if (distP > holdRange || !hasLOS) {
            if (e.repathTimer <= 0) {
              e.path = findPath(this.navGrid, { x: e.x, z: e.z }, { x: this.px, z: this.pz }, true);
              e.pathIndex = e.path.length > 1 ? 1 : 0;
              e.repathTimer = 0.85 + Math.random() * 0.35;
            }
          } else {
            e.path = [];
          }
        }

        if (e.path.length > 0) {
          if (e.pathIndex < e.path.length) {
            const wp = e.path[e.pathIndex];
            if (Math.hypot(e.x - wp.x, e.z - wp.z) < 3.0) {
              e.pathIndex++;
            }
          }
          if (e.pathIndex < e.path.length) {
            moveTarget = e.path[e.pathIndex];
          }
        }
      }

      // Execute movement
      let movedDist = 0;
      if (e.aiState === 'charge') {
        e.chargeTimer -= dt;
        const chargeSpeed = 23.0 * slowFactor;
        e.x += e.chargeDirX * chargeSpeed * dt;
        e.z += e.chargeDirZ * chargeSpeed * dt;
        movedDist = chargeSpeed * dt;
        if (Math.hypot(this.px - e.x, this.pz - e.z) < 4.2) {
          this.damagePlayer(18);
          e.aiState = 'combat';
          e.chargeTimer = 0;
          e.fireCooldown = 2.2;
        }
        if (e.chargeTimer <= 0) {
          e.aiState = 'combat';
          e.fireCooldown = 1.6;
        }
      } else if (moveTarget && e.speed > 0) {
        const sep = computeSeparationForce({ x: e.x, z: e.z }, others, e.type === 'boss' ? 8 : 5.8);
        let dirX = moveTarget.x - e.x;
        let dirZ = moveTarget.z - e.z;
        const dLen = Math.hypot(dirX, dirZ) || 1;
        dirX = dirX / dLen + sep.x * 0.7;
        dirZ = dirZ / dLen + sep.z * 0.7;
        const nLen = Math.hypot(dirX, dirZ) || 1;
        dirX /= nLen;
        dirZ /= nLen;

        const spd = e.speed * slowFactor * (e.aiState === 'patrol' ? 0.65 : 1.0);
        e.x += dirX * spd * dt;
        e.z += dirZ * spd * dt;
        movedDist = spd * dt;

        // Smooth facing turn toward travel direction when patrolling
        if (e.aiState === 'patrol') {
          const desiredYaw = Math.atan2(-dirX, -dirZ);
          let diff = desiredYaw - e.yaw;
          diff = ((diff + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          e.yaw += diff * Math.min(1, dt * 6);
        }
      }

      // Resolve arena & obstacle collisions + hug terrain elevation
      const ePos = { x: e.x, z: e.z };
      resolveObstacleCollision(ePos, e.radius, this.stage.obstacles, this.stage.playableHalf);
      e.x = ePos.x;
      e.z = ePos.z;
      const targetEy = groundHeightAt(e.x, e.z);
      e.y += (targetEy - e.y) * Math.min(1, dt * 12);

      // Combat facing toward player
      if (this.phase === 'playing' && e.aiState !== 'patrol') {
        const aimYaw = Math.atan2(-dxP, -dzP);
        let diff = aimYaw - e.yaw;
        diff = ((diff + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        e.yaw += diff * Math.min(1, dt * 6.5);
      }

      // Walk leg swing synced to distance moved
      if (e.rig.legL && e.rig.legR) {
        if (movedDist > 0.005) {
          e.walkCycle += movedDist * 0.55;
          const s = Math.sin(e.walkCycle);
          e.rig.legL.rotation.x = s * 0.42;
          e.rig.legR.rotation.x = -s * 0.42;
        } else {
          e.rig.legL.rotation.x *= 0.85;
          e.rig.legR.rotation.x *= 0.85;
        }
      }

      e.rig.group.position.set(e.x, e.y, e.z);
      e.rig.group.rotation.y = e.yaw;

      // --- Attacks & Telegraphs (with crowd attack token pool) ---
      if (this.phase === 'playing' && e.aiState !== 'patrol') {
        e.fireCooldown -= dt;

        if (e.aiState === 'telegraph') {
          e.telegraphTimer -= dt;
          if (e.rig.laserLine) e.rig.laserLine.visible = true;
          if (e.telegraphTimer <= 0) {
            if (e.rig.laserLine) e.rig.laserLine.visible = false;
            if (e.type === 'charger') {
              e.aiState = 'charge';
              e.chargeTimer = 0.72;
              const len = Math.hypot(dxP, dzP) || 1;
              e.chargeDirX = dxP / len;
              e.chargeDirZ = dzP / len;
            } else {
              this.fireEnemyProjectile(e, e.type === 'boss' ? 16 : 14, e.type === 'boss' ? 46 : 38);
              e.aiState = 'combat';
              e.fireCooldown = e.type === 'boss' ? 1.55 : 2.3 + Math.random() * 0.8;
            }
            this.attackTokens.release(e.id);
          }
        } else if (e.fireCooldown <= 0 && hasLOS && distP < 66 && e.aiState !== 'charge') {
          if (e.type === 'boss' || this.attackTokens.request(e.id)) {
            if (e.type === 'turret' || (e.type === 'charger' && distP < 26)) {
              e.aiState = 'telegraph';
              e.telegraphTimer = e.type === 'turret' ? 0.62 : 0.48;
              this.audio.playTelegraph();
            } else if (e.type === 'boss') {
              // Boss alternates dual cannon volleys and ground mortar ring telegraphs
              if (!e.mortarActive && Math.random() < 0.42 && e.rig.mortarRing) {
                e.mortarActive = true;
                e.mortarTarget = { x: this.px, z: this.pz };
                e.mortarTimer = 1.15;
                e.rig.mortarRing.position.set(this.px, groundHeightAt(this.px, this.pz) + 0.2, this.pz);
                e.rig.mortarRing.visible = true;
                this.audio.playTelegraph();
              } else {
                this.fireEnemyProjectile(e, 14, 42);
              }
              e.fireCooldown = 1.45;
            } else {
              // Scout rapid bolt
              this.fireEnemyProjectile(e, 9, 34);
              e.fireCooldown = 1.9 + Math.random() * 1.0;
              this.attackTokens.release(e.id);
            }
          }
        }
      }
    }
  }

  private fireEnemyProjectile(e: ActiveEnemy, damage: number, speed: number): void {
    const startY = e.y + (e.type === 'boss' ? 6.0 : 2.35);
    _vA.set(e.x, startY, e.z);
    _vB.set(this.px, this.py + 3.4, this.pz).sub(_vA).normalize();
    const mesh = new THREE.Mesh(
      e.type === 'boss' ? this.bossBoltGeo : this.enemyBoltGeo,
      this.enemyBoltMat,
    );
    mesh.position.copy(_vA);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      vx: _vB.x * speed,
      vy: _vB.y * speed,
      vz: _vB.z * speed,
      damage,
      isPlasma: false,
      splashRadius: 0,
      life: 3.4,
      fromPlayer: false,
    });
  }

  // ---------- CAMERA & AMBIENT WORLD ANIMATION ----------
  private updateAmbientWorld(dt: number): void {
    this.spireDish.rotation.y += dt * 0.42;
    this.citadelShieldMesh.rotation.y -= dt * 0.18;

    for (const rv of this.relayVisuals) {
      if (rv.def.destroyed) continue;
      rv.ring.rotation.z += dt * 1.8;
      rv.ring.position.y = 4.6 + Math.sin(this.elapsed * 2.4) * 0.35;
    }

    for (const pv of this.pickupVisuals) {
      if (pv.def.collected) continue;
      pv.mesh.children[0].rotation.y += dt * 1.6;
      pv.mesh.children[0].position.y = 1.65 + Math.sin(this.elapsed * 2.8) * 0.28;
    }

    // Smoke column rising from downed recon walker wreck
    this.wreckSmokeTimer -= dt;
    if (this.wreckSmokeTimer <= 0) {
      this.wreckSmokeTimer = 0.28;
      const wr = this.stage.wreckProp;
      this.vfx.emitSmoke(wr.x, groundHeightAt(wr.x, wr.z) + 1.8, wr.z, 0x3b332d, 1, 0.9, 1.8, 1.15, 2.6);
    }
  }

  private updateCamera(dt: number): void {
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const shake = this.trauma * this.trauma * 0.85;
    const sx = (Math.random() - 0.5) * shake;
    const sy = (Math.random() - 0.5) * shake;

    if (this.phase === 'title') {
      // Heroic front-3/4 showcase matching the user's Stage 3 Titan drawing:
      // frame the full silhouette cleanly in the right half, clear of the left Titan selector.
      const t = this.elapsed * 0.16;
      const vpH = this.renderer.domElement.clientHeight || window.innerHeight || 900;
      const isShortLandscape = vpH <= 500 || this.camera.aspect >= 1.9;
      const distScale = isShortLandscape ? 1.12 : 1.0;
      const cx = this.px + (8.8 + Math.sin(t) * 2.2) * distScale;
      const cz = this.pz + (-14.5 + Math.cos(t * 0.7) * 1.8) * distScale;
      const cy = groundHeightAt(cx, cz) + (isShortLandscape ? 4.8 : 5.2);
      this.playerRig.waistPivot.rotation.y = Math.sin(t * 0.8) * 0.18 - 0.12;
      // Compute horizontal screen-left vector so the lookAt offset moves the Titan screen-right.
      const fx = this.px - cx;
      const fz = this.pz - cz;
      const fLen = Math.hypot(fx, fz) || 1;
      const leftX = fz / fLen;
      const leftZ = -fx / fLen;
      const shiftLeft = isShortLandscape ? 3.8 : 1.8;
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(
        this.px + leftX * shiftLeft,
        this.py + (isShortLandscape ? 4.1 : 4.4),
        this.pz + leftZ * shiftLeft,
      );
      return;
    }

    if (this.viewMode === '1st') {
      // Centered cleanly in front of the glowing cyan optic camera turret
      _vA.set(0, 1.98, -2.26);
      this.playerRig.torso.localToWorld(_vA);
      this.camera.position.set(_vA.x + sx * 0.35, _vA.y + sy * 0.35, _vA.z);
      this.getAimDirection(_vB);
      _vC.copy(this.camera.position).addScaledVector(_vB, 38);
      this.camera.lookAt(_vC);
      return;
    }

    // 3rd-person over-the-shoulder positioned high & right so center crosshair clears BOTH missile pods!
    this.playerRig.waistPivot.getWorldPosition(_vA);
    _vA.y += 3.5;
    _euler.set(this.torsoPitch * 0.55, this.torsoYaw, 0, 'YXZ');
    _vB.set(4.6, 3.8, 15.8).applyEuler(_euler);
    _vC.copy(_vA).add(_vB);

    // Prevent camera from clipping below sculpted terrain hills
    const minCamY = groundHeightAt(_vC.x, _vC.z) + 1.85;
    if (_vC.y < minCamY) _vC.y = minCamY;

    const damp = 1 - Math.exp(-12 * dt);
    this.camera.position.lerp(_vC, damp);
    this.camera.position.x += sx;
    this.camera.position.y += sy;

    this.getAimDirection(_vB);
    _vC.copy(_vA).addScaledVector(_vB, 38);
    this.camera.lookAt(_vC);
  }

  // ---------- LIVE 2D TACTICAL RADAR ----------
  private drawRadar(): void {
    const canvas = this.radarCanvas;
    if (!canvas || !this.radarTerrainCache) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const half = this.stage.playableHalf;
    const toMap = (wx: number, wz: number) => ({
      x: ((wx / half) * 0.5 + 0.5) * w,
      y: ((wz / half) * 0.5 + 0.5) * h,
    });

    ctx.drawImage(this.radarTerrainCache, 0, 0, w, h);

    // Active cover blocks
    for (const o of this.stage.obstacles) {
      if (o.destroyed) continue;
      const p1 = toMap(o.minX, o.minZ);
      const p2 = toMap(o.maxX, o.maxZ);
      ctx.fillStyle = o.destructible ? 'rgba(180, 160, 132, 0.72)' : 'rgba(92, 82, 70, 0.9)';
      ctx.fillRect(p1.x, p1.y, Math.max(2, p2.x - p1.x), Math.max(2, p2.y - p1.y));
    }

    // Repair pad
    const rp = toMap(this.stage.repairPad.x, this.stage.repairPad.z);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(rp.x, rp.y, (this.stage.repairPad.radius / (half * 2)) * w, 0, Math.PI * 2);
    ctx.stroke();

    // Objective Relays (diamond beacons)
    for (const r of this.stage.relays) {
      if (r.destroyed) continue;
      const mp = toMap(r.x, r.z);
      ctx.fillStyle = '#ff6b2b';
      ctx.beginPath();
      ctx.moveTo(mp.x, mp.y - 4.5);
      ctx.lineTo(mp.x + 4.5, mp.y);
      ctx.lineTo(mp.x, mp.y + 4.5);
      ctx.lineTo(mp.x - 4.5, mp.y);
      ctx.closePath();
      ctx.fill();
    }

    // Enemy A* pathways & state pings
    for (const e of this.enemies) {
      if (e.aiState === 'ko') continue;
      const ep = toMap(e.x, e.z);

      // Subtle dashed line showing active A* patrol/flank route on radar
      if (e.path.length > 1 && e.pathIndex < e.path.length) {
        ctx.strokeStyle = e.aiState === 'patrol' ? 'rgba(245, 158, 11, 0.25)' : 'rgba(248, 113, 113, 0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(ep.x, ep.y);
        for (let k = e.pathIndex; k < e.path.length; k++) {
          const wp = toMap(e.path[k].x, e.path[k].z);
          ctx.lineTo(wp.x, wp.y);
        }
        ctx.stroke();
      }

      ctx.fillStyle =
        e.type === 'boss' ? '#ff2d20' :
        e.aiState === 'patrol' ? '#fbbf24' :
        '#ef4444';
      const sz = e.type === 'boss' ? 4.8 : 2.7;
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, sz, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player torso vision cone + leg heading arrow
    const pp = toMap(this.px, this.pz);
    const torsoAngle = Math.atan2(-Math.sin(this.torsoYaw), -Math.cos(this.torsoYaw));
    ctx.fillStyle = 'rgba(230, 145, 40, 0.22)';
    ctx.beginPath();
    ctx.moveTo(pp.x, pp.y);
    ctx.arc(pp.x, pp.y, 24, torsoAngle - 0.42, torsoAngle + 0.42);
    ctx.closePath();
    ctx.fill();

    // Leg heading indicator (sky blue)
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pp.x, pp.y);
    ctx.lineTo(pp.x - Math.sin(this.legYaw) * 8, pp.y - Math.cos(this.legYaw) * 8);
    ctx.stroke();

    ctx.fillStyle = '#fff7ed';
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // ---------- HUD SNAPSHOT ----------
  private emitHud(): void {
    const { bearingDeg, cardinal } = computeCompassHeading(this.torsoYaw);
    const relaysDestroyed = this.stage.relays.filter((r) => r.destroyed).length;
    const hpPct = Math.round((this.hp / this.maxHp) * 100);
    const enemiesAlive = this.enemies.filter((e) => e.aiState !== 'ko').length;
    const enemiesAlerted = this.enemies.filter((e) => e.aiState !== 'ko' && e.aiState !== 'patrol').length;

    const objectiveHint = this.bossSpawned && !this.bossDefeated
      ? 'Destroy Goliath Dreadnought at North Citadel'
      : `Disable ${this.stage.relays.length - relaysDestroyed} Jammer Relay${this.stage.relays.length - relaysDestroyed === 1 ? '' : 's'} to lower shield`;

    this.onHudUpdate({
      phase: this.phase,
      outcome: this.outcome,
      viewMode: this.viewMode,
      muted: this.audio.muted,
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      ghostHp: Math.round(this.ghostHp),
      heat: Math.round(this.heat),
      overheated: this.overheated,
      coolantBuffSec: this.coolantBuffSec,
      plasmaPct: Math.round(Math.max(0, Math.min(100, (1 - this.plasmaCooldown / this.plasmaMaxCooldown) * 100))),
      plasmaCooldown: this.plasmaCooldown,
      titanClass: this.titanClass,
      autoFireLocked: this.autoFireLocked,
      secondaryTargetInRange: this.secondaryTargetInRange,
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      wave: this.wave,
      enemiesAlive,
      enemiesAlerted,
      relaysDestroyed,
      relaysTotal: this.stage.relays.length,
      relayStatuses: this.stage.relays.map((r) => ({
        id: r.id,
        label: r.label,
        hpPct: Math.max(0, Math.round((r.hp / r.maxHp) * 100)),
        destroyed: Boolean(r.destroyed),
      })),
      bossActive: Boolean(this.bossSpawned && !this.bossDefeated && this.bossEntity),
      bossName: 'Goliath Dreadnought',
      bossHpPct: this.bossEntity ? Math.max(0, Math.round((this.bossEntity.hp / this.bossEntity.maxHp) * 100)) : 0,
      zoneName: findZoneAt(this.px, this.pz, this.stage),
      speed: Math.abs(this.speed),
      twistDeg: computeTwistDegrees(this.torsoYaw, this.legYaw),
      bearingDeg,
      cardinal,
      pointerLocked: this.pointerLocked,
      repairPadActive: this.repairPadActive,
      damageTier: classifyDamageTier(this.hp, this.maxHp),
      fracturesCaused: this.fracturesCaused,
      bannerTitle: this.bannerTitle,
      bannerSub: this.bannerSub,
      hitMarkerTick: this.hitMarkerTick,
      hitMarkerKill: this.hitMarkerKill,
      damageFlashTick: this.damageFlashTick,
      objectiveHint,
      endRun: this.endRunSnapshot,
      canopyCrackPaths: generateCockpitCanopyCracks(hpPct, 4042),
    });
  }

  // ---------- RENDER LOOP (WITH SOFTWARE-WEBGL GUARD) ----------
  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += dt;

    if (this.phase !== 'paused') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        if (this.phase === 'playing') {
          this.stepSimulation(dt);
        } else if (this.phase === 'title') {
          this.updateTitanKinematics(dt, 0, true);
          this.stepEnemies(dt);
        }
        this.vfx.update(dt, this.elapsed);
      }
      this.updateAmbientWorld(dt);
      this.updateCamera(dt);
    }

    this.renderer.render(this.scene, this.camera);

    // Throttle HUD React updates to ~10Hz while radar redraws smoothly
    this.hudEmitAccum += dt;
    if (this.phase === 'playing' && this.hudEmitAccum >= 0.09) {
      this.hudEmitAccum = 0;
      this.drawRadar();
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  // ---------- INPUT & EVENTS ----------
  private onKeyDown = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase();
    if (this.phase === 'title' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      this.startRun(true);
      return;
    }
    if (k === 'p' || (k === 'escape' && (this.phase === 'playing' || this.phase === 'paused') && !this.pointerLocked)) {
      if (this.phase === 'playing' || this.phase === 'paused') {
        e.preventDefault();
        this.togglePause();
      }
      return;
    }
    if (k === 'm') {
      this.toggleMute();
      return;
    }
    if (k === 'r' && (this.phase === 'playing' || this.phase === 'paused' || this.phase === 'gameover')) {
      e.preventDefault();
      this.startRun(true);
      return;
    }
    if (k === 'v' && this.phase === 'playing') {
      this.toggleViewMode();
      return;
    }
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      e.preventDefault();
    }
    if ((k === 'e' || k === ' ') && this.phase === 'playing') {
      this.audio.init();
      this.firePlasmaAtProximity(true);
    }
    this.keys.add(k);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.key.toLowerCase());
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if (this.pointerLocked) {
      const sens = 0.0024;
      this.torsoYaw -= e.movementX * sens;
      this.torsoPitch = Math.max(-0.42, Math.min(0.45, this.torsoPitch - e.movementY * sens));
    } else if (this.isDraggingFallback) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.torsoYaw -= dx * 0.0045;
      this.torsoPitch = Math.max(-0.42, Math.min(0.45, this.torsoPitch - dy * 0.004));
    }
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('[data-touch-control="true"]')) return;

    this.audio.init();
    if (!this.pointerLocked && !this.isSoftwareGl) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // ignore
      }
    }
    if (e.button === 0) {
      this.mouseLeft = true;
      this.isDraggingFallback = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else if (e.button === 2) {
      this.mouseRight = true;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseLeft = false;
      this.isDraggingFallback = false;
    } else if (e.button === 2) {
      this.mouseRight = false;
    }
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (this.phase === 'playing') e.preventDefault();
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private onWindowBlur = (): void => {
    this.keys.clear();
    this.mouseLeft = false;
    this.mouseRight = false;
    this.touchMoveTurn = 0;
    this.touchMoveForward = 0;
    this.touchAimYaw = 0;
    this.touchAimPitch = 0;
    this.touchFire = false;
    this.isDraggingFallback = false;
  };

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('contextmenu', this.onContextMenu);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    window.addEventListener('blur', this.onWindowBlur);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('contextmenu', this.onContextMenu);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('blur', this.onWindowBlur);
    this.clearEnemies();
    this.clearProjectiles();
    this.vfx.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
