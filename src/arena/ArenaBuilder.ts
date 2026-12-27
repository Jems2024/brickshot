import * as THREE from 'three/webgpu';
import {
  abs,
  clamp,
  dot,
  float,
  materialColor,
  materialRoughness,
  normalView,
  positionViewDirection,
  pow,
  reflector,
  smoothstep,
} from 'three/tsl';
import type { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import { PLASTIC_HEX, type PlasticPalette } from '../bricks/PlasticPalette.ts';
import type { GraphicsQuality, PlasticColorName } from '../core/Types.ts';
import type { WorldCollider } from '../physics/WorldCollider.ts';
import type {
  ArenaBlockSpec,
  ArenaBlueprint,
  NeonStripSpec,
  SkyscraperSpec,
} from './ArenaBlueprint.ts';

interface PatrolDrone {
  group: THREE.Group;
  rotors: THREE.Mesh[];
  radiusX: number;
  radiusZ: number;
  altitude: number;
  speed: number;
  phase: number;
  bobAmp: number;
}

const RAIN_COUNT = 220;

export class ArenaBuilder {
  readonly root = new THREE.Group();
  private destructibleMesh: THREE.InstancedMesh | null = null;
  private floorMesh: THREE.Mesh | null = null;
  private floorStandardMat: THREE.MeshPhysicalNodeMaterial | null = null;
  private floorUltraMat: THREE.MeshPhysicalNodeMaterial | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private rainMesh: THREE.InstancedMesh | null = null;
  private rainOffsets = new Float32Array(RAIN_COUNT * 3);
  private rainSpeeds = new Float32Array(RAIN_COUNT);
  private drones: PatrolDrone[] = [];
  private dummy = new THREE.Object3D();
  private geomFactory: BrickGeometryFactory;
  private palette: PlasticPalette;
  private built = false;
  private ownedResources: { dispose: () => void }[] = [];

  constructor(geomFactory: BrickGeometryFactory, palette: PlasticPalette) {
    this.geomFactory = geomFactory;
    this.palette = palette;
  }

  /** Builds the static arena once; subsequent calls just reset destructible bricks cleanly. */
  build(blueprint: ArenaBlueprint, world: WorldCollider): void {
    if (this.built) {
      this.resetDestructibles(blueprint, world);
      return;
    }
    this.built = true;
    this.root.clear();
    this.drones.length = 0;
    world.clear();

    this.addSkyAndLighting();
    this.addBaseplateFloor(blueprint.halfSize);

    // Group static blocks by color using smooth beveled unit geometry.
    const buckets = new Map<PlasticColorName, ArenaBlockSpec[]>();
    for (const block of blueprint.staticBlocks) {
      let arr = buckets.get(block.color);
      if (!arr) {
        arr = [];
        buckets.set(block.color, arr);
      }
      arr.push(block);

      if (!block.decorOnly) {
        world.addStaticBox({
          minX: block.x - block.w * 0.5,
          minY: block.y,
          minZ: block.z - block.d * 0.5,
          maxX: block.x + block.w * 0.5,
          maxY: block.y + block.h,
          maxZ: block.z + block.d * 0.5,
        });
      }
    }

    const beveledGeom = this.geomFactory.getBeveledArenaBoxGeometry();
    const flatBoxGeom = new THREE.BoxGeometry(1, 1, 1);
    const studGeom = this.geomFactory.getStudGeometry();

    for (const [colorName, blocks] of buckets.entries()) {
      const mat = this.palette.get(colorName);
      const isFlatFloor = blocks.every((b) => b.decorOnly && b.h <= 0.12);
      const mesh = new THREE.InstancedMesh(isFlatFloor ? flatBoxGeom : beveledGeom, mat, blocks.length);
      mesh.castShadow = !isFlatFloor;
      mesh.receiveShadow = true;

      let totalStuds = 0;
      const studPositions: { x: number; y: number; z: number }[] = [];

      blocks.forEach((b, idx) => {
        this.dummy.position.set(b.x, b.y + b.h * 0.5, b.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(b.w, b.h, b.d);
        this.dummy.updateMatrix();
        mesh.setMatrixAt(idx, this.dummy.matrix);

        if (b.studs && !b.decorOnly && b.h >= 0.45 && b.w <= 12 && b.d <= 12) {
          const nx = Math.max(1, Math.min(6, Math.floor(b.w / 1.45)));
          const nz = Math.max(1, Math.min(6, Math.floor(b.d / 1.45)));
          for (let ix = 0; ix < nx; ix++) {
            for (let iz = 0; iz < nz; iz++) {
              const sx = b.x + (ix - (nx - 1) * 0.5) * (b.w / nx);
              const sz = b.z + (iz - (nz - 1) * 0.5) * (b.d / nz);
              studPositions.push({ x: sx, y: b.y + b.h - 0.02, z: sz });
              totalStuds++;
            }
          }
        }
      });

      mesh.instanceMatrix.needsUpdate = true;
      this.root.add(mesh);

      if (totalStuds > 0) {
        const studMesh = new THREE.InstancedMesh(studGeom, mat, totalStuds);
        studMesh.castShadow = false;
        studMesh.receiveShadow = true;
        studPositions.forEach((p, idx) => {
          this.dummy.position.set(p.x, p.y, p.z);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.set(0.62, 0.46, 0.62);
          this.dummy.updateMatrix();
          studMesh.setMatrixAt(idx, this.dummy.matrix);
        });
        studMesh.instanceMatrix.needsUpdate = true;
        this.root.add(studMesh);
      }
    }

    // Gunmetal tactical louver/vent panels on cover blocks.
    if (blueprint.ventPanels.length > 0) {
      const ventMesh = new THREE.InstancedMesh(
        flatBoxGeom,
        this.palette.get('gunmetal'),
        blueprint.ventPanels.length,
      );
      ventMesh.castShadow = false;
      ventMesh.receiveShadow = true;
      blueprint.ventPanels.forEach((v, idx) => {
        this.dummy.position.set(v.x, v.y + v.h * 0.5, v.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(v.w, v.h, v.d);
        this.dummy.updateMatrix();
        ventMesh.setMatrixAt(idx, this.dummy.matrix);
      });
      ventMesh.instanceMatrix.needsUpdate = true;
      this.root.add(ventMesh);
    }

    // Emissive neon edge strips grouped by color.
    const neonBuckets = new Map<NeonStripSpec['color'], NeonStripSpec[]>();
    for (const s of blueprint.neonStrips) {
      let arr = neonBuckets.get(s.color);
      if (!arr) {
        arr = [];
        neonBuckets.set(s.color, arr);
      }
      arr.push(s);
    }
    for (const [colorName, strips] of neonBuckets.entries()) {
      const nMesh = new THREE.InstancedMesh(flatBoxGeom, this.palette.get(colorName), strips.length);
      nMesh.castShadow = false;
      nMesh.receiveShadow = false;
      strips.forEach((s, idx) => {
        this.dummy.position.set(s.x, s.y + s.h * 0.5, s.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(s.w, s.h, s.d);
        this.dummy.updateMatrix();
        nMesh.setMatrixAt(idx, this.dummy.matrix);
      });
      nMesh.instanceMatrix.needsUpdate = true;
      this.root.add(nMesh);
    }

    // Towering cyberpunk skyscrapers + emissive neon signs, billboards, AC units & cables.
    this.addSkyscrapers(blueprint.skyscrapers, flatBoxGeom);
    this.addUtilityCables(blueprint.halfSize);
    this.addDrones();
    this.addRain();

    // Destructible composite-brick cover barricades.
    const dBlocks = blueprint.destructibleBlocks;
    if (dBlocks.length > 0) {
      const unitGeom = this.geomFactory.getUnitBrickWithStudGeometry();
      const dMat = this.palette.createInstancedBase(0.28, 0.72);
      const dMesh = new THREE.InstancedMesh(unitGeom, dMat, dBlocks.length);
      dMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      dMesh.castShadow = true;
      dMesh.receiveShadow = true;
      const tmpColor = new THREE.Color();

      dBlocks.forEach((b, idx) => {
        const half = b.size * 0.5;
        this.dummy.position.set(b.x, b.y + half, b.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(b.size);
        this.dummy.updateMatrix();
        dMesh.setMatrixAt(idx, this.dummy.matrix);
        dMesh.setColorAt(idx, tmpColor.setHex(PLASTIC_HEX[b.color]));

        world.addDestructibleBrick(
          idx,
          {
            minX: b.x - half,
            minY: b.y,
            minZ: b.z - half,
            maxX: b.x + half,
            maxY: b.y + b.size,
            maxZ: b.z + half,
          },
          b.hp,
          b.color,
        );
      });

      dMesh.instanceMatrix.needsUpdate = true;
      if (dMesh.instanceColor) dMesh.instanceColor.needsUpdate = true;
      this.destructibleMesh = dMesh;
      this.root.add(dMesh);
    }
  }

  /** Dynamically switches floor planar reflections, rain visibility, and shadow quality. */
  setQuality(quality: GraphicsQuality): void {
    if (this.floorMesh) {
      if (quality === 'ultra' && this.floorUltraMat) {
        this.floorMesh.material = this.floorUltraMat;
      } else if (this.floorStandardMat) {
        this.floorMesh.material = this.floorStandardMat;
      }
    }
    if (this.rainMesh) {
      this.rainMesh.visible = quality !== 'low';
    }
    if (this.sunLight) {
      const cast = quality !== 'low';
      this.sunLight.castShadow = cast;
      if (cast) {
        const targetSize = quality === 'ultra' ? 2048 : 1536;
        if (this.sunLight.shadow.mapSize.width !== targetSize) {
          this.sunLight.shadow.mapSize.set(targetSize, targetSize);
          this.sunLight.shadow.map?.dispose();
          this.sunLight.shadow.map = null;
        }
      }
    }
  }

  /** Resets destructible brick visuals & colliders without reallocating the arena or leaking VRAM. */
  resetDestructibles(blueprint: ArenaBlueprint, world: WorldCollider): void {
    world.resetDestructibles();
    if (!this.destructibleMesh) return;
    const dBlocks = blueprint.destructibleBlocks;
    for (let idx = 0; idx < dBlocks.length; idx++) {
      const b = dBlocks[idx];
      const half = b.size * 0.5;
      this.dummy.position.set(b.x, b.y + half, b.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(b.size);
      this.dummy.updateMatrix();
      this.destructibleMesh.setMatrixAt(idx, this.dummy.matrix);
    }
    this.destructibleMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const r of this.ownedResources) r.dispose();
    this.ownedResources.length = 0;
    this.root.clear();
    this.destructibleMesh = null;
    this.floorMesh = null;
    this.floorStandardMat = null;
    this.floorUltraMat = null;
    this.sunLight = null;
    this.rainMesh = null;
    this.drones.length = 0;
    this.built = false;
  }

  update(dt: number, time: number, focusPos?: { x: number; y: number; z: number }): void {
    for (const d of this.drones) {
      const angle = time * d.speed + d.phase;
      const nx = Math.cos(angle) * d.radiusX;
      const nz = Math.sin(angle) * d.radiusZ;
      const ny = d.altitude + Math.sin(time * 1.4 + d.phase) * d.bobAmp;

      const prevAngle = angle - 0.05;
      const tx = -Math.sin(prevAngle) * d.radiusX;
      const tz = Math.cos(prevAngle) * d.radiusZ;
      d.group.position.set(nx, ny, nz);
      d.group.rotation.y = Math.atan2(tx, tz);
      d.group.rotation.z = -0.14;
      d.group.rotation.x = 0.08;

      for (const r of d.rotors) {
        r.rotation.y += dt * 28;
      }
    }

    if (this.rainMesh && this.rainMesh.visible) {
      const fx = focusPos?.x ?? 0;
      const fz = focusPos?.z ?? 0;
      const halfSpan = 17;
      for (let i = 0; i < RAIN_COUNT; i++) {
        const idx = i * 3;
        this.rainOffsets[idx + 1] -= this.rainSpeeds[i] * dt;
        if (this.rainOffsets[idx + 1] < 0.2) {
          this.rainOffsets[idx + 1] = 15.8;
          this.rainOffsets[idx] = (Math.random() - 0.5) * halfSpan * 2;
          this.rainOffsets[idx + 2] = (Math.random() - 0.5) * halfSpan * 2;
        }
        this.dummy.position.set(
          fx + this.rainOffsets[idx],
          this.rainOffsets[idx + 1],
          fz + this.rainOffsets[idx + 2],
        );
        this.dummy.rotation.set(0.06, 0, 0.04);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }
  }

  hideDestructibleBrick(brickId: number): void {
    if (!this.destructibleMesh) return;
    this.dummy.position.set(0, -100, 0);
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    this.destructibleMesh.setMatrixAt(brickId, this.dummy.matrix);
    this.destructibleMesh.instanceMatrix.needsUpdate = true;
  }

  private addRain(): void {
    const geom = new THREE.BoxGeometry(0.012, 0.85, 0.012);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x9be8ff,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const inst = new THREE.InstancedMesh(geom, mat, RAIN_COUNT);
    inst.frustumCulled = false;
    inst.castShadow = false;
    inst.receiveShadow = false;
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < RAIN_COUNT; i++) {
      const idx = i * 3;
      this.rainOffsets[idx] = (Math.random() - 0.5) * 34;
      this.rainOffsets[idx + 1] = Math.random() * 16;
      this.rainOffsets[idx + 2] = (Math.random() - 0.5) * 34;
      this.rainSpeeds[i] = 17 + Math.random() * 7;
      this.dummy.position.set(this.rainOffsets[idx], this.rainOffsets[idx + 1], this.rainOffsets[idx + 2]);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      inst.setMatrixAt(i, this.dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    this.ownedResources.push(geom, mat);
    this.rainMesh = inst;
    this.root.add(inst);
  }

  private createBillboardTexture(label: string, accentHex: string): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#07111e';
    ctx.fillRect(0, 0, 256, 512);

    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 14;
    ctx.strokeRect(12, 12, 232, 488);

    // Subtle scanlines for holographic depth.
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (let y = 0; y < 512; y += 8) {
      ctx.fillRect(0, y, 256, 2);
    }

    ctx.fillStyle = accentHex;
    ctx.font = '900 44px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const [top, bottom] = label.split('\n');
    ctx.fillText(top, 128, 178);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 34px "Segoe UI", sans-serif';
    ctx.fillText(bottom ?? 'ARENA', 128, 260);

    // Glowing decorative bar footer.
    ctx.fillStyle = accentHex;
    ctx.fillRect(54, 345, 148, 10);
    ctx.fillRect(78, 372, 100, 6);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.ownedResources.push(tex);
    return tex;
  }

  private addSkyscrapers(skyscrapers: SkyscraperSpec[], boxGeom: THREE.BoxGeometry): void {
    if (skyscrapers.length === 0) return;

    const bodyMesh = new THREE.InstancedMesh(
      boxGeom,
      this.palette.get('buildingDark'),
      skyscrapers.length,
    );
    bodyMesh.castShadow = false;
    bodyMesh.receiveShadow = false;

    const winMats: { color: PlasticColorName; x: number; y: number; z: number; w: number; h: number; d: number }[] = [];
    const detailBoxes: { x: number; y: number; z: number; w: number; h: number; d: number }[] = [];
    const billboardConfigs: {
      x: number;
      y: number;
      z: number;
      ry: number;
      label: string;
      accent: string;
      hex: number;
    }[] = [];

    const glyphLabels: { label: string; accent: string; hex: number }[] = [
      { label: 'ネオン\nBRICK', accent: '#00f2fe', hex: 0x00f2fe },
      { label: 'サイバー\n09', accent: '#e838bf', hex: 0xe838bf },
      { label: 'ブロック\nARENA', accent: '#ff7300', hex: 0xff7300 },
      { label: 'メガ\nSNAP', accent: '#00f2fe', hex: 0x00f2fe },
      { label: 'バトル\nCITY', accent: '#f5be18', hex: 0xf5be18 },
      { label: 'コア\nNEO', accent: '#e838bf', hex: 0xe838bf },
    ];

    skyscrapers.forEach((s, idx) => {
      this.dummy.position.set(s.x, s.h * 0.5 - 0.2, s.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(s.w, s.h, s.d);
      this.dummy.updateMatrix();
      bodyMesh.setMatrixAt(idx, this.dummy.matrix);

      const facingZ = Math.abs(s.z) >= Math.abs(s.x);
      const sign = facingZ ? (s.z > 0 ? -1 : 1) : (s.x > 0 ? -1 : 1);

      // Rooftop neon beacon band.
      winMats.push({
        color: s.neonColor,
        x: s.x,
        y: s.h - 0.65,
        z: s.z,
        w: s.w + 0.35,
        h: 0.55,
        d: s.d + 0.35,
      });

      // Vertical neon billboard strip facing arena.
      const signH = Math.min(s.h * 0.34, 13);
      const signY = s.h * (0.48 + (idx % 3) * 0.08);
      if (facingZ) {
        winMats.push({
          color: idx % 2 === 0 ? 'neonCyan' : 'neonMagenta',
          x: s.x + ((idx % 3) - 1) * (s.w * 0.22),
          y: signY,
          z: s.z + sign * (s.d * 0.5 + 0.14),
          w: 1.5,
          h: signH,
          d: 0.25,
        });
      } else {
        winMats.push({
          color: idx % 2 === 0 ? 'neonOrange' : 'neonCyan',
          x: s.x + sign * (s.w * 0.5 + 0.14),
          y: signY,
          z: s.z + ((idx % 3) - 1) * (s.d * 0.22),
          w: 0.25,
          h: signH,
          d: 1.5,
        });
      }

      // 6 large holographic glyph billboards on prominent inner towers.
      if (billboardConfigs.length < 6 && idx % Math.max(1, Math.floor(skyscrapers.length / 6)) === 0) {
        const g = glyphLabels[billboardConfigs.length];
        if (facingZ) {
          billboardConfigs.push({
            x: s.x,
            y: Math.min(s.h * 0.55, 16),
            z: s.z + sign * (s.d * 0.5 + 0.45),
            ry: sign > 0 ? 0 : Math.PI,
            label: g.label,
            accent: g.accent,
            hex: g.hex,
          });
        } else {
          billboardConfigs.push({
            x: s.x + sign * (s.w * 0.5 + 0.45),
            y: Math.min(s.h * 0.55, 16),
            z: s.z,
            ry: sign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
            label: g.label,
            accent: g.accent,
            hex: g.hex,
          });
        }
      }

      // Industrial AC units & vertical conduit pipes on closest perimeter walls.
      if (Math.hypot(s.x, s.z) < 52) {
        if (facingZ) {
          detailBoxes.push({
            x: s.x - s.w * 0.26,
            y: 6.5 + (idx % 3) * 3.0,
            z: s.z + sign * (s.d * 0.5 + 0.45),
            w: 1.8,
            h: 1.1,
            d: 0.85,
          });
          detailBoxes.push({
            x: s.x + s.w * 0.34,
            y: s.h * 0.4,
            z: s.z + sign * (s.d * 0.5 + 0.24),
            w: 0.34,
            h: s.h * 0.72,
            d: 0.34,
          });
        } else {
          detailBoxes.push({
            x: s.x + sign * (s.w * 0.5 + 0.45),
            y: 6.5 + (idx % 3) * 3.0,
            z: s.z - s.d * 0.26,
            w: 0.85,
            h: 1.1,
            d: 1.8,
          });
          detailBoxes.push({
            x: s.x + sign * (s.w * 0.5 + 0.24),
            y: s.h * 0.4,
            z: s.z + s.d * 0.34,
            w: 0.34,
            h: s.h * 0.72,
            d: 0.34,
          });
        }
      }

      // Horizontal lit window rows.
      const rows = Math.floor(s.h / 4.2);
      for (let r = 2; r < rows; r++) {
        if ((r + idx) % 3 === 0) continue;
        const wy = r * 4.0;
        const wColor: PlasticColorName =
          (r + idx) % 5 === 0 ? 'neonCyan' : (r + idx) % 4 === 0 ? 'energyGold' : 'neonOrange';
        if (facingZ) {
          winMats.push({
            color: wColor,
            x: s.x,
            y: wy,
            z: s.z + sign * (s.d * 0.5 + 0.08),
            w: s.w * 0.78,
            h: 0.62,
            d: 0.12,
          });
        } else {
          winMats.push({
            color: wColor,
            x: s.x + sign * (s.w * 0.5 + 0.08),
            y: wy,
            z: s.z,
            w: 0.12,
            h: 0.62,
            d: s.d * 0.78,
          });
        }
      }
    });

    bodyMesh.instanceMatrix.needsUpdate = true;
    this.root.add(bodyMesh);

    if (detailBoxes.length > 0) {
      const detailMesh = new THREE.InstancedMesh(boxGeom, this.palette.get('gunmetal'), detailBoxes.length);
      detailMesh.castShadow = false;
      detailMesh.receiveShadow = true;
      detailBoxes.forEach((b, idx) => {
        this.dummy.position.set(b.x, b.y, b.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(b.w, b.h, b.d);
        this.dummy.updateMatrix();
        detailMesh.setMatrixAt(idx, this.dummy.matrix);
      });
      detailMesh.instanceMatrix.needsUpdate = true;
      this.root.add(detailMesh);
    }

    // Upgrade emissive windows/signs to MeshPhysicalNodeMaterial so MRT selective bloom glows cleanly.
    const grouped = new Map<PlasticColorName, typeof winMats>();
    for (const w of winMats) {
      let arr = grouped.get(w.color);
      if (!arr) {
        arr = [];
        grouped.set(w.color, arr);
      }
      arr.push(w);
    }

    for (const [colorName, list] of grouped.entries()) {
      const hex = PLASTIC_HEX[colorName];
      const m = new THREE.MeshPhysicalNodeMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 2.2,
        roughness: 0.2,
        metalness: 0.05,
      });
      this.ownedResources.push(m);
      const inst = new THREE.InstancedMesh(boxGeom, m, list.length);
      inst.castShadow = false;
      inst.receiveShadow = false;
      list.forEach((w, idx) => {
        this.dummy.position.set(w.x, w.y, w.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(w.w, w.h, w.d);
        this.dummy.updateMatrix();
        inst.setMatrixAt(idx, this.dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      this.root.add(inst);
    }

    // Holographic vertical glyph billboards.
    const boardGeom = new THREE.PlaneGeometry(4.2, 8.4);
    this.ownedResources.push(boardGeom);
    for (const b of billboardConfigs) {
      const tex = this.createBillboardTexture(b.label, b.accent);
      if (!tex) continue;
      const mat = new THREE.MeshPhysicalNodeMaterial({
        map: tex,
        emissive: 0xffffff,
        emissiveMap: tex,
        emissiveIntensity: 1.9,
        roughness: 0.2,
        metalness: 0.1,
      });
      this.ownedResources.push(mat);
      const mesh = new THREE.Mesh(boardGeom, mat);
      mesh.position.set(b.x, b.y, b.z);
      mesh.rotation.y = b.ry;
      this.root.add(mesh);
    }
  }

  private addDrones(): void {
    const bodyMat = this.palette.get('gunmetal');
    const rotorMat = new THREE.MeshBasicMaterial({
      color: 0x00f2fe,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    });
    const eyeCyanMat = this.palette.get('neonCyan');
    const eyeOrangeMat = this.palette.get('neonOrange');

    const bodyGeom = new THREE.BoxGeometry(0.9, 0.34, 0.9);
    const armGeom = new THREE.BoxGeometry(1.7, 0.1, 0.12);
    const rotorGeom = new THREE.RingGeometry(0.18, 0.42, 12);
    rotorGeom.rotateX(-Math.PI / 2);
    const eyeGeom = new THREE.BoxGeometry(0.38, 0.16, 0.14);

    const configs = [
      { rx: 14, rz: 14, alt: 13.5, speed: 0.32, phase: 0.4, bob: 0.7, orange: false },
      { rx: 20, rz: 16, alt: 16.5, speed: -0.24, phase: 2.1, bob: 0.9, orange: true },
      { rx: 11, rz: 18, alt: 11.8, speed: 0.38, phase: 3.8, bob: 0.6, orange: false },
      { rx: 24, rz: 22, alt: 18.0, speed: 0.19, phase: 5.1, bob: 1.1, orange: true },
      { rx: 16, rz: 10, alt: 14.8, speed: -0.35, phase: 1.3, bob: 0.5, orange: false },
    ];

    for (const cfg of configs) {
      const group = new THREE.Group();
      const body = new THREE.Mesh(bodyGeom, bodyMat);
      group.add(body);

      const armA = new THREE.Mesh(armGeom, bodyMat);
      armA.rotation.y = Math.PI / 4;
      group.add(armA);
      const armB = new THREE.Mesh(armGeom, bodyMat);
      armB.rotation.y = -Math.PI / 4;
      group.add(armB);

      const eye = new THREE.Mesh(eyeGeom, cfg.orange ? eyeOrangeMat : eyeCyanMat);
      eye.position.set(0, -0.04, 0.46);
      group.add(eye);

      const rotors: THREE.Mesh[] = [];
      const corners: [number, number][] = [
        [0.62, 0.62],
        [-0.62, 0.62],
        [0.62, -0.62],
        [-0.62, -0.62],
      ];
      for (const [cx, cz] of corners) {
        const rotor = new THREE.Mesh(rotorGeom, rotorMat);
        rotor.position.set(cx, 0.12, cz);
        group.add(rotor);
        rotors.push(rotor);
      }

      this.root.add(group);
      this.drones.push({
        group,
        rotors,
        radiusX: cfg.rx,
        radiusZ: cfg.rz,
        altitude: cfg.alt,
        speed: cfg.speed,
        phase: cfg.phase,
        bobAmp: cfg.bob,
      });
    }
  }

  private buildNormalTextureFromHeightCanvas(
    heightCanvas: HTMLCanvasElement,
    strength = 2.6,
  ): THREE.DataTexture | null {
    const ctx = heightCanvas.getContext('2d');
    if (!ctx) return null;
    const w = heightCanvas.width;
    const h = heightCanvas.height;
    const src = ctx.getImageData(0, 0, w, h).data;
    const out = new Uint8Array(w * h * 4);

    const sample = (x: number, y: number): number => {
      const wx = (x + w) % w;
      const wy = (y + h) % h;
      return src[(wy * w + wx) * 4] / 255;
    };

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (sample(x - 1, y) - sample(x + 1, y)) * strength;
        const dy = (sample(x, y - 1) - sample(x, y + 1)) * strength;
        const dz = 1.0;
        const len = Math.hypot(dx, dy, dz) || 1;
        const idx = (y * w + x) * 4;
        out[idx] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
        out[idx + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
        out[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
        out[idx + 3] = 255;
      }
    }

    const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  }

  private addBaseplateFloor(halfSize: number): void {
    const size = halfSize * 2 + 2;
    let stdMat: THREE.MeshPhysicalNodeMaterial;
    let ultraMat: THREE.MeshPhysicalNodeMaterial;
    let floorReflectorTarget: THREE.Object3D | null = null;

    if (typeof document !== 'undefined') {
      const res = 1024;
      const colorCanvas = document.createElement('canvas');
      colorCanvas.width = res;
      colorCanvas.height = res;
      const cctx = colorCanvas.getContext('2d');

      const roughCanvas = document.createElement('canvas');
      roughCanvas.width = res;
      roughCanvas.height = res;
      const rctx = roughCanvas.getContext('2d');

      const bumpCanvas = document.createElement('canvas');
      bumpCanvas.width = res;
      bumpCanvas.height = res;
      const bctx = bumpCanvas.getContext('2d');

      if (cctx && rctx && bctx) {
        cctx.fillStyle = '#242f3e';
        cctx.fillRect(0, 0, res, res);
        rctx.fillStyle = '#aaaaaa';
        rctx.fillRect(0, 0, res, res);
        bctx.fillStyle = '#808080';
        bctx.fillRect(0, 0, res, res);

        const cells = 4;
        const step = res / cells;

        cctx.strokeStyle = '#0e141f';
        cctx.lineWidth = 14;
        bctx.strokeStyle = '#1f1f1f';
        bctx.lineWidth = 16;
        rctx.strokeStyle = '#bdbdbd';
        rctx.lineWidth = 18;

        for (let i = 0; i <= cells; i++) {
          const p = i * step;
          cctx.beginPath(); cctx.moveTo(p, 0); cctx.lineTo(p, res); cctx.stroke();
          cctx.beginPath(); cctx.moveTo(0, p); cctx.lineTo(res, p); cctx.stroke();
          bctx.beginPath(); bctx.moveTo(p, 0); bctx.lineTo(p, res); bctx.stroke();
          bctx.beginPath(); bctx.moveTo(0, p); bctx.lineTo(res, p); bctx.stroke();
          rctx.beginPath(); rctx.moveTo(p, 0); rctx.lineTo(p, res); rctx.stroke();
          rctx.beginPath(); rctx.moveTo(0, p); rctx.lineTo(res, p); rctx.stroke();
        }

        // Raised chamfered baseplate studs.
        for (let gx = 0; gx < cells; gx++) {
          for (let gz = 0; gz < cells; gz++) {
            const cx = (gx + 0.5) * step;
            const cy = (gz + 0.5) * step;

            cctx.fillStyle = '#303e50';
            cctx.beginPath();
            cctx.arc(cx, cy, step * 0.25, 0, Math.PI * 2);
            cctx.fill();
            cctx.strokeStyle = 'rgba(0,0,0,0.48)';
            cctx.lineWidth = 7;
            cctx.stroke();

            bctx.fillStyle = '#dcdcdc';
            bctx.beginPath();
            bctx.arc(cx, cy, step * 0.24, 0, Math.PI * 2);
            bctx.fill();
            bctx.strokeStyle = '#505050';
            bctx.lineWidth = 8;
            bctx.stroke();
          }
        }

        // Mirror-wet rain puddles + subtle concentric ripple rings.
        const puddles: [number, number, number, number][] = [
          [230, 320, 240, 148],
          [760, 260, 216, 132],
          [520, 770, 296, 172],
          [184, 824, 164, 108],
        ];
        for (const [px, py, rx, ry] of puddles) {
          const grad = rctx.createRadialGradient(px, py, rx * 0.14, px, py, rx);
          grad.addColorStop(0.0, '#101010');
          grad.addColorStop(0.62, '#242424');
          grad.addColorStop(1.0, 'rgba(170,170,170,0)');
          rctx.fillStyle = grad;
          rctx.beginPath();
          rctx.ellipse(px, py, rx, ry, 0.22, 0, Math.PI * 2);
          rctx.fill();

          const cgrad = cctx.createRadialGradient(px, py, rx * 0.1, px, py, rx);
          cgrad.addColorStop(0, 'rgba(10, 16, 28, 0.45)');
          cgrad.addColorStop(1, 'rgba(10, 16, 28, 0)');
          cctx.fillStyle = cgrad;
          cctx.beginPath();
          cctx.ellipse(px, py, rx, ry, 0.22, 0, Math.PI * 2);
          cctx.fill();

          // Concentric raindrop ripples inside puddles.
          for (const rr of [0.22, 0.38, 0.56]) {
            bctx.strokeStyle = 'rgba(220,220,220,0.42)';
            bctx.lineWidth = 3;
            bctx.beginPath();
            bctx.arc(px + (rr - 0.38) * 90, py + (rr - 0.38) * 40, rx * rr * 0.48, 0, Math.PI * 2);
            bctx.stroke();
          }
        }
      }

      const colorTex = new THREE.CanvasTexture(colorCanvas);
      const roughTex = new THREE.CanvasTexture(roughCanvas);
      const normalTex = this.buildNormalTextureFromHeightCanvas(bumpCanvas, 2.8);
      const repeatVal = halfSize * 0.45;
      for (const t of [colorTex, roughTex, normalTex]) {
        if (!t) continue;
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(repeatVal, repeatVal);
        this.ownedResources.push(t);
      }
      colorTex.colorSpace = THREE.SRGBColorSpace;

      stdMat = new THREE.MeshPhysicalNodeMaterial({
        map: colorTex,
        roughnessMap: roughTex,
        normalMap: normalTex ?? undefined,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.94,
        metalness: 0.28,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.9,
      });

      // Ultra floor blends real-time planar reflections strictly inside smooth wet puddles
      // via `colorNode` (NOT `emissiveNode`!) so MRT selective bloom stays clean.
      ultraMat = new THREE.MeshPhysicalNodeMaterial({
        map: colorTex,
        roughnessMap: roughTex,
        normalMap: normalTex ?? undefined,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.94,
        metalness: 0.28,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.9,
      });
      const groundReflector = reflector({ resolutionScale: 0.45, bounces: false });
      floorReflectorTarget = groundReflector.target;
      const puddleMask = smoothstep(float(0.52), float(0.12), materialRoughness);
      const fresnel = clamp(
        pow(float(1.0).sub(abs(dot(normalView, positionViewDirection))), 2.4),
        0.22,
        0.92,
      );
      ultraMat.colorNode = materialColor
        .mul(float(1.0).sub(puddleMask.mul(0.32)))
        .add(groundReflector.rgb.mul(puddleMask).mul(fresnel).mul(0.76));
    } else {
      stdMat = new THREE.MeshPhysicalNodeMaterial({
        color: 0x242f3e,
        roughness: 0.28,
        metalness: 0.24,
        clearcoat: 0.9,
      });
      ultraMat = stdMat;
    }

    this.floorStandardMat = stdMat;
    this.floorUltraMat = ultraMat;
    this.ownedResources.push(stdMat);
    if (ultraMat !== stdMat) this.ownedResources.push(ultraMat);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(size, size), stdMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    if (floorReflectorTarget) {
      floor.add(floorReflectorTarget);
    }
    this.floorMesh = floor;
    this.root.add(floor);

    // Dark twilight city ground plane outside perimeter.
    const outerFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(220, 220),
      new THREE.MeshBasicMaterial({ color: 0x0f1422 }),
    );
    outerFloor.rotation.x = -Math.PI / 2;
    outerFloor.position.y = -0.18;
    this.root.add(outerFloor);
  }

  private addUtilityCables(halfSize: number): void {
    const spans: [number, number, number, number, number, number][] = [
      [-halfSize, 10.5, -10, halfSize, 11.2, -7],
      [-halfSize, 9.8, -11, halfSize, 10.4, -8],
      [-halfSize, 11.0, 9, halfSize, 10.2, 6],
      [-8, 11.5, -halfSize, -4, 10.8, halfSize],
      [7, 10.6, -halfSize, 10, 11.4, halfSize],
    ];
    const verts: number[] = [];
    const segs = 12;
    for (const [x1, y1, z1, x2, y2, z2] of spans) {
      for (let i = 0; i < segs; i++) {
        const t0 = i / segs;
        const t1 = (i + 1) / segs;
        const sag0 = Math.sin(t0 * Math.PI) * 1.45;
        const sag1 = Math.sin(t1 * Math.PI) * 1.45;
        verts.push(
          x1 + (x2 - x1) * t0, y1 + (y2 - y1) * t0 - sag0, z1 + (z2 - z1) * t0,
          x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1 - sag1, z1 + (z2 - z1) * t1,
        );
      }
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0x151b26, transparent: true, opacity: 0.85 });
    this.root.add(new THREE.LineSegments(geom, mat));
  }

  private addSkyAndLighting(): void {
    let skyMat: THREE.MeshBasicMaterial;
    if (typeof document !== 'undefined') {
      const skyCanvas = document.createElement('canvas');
      skyCanvas.width = 1024;
      skyCanvas.height = 512;
      const ctx = skyCanvas.getContext('2d');
      if (ctx) {
        const grad = ctx.createLinearGradient(0, 0, 0, 512);
        grad.addColorStop(0.0, '#0a0f24');
        grad.addColorStop(0.28, '#1f1b3a');
        grad.addColorStop(0.46, '#5c2c4d');
        grad.addColorStop(0.56, '#c2410c');
        grad.addColorStop(0.64, '#f59e0b');
        grad.addColorStop(0.72, '#3b1d45');
        grad.addColorStop(1.0, '#0b1020');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 1024, 512);

        const sunGrad = ctx.createRadialGradient(260, 290, 12, 260, 290, 220);
        sunGrad.addColorStop(0.0, 'rgba(255, 248, 196, 0.95)');
        sunGrad.addColorStop(0.22, 'rgba(251, 146, 60, 0.72)');
        sunGrad.addColorStop(0.58, 'rgba(232, 56, 191, 0.25)');
        sunGrad.addColorStop(1.0, 'rgba(232, 56, 191, 0)');
        ctx.fillStyle = sunGrad;
        ctx.fillRect(0, 70, 560, 360);

        ctx.fillStyle = 'rgba(249, 115, 22, 0.22)';
        const streaks: [number, number, number, number][] = [
          [90, 210, 240, 22], [380, 195, 290, 20], [720, 225, 260, 24],
          [160, 175, 210, 16], [560, 160, 310, 18], [820, 188, 190, 14],
        ];
        for (const [cx, cy, w, h] of streaks) {
          ctx.beginPath();
          ctx.ellipse(cx + w * 0.5, cy, w * 0.5, h, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const skyTex = new THREE.CanvasTexture(skyCanvas);
      skyTex.colorSpace = THREE.SRGBColorSpace;
      this.ownedResources.push(skyTex);
      skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false });
    } else {
      skyMat = new THREE.MeshBasicMaterial({ color: 0x1f1b3a, side: THREE.BackSide, fog: false });
    }

    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(135, 24, 16), skyMat);
    this.root.add(skyDome);

    const hemi = new THREE.HemisphereLight(0x818cf8, 0x1a1526, 0.92);
    this.root.add(hemi);

    const sun = new THREE.DirectionalLight(0xff9d5c, 2.85);
    sun.position.set(-26, 20, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 95;
    sun.shadow.camera.left = -26;
    sun.shadow.camera.right = 26;
    sun.shadow.camera.top = 26;
    sun.shadow.camera.bottom = -26;
    sun.shadow.bias = -0.0005;
    this.sunLight = sun;
    this.root.add(sun);
  }
}
