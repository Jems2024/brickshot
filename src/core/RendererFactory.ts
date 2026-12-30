import * as THREE from 'three/webgpu';
import { isCompactViewport, isTouchDevice } from './isMobile.ts';
import type { GraphicsQuality, RendererPreference } from './Types.ts';
import { getLogicalViewportSize } from './ViewportOrientation.ts';

export interface RendererBundle {
  renderer: THREE.WebGPURenderer;
  backend: 'WebGPU' | 'WebGL 2';
  isMobile: boolean;
}

export function getTargetPixelRatio(mobile: boolean, quality?: GraphicsQuality): number {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  if (mobile) {
    if (quality === 'high') return Math.min(dpr, 1.25);
    if (quality === 'ultra') return Math.min(dpr, 1.5);
    return Math.min(dpr, 1.0);
  }
  if (quality === 'low') {
    return Math.min(dpr, 1.0);
  }
  if (quality === 'high') {
    return Math.min(dpr, 1.25);
  }
  return Math.min(dpr, 1.5);
}

export function resolveDefaultQuality(
  mobile: boolean,
  backend: 'WebGPU' | 'WebGL 2',
): GraphicsQuality {
  if (mobile) return 'low';
  return backend === 'WebGPU' ? 'ultra' : 'high';
}

export async function createRenderer(
  canvas: HTMLCanvasElement,
  preferredRenderer?: RendererPreference,
): Promise<RendererBundle> {
  const mobile = isTouchDevice() || isCompactViewport();

  const configure = (r: THREE.WebGPURenderer): void => {
    const vp = getLogicalViewportSize();
    r.setPixelRatio(getTargetPixelRatio(mobile));
    r.setSize(vp.width, vp.height, false);
    r.toneMapping = THREE.AgXToneMapping;
    r.toneMappingExposure = 1.02;
    // Clear alpha 0 so the dedicated viewmodel PassNode composites cleanly over the world pass.
    r.setClearColor(0x000000, 0);
    r.shadowMap.enabled = !mobile;
    if (!mobile) {
      r.shadowMap.type = THREE.PCFShadowMap;
    }
  };

  let renderer: THREE.WebGPURenderer;
  if (preferredRenderer === 'webgl2') {
    renderer = new THREE.WebGPURenderer({
      canvas,
      antialias: !mobile,
      forceWebGL: true,
      powerPreference: 'high-performance',
    });
    configure(renderer);
    await renderer.init();
  } else {
    try {
      renderer = new THREE.WebGPURenderer({
        canvas,
        antialias: !mobile,
        powerPreference: 'high-performance',
      });
      configure(renderer);
      await renderer.init();
    } catch {
      renderer = new THREE.WebGPURenderer({
        canvas,
        antialias: !mobile,
        forceWebGL: true,
        powerPreference: 'high-performance',
      });
      configure(renderer);
      await renderer.init();
    }
  }

  const backendObj = renderer.backend as { isWebGPUBackend?: boolean } | undefined;
  const backend: 'WebGPU' | 'WebGL 2' = backendObj?.isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
  return { renderer, backend, isMobile: mobile };
}
