import * as THREE from 'three/webgpu';
import {
  cameraPosition,
  cameraProjectionMatrixInverse,
  cameraWorldMatrix,
  clamp,
  dot,
  emissive,
  exp,
  float,
  getViewPosition,
  length,
  luminance,
  max,
  min,
  mix,
  mrt,
  normalView,
  output,
  pass,
  perspectiveDepthToViewZ,
  pow,
  renderOutput,
  screenUV,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { bilateralBlur } from 'three/addons/tsl/display/BilateralBlurNode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { GOLDEN_HOUR_SUN_DIR } from '../arena/GoldenHourSky.ts';
import type { GraphicsQuality, MapId } from './Types.ts';

export interface CinemaGradePreset {
  exposure: number;
  contrast: number;
  saturation: number;
  softGlowStrength: number;
  vignetteStrength: number;
}

/**
 * Native Three.js r188 WebGPU TSL RenderPipeline managing 3 quality tiers + lightweight menu pass:
 * - 'low'   : direct render (mobile 60 FPS; still benefits from TSL brick cavity shader + HDRI)
 * - 'high'  : MRT + 6-sample horizon-safe GTAO (0.45x) with bilateral blur + selective bloom + vignette
 * - 'ultra' : MRT + 12-sample horizon-safe GTAO (0.55x) with bilateral blur + selective bloom + vignette
 * Menu mode renders a single worldPass (no vmPass, no GTAO, no normalView MRT) or direct render.
 */
export class PostFXPipeline {
  private renderer: THREE.WebGPURenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private vmScene: THREE.Scene;
  private vmCamera: THREE.PerspectiveCamera;
  private quality: GraphicsQuality = 'low';
  private bloomEnabled = true;
  private aoReduced = false;
  private combatPipeline: THREE.RenderPipeline | null = null;
  private menuPipeline: THREE.RenderPipeline | null = null;
  private failed = false;
  private mapId: MapId = 'neonBlocks';
  private uAtmoEnabled = uniform(1.0);
  private uFogColor = uniform(new THREE.Color(0xdda67b));
  private uSunColor = uniform(new THREE.Color(0xffc880));
  private uSunDir = uniform(GOLDEN_HOUR_SUN_DIR.clone());
  // (density, heightFalloff, startDist, maxOpacity)
  private uFogParams = uniform(new THREE.Vector4(0.0092, 0.075, 14.5, 0.34));
  // (sunScatterStrength, sunPower, baseFloorY, sunGlowBoost)
  private uScatterParams = uniform(new THREE.Vector4(0.34, 6.5, -2.0, 0.24));
  // Phase 6 cinema grade uniforms (updated live per map with zero pipeline rebuilds)
  private uGradeExposure = uniform(1.04);
  private uGradeContrast = uniform(1.075);
  private uGradeSaturation = uniform(1.13);
  private uShadowTint = uniform(new THREE.Color(0xf0f5ff));
  private uHighlightTint = uniform(new THREE.Color(0xfff3e0));
  private uSoftGlowStrength = uniform(0.085);
  private uSoftGlowTint = uniform(new THREE.Color(0xffd79a));
  // (strength, innerRadius, aspectScale)
  private uVignetteParams = uniform(new THREE.Vector3(0.16, 0.44, 1.15));

  constructor(
    renderer: THREE.WebGPURenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    vmScene: THREE.Scene,
    vmCamera: THREE.PerspectiveCamera,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.vmScene = vmScene;
    this.vmCamera = vmCamera;
  }

  getQuality(): GraphicsQuality {
    return this.quality;
  }

  getAtmosphereMapId(): MapId {
    return this.mapId;
  }

  getCinemaGradePreset(): CinemaGradePreset {
    return {
      exposure: this.uGradeExposure.value,
      contrast: this.uGradeContrast.value,
      saturation: this.uGradeSaturation.value,
      softGlowStrength: this.uSoftGlowStrength.value,
      vignetteStrength: this.uVignetteParams.value.x,
    };
  }

  setAtmospherePreset(mapId: MapId): void {
    this.mapId = mapId;
    if (mapId === 'cargoShip') {
      this.uFogColor.value.setHex(0x10223b);
      this.uSunColor.value.setHex(0x4e79ab);
      this.uSunDir.value.set(28, 36, -26).normalize();
      this.uFogParams.value.set(0.0155, 0.14, 13.5, 0.44);
      this.uScatterParams.value.set(0.22, 5.0, -1.5, 0.16);
      this.uGradeExposure.value = 1.06;
      this.uGradeContrast.value = 1.125;
      this.uGradeSaturation.value = 1.13;
      this.uShadowTint.value.setHex(0xdbe8ff);
      this.uHighlightTint.value.setHex(0xfff1dc);
      this.uSoftGlowStrength.value = 0.135;
      this.uSoftGlowTint.value.setHex(0xaed4ff);
      this.uVignetteParams.value.set(0.27, 0.39, 1.15);
    } else if (mapId === 'brickHouse') {
      this.uFogColor.value.setHex(0xebb882);
      this.uSunColor.value.setHex(0xffcb80);
      this.uSunDir.value.set(44, 24, -31).normalize();
      this.uFogParams.value.set(0.0086, 0.052, 16.0, 0.28);
      this.uScatterParams.value.set(0.42, 4.2, 0.0, 0.28);
      this.uGradeExposure.value = 1.05;
      this.uGradeContrast.value = 1.095;
      this.uGradeSaturation.value = 1.14;
      this.uShadowTint.value.setHex(0xeaf0ff);
      this.uHighlightTint.value.setHex(0xffebd0);
      this.uSoftGlowStrength.value = 0.13;
      this.uSoftGlowTint.value.setHex(0xffcf88);
      this.uVignetteParams.value.set(0.21, 0.42, 1.15);
    } else {
      this.uFogColor.value.setHex(0xe3a878);
      this.uSunColor.value.setHex(0xffc97d);
      this.uSunDir.value.copy(GOLDEN_HOUR_SUN_DIR);
      this.uFogParams.value.set(0.0118, 0.072, 14.5, 0.42);
      this.uScatterParams.value.set(0.48, 5.2, -2.0, 0.36);
      this.uGradeExposure.value = 1.06;
      this.uGradeContrast.value = 1.11;
      this.uGradeSaturation.value = 1.16;
      this.uShadowTint.value.setHex(0xe4eeff);
      this.uHighlightTint.value.setHex(0xffeed4);
      this.uSoftGlowStrength.value = 0.125;
      this.uSoftGlowTint.value.setHex(0xffcf85);
      this.uVignetteParams.value.set(0.22, 0.41, 1.15);
    }
  }

  /**
   * Single-tonemap cinema pipeline:
   * 1) Scene-referred HDR selective emissive bloom + high-threshold soft optical glow
   * 2) Scene-referred exposure + gentle mid-grey power contrast
   * 3) Exactly ONE tone map + sRGB conversion via renderOutput (outputColorTransform = false)
   * 4) Display-referred gamut-limited saturation + shadow/highlight harmony + light elliptical vignette
   */
  private applyCinemaLook(
    hdrRgb: THREE.Node<'vec3'>,
    combinedEmissive: THREE.Node<'vec3'>,
    isUltra: boolean,
    applyGrade: boolean,
  ): THREE.Node<'vec4'> {
    let hdrWithBloom: THREE.Node<'vec3'> = hdrRgb;
    if (this.bloomEnabled) {
      // Phase 4 strict MRT emissive bloom (lamps, neons, windows, gunfire).
      const emissiveBloom = bloom(
        vec4(combinedEmissive, 1.0),
        applyGrade ? (isUltra ? 0.28 : 0.24) : 0.22,
        applyGrade ? (isUltra ? 0.38 : 0.34) : 0.32,
        0.46,
      ).rgb;
      if (applyGrade) {
        // Phase 6 wide optical glow/halation strictly above HDR 0.92 so darks never veil.
        const softGlowRaw = bloom(vec4(hdrRgb, 1.0), 1.0, 0.78, 0.92).rgb;
        const softGlow = softGlowRaw
          .mul(this.uSoftGlowTint.rgb)
          .mul(this.uSoftGlowStrength.mul(isUltra ? 1.0 : 0.78));
        hdrWithBloom = hdrRgb.add(emissiveBloom).add(softGlow);
      } else {
        hdrWithBloom = hdrRgb.add(emissiveBloom);
      }
    }

    let preTonemap: THREE.Node<'vec3'>;
    if (applyGrade) {
      const exposed = max(hdrWithBloom.mul(this.uGradeExposure), vec3(0.0));
      const pivot = float(0.18);
      preTonemap = pow(
        max(exposed.div(pivot), vec3(0.0001)),
        vec3(this.uGradeContrast),
      ).mul(pivot);
    } else {
      preTonemap = max(hdrWithBloom, vec3(0.0));
    }

    // Single tone-map + output color space transform (pipeline.outputColorTransform is false).
    const displayRgb = renderOutput(vec4(preTonemap, 1.0)).rgb;

    const centered = screenUV.sub(vec2(0.5, 0.5));
    if (!applyGrade) {
      const ellip = vec2(centered.x.mul(1.15), centered.y);
      const r2 = dot(ellip, ellip);
      const edge = smoothstep(float(0.45 * 0.45), float(0.72), r2);
      const vig = float(1.0).sub(edge.mul(0.14));
      return vec4(displayRgb.mul(vig), 1.0);
    }

    // Gamut-limited saturation in display space keeps every RGB channel strictly inside [0, 1].
    const l = luminance(displayRgb);
    const d = displayRgb.sub(vec3(l));
    const up = vec3(1.0).sub(vec3(l)).div(max(d, vec3(0.0001)));
    const dn = vec3(l).div(max(d.negate(), vec3(0.0001)));
    const lim = min(min(min(up.x, up.y), up.z), min(min(dn.x, dn.y), dn.z));
    const k = min(this.uGradeSaturation, max(lim, float(1.0)));
    const satRgb = vec3(l).add(d.mul(k));

    const shMask = smoothstep(float(0.42), float(0.05), l);
    const hiMask = smoothstep(float(0.52), float(0.92), l);
    const shMult = mix(vec3(1.0), this.uShadowTint.rgb, shMask.mul(0.55));
    const hiMult = mix(vec3(1.0), this.uHighlightTint.rgb, hiMask.mul(0.55));
    const gradedRgb = clamp(satRgb.mul(shMult).mul(hiMult), 0.0, 1.0);

    const ellip = vec2(centered.x.mul(this.uVignetteParams.z), centered.y);
    const r2 = dot(ellip, ellip);
    const innerSq = this.uVignetteParams.y.mul(this.uVignetteParams.y);
    const edge = smoothstep(innerSq, float(0.72), r2);
    const vig = float(1.0).sub(edge.mul(this.uVignetteParams.x));
    return vec4(gradedRgb.mul(vig), 1.0);
  }

  private applyVolumetricFog(
    worldRgb: THREE.Node<'vec3'>,
    worldEmissive: THREE.Node<'vec3'>,
    worldDepth: { r: THREE.Node<'float'> },
  ): THREE.Node<'vec3'> {
    const viewPos = getViewPosition(screenUV, worldDepth.r, cameraProjectionMatrixInverse);
    const worldPos = cameraWorldMatrix.mul(vec4(viewPos, 1.0)).xyz;
    const toFrag = worldPos.sub(cameraPosition);
    const worldDist = length(toFrag);
    const rayDir = toFrag.div(max(worldDist, float(0.0001)));

    // Exclude sky dome (depthWrite: false -> depth ~ 1.0, or dist > 260m)
    const skyMask = float(1.0)
      .sub(smoothstep(float(220.0), float(290.0), worldDist))
      .mul(smoothstep(float(0.99995), float(0.9995), worldDepth.r));

    // Keep near combat zone (< startDist, ~13.5–16m) completely haze-free so enemies stay razor-sharp
    const distPast = max(worldDist.sub(this.uFogParams.z), float(0.0));
    const nearRamp = smoothstep(float(0.0), float(12.0), distPast);
    const avgY = mix(cameraPosition.y, worldPos.y, float(0.55));
    const relH = max(avgY.sub(this.uScatterParams.z), float(0.0));
    const heightFactor = exp(relH.mul(this.uFogParams.y).negate());

    const opticalDepth = distPast
      .mul(this.uFogParams.x)
      .mul(mix(float(0.3), float(1.0), heightFactor))
      .mul(nearRamp);
    const rawFog = float(1.0).sub(exp(opticalDepth.negate()));
    const fogFactor = clamp(rawFog, float(0.0), this.uFogParams.w)
      .mul(skyMask)
      .mul(this.uAtmoEnabled);

    // Directional Mie-style sun/moon forward in-scattering
    const sunAlign = max(dot(rayDir, this.uSunDir), float(0.0));
    const sunPhase = pow(sunAlign, this.uScatterParams.y).mul(this.uScatterParams.x);
    const fogColorVec = this.uFogColor.rgb;
    const sunColorVec = this.uSunColor.rgb;
    const fogColor = fogColorVec.add(sunColorVec.mul(sunPhase));

    // Allow emissive lights/neons/windows to punch cleanly through mist
    const emissivePunch = clamp(luminance(worldEmissive).mul(0.55), float(0.0), float(0.65));
    const effFog = fogFactor.mul(float(1.0).sub(emissivePunch));
    const sunShaftGlow = sunColorVec.mul(sunPhase).mul(fogFactor).mul(this.uScatterParams.w);
    return mix(worldRgb, fogColor, effFog).add(sunShaftGlow);
  }

  setBloomEnabled(enabled: boolean): void {
    if (this.bloomEnabled === enabled) return;
    this.bloomEnabled = enabled;
    if (this.quality !== 'low') {
      this.disposePipelines();
      this.failed = false;
    }
  }

  setAdaptiveAoReduced(reduced: boolean): void {
    if (this.aoReduced === reduced) return;
    this.aoReduced = reduced;
    if ((this.quality === 'ultra' || this.quality === 'high') && this.combatPipeline) {
      this.combatPipeline.dispose();
      this.combatPipeline = null;
    }
  }

  setQuality(quality: GraphicsQuality): void {
    this.disposePipelines();
    this.quality = quality;
    this.failed = false;
  }

  private disposePipelines(): void {
    if (this.combatPipeline) {
      this.combatPipeline.dispose();
      this.combatPipeline = null;
    }
    if (this.menuPipeline) {
      this.menuPipeline.dispose();
      this.menuPipeline = null;
    }
  }

  private ensureMenuPipeline(): THREE.RenderPipeline | null {
    if (this.menuPipeline) return this.menuPipeline;
    if (this.quality === 'low' || !this.bloomEnabled) return null;

    try {
      const pipeline = new THREE.RenderPipeline(this.renderer);
      pipeline.outputColorTransform = false;
      const worldPass = pass(this.scene, this.camera);
      worldPass.setMRT(mrt({ output, emissive }));

      const wc = worldPass.getTextureNode('output');
      const we = worldPass.getTextureNode('emissive');
      pipeline.outputNode = this.applyCinemaLook(wc.rgb, we.rgb, false, false);

      this.menuPipeline = pipeline;
      return pipeline;
    } catch (err) {
      console.warn('PostFX menu pipeline init failed, falling back to direct render:', err);
      this.menuPipeline = null;
      this.failed = true;
      return null;
    }
  }

  private ensureCombatPipeline(): THREE.RenderPipeline | null {
    if (this.combatPipeline) return this.combatPipeline;
    if (this.quality === 'low') return null;

    try {
      const pipeline = new THREE.RenderPipeline(this.renderer);
      pipeline.outputColorTransform = false;
      const worldPass = pass(this.scene, this.camera);
      const vmPass = pass(this.vmScene, this.vmCamera);

      const useAo = (this.quality === 'ultra' || this.quality === 'high') && !this.aoReduced;
      if (!useAo) {
        worldPass.setMRT(mrt({ output, emissive }));
        vmPass.setMRT(mrt({ output, emissive }));

        const wc = worldPass.getTextureNode('output');
        const we = worldPass.getTextureNode('emissive');
        const vc = vmPass.getTextureNode('output');
        const ve = vmPass.getTextureNode('emissive');
        const worldDepth = worldPass.getTextureNode('depth');

        const worldFogged = this.applyVolumetricFog(wc.rgb, we.rgb, worldDepth);
        const invA = float(1.0).sub(clamp(vc.a, 0.0, 1.0));
        const combinedRgb = worldFogged.mul(invA).add(vc.rgb);
        const combinedEmissive = we.rgb.mul(invA).add(ve.rgb);
        pipeline.outputNode = this.applyCinemaLook(combinedRgb, combinedEmissive, false, true);
      } else {
        // High (Media) & Ultra (Alta): horizon-safe, direct-light-protected GTAO with bilateral blur.
        // Viewmodel skips GTAO/normal MRT since PlasticPalette already applies per-material TSL cavity AO.
        const isUltra = this.quality === 'ultra';
        worldPass.setMRT(mrt({ output, normal: normalView, emissive }));
        vmPass.setMRT(mrt({ output, emissive }));

        const wc = worldPass.getTextureNode('output');
        const we = worldPass.getTextureNode('emissive');
        const vc = vmPass.getTextureNode('output');
        const ve = vmPass.getTextureNode('emissive');

        const worldDepth = worldPass.getTextureNode('depth');
        const worldAo = ao(
          worldDepth,
          worldPass.getTextureNode('normal'),
          this.camera,
        );
        worldAo.resolutionScale = isUltra ? 0.55 : 0.45;
        worldAo.radius.value = isUltra ? 1.15 : 0.95;
        worldAo.thickness.value = isUltra ? 0.72 : 0.65;
        worldAo.scale.value = isUltra ? 1.65 : 1.45;
        worldAo.samples.value = isUltra ? 12 : 6;
        const worldAoBlur = bilateralBlur(
          worldAo.getTextureNode(),
          undefined,
          isUltra ? 1.8 : 1.5,
          isUltra ? 0.12 : 0.14,
        );

        // Fade AO smoothly to 1.0 before far depth quantizes to prevent sky/ocean horizon barcodes.
        const viewDist = perspectiveDepthToViewZ(
          worldDepth.r,
          float(this.camera.near),
          float(this.camera.far),
        ).negate();
        const farFade = smoothstep(float(36.0), float(64.0), viewDist);
        const rawAo = mix(clamp(worldAoBlur.r, 0.24, 1.0), float(1.0), farFade);

        // Protect direct sunlit highlights and self-illuminated emissive regions from dirty AO darkening.
        const directProtect = smoothstep(float(0.55), float(1.65), luminance(wc.rgb));
        const worldAoFac = mix(rawAo, mix(float(1.0), rawAo, float(0.45)), directProtect);
        const worldShaded = max(wc.rgb.sub(we.rgb), vec3(0.0)).mul(worldAoFac).add(we.rgb);
        const worldFogged = this.applyVolumetricFog(worldShaded, we.rgb, worldDepth);

        const invA = float(1.0).sub(clamp(vc.a, 0.0, 1.0));
        const combinedRgb = worldFogged.mul(invA).add(vc.rgb);
        const combinedEmissive = we.rgb.mul(invA).add(ve.rgb);
        pipeline.outputNode = this.applyCinemaLook(combinedRgb, combinedEmissive, isUltra, true);
      }

      this.combatPipeline = pipeline;
      return pipeline;
    } catch (err) {
      console.warn('PostFX pipeline init failed, falling back to direct render:', err);
      this.combatPipeline = null;
      this.failed = true;
      return null;
    }
  }

  render(showViewmodel: boolean, isMenu = false): void {
    if (!this.failed && this.quality !== 'low') {
      if (isMenu) {
        if (!this.bloomEnabled) {
          this.renderer.clear();
          this.renderer.render(this.scene, this.camera);
          return;
        }
        const mp = this.ensureMenuPipeline();
        if (mp) {
          try {
            mp.render();
            return;
          } catch (err) {
            console.warn('PostFX menu fallback to direct render:', err);
            this.failed = true;
          }
        }
      } else {
        const cp = this.ensureCombatPipeline();
        if (cp) {
          this.vmScene.visible = showViewmodel;
          try {
            cp.render();
            return;
          } catch (err) {
            console.warn('PostFX fallback to direct render:', err);
            this.failed = true;
          }
        }
      }
    }

    if (isMenu) {
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.vmScene.visible = true;
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if (showViewmodel) {
      this.renderer.clearDepth();
      this.renderer.render(this.vmScene, this.vmCamera);
    }
  }

  dispose(): void {
    this.disposePipelines();
  }
}
