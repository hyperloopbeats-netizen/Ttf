import * as THREE from 'three';
import { generateFractalShards } from './fractalDamage';
import { groundHeightAt } from './levelData';

interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  scale: number;
  grow: number;
  life: number;
  maxLife: number;
  gravity: number;
  bounce: number;
}

interface ActiveShard {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  vrx: number;
  vry: number;
  vrz: number;
  life: number;
  maxLife: number;
  settled: boolean;
}

interface ActiveRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxRadius: number;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/**
 * Zero-GC pooled particle VFX system using InstancedMesh ring buffers +
 * extruded fractal polygon shard debris + expanding shockwave rings +
 * persistent fractal scorch/cryo decals + ambient drifting desert dust.
 */
export class ParticleAndFractureVFX {
  private readonly scene: THREE.Scene;

  // Pool 1: Glowing sparks / thermal embers (additive)
  private readonly sparkMax = 360;
  private sparkMesh: THREE.InstancedMesh;
  private sparks: PooledParticle[] = [];
  private sparkCursor = 0;

  // Pool 2: Volumetric dust & smoke plumes
  private readonly smokeMax = 220;
  private smokeMesh: THREE.InstancedMesh;
  private smokes: PooledParticle[] = [];
  private smokeCursor = 0;

  // Pool 3: Metallic shrapnel chunks (non-additive tumbling shards)
  private readonly chunkMax = 180;
  private chunkMesh: THREE.InstancedMesh;
  private chunks: PooledParticle[] = [];
  private chunkCursor = 0;

  // Ambient wind-blown desert dust motes
  private ambientDust: THREE.Points;
  private ambientPositions: Float32Array;
  private readonly ambientCount = 180;

  // Extruded fractal polygon shard debris (for wall shatters & mech KOs)
  private shards: ActiveShard[] = [];
  private readonly maxShards = 52;
  private shardMatConcrete: THREE.MeshStandardMaterial;
  private shardMatSteel: THREE.MeshStandardMaterial;
  private shardMatRed: THREE.MeshStandardMaterial;

  // Expanding shockwave rings
  private rings: ActiveRing[] = [];
  private ringGeo: THREE.RingGeometry;

  // Persistent ground decals (fractal blast scorch / cryo frost)
  private decals: THREE.Mesh[] = [];
  private readonly maxDecals = 26;
  private scorchTex: THREE.CanvasTexture;
  private cryoTex: THREE.CanvasTexture;
  private decalGeo: THREE.PlaneGeometry;

  constructor(
    scene: THREE.Scene,
    scorchTex: THREE.CanvasTexture,
    cryoTex: THREE.CanvasTexture,
  ) {
    this.scene = scene;
    this.scorchTex = scorchTex;
    this.cryoTex = cryoTex;

    // 1. Sparks pool (elongated glowing octahedra)
    const sparkGeo = new THREE.BoxGeometry(0.14, 0.14, 0.56);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, this.sparkMax);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.sparkMesh);
    for (let i = 0; i < this.sparkMax; i++) {
      this.sparks.push(this.emptyParticle());
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
      this.sparkMesh.setColorAt(i, _color.setHex(0xffb443));
    }

    // 2. Smoke / Dust pool
    const smokeGeo = new THREE.DodecahedronGeometry(0.55, 0);
    const smokeMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, this.smokeMax);
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.smokeMesh);
    for (let i = 0; i < this.smokeMax; i++) {
      this.smokes.push(this.emptyParticle());
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, _dummy.matrix);
      this.smokeMesh.setColorAt(i, _color.setHex(0x6e6050));
    }

    // 3. Tumbling metallic/concrete shrapnel chunks
    const chunkGeo = new THREE.TetrahedronGeometry(0.36, 0);
    const chunkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.55,
    });
    this.chunkMesh = new THREE.InstancedMesh(chunkGeo, chunkMat, this.chunkMax);
    this.chunkMesh.frustumCulled = false;
    this.chunkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.chunkMesh);
    for (let i = 0; i < this.chunkMax; i++) {
      this.chunks.push(this.emptyParticle());
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.chunkMesh.setMatrixAt(i, _dummy.matrix);
      this.chunkMesh.setColorAt(i, _color.setHex(0x5d5750));
    }

    // Ambient desert dust motes
    const dustGeo = new THREE.BufferGeometry();
    this.ambientPositions = new Float32Array(this.ambientCount * 3);
    for (let i = 0; i < this.ambientCount; i++) {
      const rx = (Math.random() - 0.5) * 165;
      const rz = (Math.random() - 0.5) * 165;
      this.ambientPositions[i * 3] = rx;
      this.ambientPositions[i * 3 + 1] = groundHeightAt(rx, rz) + 0.8 + Math.random() * 16;
      this.ambientPositions[i * 3 + 2] = rz;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.ambientPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xf4dec0,
      size: 0.42,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.ambientDust = new THREE.Points(dustGeo, dustMat);
    scene.add(this.ambientDust);

    // Fractal shard materials
    this.shardMatConcrete = new THREE.MeshStandardMaterial({
      color: 0x7a7062,
      roughness: 0.9,
      metalness: 0.08,
    });
    this.shardMatSteel = new THREE.MeshStandardMaterial({
      color: 0x3b3e3a,
      roughness: 0.42,
      metalness: 0.72,
    });
    this.shardMatRed = new THREE.MeshStandardMaterial({
      color: 0x7b302a,
      roughness: 0.48,
      metalness: 0.58,
    });

    this.ringGeo = new THREE.RingGeometry(0.76, 1.0, 28);
    this.ringGeo.rotateX(-Math.PI / 2);

    this.decalGeo = new THREE.PlaneGeometry(1, 1);
    this.decalGeo.rotateX(-Math.PI / 2);
  }

  private emptyParticle(): PooledParticle {
    return {
      active: false,
      x: 0, y: -100, z: 0,
      vx: 0, vy: 0, vz: 0,
      rx: 0, ry: 0, rz: 0,
      vrx: 0, vry: 0, vrz: 0,
      scale: 0, grow: 0,
      life: 0, maxLife: 1,
      gravity: 0, bounce: 0,
    };
  }

  public emitSparks(
    x: number, y: number, z: number,
    colorHex: number,
    count = 10,
    speed = 14,
    life = 0.42,
    scale = 1.0,
  ): void {
    _color.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const idx = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % this.sparkMax;
      const p = this.sparks[idx];
      const theta = Math.random() * Math.PI * 2;
      const up = 0.25 + Math.random() * 1.15;
      const spd = speed * (0.45 + Math.random() * 0.85);
      p.active = true;
      p.x = x; p.y = y; p.z = z;
      p.vx = Math.cos(theta) * spd;
      p.vy = up * spd * 0.65;
      p.vz = Math.sin(theta) * spd;
      p.scale = scale * (0.7 + Math.random() * 0.8);
      p.grow = -0.3;
      p.life = life * (0.65 + Math.random() * 0.7);
      p.maxLife = p.life;
      p.gravity = 22;
      p.bounce = 0.45;
      this.sparkMesh.setColorAt(idx, _color);
    }
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
  }

  public emitSmoke(
    x: number, y: number, z: number,
    colorHex: number,
    count = 6,
    speed = 3.2,
    life = 0.95,
    scale = 1.0,
    rise = 2.6,
  ): void {
    _color.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const idx = this.smokeCursor;
      this.smokeCursor = (this.smokeCursor + 1) % this.smokeMax;
      const p = this.smokes[idx];
      const theta = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.9;
      p.y = y + Math.random() * 0.6;
      p.z = z + (Math.random() - 0.5) * 0.9;
      p.vx = Math.cos(theta) * spd;
      p.vy = rise * (0.65 + Math.random() * 0.7);
      p.vz = Math.sin(theta) * spd;
      p.rx = Math.random() * Math.PI;
      p.ry = Math.random() * Math.PI;
      p.rz = 0;
      p.vrx = (Math.random() - 0.5) * 1.4;
      p.vry = (Math.random() - 0.5) * 1.4;
      p.vrz = 0;
      p.scale = scale * (0.65 + Math.random() * 0.65);
      p.grow = 2.1;
      p.life = life * (0.7 + Math.random() * 0.55);
      p.maxLife = p.life;
      p.gravity = -0.8;
      p.bounce = 0;
      this.smokeMesh.setColorAt(idx, _color);
    }
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
  }

  public emitChunks(
    x: number, y: number, z: number,
    colorHex: number,
    count = 10,
    speed = 11,
    life = 1.35,
    scale = 1.0,
  ): void {
    _color.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const idx = this.chunkCursor;
      this.chunkCursor = (this.chunkCursor + 1) % this.chunkMax;
      const p = this.chunks[idx];
      const theta = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.95);
      p.active = true;
      p.x = x; p.y = y; p.z = z;
      p.vx = Math.cos(theta) * spd;
      p.vy = (0.55 + Math.random() * 0.95) * speed * 0.75;
      p.vz = Math.sin(theta) * spd;
      p.rx = Math.random() * 6;
      p.ry = Math.random() * 6;
      p.rz = Math.random() * 6;
      p.vrx = (Math.random() - 0.5) * 11;
      p.vry = (Math.random() - 0.5) * 11;
      p.vrz = (Math.random() - 0.5) * 11;
      p.scale = scale * (0.65 + Math.random() * 0.9);
      p.grow = 0;
      p.life = life * (0.75 + Math.random() * 0.6);
      p.maxLife = p.life;
      p.gravity = 24;
      p.bounce = 0.36;
      this.chunkMesh.setColorAt(idx, _color);
    }
    if (this.chunkMesh.instanceColor) this.chunkMesh.instanceColor.needsUpdate = true;
  }

  /**
   * Shatters a face into extruded jagged fractal polygon shards with tumbling physics.
   */
  public spawnFractalShards(
    origin: THREE.Vector3,
    width: number,
    height: number,
    materialType: 'concrete' | 'steel' | 'enemy',
    blastSpeed = 12,
    seed = Math.floor(Math.random() * 99999),
  ): void {
    const polys = generateFractalShards(width, height, 3, seed);
    const mat =
      materialType === 'concrete'
        ? this.shardMatConcrete
        : materialType === 'enemy'
          ? this.shardMatRed
          : this.shardMatSteel;

    for (const poly of polys) {
      if (poly.points.length < 3) continue;
      if (this.shards.length >= this.maxShards) {
        const old = this.shards.shift()!;
        this.scene.remove(old.mesh);
        old.mesh.geometry.dispose();
      }

      const shape = new THREE.Shape();
      shape.moveTo(poly.points[0].x, poly.points[0].y);
      for (let i = 1; i < poly.points.length; i++) {
        shape.lineTo(poly.points[i].x, poly.points[i].y);
      }
      shape.closePath();

      const depth = 0.22 + Math.random() * 0.24;
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: false,
      });
      geo.center();

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(
        origin.x + poly.cx * 0.45,
        origin.y + poly.cy * 0.45,
        origin.z + (Math.random() - 0.5) * 0.9,
      );
      mesh.rotation.set(Math.random() * 2, Math.random() * 2, Math.random() * 2);
      mesh.castShadow = true;
      this.scene.add(mesh);

      const dirAngle = Math.atan2(poly.cy, poly.cx) + (Math.random() - 0.5) * 0.7;
      const horiz = blastSpeed * (0.45 + Math.random() * 0.75);
      this.shards.push({
        mesh,
        vx: Math.cos(dirAngle) * horiz + (Math.random() - 0.5) * 4,
        vy: 5.5 + Math.random() * blastSpeed * 0.72,
        vz: Math.sin(dirAngle) * horiz + (Math.random() - 0.5) * 4,
        vrx: (Math.random() - 0.5) * 9,
        vry: (Math.random() - 0.5) * 9,
        vrz: (Math.random() - 0.5) * 9,
        life: 3.4 + Math.random() * 1.4,
        maxLife: 4.0,
        settled: false,
      });
    }
  }

  public spawnShockwave(x: number, y: number, z: number, colorHex: number, maxRadius = 11, duration = 0.42): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, y + 0.18, z);
    mesh.scale.setScalar(0.5);
    this.scene.add(mesh);
    this.rings.push({ mesh, life: duration, maxLife: duration, maxRadius });
  }

  public stampGroundDecal(x: number, z: number, radius: number, kind: 'scorch' | 'cryo'): void {
    if (this.decals.length >= this.maxDecals) {
      const old = this.decals.shift()!;
      this.scene.remove(old);
      (old.material as THREE.Material).dispose();
    }
    const mat = new THREE.MeshBasicMaterial({
      map: kind === 'scorch' ? this.scorchTex : this.cryoTex,
      transparent: true,
      opacity: kind === 'scorch' ? 0.86 : 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(this.decalGeo, mat);
    const y = groundHeightAt(x, z) + 0.04;
    mesh.position.set(x, y, z);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    mesh.scale.setScalar(radius * 2);
    this.scene.add(mesh);
    this.decals.push(mesh);
  }

  public emitExplosionCombo(
    x: number, y: number, z: number,
    variant: 'plasma' | 'fuel' | 'cryo' | 'mech' | 'boss',
    radius = 10,
  ): void {
    if (variant === 'plasma') {
      this.emitSparks(x, y, z, 0x38bdf8, 28, 19, 0.55, 1.3);
      this.emitSparks(x, y, z, 0xe0f2fe, 14, 13, 0.35, 1.0);
      this.emitSmoke(x, y, z, 0x3f4c59, 10, 4.5, 0.95, 1.4, 3.0);
      this.spawnShockwave(x, groundHeightAt(x, z), z, 0x38bdf8, radius, 0.42);
      this.stampGroundDecal(x, z, radius * 0.48, 'scorch');
    } else if (variant === 'cryo') {
      this.emitSparks(x, y, z, 0x7dd3fc, 28, 15, 0.65, 1.1);
      this.emitSmoke(x, y, z, 0xd8f3ff, 16, 5.2, 1.35, 1.8, 1.6);
      this.spawnShockwave(x, groundHeightAt(x, z), z, 0x67e8f9, radius, 0.52);
      this.stampGroundDecal(x, z, radius * 0.65, 'cryo');
    } else if (variant === 'fuel') {
      this.emitSparks(x, y, z, 0xff9d2e, 34, 21, 0.65, 1.4);
      this.emitSparks(x, y, z, 0xfff1a8, 16, 15, 0.38, 1.2);
      this.emitSmoke(x, y, z, 0x2c241d, 16, 5.5, 1.4, 1.9, 4.2);
      this.emitChunks(x, y, z, 0x8f2820, 14, 14, 1.5, 1.1);
      this.spawnShockwave(x, groundHeightAt(x, z), z, 0xff7b24, radius, 0.46);
      this.stampGroundDecal(x, z, radius * 0.62, 'scorch');
    } else {
      const isBoss = variant === 'boss';
      this.emitSparks(x, y, z, 0xff8a2b, isBoss ? 48 : 26, isBoss ? 24 : 16, 0.72, isBoss ? 1.8 : 1.2);
      this.emitSmoke(x, y, z, 0x2a241f, isBoss ? 22 : 12, isBoss ? 6.5 : 4.2, 1.45, isBoss ? 2.4 : 1.5, 4.4);
      this.emitChunks(x, y, z, 0x453d36, isBoss ? 24 : 12, isBoss ? 17 : 12, 1.6, isBoss ? 1.5 : 1.0);
      this.spawnShockwave(x, groundHeightAt(x, z), z, 0xff6b24, radius, isBoss ? 0.65 : 0.44);
      this.stampGroundDecal(x, z, radius * 0.55, 'scorch');
    }
  }

  public update(dt: number, elapsed: number): void {
    // 1. Update sparks pool
    let dirtySparks = false;
    for (let i = 0; i < this.sparkMax; i++) {
      const p = this.sparks[i];
      if (!p.active) continue;
      dirtySparks = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const gh = groundHeightAt(p.x, p.z) + 0.1;
      if (p.y < gh) {
        p.y = gh;
        p.vy = Math.abs(p.vy) * p.bounce;
        p.vx *= 0.72;
        p.vz *= 0.72;
      }
      const ratio = p.life / p.maxLife;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);
      _dummy.scale.set(p.scale * ratio, p.scale * ratio, p.scale * (0.7 + ratio * 1.3));
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (dirtySparks) this.sparkMesh.instanceMatrix.needsUpdate = true;

    // 2. Update smoke pool
    let dirtySmoke = false;
    for (let i = 0; i < this.smokeMax; i++) {
      const p = this.smokes[i];
      if (!p.active) continue;
      dirtySmoke = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.vx *= 1 - Math.min(1, dt * 1.4);
      p.vz *= 1 - Math.min(1, dt * 1.4);
      p.x += (p.vx + 1.1) * dt; // subtle desert wind drift
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      const t = 1 - p.life / p.maxLife;
      const env = t < 0.25 ? t / 0.25 : 1 - (t - 0.25) / 0.75;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.rx, p.ry, p.rz);
      _dummy.scale.setScalar(p.scale * (0.55 + t * p.grow) * Math.max(0.01, env));
      _dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (dirtySmoke) this.smokeMesh.instanceMatrix.needsUpdate = true;

    // 3. Update chunks pool
    let dirtyChunks = false;
    for (let i = 0; i < this.chunkMax; i++) {
      const p = this.chunks[i];
      if (!p.active) continue;
      dirtyChunks = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.chunkMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const gh = groundHeightAt(p.x, p.z) + 0.16;
      if (p.y < gh) {
        p.y = gh;
        p.vy = Math.abs(p.vy) * p.bounce;
        p.vx *= 0.68;
        p.vz *= 0.68;
        p.vrx *= 0.6;
        p.vry *= 0.6;
        p.vrz *= 0.6;
      }
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      p.rz += p.vrz * dt;
      const fade = p.life < 0.35 ? p.life / 0.35 : 1;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.rx, p.ry, p.rz);
      _dummy.scale.setScalar(p.scale * Math.max(0.01, fade));
      _dummy.updateMatrix();
      this.chunkMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (dirtyChunks) this.chunkMesh.instanceMatrix.needsUpdate = true;

    // 4. Update extruded fractal shards
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        this.shards.splice(i, 1);
        continue;
      }
      if (!s.settled) {
        s.vy -= 25 * dt;
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.mesh.position.z += s.vz * dt;
        const gh = groundHeightAt(s.mesh.position.x, s.mesh.position.z) + 0.16;
        if (s.mesh.position.y < gh) {
          s.mesh.position.y = gh;
          if (Math.abs(s.vy) < 1.8) {
            s.settled = true;
            s.vy = 0;
          } else {
            s.vy = Math.abs(s.vy) * 0.34;
            s.vx *= 0.6;
            s.vz *= 0.6;
            s.vrx *= 0.52;
            s.vry *= 0.52;
            s.vrz *= 0.52;
          }
        }
        s.mesh.rotation.x += s.vrx * dt;
        s.mesh.rotation.y += s.vry * dt;
        s.mesh.rotation.z += s.vrz * dt;
      }
      if (s.life < 0.7) {
        s.mesh.scale.setScalar(Math.max(0.02, s.life / 0.7));
      }
    }

    // 5. Update shockwave rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const progress = 1 - r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - progress, 3);
      r.mesh.scale.setScalar(0.6 + eased * r.maxRadius);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - progress) * 0.85;
    }

    // 6. Drift ambient wind-blown desert dust
    const posArr = this.ambientDust.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.ambientCount; i++) {
      let x = this.ambientPositions[i * 3] + dt * 2.1;
      let y = this.ambientPositions[i * 3 + 1] + Math.sin(elapsed * 0.7 + i) * dt * 0.35;
      let z = this.ambientPositions[i * 3 + 2] + dt * 0.8;
      if (x > 84) x = -84;
      if (z > 84) z = -84;
      const minH = groundHeightAt(x, z) + 0.6;
      if (y < minH) y = minH + 4;
      this.ambientPositions[i * 3] = x;
      this.ambientPositions[i * 3 + 1] = y;
      this.ambientPositions[i * 3 + 2] = z;
    }
    posArr.needsUpdate = true;
  }

  public clearTransient(): void {
    for (const s of this.shards) {
      this.scene.remove(s.mesh);
      s.mesh.geometry.dispose();
    }
    this.shards.length = 0;
    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      (r.mesh.material as THREE.Material).dispose();
    }
    this.rings.length = 0;
    for (const d of this.decals) {
      this.scene.remove(d);
      (d.material as THREE.Material).dispose();
    }
    this.decals.length = 0;
    for (let i = 0; i < this.sparkMax; i++) {
      this.sparks[i].active = false;
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.smokeMax; i++) {
      this.smokes[i].active = false;
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.smokeMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.chunkMax; i++) {
      this.chunks[i].active = false;
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.chunkMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.chunkMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.clearTransient();
    this.sparkMesh.geometry.dispose();
    (this.sparkMesh.material as THREE.Material).dispose();
    this.smokeMesh.geometry.dispose();
    (this.smokeMesh.material as THREE.Material).dispose();
    this.chunkMesh.geometry.dispose();
    (this.chunkMesh.material as THREE.Material).dispose();
    this.ambientDust.geometry.dispose();
    (this.ambientDust.material as THREE.Material).dispose();
    this.shardMatConcrete.dispose();
    this.shardMatSteel.dispose();
    this.shardMatRed.dispose();
    this.ringGeo.dispose();
    this.decalGeo.dispose();
  }
}
