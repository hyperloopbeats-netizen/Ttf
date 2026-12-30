export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';
export type ViewMode = '3rd' | '1st';
export type OutcomeType = 'victory' | 'defeat' | null;

export type TitanClassId = 'vanguard' | 'northstar' | 'scorch' | 'ronin' | 'tone' | 'legion';

export interface TitanClassDef {
  id: TitanClassId;
  name: string;
  role: string;
  weaponName: string;
  secondaryName: string;
  accentHex: string;
  maxHp: number;
  moveSpeed: number;
  primaryDamage: number;
  primaryInterval: number;
  primarySpeed: number;
  primaryHeat: number;
  primaryPellets: number;
  primarySpread: number;
  primaryColor: number;
  secondaryDamage: number;
  secondaryCooldown: number;
  secondaryRange: number;
  secondarySplash: number;
  secondarySpeed: number;
  secondaryColor: number;
  holdPose: 'vertical' | 'twohand';
}

export type EnemyArchetype = 'scout' | 'turret' | 'charger' | 'boss';
export type EnemyAIState = 'patrol' | 'investigate' | 'combat' | 'flank' | 'telegraph' | 'charge' | 'ko';

export type HazardType = 'fuel' | 'cryo';
export type PickupType = 'repair' | 'coolant';

export type DamageTier = 'intact' | 'hairline' | 'fractured' | 'critical' | 'shattered';

export interface Vec2 {
  x: number;
  z: number;
}

export interface ZoneDef {
  id: string;
  name: string;
  role: string;
  x: number;
  z: number;
  radius: number;
}

export interface ObstacleDef {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  baseY: number;
  height: number;
  destructible: boolean;
  hp: number;
  maxHp: number;
  material: 'concrete' | 'steel' | 'rock';
  destroyed?: boolean;
}

export interface RelayDef {
  id: string;
  label: string;
  zoneId: string;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  destroyed?: boolean;
}

export interface HazardDef {
  id: string;
  type: HazardType;
  x: number;
  z: number;
  radius: number;
  exploded?: boolean;
}

export interface PickupDef {
  id: string;
  type: PickupType;
  label: string;
  x: number;
  z: number;
  collected?: boolean;
}

export interface PatrolLoopDef {
  id: string;
  zoneId: string;
  waypoints: Vec2[];
}

export interface CrackSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  depth: number;
  heat: number; // 0..1 emissive intensity
}

export interface ShardPoly {
  points: Array<{ x: number; y: number }>;
  cx: number;
  cy: number;
  area: number;
  seed: number;
}

export interface EndRunSnapshot {
  outcome: Exclude<OutcomeType, null>;
  score: number;
  bestScore: number;
  clearTimeSec: number;
  relaysDestroyed: number;
  relaysTotal: number;
  enemiesEliminated: number;
  damageTaken: number;
  fracturesCaused: number;
  bossHpPctRemaining: number;
  waveReached: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  outcome: OutcomeType;
  viewMode: ViewMode;
  muted: boolean;
  hp: number;
  maxHp: number;
  ghostHp: number;
  heat: number;
  overheated: boolean;
  coolantBuffSec: number;
  plasmaPct: number;
  plasmaCooldown: number;
  titanClass: TitanClassId;
  autoFireLocked: boolean;
  secondaryTargetInRange: boolean;
  score: number;
  bestScore: number;
  wave: number;
  enemiesAlive: number;
  enemiesAlerted: number;
  relaysDestroyed: number;
  relaysTotal: number;
  relayStatuses: Array<{ id: string; label: string; hpPct: number; destroyed: boolean }>;
  bossActive: boolean;
  bossName: string;
  bossHpPct: number;
  zoneName: string;
  speed: number;
  twistDeg: number;
  bearingDeg: number;
  cardinal: string;
  pointerLocked: boolean;
  repairPadActive: boolean;
  damageTier: DamageTier;
  fracturesCaused: number;
  bannerTitle: string | null;
  bannerSub: string | null;
  hitMarkerTick: number;
  hitMarkerKill: boolean;
  damageFlashTick: number;
  objectiveHint: string;
  endRun: EndRunSnapshot | null;
  canopyCrackPaths: Array<{ d: string; width: number; opacity: number }>;
}

export interface StageBlueprint {
  name: string;
  subtitle: string;
  playableHalf: number;
  terrainHalf: number;
  spawn: { x: number; z: number; yaw: number };
  landmark: { x: number; z: number; name: string };
  repairPad: { x: number; z: number; radius: number };
  zones: ZoneDef[];
  roads: Vec2[][];
  obstacles: ObstacleDef[];
  relays: RelayDef[];
  hazards: HazardDef[];
  pickups: PickupDef[];
  patrolLoops: PatrolLoopDef[];
  bossSpawn: Vec2;
  wreckProp: { x: number; z: number; yaw: number };
  gantries: Array<{ x: number; z: number; rotY: number; span: number; height: number }>;
}
