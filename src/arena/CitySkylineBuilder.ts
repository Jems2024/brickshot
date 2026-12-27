import * as THREE from 'three/webgpu';
import {
  abs,
  float,
  mix,
  normalWorld,
  positionWorld,
  smoothstep,
  step,
  texture,
  vec2,
  vec3,
} from 'three/tsl';
import type { BuildingStyle, SkyscraperSpec } from './ArenaBlueprint.ts';

interface BoxTransform {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

interface FacadeTextureSet {
  colorTex: THREE.CanvasTexture;
  roughTex: THREE.CanvasTexture;
  emissiveTex: THREE.CanvasTexture;
}

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Generates realistic multi-tier architectural skyscrapers with world-space
 * zero-stretch PBR facade shaders (glass curtain-walls, limestone, anodized steel,
 * and terracotta brick) plus rooftop penthouses, parapets, HVAC units, spires,
 * and pulsing red aviation obstruction beacons.
 */
export class CitySkylineBuilder {
  private ownedResources: { dispose: () => void }[] = [];
  private beaconMat: THREE.MeshPhysicalNodeMaterial | null = null;
  private dummy = new THREE.Object3D();

  build(skyscrapers: SkyscraperSpec[], parent: THREE.Group): void {
    this.dispose();
    if (skyscrapers.length === 0) return;

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const spireGeom = new THREE.CylinderGeometry(0.04, 0.22, 1, 8);
    const beaconGeom = new THREE.SphereGeometry(0.2, 8, 6);
    this.ownedResources.push(unitBox, spireGeom, beaconGeom);

    const styleBuckets: Record<BuildingStyle, BoxTransform[]> = {
      glass: [],
      limestone: [],
      steel: [],
      brick: [],
      silhouette: [],
    };
    const roofDetails: BoxTransform[] = [];
    const spires: { x: number; y: number; z: number; h: number }[] = [];
    const beacons: { x: number; y: number; z: number }[] = [];

    for (let i = 0; i < skyscrapers.length; i++) {
      const s = skyscrapers[i];
      const bucket = styleBuckets[s.style];
      const dist = Math.hypot(s.x, s.z);

      // Grounded podium base on inner/mid-ring buildings.
      if (s.hasPodium) {
        const podH = Math.min(10, s.h * 0.24);
        bucket.push({
          x: s.x,
          y: podH * 0.5 - 0.2,
          z: s.z,
          w: s.w * 1.14,
          h: podH,
          d: s.d * 1.14,
        });
      }

      // Main shaft + optional stepped upper setback tier.
      const shaftH = s.hasSetback ? s.h * 0.76 : s.h;
      bucket.push({
        x: s.x,
        y: shaftH * 0.5 - 0.2,
        z: s.z,
        w: s.w,
        h: shaftH,
        d: s.d,
      });

      const topW = s.hasSetback ? s.w * 0.72 : s.w;
      const topD = s.hasSetback ? s.d * 0.72 : s.d;
      const topY = s.h - 0.2;

      if (s.hasSetback) {
        const setbackBase = s.h * 0.75 - 0.2;
        const setbackH = s.h * 0.25;
        bucket.push({
          x: s.x,
          y: setbackBase + setbackH * 0.5,
          z: s.z,
          w: topW,
          h: setbackH,
          d: topD,
        });
      }

      // Rooftop parapet rim ledges (skipped on distant Layer 3 silhouettes to stay lean).
      if (s.layer !== 3) {
        const pH = 0.72;
        const pT = 0.36;
        roofDetails.push(
          { x: s.x, y: topY + pH * 0.5, z: s.z + (topD - pT) * 0.5, w: topW + 0.16, h: pH, d: pT },
          { x: s.x, y: topY + pH * 0.5, z: s.z - (topD - pT) * 0.5, w: topW + 0.16, h: pH, d: pT },
          { x: s.x + (topW - pT) * 0.5, y: topY + pH * 0.5, z: s.z, w: pT, h: pH, d: topD + 0.16 },
          { x: s.x - (topW - pT) * 0.5, y: topY + pH * 0.5, z: s.z, w: pT, h: pH, d: topD + 0.16 },
        );
      }

      // Rooftop mechanical elevator penthouse.
      const phW = Math.max(2.2, topW * 0.42);
      const phD = Math.max(2.2, topD * 0.42);
      const phH = s.hasSetback ? 3.2 : 2.6;
      roofDetails.push({
        x: s.x + (hash2(i, 1.3) - 0.5) * topW * 0.16,
        y: topY + phH * 0.5,
        z: s.z + (hash2(i, 2.7) - 0.5) * topD * 0.16,
        w: phW,
        h: phH,
        d: phD,
      });

      // Rooftop HVAC chiller units strictly on Layer 1 buildings.
      if (dist < 62 && s.layer !== 3) {
        const unitCount = hash2(i, 4.1) > 0.45 ? 2 : 1;
        for (let u = 0; u < unitCount; u++) {
          roofDetails.push({
            x: s.x + (u === 0 ? -1 : 1) * topW * 0.27,
            y: topY + 0.65,
            z: s.z + (u === 0 ? 1 : -1) * topD * 0.24,
            w: 1.45,
            h: 1.15,
            d: 1.1,
          });
        }
      }

      // Communication spire & pulsing aviation beacon on landmark skyscrapers.
      if (s.hasSpire) {
        const spireH = 6.5 + hash2(i, 8.2) * 7.5;
        const spireBaseY = topY + phH;
        spires.push({ x: s.x, y: spireBaseY + spireH * 0.5, z: s.z, h: spireH });
        beacons.push({ x: s.x, y: spireBaseY + spireH, z: s.z });
      }
    }

    // Build 1 instanced mesh per architectural facade style (including Layer 3 silhouettes).
    const styles: BuildingStyle[] = ['glass', 'limestone', 'steel', 'brick', 'silhouette'];
    for (const style of styles) {
      const list = styleBuckets[style];
      if (list.length === 0) continue;
      const mat = this.createStyleMaterial(style);
      this.ownedResources.push(mat);

      const inst = new THREE.InstancedMesh(unitBox, mat, list.length);
      inst.castShadow = false;
      inst.receiveShadow = true;
      for (let idx = 0; idx < list.length; idx++) {
        const b = list[idx];
        this.dummy.position.set(b.x, b.y, b.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(b.w, b.h, b.d);
        this.dummy.updateMatrix();
        inst.setMatrixAt(idx, this.dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      parent.add(inst);
    }

    // Shared matte dark architectural concrete for parapets, penthouses, and HVAC units.
    if (roofDetails.length > 0) {
      const roofMat = new THREE.MeshStandardMaterial({
        color: 0x3a3d45,
        roughness: 0.88,
        metalness: 0.12,
        fog: true,
      });
      this.ownedResources.push(roofMat);
      const roofInst = new THREE.InstancedMesh(unitBox, roofMat, roofDetails.length);
      roofInst.castShadow = false;
      roofInst.receiveShadow = true;
      for (let idx = 0; idx < roofDetails.length; idx++) {
        const r = roofDetails[idx];
        this.dummy.position.set(r.x, r.y, r.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(r.w, r.h, r.d);
        this.dummy.updateMatrix();
        roofInst.setMatrixAt(idx, this.dummy.matrix);
      }
      roofInst.instanceMatrix.needsUpdate = true;
      parent.add(roofInst);
    }

    // Brushed steel rooftop communication masts / spires.
    if (spires.length > 0) {
      const spireMat = new THREE.MeshStandardMaterial({
        color: 0x68707d,
        metalness: 0.65,
        roughness: 0.38,
        fog: true,
      });
      this.ownedResources.push(spireMat);
      const spireInst = new THREE.InstancedMesh(spireGeom, spireMat, spires.length);
      spireInst.castShadow = false;
      spireInst.receiveShadow = false;
      for (let idx = 0; idx < spires.length; idx++) {
        const sp = spires[idx];
        this.dummy.position.set(sp.x, sp.y, sp.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(1, sp.h, 1);
        this.dummy.updateMatrix();
        spireInst.setMatrixAt(idx, this.dummy.matrix);
      }
      spireInst.instanceMatrix.needsUpdate = true;
      parent.add(spireInst);
    }

    // Red aviation warning beacons perched atop spires.
    if (beacons.length > 0) {
      const beaconMat = new THREE.MeshPhysicalNodeMaterial({
        color: 0xc24838,
        emissive: 0xc24838,
        emissiveIntensity: 1.85,
        roughness: 0.3,
        metalness: 0.05,
        fog: true,
      });
      this.beaconMat = beaconMat;
      this.ownedResources.push(beaconMat);
      const beaconInst = new THREE.InstancedMesh(beaconGeom, beaconMat, beacons.length);
      beaconInst.castShadow = false;
      beaconInst.receiveShadow = false;
      for (let idx = 0; idx < beacons.length; idx++) {
        const bc = beacons[idx];
        this.dummy.position.set(bc.x, bc.y, bc.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        beaconInst.setMatrixAt(idx, this.dummy.matrix);
      }
      beaconInst.instanceMatrix.needsUpdate = true;
      parent.add(beaconInst);
    }
  }

  update(time: number): void {
    if (this.beaconMat) {
      this.beaconMat.emissiveIntensity = 1.85 + Math.sin(time * 2.6) * 0.45;
    }
  }

  dispose(): void {
    for (const r of this.ownedResources) r.dispose();
    this.ownedResources.length = 0;
    this.beaconMat = null;
  }

  private createStyleMaterial(style: BuildingStyle): THREE.MeshPhysicalNodeMaterial {
    const config: Record<
      BuildingStyle,
      { fallbackHex: number; fallbackRough: number; glassMetal: number; envInt: number; emissiveScale: number }
    > = {
      glass: { fallbackHex: 0x3b4f68, fallbackRough: 0.16, glassMetal: 0.72, envInt: 1.35, emissiveScale: 0.54 },
      limestone: { fallbackHex: 0x9c8c79, fallbackRough: 0.78, glassMetal: 0.35, envInt: 0.85, emissiveScale: 0.58 },
      steel: { fallbackHex: 0x2c323b, fallbackRough: 0.34, glassMetal: 0.65, envInt: 1.3, emissiveScale: 0.5 },
      brick: { fallbackHex: 0x7d4c3b, fallbackRough: 0.86, glassMetal: 0.25, envInt: 0.82, emissiveScale: 0.62 },
      silhouette: { fallbackHex: 0x3e4552, fallbackRough: 0.78, glassMetal: 0.22, envInt: 0.7, emissiveScale: 0.34 },
    };
    const cfg = config[style];

    const texSet = typeof document !== 'undefined' ? this.createFacadeTextures(style) : null;
    if (!texSet) {
      return new THREE.MeshPhysicalNodeMaterial({
        color: cfg.fallbackHex,
        roughness: cfg.fallbackRough,
        metalness: style === 'glass' || style === 'steel' ? 0.55 : 0.08,
        envMapIntensity: cfg.envInt,
        fog: true,
      });
    }

    // World-space planar UVs: zero stretching regardless of tower/podium/setback size.
    const useZ = step(float(0.5), abs(normalWorld.x));
    const worldU = mix(positionWorld.x, positionWorld.z, useZ).div(float(16.0));
    const worldV = positionWorld.y.div(float(48.0));
    const facadeUv = vec2(worldU, worldV);
    const isRoof = smoothstep(float(0.45), float(0.65), normalWorld.y);

    const colorSample = texture(texSet.colorTex, facadeUv).rgb;
    const roughSample = texture(texSet.roughTex, facadeUv).r;
    const emissiveSample = texture(texSet.emissiveTex, facadeUv).rgb;

    // Subtle street-level canyon ambient occlusion; Layer 3 blends warm sunlit upper rim.
    const heightAo = mix(float(0.64), float(1.0), smoothstep(float(0.0), float(16.0), positionWorld.y));
    const roofColor = vec3(0.085, 0.08, 0.086);
    const silTint = mix(
      vec3(0.95, 0.96, 1.0),
      vec3(1.16, 1.02, 0.86),
      smoothstep(float(32.0), float(130.0), positionWorld.y),
    );

    const mat = new THREE.MeshPhysicalNodeMaterial({
      envMapIntensity: cfg.envInt,
      fog: true,
    });
    const baseCol = style === 'silhouette' ? colorSample.mul(heightAo).mul(silTint) : colorSample.mul(heightAo);
    mat.colorNode = mix(baseCol, roofColor, isRoof);
    mat.roughnessNode = mix(roughSample, float(0.90), isRoof);
    mat.metalnessNode = mix(
      mix(float(cfg.glassMetal), float(0.06), roughSample),
      float(0.04),
      isRoof,
    );
    mat.emissiveNode = mix(emissiveSample.mul(float(cfg.emissiveScale)), vec3(0.0, 0.0, 0.0), isRoof);
    return mat;
  }

  private createFacadeTextures(style: BuildingStyle): FacadeTextureSet | null {
    const w = 512;
    const h = 1024;
    const cCanvas = document.createElement('canvas');
    const rCanvas = document.createElement('canvas');
    const eCanvas = document.createElement('canvas');
    cCanvas.width = rCanvas.width = eCanvas.width = w;
    cCanvas.height = rCanvas.height = eCanvas.height = h;

    const cctx = cCanvas.getContext('2d');
    const rctx = rCanvas.getContext('2d');
    const ectx = eCanvas.getContext('2d');
    if (!cctx || !rctx || !ectx) return null;

    const bays = 8;
    const floors = 16;
    const bayW = w / bays;
    const floorH = h / floors;
    const seedOffset =
      style === 'glass'
        ? 11
        : style === 'limestone'
          ? 37
          : style === 'steel'
            ? 63
            : style === 'brick'
              ? 91
              : 127;

    // Default unlit emissive.
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, w, h);

    if (style === 'glass') {
      // Modern blue-silver curtain-wall skyscraper: reflective glass + aluminum mullions.
      cctx.fillStyle = '#33404f';
      cctx.fillRect(0, 0, w, h);
      rctx.fillStyle = '#9e9e9e'; // ~0.62 roughness on mullions/spandrels.
      rctx.fillRect(0, 0, w, h);

      for (let f = 0; f < floors; f++) {
        const fy = f * floorH;
        for (let b = 0; b < bays; b++) {
          const bx = b * bayW;
          const rnd = hash2(b + seedOffset, f + seedOffset);
          const padX = 5;
          const padTop = 10;
          const padBot = 5;
          const pw = bayW - padX * 2;
          const ph = floorH - padTop - padBot;

          // Subtle blue-slate glazing tint variation per pane.
          const tintR = 46 + Math.round(rnd * 24);
          const tintG = 66 + Math.round(rnd * 26);
          const tintB = 90 + Math.round(rnd * 30);
          cctx.fillStyle = `rgb(${tintR},${tintG},${tintB})`;
          cctx.fillRect(bx + padX, fy + padTop, pw, ph);

          // Mirror-smooth architectural glazing.
          rctx.fillStyle = '#121212'; // ~0.07 roughness.
          rctx.fillRect(bx + padX, fy + padTop, pw, ph);

          // Inner vertical mullion bar.
          cctx.fillStyle = '#475569';
          cctx.fillRect(bx + bayW * 0.5 - 1.5, fy + padTop, 3, ph);
          rctx.fillStyle = '#8f8f8f';
          rctx.fillRect(bx + bayW * 0.5 - 1.5, fy + padTop, 3, ph);

          // Subtle interior roller blind lowered randomly.
          if (rnd > 0.62) {
            const blindH = ph * (0.25 + (rnd - 0.62) * 0.9);
            cctx.fillStyle = 'rgba(205, 198, 185, 0.28)';
            cctx.fillRect(bx + padX, fy + padTop, pw, blindH);
          }

          // Sparse small warm-white/tungsten lit office windows (~18%, rare muted cyan ~2%).
          const litRoll = hash2(b * 3.1 + seedOffset, f * 2.3 + 5);
          if (litRoll > 0.82) {
            ectx.fillStyle =
              litRoll > 0.97
                ? 'rgb(112, 168, 184)'
                : litRoll > 0.9
                  ? 'rgb(232, 188, 124)'
                  : 'rgb(212, 206, 192)';
            ectx.fillRect(bx + padX + 8, fy + padTop + 10, pw - 16, ph - 20);
            ectx.fillStyle = 'rgba(30, 26, 22, 0.55)';
            ectx.fillRect(bx + bayW * 0.5 - 2, fy + padTop + 8, 4, ph - 16);
          }
        }
        // Horizontal spandrel floor slab cap.
        cctx.fillStyle = '#29323d';
        cctx.fillRect(0, fy, w, 9);
        rctx.fillStyle = '#a8a8a8';
        rctx.fillRect(0, fy, w, 9);
      }
    } else if (style === 'limestone') {
      // Warm precast concrete / limestone urban high-rise.
      cctx.fillStyle = '#a89782';
      cctx.fillRect(0, 0, w, h);
      rctx.fillStyle = '#dbdbdb'; // ~0.86 roughness on limestone masonry.
      rctx.fillRect(0, 0, w, h);

      // Subtle architectural precast panel variation.
      for (let f = 0; f < floors; f++) {
        const fy = f * floorH;
        for (let b = 0; b < bays; b++) {
          const bx = b * bayW;
          const rnd = hash2(b + seedOffset, f + 3);
          const shade = 152 + Math.round((rnd - 0.5) * 22);
          cctx.fillStyle = `rgb(${shade + 12},${shade - 3},${shade - 22})`;
          cctx.fillRect(bx + 1, fy + 1, bayW - 2, floorH - 2);

          // Recessed window aperture.
          const padX = 11;
          const padTop = 14;
          const pw = bayW - padX * 2;
          const ph = floorH - 26;

          // Deep shadow lintel & stone sill.
          cctx.fillStyle = '#4f463d';
          cctx.fillRect(bx + padX - 2, fy + padTop - 3, pw + 4, 4);
          cctx.fillStyle = '#c4b59f';
          cctx.fillRect(bx + padX - 2, fy + padTop + ph, pw + 4, 4);

          // Glass pane.
          cctx.fillStyle = '#364454';
          cctx.fillRect(bx + padX, fy + padTop, pw, ph);
          rctx.fillStyle = '#1c1c1c'; // ~0.11 roughness.
          rctx.fillRect(bx + padX, fy + padTop, pw, ph);

          // Warm tungsten apartment interior (~34% lit).
          const litRoll = hash2(b * 2.7 + seedOffset, f * 1.9 + 9);
          if (litRoll > 0.66) {
            ectx.fillStyle = litRoll > 0.84 ? 'rgb(252, 196, 112)' : 'rgb(232, 174, 102)';
            ectx.fillRect(bx + padX + 2, fy + padTop + 2, pw - 4, ph - 4);
            if (rnd > 0.48) {
              ectx.fillStyle = 'rgba(70, 48, 30, 0.55)';
              ectx.fillRect(bx + padX + 2, fy + padTop + 2, pw - 4, ph * 0.35);
            }
          }
        }
        // Horizontal limestone cornice ledge every 4 floors.
        if (f % 4 === 0) {
          cctx.fillStyle = '#8b7b69';
          cctx.fillRect(0, fy, w, 6);
          cctx.fillStyle = '#c9baa5';
          cctx.fillRect(0, fy + 6, w, 2);
        }
      }
    } else if (style === 'steel') {
      // Anodized dark charcoal steel & bronze-glass tower with mechanical louver floors.
      cctx.fillStyle = '#252a32';
      cctx.fillRect(0, 0, w, h);
      rctx.fillStyle = '#858585'; // ~0.52 roughness on steel fins.
      rctx.fillRect(0, 0, w, h);

      for (let f = 0; f < floors; f++) {
        const fy = f * floorH;
        const isMechFloor = f === 5 || f === 13;

        if (isMechFloor) {
          // Dark louvered mechanical equipment floor (unlit).
          cctx.fillStyle = '#1b1f26';
          cctx.fillRect(0, fy, w, floorH);
          for (let ly = 4; ly < floorH; ly += 6) {
            cctx.fillStyle = '#2d333e';
            cctx.fillRect(0, fy + ly, w, 2);
            cctx.fillStyle = '#12151a';
            cctx.fillRect(0, fy + ly + 2, w, 2);
          }
          rctx.fillStyle = '#adadad';
          rctx.fillRect(0, fy, w, floorH);
          continue;
        }

        for (let b = 0; b < bays; b++) {
          const bx = b * bayW;
          const rnd = hash2(b + seedOffset, f + 17);
          const padX = 8;
          const padTop = 9;
          const pw = bayW - padX * 2;
          const ph = floorH - 16;

          // Bronze-tinted architectural curtain-wall glass.
          const br = 54 + Math.round(rnd * 18);
          const bg = 58 + Math.round(rnd * 16);
          const bb = 66 + Math.round(rnd * 20);
          cctx.fillStyle = `rgb(${br},${bg},${bb})`;
          cctx.fillRect(bx + padX, fy + padTop, pw, ph);
          rctx.fillStyle = '#141414'; // ~0.08 roughness.
          rctx.fillRect(bx + padX, fy + padTop, pw, ph);

          // Highlight vertical steel pilaster edge.
          cctx.fillStyle = '#3b424d';
          cctx.fillRect(bx + 1, fy, 3, floorH);

          // Subtle corporate floor illumination (~16%).
          const litRoll = hash2(b * 3.7 + seedOffset, f * 2.9 + 1);
          if (litRoll > 0.84) {
            ectx.fillStyle = litRoll > 0.96 ? 'rgb(112, 168, 184)' : 'rgb(226, 186, 126)';
            ectx.fillRect(bx + padX + 7, fy + padTop + 9, pw - 14, ph - 18);
          }
        }
        cctx.fillStyle = '#1e232a';
        cctx.fillRect(0, fy, w, 7);
      }
    } else if (style === 'brick') {
      // Classic urban terracotta brick mid-rise with stone belt courses & cozy warm windows.
      cctx.fillStyle = '#7b4837';
      cctx.fillRect(0, 0, w, h);
      rctx.fillStyle = '#e5e5e5'; // ~0.90 roughness on masonry.
      rctx.fillRect(0, 0, w, h);

      // Subtle brick courses across facade.
      for (let by = 0; by < h; by += 8) {
        const row = Math.floor(by / 8);
        cctx.fillStyle = 'rgba(52, 30, 24, 0.25)';
        cctx.fillRect(0, by, w, 1);
        const offset = (row % 2) * 16;
        for (let bx = -16 + offset; bx < w; bx += 32) {
          const rnd = hash2(bx * 0.1 + seedOffset, row * 0.3);
          cctx.fillStyle = rnd > 0.5 ? 'rgba(155, 86, 62, 0.22)' : 'rgba(84, 42, 30, 0.22)';
          cctx.fillRect(bx + 1, by + 1, 30, 6);
        }
      }

      for (let f = 0; f < floors; f++) {
        const fy = f * floorH;
        // Stone belt course every 5 floors.
        if (f % 5 === 0) {
          cctx.fillStyle = '#c4b8a6';
          cctx.fillRect(0, fy, w, 6);
          rctx.fillStyle = '#d4d4d4';
          rctx.fillRect(0, fy, w, 6);
        }
        for (let b = 0; b < bays; b++) {
          const bx = b * bayW;
          const padX = 14;
          const padTop = 15;
          const pw = bayW - padX * 2;
          const ph = floorH - 27;

          // Stone sill & dark lintel.
          cctx.fillStyle = '#bfb19d';
          cctx.fillRect(bx + padX - 2, fy + padTop + ph, pw + 4, 4);
          cctx.fillStyle = '#382b27';
          cctx.fillRect(bx + padX - 2, fy + padTop - 4, pw + 4, 4);

          // Recessed window glass.
          cctx.fillStyle = '#2d3744';
          cctx.fillRect(bx + padX, fy + padTop, pw, ph);
          rctx.fillStyle = '#1f1f1f'; // ~0.12 roughness.
          rctx.fillRect(bx + padX, fy + padTop, pw, ph);

          // Double-hung window divider bar.
          cctx.fillStyle = '#1b2026';
          cctx.fillRect(bx + padX, fy + padTop + ph * 0.48, pw, 3);

          // Warm amber residential apartment lighting (~30% lit, compact pane).
          const litRoll = hash2(b * 2.3 + seedOffset, f * 3.1 + 7);
          if (litRoll > 0.70) {
            ectx.fillStyle = litRoll > 0.86 ? 'rgb(238, 180, 102)' : 'rgb(218, 154, 86)';
            ectx.fillRect(bx + padX + 5, fy + padTop + 6, pw - 10, ph - 12);
            ectx.fillStyle = 'rgba(28, 20, 14, 0.78)';
            ectx.fillRect(bx + padX + 4, fy + padTop + ph * 0.48, pw - 8, 3);
          }
        }
      }
    } else {
      // Layer 3 distant horizon megatower silhouette with tiny sparse warm micro-window specks.
      cctx.fillStyle = '#3b4350';
      cctx.fillRect(0, 0, w, h);
      rctx.fillStyle = '#c8c8c8'; // ~0.78 matte architectural silhouette.
      rctx.fillRect(0, 0, w, h);

      for (let f = 0; f < floors; f++) {
        const fy = f * floorH;
        cctx.fillStyle = 'rgba(36, 42, 52, 0.55)';
        cctx.fillRect(0, fy, w, 4);
        for (let b = 0; b < bays; b++) {
          const bx = b * bayW;
          const litRoll = hash2(b * 4.3 + seedOffset, f * 3.7 + 13);
          if (litRoll > 0.88) {
            ectx.fillStyle = litRoll > 0.96 ? 'rgb(122, 168, 180)' : 'rgb(228, 178, 112)';
            ectx.fillRect(bx + bayW * 0.34, fy + floorH * 0.38, 12, 8);
          }
        }
      }
    }

    const colorTex = new THREE.CanvasTexture(cCanvas);
    colorTex.colorSpace = THREE.SRGBColorSpace;
    const roughTex = new THREE.CanvasTexture(rCanvas);
    const emissiveTex = new THREE.CanvasTexture(eCanvas);
    emissiveTex.colorSpace = THREE.SRGBColorSpace;

    for (const t of [colorTex, roughTex, emissiveTex]) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 4;
      this.ownedResources.push(t);
    }

    return { colorTex, roughTex, emissiveTex };
  }
}
