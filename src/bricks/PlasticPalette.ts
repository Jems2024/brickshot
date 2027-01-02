import * as THREE from 'three/webgpu';
import {
  abs,
  clamp,
  dot,
  float,
  materialAO,
  materialColor,
  materialRoughness,
  mix,
  mx_noise_float,
  normalLocal,
  normalView,
  normalWorld,
  positionLocal,
  positionViewDirection,
  positionWorld,
  pow,
  smoothstep,
} from 'three/tsl';
import { GOLDEN_HOUR_SUN_DIR } from '../arena/GoldenHourSky.ts';
import type { PbrTextureBundle } from '../assets/AssetLibrary.ts';
import type { PlasticColorName } from '../core/Types.ts';
import { getIndustrialBrickMaps } from './ProceduralSurfaceMaps.ts';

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
  adGraphite: 0x2b3038,
  adConcrete: 0x787670,
  adConcreteDark: 0x4b4c4a,
  adSand: 0xa89a85,
  adAmber: 0xc8894b,
  adCyanMuted: 0x4e8d9e,
  adGlass: 0x3e4c59,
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
 * Generates a 512x256 HDR HalfFloat equirectangular Golden Hour environment map
 * purely in memory (DOM-free so Vitest/Node runs cleanly, linear-filtered on all GPUs),
 * aligned with `GOLDEN_HOUR_SUN_DIR` for realistic sunlit sky & glass reflections.
 */
export function createCyberSunsetEnvTexture(): THREE.DataTexture {
  const w = 512;
  const h = 256;
  const data = new Uint16Array(w * h * 4);
  const toHalf = THREE.DataUtils.toHalfFloat;
  const halfOne = toHalf(1.0);
  const sx = GOLDEN_HOUR_SUN_DIR.x;
  const sy = GOLDEN_HOUR_SUN_DIR.y;
  const sz = GOLDEN_HOUR_SUN_DIR.z;
  const sunHorizLen = Math.hypot(sx, sz) || 1;
  const shx = sx / sunHorizLen;
  const shz = sz / sunHorizLen;

  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    const lat = (v - 0.5) * Math.PI;
    const cosLat = Math.cos(lat);
    const dy = Math.sin(lat);

    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const lon = (u - 0.5) * Math.PI * 2;
      const dx = Math.cos(lon) * cosLat;
      const dz = Math.sin(lon) * cosLat;
      const sunDot = Math.max(0, dx * sx + dy * sy + dz * sz);

      let r = 0;
      let g = 0;
      let b = 0;

      if (dy >= 0) {
        const horizLen = Math.hypot(dx, dz) || 1;
        const sunSide = Math.max(0, Math.min(1, ((dx / horizLen) * shx + (dz / horizLen) * shz) * 0.5 + 0.5));
        const elevT = Math.pow(Math.min(1, dy), 0.65);

        // Cobalt zenith -> clear azure -> warm apricot/honey-gold horizon.
        const hR = THREE.MathUtils.lerp(0.62, 1.05, sunSide);
        const hG = THREE.MathUtils.lerp(0.38, 0.62, sunSide);
        const hB = THREE.MathUtils.lerp(0.30, 0.24, sunSide);

        r = THREE.MathUtils.lerp(hR, 0.04, elevT);
        g = THREE.MathUtils.lerp(hG, 0.14, elevT);
        b = THREE.MathUtils.lerp(hB, 0.38, elevT);

        // Broad golden Mie glow + tight corona + controlled HDR sun disk (avoid second-sun fill flooding shadows).
        const mieBroad = Math.pow(sunDot, 5);
        const mieCorona = sunDot > 0.7 ? Math.pow(sunDot, 48) : 0;
        const sunDisk = sunDot > 0.92 ? Math.pow(sunDot, 600) : 0;
        r += mieBroad * 0.42 + mieCorona * 0.82 + sunDisk * 2.15;
        g += mieBroad * 0.24 + mieCorona * 0.48 + sunDisk * 1.48;
        b += mieBroad * 0.08 + mieCorona * 0.18 + sunDisk * 0.68;

        // Subtle sunlit warm cloud bands across mid-sky reflections.
        if (dy > 0.12 && dy < 0.55) {
          const band = Math.sin(lon * 3.0 + dy * 14.0) * Math.sin(lon * 5.0 - dy * 9.0 + 1.1);
          if (band > 0.22) {
            const cAmt = (band - 0.22) * 0.45 * Math.sin(((dy - 0.12) / 0.43) * Math.PI);
            const lit = 0.35 + sunSide * 0.65;
            r += cAmt * (0.95 * lit + 0.15);
            g += cAmt * (0.64 * lit + 0.12);
            b += cAmt * (0.34 * lit + 0.16);
          }
        }

        // Realistic dark reflective glass & warm stone skyline silhouettes with tungsten windows.
        const col = Math.floor(u * 42);
        const towerH = (0.04 + hash2(col, 3.1) * 0.16) * (hash2(col, 7.7) > 0.18 ? 1 : 0.42);
        if (dy < towerH) {
          const stoneMix = hash2(col, 11.4);
          r = THREE.MathUtils.lerp(0.05, 0.13, stoneMix);
          g = THREE.MathUtils.lerp(0.06, 0.11, stoneMix);
          b = THREE.MathUtils.lerp(0.08, 0.10, stoneMix);

          const localU = (u * 42) % 1;
          const winBand = Math.sin(dy * 290.0);
          if (localU > 0.18 && localU < 0.82 && winBand > 0.58) {
            const pick = hash2(col, Math.floor(dy * 48));
            if (pick > 0.72) {
              r = 1.5;
              g = 1.05;
              b = 0.45;
            }
          }
          // Subtle golden rim-light on sun-facing tower rooflines.
          if (towerH - dy < 0.01 && sunSide > 0.45) {
            r += 0.45 * sunSide;
            g += 0.26 * sunSide;
            b += 0.10 * sunSide;
          }
        }
      } else {
        // Cool-balanced dusk urban asphalt bounce below horizon so shadows stay clean slate, not muddy orange.
        const gndT = Math.min(1, Math.abs(dy));
        r = THREE.MathUtils.lerp(0.24, 0.08, gndT);
        g = THREE.MathUtils.lerp(0.19, 0.08, gndT);
        b = THREE.MathUtils.lerp(0.18, 0.10, gndT);
      }

      const idx = (y * w + x) * 4;
      data[idx] = toHalf(Math.max(0, Math.min(8, r)));
      data[idx + 1] = toHalf(Math.max(0, Math.min(8, g)));
      data[idx + 2] = toHalf(Math.max(0, Math.min(8, b)));
      data[idx + 3] = halfOne;
    }
  }

  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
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

      if (r < 0.055) {
        alpha = 1;
        core = 1;
      } else if (r < 0.1) {
        alpha = Math.max(alpha, ((0.1 - r) / 0.045) * 0.55);
      }

      const ringDist = Math.abs(r - 0.56);
      if (ringDist < 0.048) {
        const k = 1 - ringDist / 0.048;
        alpha = Math.max(alpha, k * 0.95);
        if (ringDist < 0.02) core = Math.max(core, 0.85);
      }

      const onH = ay < 0.028 && ax > 0.34 && ax < 0.76;
      const onV = ax < 0.028 && ay > 0.34 && ay < 0.76;
      if (onH || onV) {
        const edge = Math.min(ax, ay);
        const k = 1 - edge / 0.028;
        alpha = Math.max(alpha, k * 0.96);
        core = Math.max(core, k * 0.75);
      }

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

/**
 * TSL molded toy-brick bevel edge highlight + bottom contact cavity occlusion.
 * Zero extra textures or draw calls; runs fast on WebGPU desktop and mobile alike.
 */
function applyMoldedBrickShading(
  mat: THREE.MeshPhysicalNodeMaterial,
  highlightStrength = 0.2,
  cavityFloor = 0.48,
  worldBaseAo = false,
): void {
  const nx = abs(normalLocal.x);
  const ny = abs(normalLocal.y);
  const nz = abs(normalLocal.z);
  const bevelMask = clamp(nx.add(ny).add(nz).sub(1.04).mul(2.4), 0.0, 1.0);
  const topBevel = bevelMask.mul(smoothstep(-0.08, 0.38, normalLocal.y));
  const bottomCavity = smoothstep(-0.14, -0.68, normalLocal.y);
  const fresnel = pow(
    clamp(float(1.0).sub(abs(dot(normalView, positionViewDirection))), 0.0, 1.0),
    3.4,
  );

  const ax = abs(positionLocal.x);
  const ay = abs(positionLocal.y);
  const az = abs(positionLocal.z);
  const edgeXY = smoothstep(float(0.41), float(0.495), ax).mul(smoothstep(float(0.41), float(0.495), ay));
  const edgeXZ = smoothstep(float(0.41), float(0.495), ax).mul(smoothstep(float(0.41), float(0.495), az));
  const edgeYZ = smoothstep(float(0.41), float(0.495), ay).mul(smoothstep(float(0.41), float(0.495), az));
  const seamMask = clamp(edgeXY.add(edgeXZ).add(edgeYZ), 0.0, 1.0);
  const seamAo = mix(float(1.0), float(0.62), seamMask);

  mat.colorNode = materialColor
    .mul(float(1.0).add(topBevel.mul(highlightStrength)).add(fresnel.mul(0.06)))
    .mul(mix(float(1.0), float(0.88), seamMask));

  let aoExpr = materialAO.mul(mix(float(1.0), float(cavityFloor), bottomCavity)).mul(seamAo);
  if (worldBaseAo) {
    const vertMask = float(1.0).sub(smoothstep(float(0.45), float(0.85), normalWorld.y));
    const groundBase = smoothstep(float(0.0), float(0.42), positionWorld.y);
    const baseAo = mix(float(1.0), mix(float(0.46), float(1.0), groundBase), vertMask);
    aoExpr = aoExpr.mul(baseAo);
    const wMicro = mx_noise_float(positionWorld.mul(1.8));
    const faceR = clamp(materialRoughness.add(wMicro.mul(0.07)), 0.16, 0.92);
    mat.roughnessNode = mix(faceR, float(0.86), seamMask);
  } else {
    mat.roughnessNode = mix(materialRoughness, float(0.84), seamMask);
  }
  mat.aoNode = aoExpr;
}

let cachedSunsetEnvTex: THREE.DataTexture | null = null;

export class PlasticPalette {
  private cache = new Map<PlasticColorName, THREE.MeshPhysicalNodeMaterial>();
  private baseClearcoat = new Map<THREE.MeshPhysicalNodeMaterial, number>();
  private lowQualityMode = false;
  private polymerRoughnessMap: THREE.DataTexture;
  private polymerBumpMap: THREE.DataTexture;
  private metalRoughnessMap: THREE.DataTexture;
  private carbonRoughnessMap: THREE.DataTexture;
  private carbonBumpMap: THREE.DataTexture;
  private holoTex: THREE.DataTexture | null = null;

  constructor() {
    this.polymerRoughnessMap = makeGrayDataTexture(128, 128, (x, y, w, h) => {
      const border = x < 4 || x >= w - 4 || y < 4 || y >= h - 4;
      const fine = (hash2(x * 1.13, y * 1.29) - 0.5) * 28;
      const wave = Math.sin(x * 0.19) * Math.cos(y * 0.17) * 6;
      return (border ? 172 : 196) + fine + wave;
    });

    this.polymerBumpMap = makeGrayDataTexture(128, 128, (x, y, w, h) => {
      const border = x < 3 || x >= w - 3 || y < 3 || y >= h - 3;
      const grain = (hash2(x * 1.7, y * 1.3) - 0.5) * 24;
      return (border ? 82 : 154) + grain;
    });

    this.metalRoughnessMap = makeGrayDataTexture(128, 128, (x, y) => {
      const streak = Math.sin(y * 0.72) * 18 + (hash2(x * 0.25, y * 3.8) - 0.5) * 38;
      return 162 + streak;
    });

    this.carbonRoughnessMap = makeGrayDataTexture(
      128,
      128,
      (x, y) => {
        const cell = (Math.floor(x / 6) + Math.floor(y / 6)) % 2 === 0;
        const wave = cell ? Math.sin(x * 0.55) : Math.cos(y * 0.55);
        return (cell ? 186 : 142) + wave * 24;
      },
      2,
    );

    this.carbonBumpMap = makeGrayDataTexture(
      128,
      128,
      (x, y) => {
        const cell = (Math.floor(x / 6) + Math.floor(y / 6)) % 2 === 0;
        return cell ? 196 : 92;
      },
      2,
    );
  }

  getEnvironmentTexture(): THREE.DataTexture {
    if (!cachedSunsetEnvTex) {
      cachedSunsetEnvTex = createCyberSunsetEnvTexture();
    }
    return cachedSunsetEnvTex;
  }

  setLowQualityMode(enabled: boolean): void {
    if (this.lowQualityMode === enabled) return;
    this.lowQualityMode = enabled;
    for (const [name, mat] of this.cache.entries()) {
      if (name === 'visor' || name === 'adGlass') continue;
      if (!this.baseClearcoat.has(mat)) {
        this.baseClearcoat.set(mat, mat.clearcoat ?? 0);
      }
      mat.clearcoat = enabled ? 0 : (this.baseClearcoat.get(mat) ?? 0);
      mat.needsUpdate = true;
    }
  }

  getHoloReticleTexture(): THREE.DataTexture {
    if (!this.holoTex) {
      this.holoTex = createHoloReticleTexture();
    }
    return this.holoTex;
  }

  get(name: PlasticColorName): THREE.MeshPhysicalNodeMaterial {
    let mat = this.cache.get(name);
    if (mat) return mat;

    const hex = PLASTIC_HEX[name];
    if (name === 'adGraphite') {
      mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        roughness: 0.42,
        metalness: 0.64,
        clearcoat: 0.18,
        clearcoatRoughness: 0.38,
        roughnessMap: this.metalRoughnessMap,
        bumpMap: this.metalRoughnessMap,
        bumpScale: 0.008,
        envMapIntensity: 1.25,
      });
      applyMoldedBrickShading(mat, 0.24, 0.42);
    } else if (name === 'adConcrete' || name === 'adConcreteDark') {
      mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        roughness: 0.86,
        metalness: 0.06,
        clearcoat: 0.0,
        roughnessMap: this.polymerRoughnessMap,
        bumpMap: this.polymerBumpMap,
        bumpScale: 0.014,
        envMapIntensity: 0.72,
      });
      applyMoldedBrickShading(mat, 0.14, 0.44);
    } else if (name === 'adSand') {
      mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        roughness: 0.78,
        metalness: 0.06,
        clearcoat: 0.04,
        roughnessMap: this.polymerRoughnessMap,
        bumpMap: this.polymerBumpMap,
        bumpScale: 0.012,
        envMapIntensity: 0.82,
      });
      applyMoldedBrickShading(mat, 0.16, 0.46);
    } else if (name === 'adAmber') {
      mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        roughness: 0.48,
        metalness: 0.16,
        clearcoat: 0.22,
        clearcoatRoughness: 0.34,
        roughnessMap: this.polymerRoughnessMap,
        envMapIntensity: 1.05,
      });
      applyMoldedBrickShading(mat, 0.18, 0.48);
    } else if (name === 'adCyanMuted') {
      mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 0.78,
        roughness: 0.26,
        metalness: 0.22,
        clearcoat: 0.45,
        envMapIntensity: 1.1,
      });
    } else if (name === 'adGlass') {
      mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        transparent: true,
        opacity: 0.56,
        roughness: 0.08,
        metalness: 0.28,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        depthWrite: false,
        envMapIntensity: 1.85,
      });
    } else if (name === 'neonCyan' || name === 'neonOrange' || name === 'neonMagenta') {
      mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 2.6,
        roughness: 0.12,
        metalness: 0.1,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
      });
    } else if (name === 'energyGold' || name === 'energyCyan') {
      mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 2.0,
        roughness: 0.14,
        metalness: 0.18,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
      });
    } else if (name === 'amberTranslucent') {
      mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        emissive: 0xd97706,
        emissiveIntensity: 0.36,
        transparent: true,
        opacity: 0.82,
        roughness: 0.14,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.55,
      });
    } else if (name === 'silver') {
      mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        roughness: 0.23,
        metalness: 0.8,
        clearcoat: 0.58,
        clearcoatRoughness: 0.12,
        roughnessMap: this.metalRoughnessMap,
        bumpMap: this.metalRoughnessMap,
        bumpScale: 0.009,
        envMapIntensity: 1.75,
      });
      applyMoldedBrickShading(mat, 0.22, 0.45);
    } else if (name === 'gunmetal' || name === 'darkGray') {
      mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        roughness: name === 'darkGray' ? 0.32 : 0.28,
        metalness: name === 'darkGray' ? 0.52 : 0.84,
        clearcoat: 0.5,
        clearcoatRoughness: 0.18,
        roughnessMap: this.metalRoughnessMap,
        bumpMap: this.metalRoughnessMap,
        bumpScale: 0.01,
        envMapIntensity: 1.55,
      });
      applyMoldedBrickShading(mat, 0.24, 0.42);
    } else if (name === 'chrome') {
      mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        roughness: 0.15,
        metalness: 0.94,
        clearcoat: 0.65,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.85,
      });
      applyMoldedBrickShading(mat, 0.16, 0.52);
    } else if (name === 'carbon') {
      mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        roughness: 0.5,
        metalness: 0.26,
        clearcoat: 0.28,
        clearcoatRoughness: 0.32,
        roughnessMap: this.carbonRoughnessMap,
        bumpMap: this.carbonBumpMap,
        bumpScale: 0.016,
        envMapIntensity: 1.08,
      });
      applyMoldedBrickShading(mat, 0.18, 0.46);
    } else if (name === 'woodBrown') {
      mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        roughness: 0.36,
        metalness: 0.08,
        clearcoat: 0.55,
        clearcoatRoughness: 0.22,
        roughnessMap: this.metalRoughnessMap,
        bumpMap: this.polymerBumpMap,
        bumpScale: 0.011,
        envMapIntensity: 1.22,
      });
      applyMoldedBrickShading(mat, 0.2, 0.46);
    } else if (name === 'buildingDark') {
      mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        roughness: 0.32,
        metalness: 0.68,
        clearcoat: 0.38,
        clearcoatRoughness: 0.22,
        envMapIntensity: 1.28,
      });
      applyMoldedBrickShading(mat, 0.14, 0.5);
    } else if (name === 'visor') {
      mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        roughness: 0.08,
        metalness: 0.72,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.8,
      });
    } else if (name === 'white' || name === 'sand' || name === 'slate') {
      mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        roughness: 0.36,
        metalness: name === 'slate' ? 0.36 : 0.14,
        clearcoat: 0.54,
        clearcoatRoughness: 0.2,
        roughnessMap: this.polymerRoughnessMap,
        bumpMap: this.polymerBumpMap,
        bumpScale: 0.011,
        envMapIntensity: 1.32,
      });
      applyMoldedBrickShading(mat, 0.18, 0.48);
    } else {
      // Molded glossy composite toy-brick PBR with beveled edge catch & contact cavity AO.
      mat = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        roughness: 0.26,
        metalness: 0.12,
        clearcoat: 0.76,
        clearcoatRoughness: 0.14,
        reflectivity: 0.82,
        roughnessMap: this.polymerRoughnessMap,
        bumpMap: this.polymerBumpMap,
        bumpScale: 0.009,
        envMapIntensity: 1.4,
      });
      applyMoldedBrickShading(mat, 0.22, 0.46);
    }

    if (name !== 'visor' && name !== 'adGlass') {
      this.baseClearcoat.set(mat, mat.clearcoat ?? 0);
      if (this.lowQualityMode) {
        mat.clearcoat = 0;
      }
    }

    this.cache.set(name, mat);
    return mat;
  }

  createInstancedBase(roughness = 0.32, clearcoat = 0.62): THREE.MeshPhysicalNodeMaterial {
    const wear = getIndustrialBrickMaps();
    const mat = new THREE.MeshPhysicalNodeMaterial({
      color: 0xffffff,
      roughness: roughness > 0.9 ? roughness : 1.0,
      metalness: 0.16,
      clearcoat,
      clearcoatRoughness: 0.18,
      reflectivity: 0.74,
      roughnessMap: wear.roughnessMap,
      normalMap: wear.normalMap,
      normalScale: new THREE.Vector2(0.38, 0.38),
      envMapIntensity: 1.32,
    });
    applyMoldedBrickShading(mat, 0.18, 0.5, true);
    return mat;
  }

  /**
   * Upgrades structural materials (`slate`, `gunmetal`, `darkGray`, `silver`, `sand`)
   * with real Poly Haven CC0 concrete & brushed-metal PBR maps once loaded in browser.
   */
  applyExternalPbrMaps(pbr: {
    concreteWall?: PbrTextureBundle | null;
    brushedMetal?: PbrTextureBundle | null;
  }): void {
    const configureRepeat = (bundle: PbrTextureBundle | null | undefined, repeat: number): void => {
      if (!bundle) return;
      for (const tex of [bundle.map, bundle.roughnessMap, bundle.normalMap]) {
        tex.repeat.set(repeat, repeat);
      }
    };
    configureRepeat(pbr.concreteWall, 2);
    configureRepeat(pbr.brushedMetal, 2);

    const applySet = (
      names: PlasticColorName[],
      bundle: PbrTextureBundle | null | undefined,
      normalStrength: number,
      albedoTints?: Partial<Record<PlasticColorName, number>>,
    ): void => {
      if (!bundle) return;
      for (const name of names) {
        const mat = this.get(name);
        const tint = albedoTints?.[name];
        if (tint !== undefined) {
          mat.map = bundle.map;
          mat.color.setHex(tint);
        }
        mat.roughnessMap = bundle.roughnessMap;
        mat.normalMap = bundle.normalMap;
        mat.normalScale.set(normalStrength, normalStrength);
        mat.needsUpdate = true;
      }
    };
    applySet(['slate', 'sand'], pbr.concreteWall, 0.42);
    applySet(['adConcrete', 'adConcreteDark', 'adSand'], pbr.concreteWall, 0.48, {
      adConcrete: 0xc8c2b8,
      adConcreteDark: 0x7a7b77,
      adSand: 0xdcccb2,
    });
    applySet(['gunmetal', 'darkGray', 'silver'], pbr.brushedMetal, 0.36);
    applySet(['adGraphite'], pbr.brushedMetal, 0.34, {
      adGraphite: 0x5a6270,
    });
  }

  dispose(): void {
    for (const mat of this.cache.values()) mat.dispose();
    this.cache.clear();
    this.baseClearcoat.clear();
    this.polymerRoughnessMap.dispose();
    this.polymerBumpMap.dispose();
    this.metalRoughnessMap.dispose();
    this.carbonRoughnessMap.dispose();
    this.carbonBumpMap.dispose();
    // Module-cached sunset HDRI is intentionally preserved across palette instances.
    this.holoTex?.dispose();
  }
}
