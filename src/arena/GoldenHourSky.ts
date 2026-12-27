import * as THREE from 'three/webgpu';
import {
  clamp,
  dot,
  float,
  length,
  max,
  mix,
  mx_fractal_noise_float,
  normalize,
  positionLocal,
  pow,
  smoothstep,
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

/**
 * Real-time TSL Golden Hour sky dome featuring Rayleigh/Mie scattering,
 * HDR sun disk + corona (for natural selective bloom), high wispy cirrus,
 * and drifting sunlit cumulus clouds with directional self-shadowing.
 */
export class GoldenHourSky {
  readonly mesh: THREE.Mesh;
  private geom: THREE.SphereGeometry;
  private highMat: THREE.MeshBasicNodeMaterial;
  private lowMat: THREE.MeshBasicNodeMaterial;
  private timeUniform = uniform(0.0);

  constructor() {
    this.geom = new THREE.SphereGeometry(340, 48, 32);
    this.highMat = this.buildSkyMaterial(true);
    this.lowMat = this.buildSkyMaterial(false);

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

  private buildSkyMaterial(highDetail: boolean): THREE.MeshBasicNodeMaterial {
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
    const wind = vec2(this.timeUniform.mul(0.011), this.timeUniform.mul(0.0045));
    const horizonFade = smoothstep(0.015, 0.18, dir.y);

    let skyWithCirrus = baseAtmo.add(mieBroad);

    if (highDetail) {
      // High wispy stretched cirrus streaks catching champagne-gold sunset light.
      const cirrusBase = vec2(
        cloudUv.x.mul(0.48).add(wind.x.mul(0.6)),
        cloudUv.y.mul(1.75).add(wind.y.mul(0.35)),
      );
      const cirrusWarp = float(mx_fractal_noise_float(vec3(cirrusBase.mul(0.65), float(3.1)), 2, 2.0, 0.5));
      const cirrusUv = vec3(
        cirrusBase.x.add(cirrusWarp.mul(0.32)),
        cirrusBase.y.add(cirrusWarp.mul(0.18)),
        float(1.7),
      );
      const cRaw = float(mx_fractal_noise_float(cirrusUv, 3, 2.15, 0.5));
      const cNorm = cRaw.mul(0.5).add(0.5);
      const cirrusAlpha = smoothstep(0.58, 0.84, cNorm)
        .mul(0.28)
        .mul(smoothstep(0.06, 0.28, dir.y));
      const cirrusCol = mix(
        vec3(0.68, 0.56, 0.54),
        vec3(0.96, 0.72, 0.42),
        pow(sunDot, 2.0),
      );
      skyWithCirrus = mix(skyWithCirrus, cirrusCol, cirrusAlpha);
    }

    // Billowing cumulus / stratocumulus deck with directional sun self-shadowing.
    const cumUv = cloudUv.mul(0.58).add(wind);
    const sunStep = vec2(GOLDEN_HOUR_SUN_DIR.x, GOLDEN_HOUR_SUN_DIR.z).mul(0.15);

    const sampleUv = highDetail
      ? cumUv.add(
          vec2(
            float(mx_fractal_noise_float(vec3(cumUv.mul(0.55), float(2.3)), 2, 2.0, 0.5)),
            float(mx_fractal_noise_float(vec3(cumUv.mul(0.55), float(7.9)), 2, 2.0, 0.5)),
          ).mul(0.26),
        )
      : cumUv;

    const mainOctaves = highDetail ? 4 : 2;
    const shadowOctaves = highDetail ? 3 : 2;

    const dRaw = float(mx_fractal_noise_float(vec3(sampleUv, float(0.5)), mainOctaves, 2.04, 0.52));
    const density = smoothstep(0.51, 0.81, dRaw.mul(0.5).add(0.5));

    const dSunRaw = float(
      mx_fractal_noise_float(vec3(sampleUv.add(sunStep), float(0.5)), shadowOctaves, 2.04, 0.52),
    );
    const dSun = smoothstep(0.51, 0.81, dSunRaw.mul(0.5).add(0.5));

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
