import * as THREE from 'three/webgpu';

export interface BrickSurfaceMaps {
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
}

const SIZE = 256;

function hash2(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function periodicNoise(x: number, y: number, period: number, seed: number): number {
  const px = (x / SIZE) * period;
  const py = (y / SIZE) * period;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const fx = px - ix;
  const fy = py - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const wx0 = ((ix % period) + period) % period;
  const wy0 = ((iy % period) + period) % period;
  const wx1 = (wx0 + 1) % period;
  const wy1 = (wy0 + 1) % period;
  const a = hash2(wx0, wy0, seed);
  const b = hash2(wx1, wy0, seed);
  const c = hash2(wx0, wy1, seed);
  const d = hash2(wx1, wy1, seed);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

function fbmPeriodic(x: number, y: number, seed: number): number {
  return (
    periodicNoise(x, y, 4, seed) * 0.5 +
    periodicNoise(x, y, 8, seed + 13.7) * 0.28 +
    periodicNoise(x, y, 16, seed + 29.1) * 0.14 +
    periodicNoise(x, y, 32, seed + 47.3) * 0.08
  );
}

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy || 1;
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

interface SurfaceConfig {
  seed: number;
  faceRoughMin: number;
  faceRoughMax: number;
  wearRough: number;
  seamRough: number;
  dingCount: number;
  scratchCount: number;
  crackCount: number;
  normalStrength: number;
}

function generateSurfaceMaps(cfg: SurfaceConfig): BrickSurfaceMaps {
  const height = new Float32Array(SIZE * SIZE);
  const rough = new Float32Array(SIZE * SIZE);

  let state = cfg.seed >>> 0;
  const rand = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  // Precompute deterministic impact dings, diagonal micro-scratches, and short branching hairline cracks.
  const dings: Array<{ cx: number; cy: number; r: number; depth: number }> = [];
  for (let i = 0; i < cfg.dingCount; i++) {
    dings.push({
      cx: 18 + rand() * (SIZE - 36),
      cy: 18 + rand() * (SIZE - 36),
      r: 3.5 + rand() * 8.5,
      depth: 0.22 + rand() * 0.24,
    });
  }

  const scratches: Array<{ ax: number; ay: number; bx: number; by: number; width: number }> = [];
  for (let i = 0; i < cfg.scratchCount; i++) {
    const ax = 12 + rand() * (SIZE - 24);
    const ay = 12 + rand() * (SIZE - 24);
    const ang = rand() * Math.PI * 2;
    const len = 14 + rand() * 44;
    scratches.push({
      ax,
      ay,
      bx: ax + Math.cos(ang) * len,
      by: ay + Math.sin(ang) * len,
      width: 0.9 + rand() * 1.1,
    });
  }

  const crackSegs: Array<{ ax: number; ay: number; bx: number; by: number; width: number }> = [];
  for (let i = 0; i < cfg.crackCount; i++) {
    let cx = 20 + rand() * (SIZE - 40);
    let cy = 20 + rand() * (SIZE - 40);
    let ang = rand() * Math.PI * 2;
    const steps = 4 + Math.floor(rand() * 3);
    for (let s = 0; s < steps; s++) {
      const len = 8 + rand() * 14;
      const nx = cx + Math.cos(ang) * len;
      const ny = cy + Math.sin(ang) * len;
      crackSegs.push({ ax: cx, ay: cy, bx: nx, by: ny, width: 1.0 + (1 - s / steps) * 0.8 });
      if (s === 1 && rand() > 0.35) {
        const bAng = ang + (rand() > 0.5 ? 0.65 : -0.65);
        crackSegs.push({
          ax: nx,
          ay: ny,
          bx: nx + Math.cos(bAng) * (len * 0.72),
          by: ny + Math.sin(bAng) * (len * 0.72),
          width: 0.9,
        });
      }
      cx = nx;
      cy = ny;
      ang += (rand() - 0.5) * 0.95;
    }
  }

  for (let y = 0; y < SIZE; y++) {
    const edgeY = Math.min(y, SIZE - 1 - y);
    for (let x = 0; x < SIZE; x++) {
      const edgeX = Math.min(x, SIZE - 1 - x);
      const edge = Math.min(edgeX, edgeY);
      const idx = y * SIZE + x;

      // Single causal height field: smooth molded face + micro-grain + recessed perimeter seam.
      const n = fbmPeriodic(x, y, cfg.seed * 0.13);
      let h = 0.76 + (n - 0.5) * 0.09 + (hash2(x, y, cfg.seed) - 0.5) * 0.025;
      let rVal = cfg.faceRoughMin + (cfg.faceRoughMax - cfg.faceRoughMin) * n;

      // Impact dings (depressed center with subtle raised rim).
      for (let i = 0; i < dings.length; i++) {
        const d = dings[i];
        const dist = Math.hypot(x - d.cx, y - d.cy);
        if (dist < d.r * 1.45) {
          const u = dist / d.r;
          if (u < 1.0) {
            const bowl = 1 - u * u;
            h -= bowl * d.depth;
            rVal = Math.max(rVal, cfg.wearRough * (0.85 + 0.15 * bowl));
          } else {
            const rim = Math.sin(((u - 1.0) / 0.45) * Math.PI);
            h += rim * d.depth * 0.22;
            rVal = Math.max(rVal, cfg.faceRoughMax + 0.08 * rim);
          }
        }
      }

      // Diagonal micro-scratches.
      for (let i = 0; i < scratches.length; i++) {
        const sc = scratches[i];
        const d = distToSegment(x, y, sc.ax, sc.ay, sc.bx, sc.by);
        if (d < sc.width) {
          const w = 1 - d / sc.width;
          h -= w * 0.12;
          rVal = Math.max(rVal, cfg.wearRough * (0.75 + 0.25 * w));
        }
      }

      // Short branching hairline cracks (matte inside).
      for (let i = 0; i < crackSegs.length; i++) {
        const cr = crackSegs[i];
        const d = distToSegment(x, y, cr.ax, cr.ay, cr.bx, cr.by);
        if (d < cr.width) {
          const w = 1 - d / cr.width;
          h -= w * 0.38;
          rVal = Math.max(rVal, cfg.seamRough * (0.85 + 0.15 * w));
        }
      }

      // Recessed perimeter joint/seam (< 10px from edges -> strictly matte).
      if (edge < 10) {
        const t = 1 - edge / 10;
        const seam = t * t * (3 - 2 * t);
        h -= seam * 0.56;
        rVal = rVal + (cfg.seamRough - rVal) * seam;
      }

      height[idx] = h;
      rough[idx] = Math.max(0.14, Math.min(0.96, rVal));
    }
  }

  const normalData = new Uint8Array(SIZE * SIZE * 4);
  const roughData = new Uint8Array(SIZE * SIZE * 4);
  const sampleH = (x: number, y: number): number => {
    const wx = ((x % SIZE) + SIZE) % SIZE;
    const wy = ((y % SIZE) + SIZE) % SIZE;
    return height[wy * SIZE + wx];
  };

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      // 3x3 Sobel derivative from the unified causal height field.
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dx = (tl + 2 * l + bl - (tr + 2 * r + br)) * cfg.normalStrength;
      const dy = (tl + 2 * t + tr - (bl + 2 * b + br)) * cfg.normalStrength;
      const dz = 1.0;
      const invLen = 1 / (Math.hypot(dx, dy, dz) || 1);

      const oIdx = (y * SIZE + x) * 4;
      normalData[oIdx] = Math.round(((dx * invLen) * 0.5 + 0.5) * 255);
      normalData[oIdx + 1] = Math.round(((dy * invLen) * 0.5 + 0.5) * 255);
      normalData[oIdx + 2] = Math.round(((dz * invLen) * 0.5 + 0.5) * 255);
      normalData[oIdx + 3] = 255;

      const rv = Math.max(0, Math.min(255, Math.round(rough[y * SIZE + x] * 255)));
      roughData[oIdx] = rv;
      roughData[oIdx + 1] = rv;
      roughData[oIdx + 2] = rv;
      roughData[oIdx + 3] = 255;
    }
  }

  const normalMap = new THREE.DataTexture(normalData, SIZE, SIZE, THREE.RGBAFormat);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.generateMipmaps = true;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(roughData, SIZE, SIZE, THREE.RGBAFormat);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.generateMipmaps = true;
  roughnessMap.needsUpdate = true;

  return { normalMap, roughnessMap };
}

let cachedIndustrialMaps: BrickSurfaceMaps | null = null;
let cachedToyMaps: BrickSurfaceMaps | null = null;

/** Module-cached 256×256 procedural wear/crack normal + glossy-face/matte-seam roughness maps for outdoor bricks. */
export function getIndustrialBrickMaps(): BrickSurfaceMaps {
  if (!cachedIndustrialMaps) {
    cachedIndustrialMaps = generateSurfaceMaps({
      seed: 1091,
      faceRoughMin: 0.26,
      faceRoughMax: 0.36,
      wearRough: 0.62,
      seamRough: 0.90,
      dingCount: 16,
      scratchCount: 22,
      crackCount: 5,
      normalStrength: 1.55,
    });
  }
  return cachedIndustrialMaps;
}

/** Module-cached 256×256 procedural ABS wear normal + glossy-face/matte-seam roughness maps for ToyRoom bricks. */
export function getToyPlasticMaps(): BrickSurfaceMaps {
  if (!cachedToyMaps) {
    cachedToyMaps = generateSurfaceMaps({
      seed: 4219,
      faceRoughMin: 0.22,
      faceRoughMax: 0.30,
      wearRough: 0.54,
      seamRough: 0.86,
      dingCount: 10,
      scratchCount: 18,
      crackCount: 3,
      normalStrength: 1.25,
    });
  }
  return cachedToyMaps;
}
