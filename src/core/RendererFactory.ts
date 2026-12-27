import * as THREE from 'three/webgpu';
import { isCompactViewport, isTouchDevice } from './isMobile.ts';

export interface RendererBundle {
  renderer: THREE.WebGPURenderer;
  backend: 'WebGPU' | 'WebGL 2';
  isMobile: boolean;
}

export function getTargetPixelRatio(mobile: boolean): number {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  if (mobile) {
    // Keep phones super smooth (60 FPS) by capping high-DPI scaling.
    return dpr >= 2.75 ? 1.25 : Math.min(dpr, 1.5);
  }
  return Math.min(dpr, 2);
}

export async function createRenderer(canvas: HTMLCanvasElement): Promise<RendererBundle> {
  const mobile = isTouchDevice() || isCompactViewport();

  const configure = (r: THREE.WebGPURenderer): void => {
    r.setPixelRatio(getTargetPixelRatio(mobile));
    r.setSize(window.innerWidth, window.innerHeight, false);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.08;
    // Skip dynamic shadow map pass on mobile for steady 60 FPS; keep full PBR + sunset reflections.
    r.shadowMap.enabled = !mobile;
    if (!mobile) {
      r.shadowMap.type = THREE.PCFSoftShadowMap;
    }
  };

  let renderer: THREE.WebGPURenderer;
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

  const backendObj = renderer.backend as { isWebGPUBackend?: boolean } | undefined;
  const backend: 'WebGPU' | 'WebGL 2' = backendObj?.isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
  return { renderer, backend, isMobile: mobile };
}
