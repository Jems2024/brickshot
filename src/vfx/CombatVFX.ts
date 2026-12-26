import * as THREE from 'three/webgpu';

interface TracerSlot {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
}

interface FlashSlot {
  active: boolean;
  group: THREE.Group;
  outerMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  baseScale: number;
}

interface SparkSlot {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  age: number;
  life: number;
  isChip: boolean;
}

interface SlashEntry {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
}

const TRACER_POOL_SIZE = 28;
const FLASH_POOL_SIZE = 12;
const SPARK_POOL_SIZE = 96;
const SLASH_POOL_SIZE = 6;

/**
 * Zero-churn pooled combat VFX designed for WebGPU stability at 60-120 FPS:
 * 3D crossed-star muzzle flashes + dynamic point light, additive energy tracers,
 * bouncing voxel micro-chips, glowing neon sparks, and sword slash arcs.
 */
export class CombatVFX {
  readonly root = new THREE.Group();
  private tracers: TracerSlot[] = [];
  private flashes: FlashSlot[] = [];
  private sparks: SparkSlot[] = [];
  private slashes: SlashEntry[] = [];

  private muzzleLight = new THREE.PointLight(0xffb703, 0, 9.5);
  private muzzleLightTimer = 0;

  private unitCyl = new THREE.CylinderGeometry(0.022, 0.022, 1, 6);
  private sparkGeom = new THREE.BoxGeometry(0.085, 0.085, 0.085);
  private chipGeom = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  private slashGeom = new THREE.RingGeometry(0.65, 1.55, 18, 1, -Math.PI * 0.42, Math.PI * 0.84);
  private tmpDir = new THREE.Vector3();
  private tmpLook = new THREE.Vector3();

  constructor() {
    this.unitCyl.rotateX(Math.PI / 2);
    this.root.add(this.muzzleLight);

    // Pre-allocate tracer pool.
    for (let i = 0; i < TRACER_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x00f2fe,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.unitCyl, mat);
      mesh.visible = false;
      this.root.add(mesh);
      this.tracers.push({ active: false, mesh, mat, age: 0, life: 0.09 });
    }

    // Pre-allocate 3D crossed-star muzzle flash pool.
    const spikeGeom = new THREE.PlaneGeometry(0.42, 0.11);
    const coreGeom = new THREE.OctahedronGeometry(0.10, 0);
    for (let i = 0; i < FLASH_POOL_SIZE; i++) {
      const group = new THREE.Group();
      const outerMat = new THREE.MeshBasicMaterial({
        color: 0xff9e00,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xfff8d6,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const s1 = new THREE.Mesh(spikeGeom, outerMat);
      const s2 = new THREE.Mesh(spikeGeom, outerMat);
      s2.rotation.z = Math.PI * 0.5;
      const s3 = new THREE.Mesh(spikeGeom, outerMat);
      s3.rotation.y = Math.PI * 0.5;
      s3.rotation.z = Math.PI * 0.25;
      const core = new THREE.Mesh(coreGeom, coreMat);
      core.scale.set(0.9, 0.9, 1.9);

      group.add(s1, s2, s3, core);
      group.visible = false;
      this.root.add(group);
      this.flashes.push({ active: false, group, outerMat, coreMat, age: 0, life: 0.055, baseScale: 1 });
    }

    // Pre-allocate impact spark & voxel chip pool.
    for (let i = 0; i < SPARK_POOL_SIZE; i++) {
      const isChip = i % 3 === 0;
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: isChip ? THREE.NormalBlending : THREE.AdditiveBlending,
        depthWrite: isChip,
      });
      const mesh = new THREE.Mesh(isChip ? this.chipGeom : this.sparkGeom, mat);
      mesh.visible = false;
      this.root.add(mesh);
      this.sparks.push({ active: false, mesh, mat, vel: new THREE.Vector3(), age: 0, life: 0.35, isChip });
    }

    // Pre-allocate pooled sword slash arcs (zero per-swing material churn).
    for (let i = 0; i < SLASH_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x84cc16,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.slashGeom, mat);
      mesh.visible = false;
      this.root.add(mesh);
      this.slashes.push({ active: false, mesh, mat, age: 0, life: 0.22 });
    }
  }

  spawnTracer(start: THREE.Vector3, end: THREE.Vector3, color: number, life = 0.09): void {
    const slot = this.tracers.find((t) => !t.active);
    if (!slot) return;
    this.tmpDir.subVectors(end, start);
    const len = Math.max(0.2, this.tmpDir.length());
    slot.active = true;
    slot.age = 0;
    slot.life = life;
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.95;
    slot.mesh.position.copy(start).addScaledVector(this.tmpDir, 0.5);
    slot.mesh.lookAt(end);
    slot.mesh.scale.set(1.2, 1.2, len);
    slot.mesh.visible = true;
  }

  flashMuzzle(worldPos: THREE.Vector3, color: number, forwardDir?: THREE.Vector3): void {
    this.muzzleLight.position.copy(worldPos);
    this.muzzleLight.color.setHex(color);
    this.muzzleLight.intensity = 9.0;
    this.muzzleLightTimer = 0.06;

    const slot = this.flashes.find((f) => !f.active);
    if (!slot) return;
    slot.active = true;
    slot.age = 0;
    slot.life = 0.055;
    slot.baseScale = 0.85 + Math.random() * 0.45;
    slot.outerMat.color.setHex(color === 0x26b7e8 || color === 0x22e8ff ? 0x00f2fe : 0xff9e00);
    slot.outerMat.opacity = 0.95;
    slot.coreMat.opacity = 1.0;
    slot.group.position.copy(worldPos);
    if (forwardDir) {
      this.tmpLook.copy(worldPos).add(forwardDir);
      slot.group.lookAt(this.tmpLook);
    }
    slot.group.rotateZ(Math.random() * Math.PI);
    slot.group.scale.setScalar(slot.baseScale);
    slot.group.visible = true;
  }

  spawnImpactSparks(pos: THREE.Vector3, color: number, count = 6): void {
    let spawned = 0;
    for (let i = 0; i < SPARK_POOL_SIZE && spawned < count; i++) {
      const s = this.sparks[i];
      if (s.active) continue;
      s.active = true;
      s.age = 0;
      s.life = s.isChip ? 0.58 + Math.random() * 0.28 : 0.24 + Math.random() * 0.16;
      s.mat.color.setHex(s.isChip && color === 0xe2e8f0 ? 0xf95d12 : color);
      s.mat.opacity = 1;
      s.mesh.position.copy(pos);
      s.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      s.mesh.scale.setScalar(s.isChip ? 0.75 + Math.random() * 0.65 : 1.0);
      s.vel.set(
        (Math.random() - 0.5) * (s.isChip ? 8.5 : 12.5),
        2.6 + Math.random() * 6.5,
        (Math.random() - 0.5) * (s.isChip ? 8.5 : 12.5),
      );
      s.mesh.visible = true;
      spawned++;
    }
  }

  spawnSlashArc(origin: THREE.Vector3, forward: THREE.Vector3, range: number, color: number): void {
    const slot = this.slashes.find((s) => !s.active) ?? this.slashes[0];
    if (!slot) return;
    slot.active = true;
    slot.age = 0;
    slot.life = 0.22;
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.9;
    slot.mesh.position.copy(origin).addScaledVector(forward, range * 0.45);
    slot.mesh.position.y -= 0.12;
    this.tmpLook.copy(origin).addScaledVector(forward, 10);
    slot.mesh.lookAt(this.tmpLook);
    slot.mesh.rotateX(Math.PI * 0.48);
    slot.mesh.rotateZ(-0.25);
    slot.mesh.scale.setScalar(range * 0.42);
    slot.mesh.visible = true;
  }

  update(dt: number): void {
    if (this.muzzleLightTimer > 0) {
      this.muzzleLightTimer = Math.max(0, this.muzzleLightTimer - dt);
      if (this.muzzleLightTimer === 0) this.muzzleLight.intensity = 0;
    }

    for (let i = 0; i < TRACER_POOL_SIZE; i++) {
      const t = this.tracers[i];
      if (!t.active) continue;
      t.age += dt;
      if (t.age >= t.life) {
        t.active = false;
        t.mesh.visible = false;
      } else {
        t.mat.opacity = (1 - t.age / t.life) * 0.95;
      }
    }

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
        f.group.scale.setScalar(f.baseScale * (0.7 + k * 0.5));
      }
    }

    for (let i = 0; i < SPARK_POOL_SIZE; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }

      s.vel.y -= 19.5 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      if (s.isChip && s.mesh.position.y < 0.08) {
        s.mesh.position.y = 0.08;
        s.vel.y = Math.abs(s.vel.y) * 0.42;
        s.vel.x *= 0.72;
        s.vel.z *= 0.72;
      }
      s.mesh.rotation.x += dt * 13;
      s.mesh.rotation.y += dt * 11;
      const k = 1 - s.age / s.life;
      s.mat.opacity = k;
      if (!s.isChip) s.mesh.scale.setScalar(k);
    }

    for (let i = 0; i < SLASH_POOL_SIZE; i++) {
      const s = this.slashes[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        s.mesh.visible = false;
      } else {
        const k = 1 - s.age / s.life;
        s.mat.opacity = k * 0.9;
        s.mesh.rotateZ(dt * 8.5);
      }
    }
  }
}
