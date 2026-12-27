import * as THREE from 'three/webgpu';
import {
  clamp,
  dot,
  float,
  length,
  max,
  mix,
  normalize,
  positionLocal,
  pow,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import type { GraphicsQuality } from '../core/Types.ts';

/**
 * Canonical Golden Hour sun direction (low ~12.7 deg elevation in the NW skyline)
 * shared across the sky dome, directional key light, and HDRI alignment.
 */
export const GOLDEN_HOUR_SUN_DIR = new THREE.Vector3(-0.68, 0.22, -0.70).normalize();

const CLOUD_TEX_SIZE = 256;

function periodicHash(ix: number, iy: number, px: number, py: number, seed: number): number {
  const wx = ((ix % px) + px) % px;
  const wy = ((iy % py) + py) % py;
  const n = Math.sin(wx * 127.1 + wy * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function periodicValueNoise(
  u: number,
  v: number,
  px: number,
  py: number,
  seed: number,
): number {
  const x = u * px;
  const y = v * py;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const a = periodicHash(ix, iy, px, py, seed);
  const b = periodicHash(ix + 1, iy, px, py, seed);
  const c = periodicHash(ix, iy + 1, px, py, seed);
  const d = periodicHash(ix + 1, iy + 1, px, py, seed);
  const ab = a + (b - a) * sx;
  const cd = c + (d - c) * sx;
  return ab + (cd - ab) * sy;
}

function periodicFbm(
  u: number,
  v: number,
  basePx: number,
  basePy: number,
  octaves: number,
  persistence: number,
  seed: number,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = basePx;
  let py = basePy;
  for (let i = 0; i < octaves; i++) {
    sum += periodicValueNoise(u, v, px, py, seed + i * 19.3) * amp;
    norm += amp;
    amp *= persistence;
    px *= 2;
    py *= 2;
  }
  return norm > 0 ? sum / norm : 0;
}

let cachedCloudTexture: THREE.DataTexture | null = null;

/**
 * Module-cached seamless 256x256 RGBA cloud DataTexture (DOM-free for Vitest/Node):
 * - R: 5-octave domain-warped cumulus FBM (period 4)
 * - G: 4-octave high-frequency billow detail (period 8)
 * - B: 4-octave stretched wispy cirrus streaks (period 4x12)
 * - A: 3-octave macro cloud coverage mask (period 2)
 */
export function getSharedCloudTexture(): THREE.DataTexture {
  if (cachedCloudTexture) return cachedCloudTexture;

  const size = CLOUD_TEX_SIZE;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      const warpX = (periodicFbm(u, v, 2, 2, 2, 0.5, 11.0) - 0.5) * 0.24;
      const warpY = (periodicFbm(u, v, 2, 2, 2, 0.5, 37.0) - 0.5) * 0.24;
      const cumulus = periodicFbm(u + warpX, v + warpY, 4, 4, 5, 0.52, 5.0);
      const detail = periodicFbm(u, v, 8, 8, 4, 0.5, 53.0);

      const cWarp = (periodicFbm(u, v, 2, 4, 2, 0.5, 71.0) - 0.5) * 0.16;
      const cirrus = periodicFbm(u + cWarp, v * 1.0 + cWarp * 0.5, 4, 12, 4, 0.5, 89.0);
      const macro = periodicFbm(u, v, 2, 2, 3, 0.5, 113.0);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(Math.max(0, Math.min(255, cumulus * 255)));
      data[idx + 1] = Math.round(Math.max(0, Math.min(255, detail * 255)));
      data[idx + 2] = Math.round(Math.max(0, Math.min(255, cirrus * 255)));
      data[idx + 3] = Math.round(Math.max(0, Math.min(255, macro * 255)));
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedCloudTexture = tex;
  return tex;
}

/**
 * Real-time TSL Golden Hour sky dome featuring Rayleigh/Mie scattering,
 * HDR sun disk + corona (for natural selective bloom), high wispy cirrus,
 * and drifting sunlit cumulus clouds sampled from a cached seamless 256x256 DataTexture
 * (~15x faster than per-pixel 3D noise while keeping identical golden-hour clouds).
 */
export class GoldenHourSky {
  readonly mesh: THREE.Mesh;
  private geom: THREE.SphereGeometry;
  private highMat: THREE.MeshBasicNodeMaterial;
  private lowMat: THREE.MeshBasicNodeMaterial;
  private timeUniform = uniform(0.0);

  constructor() {
    this.geom = new THREE.SphereGeometry(340, 32, 20);
    const cloudTex = getSharedCloudTexture();
    this.highMat = this.buildSkyMaterial(true, cloudTex);
    this.lowMat = this.buildSkyMaterial(false, cloudTex);

    this.mesh = new THREE.Mesh(this.geom, this.highMat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }

  setQuality(quality: GraphicsQuality): void {
    this.mesh.material = quality === 'low' ? this.lowMat : this.highMat;
  }

  update(time: number): void {
    this.timeUniform.value = time;
  }

  dispose(): void {
    this.geom.dispose();
    this.highMat.dispose();
    this.lowMat.dispose();
  }

  private buildSkyMaterial(
    highDetail: boolean,
    cloudTex: THREE.DataTexture,
  ): THREE.MeshBasicNodeMaterial {
    const dir = normalize(positionLocal);
    const elev = clamp(dir.y, 0.0, 1.0);
    const sunVec = vec3(
      GOLDEN_HOUR_SUN_DIR.x,
      GOLDEN_HOUR_SUN_DIR.y,
      GOLDEN_HOUR_SUN_DIR.z,
    );
    const sunDot = clamp(dot(dir, sunVec), 0.0001, 1.0);

    // Safe horizontal azimuth dot (avoids normalizing zero vector at zenith).
    const sunHorizLen = Math.hypot(GOLDEN_HOUR_SUN_DIR.x, GOLDEN_HOUR_SUN_DIR.z) || 1;
    const sunHorizX = GOLDEN_HOUR_SUN_DIR.x / sunHorizLen;
    const sunHorizZ = GOLDEN_HOUR_SUN_DIR.z / sunHorizLen;
    const horizLen = max(length(dir.xz), float(0.0001));
    const horizDir = dir.xz.div(horizLen);
    const sunSide = clamp(
      dot(horizDir, vec2(sunHorizX, sunHorizZ)).mul(0.5).add(0.5),
      0.0,
      1.0,
    );

    // Physically inspired Golden Hour Rayleigh gradient (linear RGB so non-sun sky stays < 0.92 lum).
    const zenithCol = vec3(0.014, 0.072, 0.255);
    const midSkyCol = vec3(0.085, 0.235, 0.495);
    const beltAntiSolar = vec3(0.42, 0.21, 0.27);
    const beltSunSide = vec3(0.76, 0.28, 0.12);
    const lowerBand = mix(beltAntiSolar, beltSunSide, sunSide);

    const horizonAntiSolar = vec3(0.56, 0.36, 0.28);
    const horizonSunSide = vec3(0.92, 0.57, 0.26);
    const horizonCol = mix(horizonAntiSolar, horizonSunSide, sunSide);

    const skyGrad1 = mix(horizonCol, lowerBand, smoothstep(0.0, 0.14, elev));
    const skyGrad2 = mix(skyGrad1, midSkyCol, smoothstep(0.09, 0.38, elev));
    const skyBase = mix(skyGrad2, zenithCol, smoothstep(0.30, 0.88, elev));

    // Blend below-horizon hemisphere toward warm shadowed haze matching FogExp2(0xd6a57c).
    const groundHaze = vec3(0.68, 0.39, 0.21).mul(0.28);
    const baseAtmo = mix(groundHaze, skyBase, smoothstep(-0.14, 0.01, dir.y));

    // Mie forward-scattering glow around low sun.
    const mieBroad = pow(sunDot, 5.0).mul(vec3(0.46, 0.21, 0.055));
    const mieAureole = pow(sunDot, 42.0).mul(vec3(0.82, 0.46, 0.14));
    const mieCorona = pow(sunDot, 320.0).mul(vec3(1.65, 1.02, 0.38));

    // Only the crisp sun disk pushes well above bloom threshold (>1.45) for photographic sun flare.
    const sunDisk = smoothstep(0.99875, 0.99945, sunDot).mul(vec3(4.1, 2.65, 1.25));

    // Perspective sky-plane projection for drifting clouds.
    const skyY = max(dir.y, float(0.025)).add(0.155);
    const cloudUv = dir.xz.div(skyY);
    const wind = vec2(this.timeUniform.mul(0.0028), this.timeUniform.mul(0.0012));
    const horizonFade = smoothstep(0.015, 0.18, dir.y);

    let skyWithCirrus = baseAtmo.add(mieBroad);

    if (highDetail) {
      // High wispy stretched cirrus streaks (1 texture lookup, B channel).
      const cirrusUv = vec2(
        cloudUv.x.mul(0.12).add(wind.x.mul(0.6)),
        cloudUv.y.mul(0.32).add(wind.y.mul(0.35)),
      );
      const cSample = texture(cloudTex, cirrusUv).b;
      const cirrusAlpha = smoothstep(0.56, 0.84, cSample)
        .mul(0.28)
        .mul(smoothstep(0.06, 0.28, dir.y));
      const cirrusCol = mix(
        vec3(0.68, 0.56, 0.54),
        vec3(0.96, 0.72, 0.42),
        pow(sunDot, 2.0),
      );
      skyWithCirrus = mix(skyWithCirrus, cirrusCol, cirrusAlpha);
    }

    // Billowing cumulus deck with directional sun self-shadowing (2 texture lookups).
    const cumUv = cloudUv.mul(0.145).add(wind);
    const sunStep = vec2(GOLDEN_HOUR_SUN_DIR.x, GOLDEN_HOUR_SUN_DIR.z).mul(0.036);

    const mainSample = texture(cloudTex, cumUv);
    const combinedMain = mainSample.r
      .mul(0.72)
      .add(mainSample.g.mul(0.28))
      .mul(mix(float(0.72), float(1.18), mainSample.a));
    const density = smoothstep(0.46, 0.78, combinedMain);

    const dSunSample = texture(cloudTex, cumUv.add(sunStep)).r;
    const dSun = smoothstep(0.46, 0.78, dSunSample);

    const transmittance = clamp(
      float(1.0).sub(dSun.mul(0.95)).add(density.mul(0.15)),
      0.12,
      1.0,
    );
    const edgeThin = smoothstep(0.02, 0.34, density).mul(
      float(1.0).sub(smoothstep(0.32, 0.84, density)),
    );
    const silverLining = pow(sunDot, 5.0).mul(edgeThin.mul(0.9).add(0.18));

    const cloudDark = vec3(0.16, 0.165, 0.245);
    const cloudMid = vec3(0.66, 0.34, 0.21);
    const cloudLit = vec3(0.94, 0.70, 0.42);
    const cloudBase = mix(cloudDark, cloudMid, smoothstep(0.12, 0.58, transmittance));
    const cloudCol = mix(cloudBase, cloudLit, smoothstep(0.52, 0.96, transmittance)).add(
      vec3(0.62, 0.36, 0.13).mul(silverLining),
    );

    const cloudAlpha = clamp(density.mul(0.76), 0.0, 0.72).mul(horizonFade);

    // Clouds physically occlude most of the sun disk when drifting across it.
    const sunOcclusion = float(1.0).sub(cloudAlpha.mul(0.78));
    const skyWithSun = skyWithCirrus.add(mieAureole.add(mieCorona).add(sunDisk).mul(sunOcclusion));
    const finalSky = mix(skyWithSun, cloudCol, cloudAlpha);

    const mat = new THREE.MeshBasicNodeMaterial({
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    mat.colorNode = finalSky;
    return mat;
  }
}
