import * as THREE from 'three';
import { generateFractalCracks, mulberry32 } from './fractalDamage';
import type { DamageTier } from './types';

function configureColorTex(canvas: HTMLCanvasElement, repeatX: number, repeatY: number, maxAniso: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  return tex;
}

function configureLinearTex(canvas: HTMLCanvasElement, repeatX: number, repeatY: number, maxAniso: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  return tex;
}

export interface ProceduralTexturePack {
  terrainAlbedo: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  concreteAlbedo: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  hazardStripe: THREE.CanvasTexture;
  scorchDecal: THREE.CanvasTexture;
  cryoDecal: THREE.CanvasTexture;
  smokeSprite: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTexturePack(renderer: THREE.WebGLRenderer): ProceduralTexturePack {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const rng = mulberry32(90421);

  // 1. Desert Basin Concrete/Sandstone Terrain Tile
  const tCanvas = document.createElement('canvas');
  tCanvas.width = 512;
  tCanvas.height = 512;
  const tCtx = tCanvas.getContext('2d')!;
  tCtx.fillStyle = '#ab8f6c';
  tCtx.fillRect(0, 0, 512, 512);
  // Subtle strata variation & sand grit
  for (let i = 0; i < 6500; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const w = 1 + rng() * 4;
    const h = 1 + rng() * 3;
    tCtx.fillStyle = rng() > 0.48 ? 'rgba(248, 224, 186, 0.08)' : 'rgba(62, 42, 26, 0.09)';
    tCtx.fillRect(x, y, w, h);
  }
  // Subtle industrial proving ground survey seams
  tCtx.strokeStyle = 'rgba(64, 48, 34, 0.18)';
  tCtx.lineWidth = 2;
  tCtx.strokeRect(2, 2, 508, 508);
  tCtx.lineWidth = 1;
  tCtx.beginPath();
  tCtx.moveTo(256, 0); tCtx.lineTo(256, 512);
  tCtx.moveTo(0, 256); tCtx.lineTo(512, 256);
  tCtx.stroke();

  const tbCanvas = document.createElement('canvas');
  tbCanvas.width = 256;
  tbCanvas.height = 256;
  const tbCtx = tbCanvas.getContext('2d')!;
  tbCtx.fillStyle = '#808080';
  tbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const g = Math.floor(90 + rng() * 80);
    tbCtx.fillStyle = `rgb(${g},${g},${g})`;
    tbCtx.fillRect(rng() * 256, rng() * 256, 2 + rng() * 3, 2 + rng() * 3);
  }

  // 2. Reinforced Concrete Bunker Albedo + Bump
  const cCanvas = document.createElement('canvas');
  cCanvas.width = 256;
  cCanvas.height = 256;
  const cCtx = cCanvas.getContext('2d')!;
  cCtx.fillStyle = '#6f665a';
  cCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const v = rng() > 0.5 ? 'rgba(235, 224, 206, 0.06)' : 'rgba(28, 22, 18, 0.09)';
    cCtx.fillStyle = v;
    cCtx.fillRect(rng() * 256, rng() * 256, 2 + rng() * 4, 2 + rng() * 4);
  }
  // Panel seam & tie-rod dots
  cCtx.strokeStyle = 'rgba(32, 26, 22, 0.42)';
  cCtx.lineWidth = 3;
  cCtx.strokeRect(4, 4, 248, 248);
  cCtx.lineWidth = 1.5;
  cCtx.beginPath();
  cCtx.moveTo(0, 128); cCtx.lineTo(256, 128);
  cCtx.moveTo(128, 0); cCtx.lineTo(128, 256);
  cCtx.stroke();
  cCtx.fillStyle = 'rgba(30,24,20,0.5)';
  [[24, 24], [104, 24], [152, 24], [232, 24], [24, 232], [104, 232], [152, 232], [232, 232]].forEach(([px, py]) => {
    cCtx.beginPath();
    cCtx.arc(px, py, 3, 0, Math.PI * 2);
    cCtx.fill();
  });

  const cbCanvas = document.createElement('canvas');
  cbCanvas.width = 256;
  cbCanvas.height = 256;
  const cbCtx = cbCanvas.getContext('2d')!;
  cbCtx.fillStyle = '#808080';
  cbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2000; i++) {
    const g = Math.floor(80 + rng() * 96);
    cbCtx.fillStyle = `rgb(${g},${g},${g})`;
    cbCtx.fillRect(rng() * 256, rng() * 256, 3, 3);
  }
  cbCtx.strokeStyle = '#303030';
  cbCtx.lineWidth = 4;
  cbCtx.strokeRect(4, 4, 248, 248);

  // 3. Industrial Hazard Chevron Stripe
  const hCanvas = document.createElement('canvas');
  hCanvas.width = 256;
  hCanvas.height = 64;
  const hCtx = hCanvas.getContext('2d')!;
  hCtx.fillStyle = '#d98a26';
  hCtx.fillRect(0, 0, 256, 64);
  hCtx.fillStyle = '#24201c';
  for (let x = -64; x < 320; x += 44) {
    hCtx.beginPath();
    hCtx.moveTo(x, 0);
    hCtx.lineTo(x + 22, 0);
    hCtx.lineTo(x - 10, 64);
    hCtx.lineTo(x - 32, 64);
    hCtx.closePath();
    hCtx.fill();
  }

  // 4. Fractal Blast Scorch Crater Decal (plasma / fuel / boss mortar)
  const sCanvas = document.createElement('canvas');
  sCanvas.width = 256;
  sCanvas.height = 256;
  const sCtx = sCanvas.getContext('2d')!;
  const grad = sCtx.createRadialGradient(128, 128, 8, 128, 128, 120);
  grad.addColorStop(0, 'rgba(12, 10, 8, 0.94)');
  grad.addColorStop(0.32, 'rgba(26, 20, 14, 0.78)');
  grad.addColorStop(0.68, 'rgba(42, 32, 22, 0.35)');
  grad.addColorStop(1, 'rgba(42, 32, 22, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 256, 256);
  const craterCracks = generateFractalCracks(128, 128, 108, 1.15, 7721, 3);
  sCtx.lineCap = 'round';
  for (const seg of craterCracks) {
    sCtx.strokeStyle = `rgba(10, 8, 6, ${0.5 + seg.heat * 0.4})`;
    sCtx.lineWidth = seg.width * 1.3;
    sCtx.beginPath();
    sCtx.moveTo(seg.x1, seg.y1);
    sCtx.lineTo(seg.x2, seg.y2);
    sCtx.stroke();
    if (seg.depth === 3 || seg.heat > 0.75) {
      sCtx.strokeStyle = `rgba(255, 130, 32, ${seg.heat * 0.38})`;
      sCtx.lineWidth = Math.max(0.8, seg.width * 0.42);
      sCtx.beginPath();
      sCtx.moveTo(seg.x1, seg.y1);
      sCtx.lineTo(seg.x2, seg.y2);
      sCtx.stroke();
    }
  }

  // 5. Cryo Frost Fractal Crystal Decal
  const fCanvas = document.createElement('canvas');
  fCanvas.width = 256;
  fCanvas.height = 256;
  const fCtx = fCanvas.getContext('2d')!;
  const fGrad = fCtx.createRadialGradient(128, 128, 6, 128, 128, 118);
  fGrad.addColorStop(0, 'rgba(186, 238, 255, 0.8)');
  fGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.38)');
  fGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  fCtx.fillStyle = fGrad;
  fCtx.fillRect(0, 0, 256, 256);
  const frostCracks = generateFractalCracks(128, 128, 110, 1.25, 3319, 3);
  for (const seg of frostCracks) {
    fCtx.strokeStyle = `rgba(224, 247, 255, ${0.45 + seg.heat * 0.4})`;
    fCtx.lineWidth = seg.width * 0.9;
    fCtx.beginPath();
    fCtx.moveTo(seg.x1, seg.y1);
    fCtx.lineTo(seg.x2, seg.y2);
    fCtx.stroke();
  }

  // 6. Soft radial smoke sprite
  const smCanvas = document.createElement('canvas');
  smCanvas.width = 128;
  smCanvas.height = 128;
  const smCtx = smCanvas.getContext('2d')!;
  const smGrad = smCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
  smGrad.addColorStop(0, 'rgba(255,255,255,0.92)');
  smGrad.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  smGrad.addColorStop(1, 'rgba(255,255,255,0)');
  smCtx.fillStyle = smGrad;
  smCtx.fillRect(0, 0, 128, 128);

  // 7. Contact Shadow Disc
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 128;
  shCanvas.height = 128;
  const shCtx = shCanvas.getContext('2d')!;
  const shGrad = shCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  shGrad.addColorStop(0, 'rgba(18, 12, 8, 0.72)');
  shGrad.addColorStop(0.55, 'rgba(18, 12, 8, 0.34)');
  shGrad.addColorStop(1, 'rgba(18, 12, 8, 0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 128, 128);

  const terrainAlbedo = configureColorTex(tCanvas, 20, 20, maxAniso);
  const terrainBump = configureLinearTex(tbCanvas, 20, 20, maxAniso);
  const concreteAlbedo = configureColorTex(cCanvas, 1, 1, maxAniso);
  const concreteBump = configureLinearTex(cbCanvas, 1, 1, maxAniso);
  const hazardStripe = configureColorTex(hCanvas, 2, 1, maxAniso);

  const scorchDecal = new THREE.CanvasTexture(sCanvas);
  scorchDecal.colorSpace = THREE.SRGBColorSpace;

  const cryoDecal = new THREE.CanvasTexture(fCanvas);
  cryoDecal.colorSpace = THREE.SRGBColorSpace;

  const smokeSprite = new THREE.CanvasTexture(smCanvas);
  smokeSprite.colorSpace = THREE.SRGBColorSpace;

  const contactShadow = new THREE.CanvasTexture(shCanvas);

  return {
    terrainAlbedo,
    terrainBump,
    concreteAlbedo,
    concreteBump,
    hazardStripe,
    scorchDecal,
    cryoDecal,
    smokeSprite,
    contactShadow,
    dispose: () => {
      terrainAlbedo.dispose();
      terrainBump.dispose();
      concreteAlbedo.dispose();
      concreteBump.dispose();
      hazardStripe.dispose();
      scorchDecal.dispose();
      cryoDecal.dispose();
      smokeSprite.dispose();
      contactShadow.dispose();
    },
  };
}

/**
 * Generates or updates a progressive fractal crack CanvasTexture on a destructible cover block
 * or armor panel so repeated hits visibly branch and glow with thermal stress.
 */
export function drawFractalCrackSurface(
  canvas: HTMLCanvasElement,
  tier: DamageTier,
  seed: number,
  moltenColor = '#ff7b24',
): void {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  if (tier === 'intact') return;

  const count = tier === 'hairline' ? 1 : tier === 'fractured' ? 2 : 3;
  const energy = tier === 'hairline' ? 0.6 : tier === 'fractured' ? 0.95 : 1.32;
  const depth = tier === 'hairline' ? 2 : 3;

  const rng = mulberry32(seed);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 0; i < count; i++) {
    const ox = w * (0.28 + rng() * 0.44);
    const oy = h * (0.28 + rng() * 0.44);
    const radius = w * (0.36 + i * 0.14);
    const segs = generateFractalCracks(ox, oy, radius, energy, seed + i * 57, depth);

    // Subtle impact scorch halo
    const g = ctx.createRadialGradient(ox, oy, 2, ox, oy, radius * 0.45);
    g.addColorStop(0, 'rgba(16, 12, 10, 0.72)');
    g.addColorStop(1, 'rgba(16, 12, 10, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Dark recessed fissure
    for (const seg of segs) {
      ctx.strokeStyle = 'rgba(14, 11, 9, 0.92)';
      ctx.lineWidth = seg.width * (tier === 'critical' ? 2.1 : 1.5);
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.stroke();
    }

    // Glowing thermal stress seam in deeper damage tiers
    if (tier === 'fractured' || tier === 'critical') {
      ctx.strokeStyle = moltenColor;
      ctx.globalAlpha = tier === 'critical' ? 0.85 : 0.42;
      for (const seg of segs) {
        if (seg.width >= 1.25) {
          ctx.lineWidth = Math.max(0.9, seg.width * 0.65);
          ctx.beginPath();
          ctx.moveTo(seg.x1, seg.y1);
          ctx.lineTo(seg.x2, seg.y2);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }
  }
}
