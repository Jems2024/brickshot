import * as THREE from 'three/webgpu';
import type { PlasticColorName } from '../core/Types.ts';

export const PLASTIC_HEX: Record<PlasticColorName, number> = {
  orange: 0xf96316,
  red: 0xd9232e,
  darkRed: 0x881d26,
  cyan: 0x29abe2,
  lime: 0x7ac918,
  yellow: 0xf5be18,
  amberTranslucent: 0xf59e0b,
  darkGreen: 0x1b7f4c,
  olive: 0x627547,
  darkBlue: 0x1e3a8a,
  royalBlue: 0x1f62c8,
  purple: 0x7c3aed,
  woodBrown: 0x935129,
  silver: 0xbac4d0,
  darkGray: 0x36404e,
  white: 0xdbe4ee,
  slate: 0x263244,
  sand: 0xe5c88a,
  visor: 0x0f172a,
  energyGold: 0xffc824,
  energyCyan: 0x00f2fe,
  gunmetal: 0x222b38,
  carbon: 0x111722,
  chrome: 0x94a3b8,
  neonCyan: 0x00f2fe,
  neonOrange: 0xff7300,
  neonMagenta: 0xe838bf,
  buildingDark: 0x131926,
};

function makeGrayDataTexture(
  width: number,
  height: number,
  generator: (x: number, y: number, w: number, h: number) => number,
  repeat = 1,
): THREE.DataTexture {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = Math.max(0, Math.min(255, Math.round(generator(x, y, width, height))));
      const idx = (y * width + x) * 4;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Generates an equirectangular twilight cyberpunk sunset reflection texture
 * purely in memory (DOM-free so Vitest/Node tests run cleanly).
 */
export function createCyberSunsetEnvTexture(): THREE.DataTexture {
  const w = 256;
  const h = 128;
  const data = new Uint8Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const sunAz = Math.exp(-Math.pow((u - 0.25) / 0.14, 2)) + Math.exp(-Math.pow((u - 1.25) / 0.14, 2));
      const horizonGlow = Math.exp(-Math.pow((v - 0.50) / 0.11, 2));

      let r = 0;
      let g = 0;
      let b = 0;

      if (v >= 0.48) {
        const skyT = (v - 0.48) / 0.52;
        const baseR = THREE.MathUtils.lerp(130, 14, Math.pow(skyT, 0.72));
        const baseG = THREE.MathUtils.lerp(56, 20, Math.pow(skyT, 0.75));
        const baseB = THREE.MathUtils.lerp(105, 48, Math.pow(skyT, 0.65));

        r = baseR + horizonGlow * (115 + sunAz * 130);
        g = baseG + horizonGlow * (48 + sunAz * 95);
        b = baseB + horizonGlow * (35 - sunAz * 15);
      } else {
        const gndT = v / 0.48;
        const neonBand = Math.exp(-Math.pow((v - 0.44) / 0.08, 2));
        const cityCyan = Math.max(0, Math.sin(u * Math.PI * 14)) * neonBand;
        const cityMag = Math.max(0, Math.sin(u * Math.PI * 10 + 1.4)) * neonBand;

        r = THREE.MathUtils.lerp(12, 34, gndT) + cityMag * 70 + horizonGlow * sunAz * 85;
        g = THREE.MathUtils.lerp(16, 32, gndT) + cityCyan * 95 + horizonGlow * sunAz * 45;
        b = THREE.MathUtils.lerp(28, 52, gndT) + cityCyan * 115 + cityMag * 80;
      }

      const idx = (y * w + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates the clean circular cyan holographic ADS reticle seen across Concept Sheets 01-08:
 * crisp outer circle + 4 radial cross ticks + precision center dot (zero outer square box).
 */
export function createHoloReticleTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const c = (size - 1) * 0.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - c) / c;
      const dy = (y - c) / c;
      const r = Math.hypot(dx, dy);
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);

      let alpha = 0;
      let core = 0;

      // Center precision dot.
      if (r < 0.055) {
        alpha = 1;
        core = 1;
      } else if (r < 0.1) {
        alpha = Math.max(alpha, ((0.1 - r) / 0.045) * 0.55);
      }

      // Clean circular holographic ring.
      const ringDist = Math.abs(r - 0.56);
      if (ringDist < 0.048) {
        const k = 1 - ringDist / 0.048;
        alpha = Math.max(alpha, k * 0.95);
        if (ringDist < 0.02) core = Math.max(core, 0.85);
      }

      // 4 fine cross ticks crossing the ring (matching Concept Art ADS panels).
      const onH = ay < 0.028 && ax > 0.34 && ax < 0.76;
      const onV = ax < 0.028 && ay > 0.34 && ay < 0.76;
      if (onH || onV) {
        const edge = Math.min(ax, ay);
        const k = 1 - edge / 0.028;
        alpha = Math.max(alpha, k * 0.96);
        core = Math.max(core, k * 0.75);
      }

      // Soft inner cyan halo inside the circle.
      const halo = r < 0.56 ? 0.06 * (1 - r / 0.56) : 0;
      const finalA = Math.min(1, alpha + halo);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(THREE.MathUtils.lerp(0, 225, core));
      data[idx + 1] = Math.round(THREE.MathUtils.lerp(242, 255, core));
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(finalA * 255);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export class PlasticPalette {
  private cache = new Map<PlasticColorName, THREE.MeshPhysicalMaterial>();
  private polymerRoughnessMap: THREE.DataTexture;
  private polymerBumpMap: THREE.DataTexture;
  private metalRoughnessMap: THREE.DataTexture;
  private carbonRoughnessMap: THREE.DataTexture;
  private carbonBumpMap: THREE.DataTexture;
  private envTex: THREE.DataTexture | null = null;
  private holoTex: THREE.DataTexture | null = null;

  constructor() {
    this.polymerRoughnessMap = makeGrayDataTexture(64, 64, (x, y, w, h) => {
      const border = x < 3 || x >= w - 3 || y < 3 || y >= h - 3;
      const grain = (hash2(x, y) - 0.5) * 32;
      return (border ? 175 : 196) + grain;
    });

    this.polymerBumpMap = makeGrayDataTexture(64, 64, (x, y, w, h) => {
      const border = x < 2 || x >= w - 2 || y < 2 || y >= h - 2;
      const grain = (hash2(x * 1.7, y * 1.3) - 0.5) * 26;
      return (border ? 88 : 152) + grain;
    });

    this.metalRoughnessMap = makeGrayDataTexture(64, 64, (x, y) => {
      const streak = Math.sin(y * 0.9) * 18 + (hash2(x * 0.35, y * 4.2) - 0.5) * 40;
      return 162 + streak;
    });

    this.carbonRoughnessMap = makeGrayDataTexture(
      64,
      64,
      (x, y) => {
        const cell = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0;
        const wave = cell ? Math.sin(x * 0.8) : Math.cos(y * 0.8);
        return (cell ? 185 : 145) + wave * 24;
      },
      2,
    );

    this.carbonBumpMap = makeGrayDataTexture(
      64,
      64,
      (x, y) => {
        const cell = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0;
        return cell ? 190 : 95;
      },
      2,
    );
  }

  getEnvironmentTexture(): THREE.DataTexture {
    if (!this.envTex) {
      this.envTex = createCyberSunsetEnvTexture();
    }
    return this.envTex;
  }

  getHoloReticleTexture(): THREE.DataTexture {
    if (!this.holoTex) {
      this.holoTex = createHoloReticleTexture();
    }
    return this.holoTex;
  }

  get(name: PlasticColorName): THREE.MeshPhysicalMaterial {
    let mat = this.cache.get(name);
    if (mat) return mat;

    const hex = PLASTIC_HEX[name];
    if (name === 'neonCyan' || name === 'neonOrange' || name === 'neonMagenta') {
      mat = new THREE.MeshPhysicalMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 2.35,
        roughness: 0.12,
        metalness: 0.1,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
      });
    } else if (name === 'energyGold' || name === 'energyCyan') {
      mat = new THREE.MeshPhysicalMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 1.85,
        roughness: 0.14,
        metalness: 0.18,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
      });
    } else if (name === 'amberTranslucent') {
      mat = new THREE.MeshPhysicalMaterial({
        color: hex,
        emissive: 0xd97706,
        emissiveIntensity: 0.32,
        transparent: true,
        opacity: 0.82,
        roughness: 0.14,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.5,
      });
    } else if (name === 'silver') {
      mat = new THREE.MeshPhysicalMaterial({
        color: hex,
        roughness: 0.24,
        metalness: 0.78,
        clearcoat: 0.55,
        clearcoatRoughness: 0.14,
        roughnessMap: this.metalRoughnessMap,
        bumpMap: this.metalRoughnessMap,
        bumpScale: 0.008,
        envMapIntensity: 1.65,
      });
    } else if (name === 'gunmetal' || name === 'darkGray') {
      mat = new THREE.MeshPhysicalMaterial({
        color: hex,
        roughness: name === 'darkGray' ? 0.34 : 0.30,
        metalness: name === 'darkGray' ? 0.48 : 0.82,
        clearcoat: 0.48,
        clearcoatRoughness: 0.2,
        roughnessMap: this.metalRoughnessMap,
        bumpMap: this.metalRoughnessMap,
        bumpScale: 0.009,
        envMapIntensity: 1.45,
      });
    } else if (name === 'chrome') {
      mat = new THREE.MeshPhysicalMaterial({
        color: hex,
        roughness: 0.16,
        metalness: 0.94,
        clearcoat: 0.6,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.75,
      });
    } else if (name === 'carbon') {
      mat = new THREE.MeshPhysicalMaterial({
        color: hex,
        roughness: 0.54,
        metalness: 0.24,
        clearcoat: 0.25,
        clearcoatRoughness: 0.35,
        roughnessMap: this.carbonRoughnessMap,
        bumpMap: this.carbonBumpMap,
        bumpScale: 0.014,
        envMapIntensity: 1.0,
      });
    } else if (name === 'woodBrown') {
      mat = new THREE.MeshPhysicalMaterial({
        color: hex,
        roughness: 0.38,
        metalness: 0.08,
        clearcoat: 0.52,
        clearcoatRoughness: 0.24,
        roughnessMap: this.metalRoughnessMap,
        bumpMap: this.polymerBumpMap,
        bumpScale: 0.01,
        envMapIntensity: 1.15,
      });
    } else if (name === 'buildingDark') {
      mat = new THREE.MeshPhysicalMaterial({
        color: hex,
        roughness: 0.34,
        metalness: 0.65,
        clearcoat: 0.35,
        clearcoatRoughness: 0.24,
        envMapIntensity: 1.2,
      });
    } else if (name === 'visor') {
      mat = new THREE.MeshPhysicalMaterial({
        color: hex,
        roughness: 0.08,
        metalness: 0.72,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.7,
      });
    } else if (name === 'white' || name === 'sand' || name === 'slate') {
      mat = new THREE.MeshPhysicalMaterial({
        color: hex,
        roughness: 0.38,
        metalness: name === 'slate' ? 0.35 : 0.14,
        clearcoat: 0.52,
        clearcoatRoughness: 0.22,
        roughnessMap: this.polymerRoughnessMap,
        bumpMap: this.polymerBumpMap,
        bumpScale: 0.01,
        envMapIntensity: 1.25,
      });
    } else {
      // Molded glossy composite toy-brick PBR (clearcoat + subtle micro-roughness).
      mat = new THREE.MeshPhysicalMaterial({
        color: hex,
        roughness: 0.28,
        metalness: 0.12,
        clearcoat: 0.72,
        clearcoatRoughness: 0.16,
        reflectivity: 0.78,
        roughnessMap: this.polymerRoughnessMap,
        bumpMap: this.polymerBumpMap,
        bumpScale: 0.008,
        envMapIntensity: 1.32,
      });
    }

    this.cache.set(name, mat);
    return mat;
  }

  createInstancedBase(roughness = 0.32, clearcoat = 0.62): THREE.MeshPhysicalMaterial {
    return new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness,
      metalness: 0.16,
      clearcoat,
      clearcoatRoughness: 0.2,
      reflectivity: 0.72,
      roughnessMap: this.polymerRoughnessMap,
      bumpMap: this.polymerBumpMap,
      bumpScale: 0.009,
      envMapIntensity: 1.25,
    });
  }

  dispose(): void {
    for (const mat of this.cache.values()) mat.dispose();
    this.cache.clear();
    this.polymerRoughnessMap.dispose();
    this.polymerBumpMap.dispose();
    this.metalRoughnessMap.dispose();
    this.carbonRoughnessMap.dispose();
    this.carbonBumpMap.dispose();
    this.envTex?.dispose();
    this.holoTex?.dispose();
  }
}
