import * as THREE from 'three/webgpu';
import {
  clamp,
  emissive,
  float,
  length,
  luminance,
  max,
  mix,
  mrt,
  normalView,
  output,
  pass,
  perspectiveDepthToViewZ,
  screenUV,
  smoothstep,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { bilateralBlur } from 'three/addons/tsl/display/BilateralBlurNode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import type { GraphicsQuality } from './Types.ts';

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
      const worldPass = pass(this.scene, this.camera);
      worldPass.setMRT(mrt({ output, emissive }));

      const wc = worldPass.getTextureNode('output');
      const we = worldPass.getTextureNode('emissive');
      const vig = mix(
        float(0.89),
        float(1.0),
        smoothstep(0.9, 0.24, length(screenUV.sub(vec2(0.5, 0.5)))),
      );
      const hdrHighlights = wc.rgb.mul(smoothstep(1.25, 2.15, luminance(wc.rgb)));
      const bloomNode = bloom(vec4(we.rgb.add(hdrHighlights), 1.0), 0.2, 0.34, 0.08);
      pipeline.outputNode = vec4(wc.rgb.add(bloomNode.rgb).mul(vig), 1.0);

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

        const invA = float(1.0).sub(clamp(vc.a, 0.0, 1.0));
        const combinedRgb = wc.rgb.mul(invA).add(vc.rgb);
        const combinedEmissive = we.rgb.mul(invA).add(ve.rgb);
        const vig = mix(
          float(0.89),
          float(1.0),
          smoothstep(0.9, 0.24, length(screenUV.sub(vec2(0.5, 0.5)))),
        );

        if (this.bloomEnabled) {
          const hdrHighlights = combinedRgb.mul(smoothstep(1.25, 2.15, luminance(combinedRgb)));
          const bloomNode = bloom(vec4(combinedEmissive.add(hdrHighlights), 1.0), 0.22, 0.38, 0.08);
          pipeline.outputNode = vec4(combinedRgb.add(bloomNode.rgb).mul(vig), 1.0);
        } else {
          pipeline.outputNode = vec4(combinedRgb.mul(vig), 1.0);
        }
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

        const invA = float(1.0).sub(clamp(vc.a, 0.0, 1.0));
        const combinedRgb = worldShaded.mul(invA).add(vc.rgb);
        const combinedEmissive = we.rgb.mul(invA).add(ve.rgb);
        const vig = mix(
          float(0.89),
          float(1.0),
          smoothstep(0.9, 0.24, length(screenUV.sub(vec2(0.5, 0.5)))),
        );

        if (this.bloomEnabled) {
          const hdrHighlights = combinedRgb.mul(smoothstep(1.25, 2.15, luminance(combinedRgb)));
          const bloomNode = bloom(
            vec4(combinedEmissive.add(hdrHighlights), 1.0),
            isUltra ? 0.24 : 0.22,
            0.38,
            0.08,
          );
          pipeline.outputNode = vec4(combinedRgb.add(bloomNode.rgb).mul(vig), 1.0);
        } else {
          pipeline.outputNode = vec4(combinedRgb.mul(vig), 1.0);
        }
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
