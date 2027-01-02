import * as THREE from 'three/webgpu';
import type { GraphicsQuality } from '../core/Types.ts';
import { createVfxTextures, type VfxTextureSet } from './VfxTextures.ts';

export type ShellKind = 'pistol' | 'rifle' | 'heavy' | 'shotgun';
export type ImpactKind = 'concrete' | 'brick' | 'armor' | 'headshot';
export type MuzzleFlashSize = 'compact' | 'standard' | 'heavy';

interface TracerSlot {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  start: THREE.Vector3;
  dir: THREE.Vector3;
  totalDist: number;
  travelDist: number;
  speed: number;
  streakLen: number;
  age: number;
  maxAge: number;
}

interface FlashSlot {
  active: boolean;
  group: THREE.Group;
  outerMat: THREE.MeshStandardMaterial;
  coreMat: THREE.MeshStandardMaterial;
  age: number;
  life: number;
  baseScale: number;
}

interface SparkSlot {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
  vel: THREE.Vector3;
  age: number;
  life: number;
  isChip: boolean;
  baseScale: number;
}

interface DecalSlot {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
}

interface SmokeSlot {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  roll: number;
}

interface ShellSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  age: number;
  life: number;
  radius: number;
  length: number;
  settled: boolean;
}

const TRACER_POOL_SIZE = 32;
const FLASH_POOL_SIZE = 12;
const SPARK_POOL_SIZE = 96;
const DECAL_POOL_SIZE = 36;
const SMOKE_POOL_SIZE = 28;
const SHELL_POOL_SIZE = 44;

const SHELL_SPECS: Record<ShellKind, { radius: number; length: number; color: number }> = {
  pistol: { radius: 0.011, length: 0.026, color: 0xd6a856 },
  rifle: { radius: 0.013, length: 0.044, color: 0xcfa04c },
  heavy: { radius: 0.017, length: 0.062, color: 0xdfb25d },
  shotgun: { radius: 0.019, length: 0.056, color: 0xb55a3c },
};

const FLASH_SIZE_MULT: Record<MuzzleFlashSize, { scale: number; life: number; lightPeak: number }> = {
  compact: { scale: 0.72, life: 0.044, lightPeak: 5.2 },
  standard: { scale: 1.0, life: 0.052, lightPeak: 6.0 },
  heavy: { scale: 1.42, life: 0.066, lightPeak: 7.5 },
};

/**
 * Builds two orthogonal longitudinal planes along Z in [-0.5, +0.5],
 * mapping U=0 at tail (-0.5) to U=1 at nose (+0.5) and V across width.
 */
function buildCrossedTracerGeometry(halfWidth = 0.032): THREE.BufferGeometry {
  const positions = new Float32Array([
    // Horizontal plane (XZ)
    -halfWidth, 0, -0.5,
     halfWidth, 0, -0.5,
     halfWidth, 0,  0.5,
    -halfWidth, 0,  0.5,
    // Vertical plane (YZ)
    0, -halfWidth, -0.5,
    0,  halfWidth, -0.5,
    0,  halfWidth,  0.5,
    0, -halfWidth,  0.5,
  ]);
  const uvs = new Float32Array([
    0, 0,  0, 1,  1, 1,  1, 0,
    0, 0,  0, 1,  1, 1,  1, 0,
  ]);
  const indices = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Pooled AAA combat VFX system tuned for Golden Hour art direction & 60 FPS WebGPU:
 * - Layered 3D muzzle blast cone + radial starburst + barrel smoke wisp
 * - Kinetic traveling tapered tracers (no full-ray neon sticks)
 * - Physical spinning 3D brass casings & shotgun hulls (1 InstancedMesh draw call)
 * - Oriented concrete scorch decals + expanding dust puffs + directional spark streaks
 * Zero per-frame allocations, deterministic PRNG, quality-aware budgets.
 */
export class CombatVFX {
  readonly root = new THREE.Group();

  private textures: VfxTextureSet;
  private quality: GraphicsQuality = 'high';
  private rngState = 0x5f3759df;

  private tracers: TracerSlot[] = [];
  private flashes: FlashSlot[] = [];
  private sparks: SparkSlot[] = [];
  private decals: DecalSlot[] = [];
  private smokes: SmokeSlot[] = [];
  private shells: ShellSlot[] = [];

  private decalCursor = 0;
  private smokeCursor = 0;
  private shellCursor = 0;
  private sparkCursor = 0;
  private flashCursor = 0;
  private tracerCursor = 0;

  private muzzleLight = new THREE.PointLight(0xffb45c, 0, 8.0);
  private muzzleLightTimer = 0;
  private muzzleLightMaxTimer = 0.055;
  private muzzleLightPeak = 6.0;

  // Shared pooled geometries
  private tracerGeom: THREE.BufferGeometry;
  private flashPlaneGeom = new THREE.PlaneGeometry(0.32, 0.32);
  private flashLongGeom = new THREE.PlaneGeometry(0.34, 0.14);
  private flashConeGeom = new THREE.ConeGeometry(0.055, 0.24, 6, 1, true);
  private sparkGeom = new THREE.BoxGeometry(0.024, 0.024, 0.22);
  private chipGeom = new THREE.BoxGeometry(0.085, 0.085, 0.085);
  private decalGeom = new THREE.PlaneGeometry(0.24, 0.24);
  private smokeGeom = new THREE.PlaneGeometry(1, 1);
  private shellGeom = new THREE.CylinderGeometry(0.5, 0.5, 1.0, 8);
  private shellMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.78,
    roughness: 0.28,
  });
  private shellMesh: THREE.InstancedMesh;
  private shellsDirty = false;
  private activeShellCount = 0;

  // Pre-allocated scratch math objects (zero allocations in spawn/update)
  private tmpDir = new THREE.Vector3();
  private tmpLook = new THREE.Vector3();
  private tmpPos = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();
  private tmpScale = new THREE.Vector3();
  private tmpMatrix = new THREE.Matrix4();
  private tmpColor = new THREE.Color();
  private tmpColorB = new THREE.Color();
  private tmpSide = new THREE.Vector3();
  private tmpUp = new THREE.Vector3();
  private tmpNorm = new THREE.Vector3();
  private tmpRefUp = new THREE.Vector3(0, 1, 0);
  private tmpAltUp = new THREE.Vector3(1, 0, 0);

  constructor() {
    this.textures = createVfxTextures();
    this.tracerGeom = buildCrossedTracerGeometry(0.032);
    // Rotate cone so wide base rests at origin and tip points down +Z (lookAt direction).
    this.flashConeGeom.rotateX(Math.PI * 0.5);
    this.flashConeGeom.translate(0, 0, 0.12);
    this.flashLongGeom.rotateY(Math.PI * 0.5);
    this.flashLongGeom.translate(0, 0, 0.15);

    this.root.add(this.muzzleLight);

    // 1) Kinetic traveling tracer pool (writes to MRT emissive for selective gunfire bloom)
    for (let i = 0; i < TRACER_POOL_SIZE; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x000000,
        emissive: 0xe6b468,
        emissiveIntensity: 2.6,
        emissiveMap: this.textures.tracerStreak,
        map: this.textures.tracerStreak,
        roughness: 1.0,
        metalness: 0.0,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.tracerGeom, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      this.tracers.push({
        active: false,
        mesh,
        mat,
        start: new THREE.Vector3(),
        dir: new THREE.Vector3(0, 0, -1),
        totalDist: 1,
        travelDist: 0,
        speed: 140,
        streakLen: 5.5,
        age: 0,
        maxAge: 0.25,
      });
    }

    // 2) Layered 3D muzzle flash pool (writes to MRT emissive for selective gunfire bloom)
    for (let i = 0; i < FLASH_POOL_SIZE; i++) {
      const group = new THREE.Group();
      const outerMat = new THREE.MeshStandardMaterial({
        color: 0x000000,
        emissive: 0xe59c46,
        emissiveIntensity: 2.9,
        emissiveMap: this.textures.muzzleStar,
        map: this.textures.muzzleStar,
        roughness: 1.0,
        metalness: 0.0,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x000000,
        emissive: 0xfff4d6,
        emissiveIntensity: 3.6,
        roughness: 1.0,
        metalness: 0.0,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const cone = new THREE.Mesh(this.flashConeGeom, coreMat);
      const plumeA = new THREE.Mesh(this.flashLongGeom, outerMat);
      const plumeB = new THREE.Mesh(this.flashLongGeom, outerMat);
      plumeB.rotation.z = Math.PI * 0.5;
      const frontStar = new THREE.Mesh(this.flashPlaneGeom, outerMat);
      frontStar.position.z = 0.04;

      group.add(cone, plumeA, plumeB, frontStar);
      group.visible = false;
      this.root.add(group);
      this.flashes.push({ active: false, group, outerMat, coreMat, age: 0, life: 0.052, baseScale: 1 });
    }

    // 3) Directional spark streaks (emissive bloom) & bouncing micro-chips (non-emissive solid debris)
    for (let i = 0; i < SPARK_POOL_SIZE; i++) {
      const isChip = i % 4 === 0;
      const mat = isChip
        ? new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0,
            blending: THREE.NormalBlending,
            depthWrite: true,
          })
        : new THREE.MeshStandardMaterial({
            color: 0x000000,
            emissive: 0xffffff,
            emissiveIntensity: 2.4,
            roughness: 1.0,
            metalness: 0.0,
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
      const mesh = new THREE.Mesh(isChip ? this.chipGeom : this.sparkGeom, mat);
      mesh.visible = false;
      this.root.add(mesh);
      this.sparks.push({
        active: false,
        mesh,
        mat,
        vel: new THREE.Vector3(),
        age: 0,
        life: 0.3,
        isChip,
        baseScale: 1,
      });
    }

    // 4) Bullet-hole scorch decal pool (static concrete walls & floor)
    for (let i = 0; i < DECAL_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.textures.scorchDecal,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const mesh = new THREE.Mesh(this.decalGeom, mat);
      mesh.visible = false;
      this.root.add(mesh);
      this.decals.push({ active: false, mesh, mat, age: 0, life: 8.0 });
    }

    // 5) Expanding dust / barrel smoke puff pool
    for (let i = 0; i < SMOKE_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xa89f92,
        map: this.textures.smokePuff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.smokeGeom, mat);
      mesh.visible = false;
      this.root.add(mesh);
      this.smokes.push({
        active: false,
        mesh,
        mat,
        vel: new THREE.Vector3(),
        age: 0,
        life: 0.65,
        startScale: 0.14,
        endScale: 0.56,
        baseOpacity: 0.32,
        roll: 0,
      });
    }

    // 6) Spinning 3D shell casings & shotgun hulls (single InstancedMesh draw call)
    this.shellMesh = new THREE.InstancedMesh(this.shellGeom, this.shellMat, SHELL_POOL_SIZE);
    this.shellMesh.frustumCulled = false;
    this.shellMesh.castShadow = false;
    this.shellMesh.receiveShadow = false;
    this.tmpScale.set(0, 0, 0);
    this.tmpQuat.identity();
    this.tmpPos.set(0, -100, 0);
    this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
    this.tmpColor.setHex(0xd6a856);
    for (let i = 0; i < SHELL_POOL_SIZE; i++) {
      this.shellMesh.setMatrixAt(i, this.tmpMatrix);
      this.shellMesh.setColorAt(i, this.tmpColor);
      this.shells.push({
        active: false,
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        angVel: new THREE.Vector3(),
        age: 0,
        life: 2.5,
        radius: 0.011,
        length: 0.026,
        settled: false,
      });
    }
    this.shellMesh.instanceMatrix.needsUpdate = true;
    if (this.shellMesh.instanceColor) this.shellMesh.instanceColor.needsUpdate = true;
    this.root.add(this.shellMesh);
  }

  private rand(): number {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967295;
  }

  setQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    if (quality === 'low') {
      this.muzzleLight.intensity = 0;
      this.muzzleLightTimer = 0;
    }
  }

  getMuzzleLightIntensity(): number {
    return this.muzzleLight.intensity;
  }

  private getShellCap(): number {
    return this.quality === 'low' ? 20 : SHELL_POOL_SIZE;
  }

  private getDecalCap(): number {
    return this.quality === 'low' ? 16 : DECAL_POOL_SIZE;
  }

  spawnTracer(
    start: THREE.Vector3,
    end: THREE.Vector3,
    color: number,
    life = 0.085,
    streakLen = 5.5,
  ): void {
    this.tmpDir.subVectors(end, start);
    const totalDist = this.tmpDir.length();
    if (totalDist < 0.08 || !Number.isFinite(totalDist)) return;

    const slot = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % TRACER_POOL_SIZE;

    const clampedLife = Math.max(0.045, life);
    slot.active = true;
    slot.age = 0;
    slot.start.copy(start);
    slot.dir.copy(this.tmpDir).multiplyScalar(1 / totalDist);
    slot.totalDist = totalDist;
    slot.streakLen = Math.min(streakLen, Math.max(0.6, totalDist * 0.85));
    slot.speed = Math.max(125, totalDist / clampedLife);
    slot.travelDist = Math.min(totalDist, slot.streakLen * 0.45);
    slot.maxAge = (totalDist + slot.streakLen) / slot.speed + 0.04;
    slot.mat.emissive.setHex(color);
    slot.mat.opacity = 0.92;

    const head = Math.min(slot.totalDist, slot.travelDist);
    const tail = Math.max(0, slot.travelDist - slot.streakLen);
    const segLen = Math.max(0.18, head - tail);
    slot.mesh.position.copy(slot.start).addScaledVector(slot.dir, (head + tail) * 0.5);
    this.tmpLook.copy(slot.start).addScaledVector(slot.dir, head + 1);
    slot.mesh.lookAt(this.tmpLook);
    slot.mesh.scale.set(1, 1, segLen);
    slot.mesh.visible = true;
  }

  flashMuzzle(
    worldPos: THREE.Vector3,
    color: number,
    forwardDir?: THREE.Vector3,
    size: MuzzleFlashSize = 'standard',
    emitSmoke = true,
  ): void {
    const spec = FLASH_SIZE_MULT[size];
    const isCool = isCoolTint(color);
    const outerHex = isCool ? 0x66adc0 : 0xe59c46;

    if (this.quality !== 'low') {
      this.muzzleLight.position.copy(worldPos);
      this.muzzleLight.color.setHex(isCool ? 0x7cb8cc : 0xffb45c);
      this.muzzleLightPeak = spec.lightPeak;
      this.muzzleLightMaxTimer = spec.life;
      this.muzzleLightTimer = spec.life;
      this.muzzleLight.intensity = spec.lightPeak;
    }

    const slot = this.flashes[this.flashCursor];
    this.flashCursor = (this.flashCursor + 1) % FLASH_POOL_SIZE;

    slot.active = true;
    slot.age = 0;
    slot.life = spec.life;
    slot.baseScale = spec.scale * (0.9 + this.rand() * 0.28);
    slot.outerMat.emissive.setHex(outerHex);
    slot.outerMat.opacity = 0.95;
    slot.coreMat.opacity = 1.0;
    slot.group.position.copy(worldPos);
    if (forwardDir && forwardDir.lengthSq() > 1e-6) {
      this.tmpLook.copy(worldPos).add(forwardDir);
      slot.group.lookAt(this.tmpLook);
    }
    slot.group.rotateZ(this.rand() * Math.PI);
    slot.group.scale.setScalar(slot.baseScale);
    slot.group.visible = true;

    if (emitSmoke && this.quality !== 'low') {
      this.tmpPos.copy(worldPos);
      if (forwardDir && forwardDir.lengthSq() > 1e-6) {
        this.tmpPos.addScaledVector(forwardDir, 0.08);
        this.tmpDir.copy(forwardDir).multiplyScalar(0.32);
      } else {
        this.tmpDir.set(0, 0, 0);
      }
      this.tmpDir.y += 0.42;
      this.spawnSmokePuff(this.tmpPos, this.tmpDir, 0x9e968b, 0.1, 0.34, 0.22, 0.34);
    }
  }

  spawnShellCasing(
    origin: THREE.Vector3,
    rightDir: THREE.Vector3,
    upDir: THREE.Vector3,
    forwardDir: THREE.Vector3,
    kind: ShellKind,
  ): void {
    const cap = this.getShellCap();
    const idx = this.shellCursor % cap;
    this.shellCursor = (this.shellCursor + 1) % cap;

    const spec = SHELL_SPECS[kind];
    const slot = this.shells[idx];
    if (!slot.active) this.activeShellCount++;
    slot.active = true;
    slot.settled = false;
    slot.age = 0;
    slot.life = 2.5;
    slot.radius = spec.radius;
    slot.length = spec.length;
    slot.pos.copy(origin);

    const rSpeed = 1.85 + this.rand() * 1.15;
    const uSpeed = 1.25 + this.rand() * 0.85;
    const fSpeed = 0.15 + this.rand() * 0.45;
    slot.vel
      .set(0, 0, 0)
      .addScaledVector(rightDir, rSpeed)
      .addScaledVector(upDir, uSpeed)
      .addScaledVector(forwardDir, fSpeed);

    slot.rot.set(this.rand() * Math.PI, this.rand() * Math.PI, this.rand() * Math.PI);
    slot.angVel.set(
      (this.rand() > 0.5 ? 1 : -1) * (14 + this.rand() * 12),
      (this.rand() - 0.5) * 6,
      (this.rand() > 0.5 ? 1 : -1) * (14 + this.rand() * 12),
    );

    this.tmpColor.setHex(spec.color);
    this.shellMesh.setColorAt(idx, this.tmpColor);
    if (this.shellMesh.instanceColor) this.shellMesh.instanceColor.needsUpdate = true;

    this.writeShellMatrix(idx, slot, 1.0);
    this.shellsDirty = true;
  }

  private writeShellMatrix(idx: number, slot: ShellSlot, scaleMult: number): void {
    this.tmpQuat.setFromEuler(slot.rot);
    const d = slot.radius * 2 * scaleMult;
    this.tmpScale.set(d, slot.length * scaleMult, d);
    this.tmpMatrix.compose(slot.pos, this.tmpQuat, this.tmpScale);
    this.shellMesh.setMatrixAt(idx, this.tmpMatrix);
  }

  spawnSurfaceImpact(
    pos: THREE.Vector3,
    normal: THREE.Vector3,
    kind: ImpactKind,
    accentColor?: number,
    heavy = false,
  ): void {
    this.tmpNorm.copy(normal);
    const nLenSq = this.tmpNorm.lengthSq();
    if (nLenSq < 1e-6 || !Number.isFinite(nLenSq)) {
      this.tmpNorm.set(0, 1, 0);
    } else {
      this.tmpNorm.multiplyScalar(1 / Math.sqrt(nLenSq));
    }

    // Build orthonormal tangent basis for hemisphere spark emission.
    const ref = Math.abs(this.tmpNorm.y) > 0.9 ? this.tmpAltUp : this.tmpRefUp;
    this.tmpSide.crossVectors(this.tmpNorm, ref).normalize();
    this.tmpUp.crossVectors(this.tmpSide, this.tmpNorm).normalize();

    if (kind === 'concrete') {
      this.spawnDecal(pos, this.tmpNorm, heavy);
      const puffCount = this.quality === 'low' ? 1 : 2;
      for (let i = 0; i < puffCount; i++) {
        this.tmpDir
          .copy(this.tmpNorm)
          .multiplyScalar(0.9 + this.rand() * 0.9)
          .addScaledVector(this.tmpSide, (this.rand() - 0.5) * 0.7)
          .addScaledVector(this.tmpUp, (this.rand() - 0.5) * 0.6);
        this.tmpDir.y += 0.65;
        this.spawnSmokePuff(
          pos,
          this.tmpDir,
          0xa89f92,
          0.16,
          heavy ? 0.78 : 0.55 + this.rand() * 0.18,
          0.36,
          0.55 + this.rand() * 0.3,
        );
      }
      this.spawnDirectionalSparks(pos, this.tmpNorm, this.tmpSide, this.tmpUp, 0xf2c57c, 0x91887c, heavy ? 7 : 5, true);
    } else if (kind === 'brick') {
      const chipHex = accentColor ?? 0xc8894b;
      const puffCount = this.quality === 'low' ? 1 : 2;
      for (let i = 0; i < puffCount; i++) {
        this.tmpDir
          .copy(this.tmpNorm)
          .multiplyScalar(0.9 + this.rand() * 0.85)
          .addScaledVector(this.tmpSide, (this.rand() - 0.5) * 0.8)
          .addScaledVector(this.tmpUp, (this.rand() - 0.5) * 0.7);
        this.tmpDir.y += 0.55;
        this.tmpColor.setHex(0xa89f92).lerp(this.tmpColorB.setHex(chipHex), 0.25);
        this.spawnSmokePuff(
          pos,
          this.tmpDir,
          this.tmpColor.getHex(),
          0.18,
          heavy ? 0.74 : 0.58 + this.rand() * 0.16,
          0.34,
          0.55 + this.rand() * 0.25,
        );
      }
      this.spawnDirectionalSparks(pos, this.tmpNorm, this.tmpSide, this.tmpUp, 0xf2c57c, chipHex, heavy ? 8 : 6, true);
    } else if (kind === 'headshot') {
      this.spawnDirectionalSparks(pos, this.tmpNorm, this.tmpSide, this.tmpUp, 0xffcf56, 0xfff3d6, 8, false);
    } else {
      // armor hit: hot cream sparks + subtle muted cyan glint
      this.spawnDirectionalSparks(pos, this.tmpNorm, this.tmpSide, this.tmpUp, 0xfff3d6, 0x6cb5c8, 6, false);
    }
  }

  private spawnDecal(pos: THREE.Vector3, normal: THREE.Vector3, heavy: boolean): void {
    const cap = this.getDecalCap();
    const idx = this.decalCursor % cap;
    this.decalCursor = (this.decalCursor + 1) % cap;

    const slot = this.decals[idx];
    slot.active = true;
    slot.age = 0;
    slot.life = this.quality === 'low' ? 4.5 : 8.0;
    slot.mat.opacity = 0.88;
    slot.mesh.position.copy(pos).addScaledVector(normal, 0.015);
    this.tmpLook.copy(slot.mesh.position).add(normal);
    slot.mesh.lookAt(this.tmpLook);
    slot.mesh.rotateZ(this.rand() * Math.PI * 2);
    slot.mesh.scale.setScalar(heavy ? 1.38 : 0.85 + this.rand() * 0.38);
    slot.mesh.visible = true;
  }

  private spawnSmokePuff(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    color: number,
    startScale: number,
    endScale: number,
    opacity: number,
    life: number,
  ): void {
    const slot = this.smokes[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % SMOKE_POOL_SIZE;

    slot.active = true;
    slot.age = 0;
    slot.life = life;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.baseOpacity = opacity;
    slot.roll = this.rand() * Math.PI * 2;
    slot.vel.copy(vel);
    slot.mat.color.setHex(color);
    slot.mat.opacity = opacity;
    slot.mesh.position.copy(pos);
    slot.mesh.scale.setScalar(startScale);
    slot.mesh.visible = true;
  }

  private spawnDirectionalSparks(
    pos: THREE.Vector3,
    normal: THREE.Vector3,
    side: THREE.Vector3,
    up: THREE.Vector3,
    sparkColor: number,
    secondaryColor: number,
    count: number,
    allowChips: boolean,
  ): void {
    let spawned = 0;
    for (let tries = 0; tries < SPARK_POOL_SIZE && spawned < count; tries++) {
      const idx = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % SPARK_POOL_SIZE;
      const s = this.sparks[idx];
      if (!allowChips && s.isChip) continue;

      s.active = true;
      s.age = 0;
      const isSecondary = !s.isChip && spawned % 3 === 1;
      if (s.isChip) {
        s.life = 0.52 + this.rand() * 0.28;
        s.baseScale = 0.72 + this.rand() * 0.62;
        s.mat.color.setHex(secondaryColor);
        const speed = 2.6 + this.rand() * 3.8;
        s.vel
          .copy(normal)
          .multiplyScalar(speed)
          .addScaledVector(side, (this.rand() - 0.5) * 4.8)
          .addScaledVector(up, (this.rand() - 0.5) * 4.2);
        s.vel.y += 1.6;
        s.mesh.rotation.set(this.rand() * 3, this.rand() * 3, this.rand() * 3);
      } else {
        s.life = 0.16 + this.rand() * 0.14;
        s.baseScale = 0.75 + this.rand() * 0.55;
        const hex = isSecondary ? secondaryColor : sparkColor;
        if ('emissive' in s.mat) {
          s.mat.emissive.setHex(hex);
        } else {
          s.mat.color.setHex(hex);
        }
        const speed = 3.5 + this.rand() * 5.0;
        s.vel
          .copy(normal)
          .multiplyScalar(speed)
          .addScaledVector(side, (this.rand() - 0.5) * 6.5)
          .addScaledVector(up, (this.rand() - 0.5) * 6.5);
      }
      s.mat.opacity = 1;
      s.mesh.position.copy(pos);
      if (!s.isChip) {
        this.tmpLook.copy(pos).add(s.vel);
        s.mesh.lookAt(this.tmpLook);
      }
      s.mesh.scale.setScalar(s.baseScale);
      s.mesh.visible = true;
      spawned++;
    }
  }

  /** Backward-compatible spark burst helper (defaults to upward hemisphere). */
  spawnImpactSparks(pos: THREE.Vector3, color: number, count = 6): void {
    this.tmpNorm.set(0, 1, 0);
    this.tmpSide.set(1, 0, 0);
    this.tmpUp.set(0, 0, 1);
    this.spawnDirectionalSparks(pos, this.tmpNorm, this.tmpSide, this.tmpUp, color, color, count, true);
  }

  update(rawDt: number, cameraPos?: THREE.Vector3): void {
    const dt = Math.min(0.05, Math.max(0, rawDt));
    if (dt === 0) return;

    if (this.muzzleLightTimer > 0) {
      this.muzzleLightTimer = Math.max(0, this.muzzleLightTimer - dt);
      if (this.muzzleLightTimer === 0 || this.quality === 'low') {
        this.muzzleLight.intensity = 0;
      } else {
        this.muzzleLight.intensity =
          (this.muzzleLightTimer / Math.max(0.001, this.muzzleLightMaxTimer)) * this.muzzleLightPeak;
      }
    }

    // Traveling kinetic tracers
    for (let i = 0; i < TRACER_POOL_SIZE; i++) {
      const t = this.tracers[i];
      if (!t.active) continue;
      t.age += dt;
      t.travelDist += t.speed * dt;
      const head = Math.min(t.totalDist, t.travelDist);
      const tail = Math.max(0, t.travelDist - t.streakLen);
      if (tail >= t.totalDist || t.age >= t.maxAge) {
        t.active = false;
        t.mesh.visible = false;
        continue;
      }
      const segLen = Math.max(0.18, head - tail);
      t.mesh.position.copy(t.start).addScaledVector(t.dir, (head + tail) * 0.5);
      this.tmpLook.copy(t.start).addScaledVector(t.dir, head + 1);
      t.mesh.lookAt(this.tmpLook);
      t.mesh.scale.set(1, 1, segLen);
      const tailFade = 1 - tail / Math.max(0.01, t.totalDist);
      t.mat.opacity = 0.92 * Math.max(0.12, tailFade);
    }

    // Layered muzzle flashes
    for (let i = 0; i < FLASH_POOL_SIZE; i++) {
      const f = this.flashes[i];
      if (!f.active) continue;
      f.age += dt;
      if (f.age >= f.life) {
        f.active = false;
        f.group.visible = false;
      } else {
        const k = 1 - f.age / f.life;
        f.outerMat.opacity = k * 0.95;
        f.coreMat.opacity = k;
        f.group.scale.setScalar(f.baseScale * (0.72 + k * 0.48));
      }
    }

    // Directional sparks & bouncing micro-chips
    for (let i = 0; i < SPARK_POOL_SIZE; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      s.vel.y -= (s.isChip ? 19.5 : 11.0) * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      const k = 1 - s.age / s.life;
      if (s.isChip) {
        if (s.mesh.position.y < 0.05) {
          s.mesh.position.y = 0.05;
          s.vel.y = Math.abs(s.vel.y) * 0.4;
          s.vel.x *= 0.72;
          s.vel.z *= 0.72;
        }
        s.mesh.rotation.x += dt * 12;
        s.mesh.rotation.y += dt * 10;
        s.mat.opacity = Math.min(1, k * 1.4);
        s.mesh.scale.setScalar(s.baseScale * Math.min(1, k * 2.2));
      } else {
        if (s.vel.lengthSq() > 1e-4) {
          this.tmpLook.copy(s.mesh.position).add(s.vel);
          s.mesh.lookAt(this.tmpLook);
        }
        s.mat.opacity = k;
        s.mesh.scale.set(k * s.baseScale, k * s.baseScale, (0.45 + 0.55 * k) * s.baseScale);
      }
    }

    // Concrete scorch decals
    for (let i = 0; i < DECAL_POOL_SIZE; i++) {
      const d = this.decals[i];
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.life) {
        d.active = false;
        d.mesh.visible = false;
      } else {
        const remain = d.life - d.age;
        d.mat.opacity = remain < 1.5 ? 0.88 * (remain / 1.5) : 0.88;
      }
    }

    // Expanding dust / smoke billboards
    for (let i = 0; i < SMOKE_POOL_SIZE; i++) {
      const sm = this.smokes[i];
      if (!sm.active) continue;
      sm.age += dt;
      if (sm.age >= sm.life) {
        sm.active = false;
        sm.mesh.visible = false;
        continue;
      }
      const p = sm.age / sm.life;
      const easeOut = 1 - (1 - p) * (1 - p);
      sm.mesh.position.addScaledVector(sm.vel, dt);
      sm.vel.multiplyScalar(Math.max(0, 1 - dt * 2.6));
      const scale = sm.startScale + (sm.endScale - sm.startScale) * easeOut;
      sm.mesh.scale.setScalar(scale);
      sm.mat.opacity = sm.baseOpacity * (1 - p) * Math.min(1, p * 5.0);
      if (cameraPos) {
        sm.mesh.lookAt(cameraPos);
      } else {
        sm.mesh.rotation.set(0, 0, 0);
      }
      sm.mesh.rotateZ(sm.roll + p * 0.4);
    }

    // Physical spinning shell casings & shotgun hulls (InstancedMesh)
    if (this.activeShellCount > 0) {
      let dirty = false;
      for (let i = 0; i < SHELL_POOL_SIZE; i++) {
        const sh = this.shells[i];
        if (!sh.active) continue;
        sh.age += dt;
        if (sh.age >= sh.life) {
          sh.active = false;
          this.activeShellCount--;
          this.tmpScale.set(0, 0, 0);
          this.tmpQuat.identity();
          this.tmpPos.set(0, -100, 0);
          this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          this.shellMesh.setMatrixAt(i, this.tmpMatrix);
          dirty = true;
          continue;
        }

        if (!sh.settled) {
          sh.vel.y -= 17.5 * dt;
          sh.pos.addScaledVector(sh.vel, dt);
          sh.rot.x += sh.angVel.x * dt;
          sh.rot.y += sh.angVel.y * dt;
          sh.rot.z += sh.angVel.z * dt;

          if (sh.pos.y <= 0.018) {
            sh.pos.y = 0.018;
            if (Math.abs(sh.vel.y) < 0.35) {
              sh.vel.set(0, 0, 0);
              sh.angVel.set(0, 0, 0);
              sh.rot.x = Math.PI * 0.5;
              sh.rot.z = 0;
              sh.settled = true;
            } else {
              sh.vel.y = Math.abs(sh.vel.y) * 0.42;
              sh.vel.x *= 0.62;
              sh.vel.z *= 0.62;
              sh.angVel.multiplyScalar(0.55);
            }
          }
        }

        const remain = sh.life - sh.age;
        const scaleMult = remain < 0.35 ? Math.max(0.01, remain / 0.35) : 1.0;
        if (!sh.settled || remain < 0.35) {
          this.writeShellMatrix(i, sh, scaleMult);
          dirty = true;
        }
      }
      if (dirty || this.shellsDirty) {
        this.shellMesh.instanceMatrix.needsUpdate = true;
        this.shellsDirty = false;
      }
    } else if (this.shellsDirty) {
      this.shellMesh.instanceMatrix.needsUpdate = true;
      this.shellsDirty = false;
    }
  }

  getActiveCounts(): {
    tracers: number;
    flashes: number;
    sparks: number;
    decals: number;
    smoke: number;
    shells: number;
  } {
    let tracers = 0;
    let flashes = 0;
    let sparks = 0;
    let decals = 0;
    let smoke = 0;
    for (let i = 0; i < TRACER_POOL_SIZE; i++) if (this.tracers[i].active) tracers++;
    for (let i = 0; i < FLASH_POOL_SIZE; i++) if (this.flashes[i].active) flashes++;
    for (let i = 0; i < SPARK_POOL_SIZE; i++) if (this.sparks[i].active) sparks++;
    for (let i = 0; i < DECAL_POOL_SIZE; i++) if (this.decals[i].active) decals++;
    for (let i = 0; i < SMOKE_POOL_SIZE; i++) if (this.smokes[i].active) smoke++;
    return { tracers, flashes, sparks, decals, smoke, shells: this.activeShellCount };
  }

  clear(): void {
    this.muzzleLightTimer = 0;
    this.muzzleLight.intensity = 0;
    for (const t of this.tracers) {
      t.active = false;
      t.mesh.visible = false;
    }
    for (const f of this.flashes) {
      f.active = false;
      f.group.visible = false;
    }
    for (const s of this.sparks) {
      s.active = false;
      s.mesh.visible = false;
    }
    for (const d of this.decals) {
      d.active = false;
      d.mesh.visible = false;
    }
    for (const sm of this.smokes) {
      sm.active = false;
      sm.mesh.visible = false;
    }
    this.tmpScale.set(0, 0, 0);
    this.tmpQuat.identity();
    this.tmpPos.set(0, -100, 0);
    this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
    for (let i = 0; i < SHELL_POOL_SIZE; i++) {
      this.shells[i].active = false;
      this.shells[i].settled = false;
      this.shellMesh.setMatrixAt(i, this.tmpMatrix);
    }
    this.activeShellCount = 0;
    this.shellMesh.instanceMatrix.needsUpdate = true;
    this.shellsDirty = false;
    this.decalCursor = 0;
    this.smokeCursor = 0;
    this.shellCursor = 0;
    this.sparkCursor = 0;
    this.flashCursor = 0;
    this.tracerCursor = 0;
  }

  dispose(): void {
    this.clear();
    for (const t of this.tracers) t.mat.dispose();
    for (const f of this.flashes) {
      f.outerMat.dispose();
      f.coreMat.dispose();
    }
    for (const s of this.sparks) s.mat.dispose();
    for (const d of this.decals) d.mat.dispose();
    for (const sm of this.smokes) sm.mat.dispose();
    this.tracerGeom.dispose();
    this.flashPlaneGeom.dispose();
    this.flashLongGeom.dispose();
    this.flashConeGeom.dispose();
    this.sparkGeom.dispose();
    this.chipGeom.dispose();
    this.decalGeom.dispose();
    this.smokeGeom.dispose();
    this.shellGeom.dispose();
    this.shellMat.dispose();
    this.shellMesh.dispose();
    this.textures.dispose();
  }
}

function isCoolTint(hex: number): boolean {
  const r = (hex >> 16) & 0xff;
  const g = (hex >> 8) & 0xff;
  const b = hex & 0xff;
  return b > r + 24 && b >= g;
}
