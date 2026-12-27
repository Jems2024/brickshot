import * as THREE from 'three/webgpu';

export interface VfxTextureSet {
  muzzleStar: THREE.DataTexture;
  smokePuff: THREE.DataTexture;
  scorchDecal: THREE.DataTexture;
  tracerStreak: THREE.DataTexture;
  dispose: () => void;
}

function hash2D(ix: number, iy: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number): number {
  return (
    smoothNoise(x, y, seed) * 0.56 +
    smoothNoise(x * 2.07 + 11.3, y * 2.07 - 5.1, seed + 17) * 0.29 +
    smoothNoise(x * 4.13 - 3.7, y * 4.13 + 7.9, seed + 41) * 0.15
  );
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function makeTexture(data: Uint8Array, width: number, height: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function buildMuzzleStarTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      const ny = (y / (size - 1)) * 2 - 1;
      const r = Math.hypot(nx, ny);
      const angle = Math.atan2(ny, nx);

      // Asymmetric 4-spike starburst + subtle diagonal secondary spikes + bright core.
      const primary = Math.pow(Math.max(0.0001, Math.abs(Math.cos(angle * 2))), 6.5);
      const secondary = Math.pow(Math.max(0.0001, Math.abs(Math.cos((angle + Math.PI * 0.25) * 2))), 10.0) * 0.55;
      const asym = 0.85 + 0.15 * Math.sin(angle * 3 + 0.6);
      const core = Math.exp(-r * r * 11.5);
      const spikes = (primary + secondary) * asym * Math.exp(-r * 2.55);
      const edgeFade = clamp01((0.96 - r) / 0.18);
      const alpha = clamp01((core * 1.15 + spikes * 0.92) * edgeFade);

      // Slightly hotter white center fading to tintable neutral RGB.
      const idx = (y * size + x) * 4;
      const v = Math.round(255 * clamp01(0.84 + core * 0.16));
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = Math.round(v * clamp01(0.92 + core * 0.08));
      data[idx + 3] = Math.round(alpha * 255);
    }
  }
  return makeTexture(data, size, size);
}

function buildSmokePuffTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1);
      const v = y / (size - 1);
      const nx = u * 2 - 1;
      const ny = v * 2 - 1;
      const r = Math.hypot(nx, ny);

      // Multi-lobe organic dust/smoke puff.
      const lobe1 = Math.exp(-((nx + 0.18) ** 2 + (ny - 0.12) ** 2) * 3.1);
      const lobe2 = Math.exp(-((nx - 0.2) ** 2 + (ny + 0.1) ** 2) * 3.4);
      const lobe3 = Math.exp(-(nx * nx + (ny + 0.16) ** 2) * 3.8) * 0.8;
      const n = fbm(u * 4.4, v * 4.4, 23);
      const edge = clamp01((0.92 - r) / 0.34);
      const body = clamp01((lobe1 + lobe2 + lobe3) * 0.42 * (0.55 + n * 0.72));
      const alpha = clamp01(body * edge);

      // Subtle warm-neutral shading so puffs hold shape before lighting.
      const shade = Math.round(clamp01(0.76 + (0.5 - ny) * 0.12 + n * 0.12) * 255);
      const idx = (y * size + x) * 4;
      data[idx] = shade;
      data[idx + 1] = Math.round(shade * 0.98);
      data[idx + 2] = Math.round(shade * 0.95);
      data[idx + 3] = Math.round(alpha * 255);
    }
  }
  return makeTexture(data, size, size);
}

function buildScorchDecalTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1);
      const v = y / (size - 1);
      const nx = u * 2 - 1;
      const ny = v * 2 - 1;
      const r = Math.hypot(nx, ny);
      const angle = Math.atan2(ny, nx);

      const n = fbm(u * 6.0, v * 6.0, 91);
      const crackNoise = Math.abs(Math.sin(angle * 5.0 + n * 2.2));
      const cracks = crackNoise > 0.95 && r > 0.22 && r < 0.78 ? 1 : 0;

      const warpedR = r + (n - 0.5) * 0.14;
      const outerFade = clamp01((0.92 - warpedR) / 0.22);
      const holeMask = clamp01((0.30 - warpedR) / 0.08);
      const rimMask = clamp01(1 - Math.abs(warpedR - 0.34) / 0.16);
      const sootMask = Math.exp(-warpedR * warpedR * 4.4) * 0.65;

      const alpha = clamp01((holeMask * 0.92 + rimMask * 0.56 + sootMask * 0.42 + cracks * 0.52) * outerFade);

      // Dark charred crater center -> subtle chipped-concrete rim.
      const mixRim = clamp01(rimMask * (1 - holeMask));
      const red = Math.round(18 + mixRim * 52 + (1 - holeMask) * sootMask * 16 + n * 8);
      const green = Math.round(16 + mixRim * 47 + (1 - holeMask) * sootMask * 14 + n * 7);
      const blue = Math.round(14 + mixRim * 41 + (1 - holeMask) * sootMask * 12 + n * 6);

      const idx = (y * size + x) * 4;
      data[idx] = Math.min(255, red);
      data[idx + 1] = Math.min(255, green);
      data[idx + 2] = Math.min(255, blue);
      data[idx + 3] = Math.round(alpha * 255);
    }
  }
  return makeTexture(data, size, size);
}

function buildTracerStreakTexture(): THREE.DataTexture {
  const width = 64;
  const height = 16;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const tv = (y / (height - 1)) * 2 - 1;
    const cross = Math.exp(-tv * tv * 6.5);
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1);
      // Kinetic bullet streak: sharp rounded head near u=0.88, fast nose drop to u=1.0, smooth tail fade to u=0.0.
      const tail = u <= 0.88 ? Math.pow(Math.max(0.0001, u / 0.88), 2.3) : 1;
      const nose = u > 0.88 ? clamp01(1 - (u - 0.88) / 0.12) : 1;
      const hotTip = Math.exp(-((u - 0.89) ** 2) * 140) * Math.exp(-tv * tv * 12);
      const alpha = clamp01((tail * nose * cross) + hotTip * 0.45);
      const lum = clamp01(0.76 + hotTip * 0.24);

      const idx = (y * width + x) * 4;
      data[idx] = Math.round(255 * lum);
      data[idx + 1] = Math.round(255 * lum);
      data[idx + 2] = Math.round(255 * clamp01(lum * 0.94 + hotTip * 0.06));
      data[idx + 3] = Math.round(alpha * 255);
    }
  }
  return makeTexture(data, width, height);
}

/**
 * DOM-free baked procedural VFX texture kit (safe in WebGPU, WebGL2, and headless Vitest).
 */
export function createVfxTextures(): VfxTextureSet {
  const muzzleStar = buildMuzzleStarTexture();
  const smokePuff = buildSmokePuffTexture();
  const scorchDecal = buildScorchDecalTexture();
  const tracerStreak = buildTracerStreakTexture();

  return {
    muzzleStar,
    smokePuff,
    scorchDecal,
    tracerStreak,
    dispose: () => {
      muzzleStar.dispose();
      smokePuff.dispose();
      scorchDecal.dispose();
      tracerStreak.dispose();
    },
  };
}
