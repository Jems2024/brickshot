import * as THREE from 'three/webgpu';

export interface RendererBundle {
  renderer: THREE.WebGPURenderer;
  backend: 'WebGPU' | 'WebGL 2';
}

export async function createRenderer(canvas: HTMLCanvasElement): Promise<RendererBundle> {
  const configure = (r: THREE.WebGPURenderer): void => {
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.setSize(window.innerWidth, window.innerHeight, false);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.06;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
  };

  let renderer: THREE.WebGPURenderer;
  try {
    renderer = new THREE.WebGPURenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    configure(renderer);
    await renderer.init();
  } catch {
    renderer = new THREE.WebGPURenderer({
      canvas,
      antialias: true,
      forceWebGL: true,
      powerPreference: 'high-performance',
    });
    configure(renderer);
    await renderer.init();
  }

  const backendObj = renderer.backend as { isWebGPUBackend?: boolean } | undefined;
  const backend: 'WebGPU' | 'WebGL 2' = backendObj?.isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
  return { renderer, backend };
}
