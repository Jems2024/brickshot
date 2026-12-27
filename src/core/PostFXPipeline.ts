import * as THREE from 'three/webgpu';
import {
  clamp,
  emissive,
  float,
  length,
  luminance,
  mix,
  mrt,
  normalView,
  output,
  pass,
  screenUV,
  smoothstep,
  vec2,
  vec4,
} from 'three/tsl';
import { bilateralBlur } from 'three/addons/tsl/display/BilateralBlurNode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import type { GraphicsQuality } from './Types.ts';

/**
 * Native Three.js r188 WebGPU TSL RenderPipeline managing 3 quality tiers:
 * - 'low'   : direct render (mobile 60 FPS; still benefits from TSL brick cavity shader + HDRI)
 * - 'high'  : MRT selective emissive bloom + vignette
 * - 'ultra' : MRT + dual-pass GTAO (world + viewmodel) with bilateral blur + selective bloom + vignette
 */
export class PostFXPipeline {
  private renderer: THREE.WebGPURenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private vmScene: THREE.Scene;
  private vmCamera: THREE.PerspectiveCamera;
  private quality: GraphicsQuality = 'low';
  private bloomEnabled = true;
  private pipeline: THREE.RenderPipeline | null = null;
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
      this.setQuality(this.quality);
    }
  }

  setQuality(quality: GraphicsQuality): void {
    if (this.pipeline) {
      this.pipeline.dispose();
      this.pipeline = null;
    }
    this.quality = quality;
    this.failed = false;

    if (quality === 'low') {
      return;
    }

    try {
      const pipeline = new THREE.RenderPipeline(this.renderer);
      const worldPass = pass(this.scene, this.camera);
      const vmPass = pass(this.vmScene, this.vmCamera);

      if (quality === 'high') {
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
        // Ultra: dual-pass GTAO with bilateral edge-preserving blur + selective emissive bloom.
        worldPass.setMRT(mrt({ output, normal: normalView, emissive }));
        vmPass.setMRT(mrt({ output, normal: normalView, emissive }));

        const wc = worldPass.getTextureNode('output');
        const we = worldPass.getTextureNode('emissive');
        const vc = vmPass.getTextureNode('output');
        const ve = vmPass.getTextureNode('emissive');

        const worldAo = ao(
          worldPass.getTextureNode('depth'),
          worldPass.getTextureNode('normal'),
          this.camera,
        );
        worldAo.resolutionScale = 0.65;
        worldAo.radius.value = 0.45;
        worldAo.thickness.value = 0.85;
        worldAo.scale.value = 1.25;
        worldAo.samples.value = 16;
        const worldAoBlur = bilateralBlur(worldAo.getTextureNode(), undefined, 3, 0.12);
        const worldAoFac = clamp(worldAoBlur.r, 0.26, 1.0);

        const vmAo = ao(
          vmPass.getTextureNode('depth'),
          vmPass.getTextureNode('normal'),
          this.vmCamera,
        );
        vmAo.resolutionScale = 0.65;
        vmAo.radius.value = 0.048;
        vmAo.thickness.value = 0.08;
        vmAo.scale.value = 1.38;
        vmAo.samples.value = 16;
        const vmAoBlur = bilateralBlur(vmAo.getTextureNode(), undefined, 3, 0.12);
        const vmAoFac = clamp(vmAoBlur.r, 0.3, 1.0);

        // Preserve self-illuminated emissive regions from AO darkening.
        const worldShaded = wc.rgb.sub(we.rgb).mul(worldAoFac).add(we.rgb);
        const vmShaded = vc.rgb.sub(ve.rgb).mul(vmAoFac).add(ve.rgb);

        const invA = float(1.0).sub(clamp(vc.a, 0.0, 1.0));
        const combinedRgb = worldShaded.mul(invA).add(vmShaded);
        const combinedEmissive = we.rgb.mul(invA).add(ve.rgb);
        const vig = mix(
          float(0.89),
          float(1.0),
          smoothstep(0.9, 0.24, length(screenUV.sub(vec2(0.5, 0.5)))),
        );

        if (this.bloomEnabled) {
          const hdrHighlights = combinedRgb.mul(smoothstep(1.25, 2.15, luminance(combinedRgb)));
          const bloomNode = bloom(vec4(combinedEmissive.add(hdrHighlights), 1.0), 0.24, 0.38, 0.08);
          pipeline.outputNode = vec4(combinedRgb.add(bloomNode.rgb).mul(vig), 1.0);
        } else {
          pipeline.outputNode = vec4(combinedRgb.mul(vig), 1.0);
        }
      }

      this.pipeline = pipeline;
    } catch (err) {
      console.warn('PostFX pipeline init failed, falling back to direct render:', err);
      this.pipeline = null;
      this.failed = true;
    }
  }

  render(showViewmodel: boolean): void {
    if (this.pipeline && !this.failed) {
      this.vmScene.visible = showViewmodel;
      try {
        this.pipeline.render();
        return;
      } catch (err) {
        console.warn('PostFX fallback to direct render:', err);
        this.failed = true;
      }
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
    if (this.pipeline) {
      this.pipeline.dispose();
      this.pipeline = null;
    }
  }
}
