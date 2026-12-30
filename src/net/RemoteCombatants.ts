import * as THREE from 'three/webgpu';
import type { AssetLibrary } from '../assets/AssetLibrary.ts';
import type { BrickBuilder } from '../bricks/BrickBuilder.ts';
import type { PlasticPalette } from '../bricks/PlasticPalette.ts';
import type { Vec3 } from '../core/Types.ts';
import { BlockCharacterMesh } from '../entities/BlockCharacterMesh.ts';
import type { DebrisPhysics } from '../physics/DebrisPhysics.ts';
import { NET_CONFIG, type NetCombatantSnapshot } from '../shared/Protocol.ts';

interface RemoteEntry {
  id: string;
  mesh: BlockCharacterMesh;
  buffer: { time: number; state: NetCombatantSnapshot }[];
  latest: NetCombatantSnapshot;
  lastFlashSeq: number;
  wasAlive: boolean;
  recentlyHitTimer: number;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Renders remote human players and server-side bots smoothly using a serverTime-indexed
 * 100 ms interpolation buffer with bounded 100 ms extrapolation under packet jitter.
 */
export class RemoteCombatants {
  readonly root = new THREE.Group();
  private entries = new Map<string, RemoteEntry>();
  private brickBuilder: BrickBuilder;
  private palette: PlasticPalette;
  private assets: AssetLibrary | null = null;
  private nightVisibilityBoost = false;
  private scratchPos: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(brickBuilder: BrickBuilder, palette: PlasticPalette) {
    this.brickBuilder = brickBuilder;
    this.palette = palette;
  }

  setAssetLibrary(assets: AssetLibrary): void {
    this.assets = assets;
    if (!assets.getMeshyCharacter('red') && !assets.getMeshyCharacter('blue')) return;
    // Upgrade any already-spawned remote fallback meshes to the rigged Meshy soldiers.
    for (const entry of this.entries.values()) {
      if (entry.mesh.isUsingMeshyRig()) continue;
      this.root.remove(entry.mesh.root);
      entry.mesh.dispose();
      const st = entry.latest;
      const nextMesh = new BlockCharacterMesh(
        st.team,
        st.weaponId,
        this.brickBuilder,
        this.palette,
        assets,
      );
      nextMesh.setEvolutionVisual(st.evolution);
      nextMesh.setNightRimBoost(this.nightVisibilityBoost);
      nextMesh.updateVisual(0.016, st.pos, st.yaw, 0, { aimPitch: st.pitch });
      entry.mesh = nextMesh;
      this.root.add(nextMesh.root);
    }
  }

  setNightVisibilityBoost(enabled: boolean): void {
    this.nightVisibilityBoost = enabled;
    for (const entry of this.entries.values()) {
      entry.mesh.setNightRimBoost(enabled);
    }
  }

  pushSnapshot(
    players: NetCombatantSnapshot[],
    localId: string,
    debris: DebrisPhysics,
    serverTimeMs: number,
  ): void {
    const seen = new Set<string>();

    for (const p of players) {
      if (p.id === localId) continue;
      seen.add(p.id);

      let entry = this.entries.get(p.id);
      if (!entry) {
        const mesh = new BlockCharacterMesh(p.team, p.weaponId, this.brickBuilder, this.palette, this.assets ?? undefined);
        mesh.setEvolutionVisual(p.evolution);
        mesh.setNightRimBoost(this.nightVisibilityBoost);
        this.root.add(mesh.root);
        entry = {
          id: p.id,
          mesh,
          buffer: [],
          latest: p,
          lastFlashSeq: p.hitFlashSeq,
          wasAlive: p.alive,
          recentlyHitTimer: 0,
        };
        this.entries.set(p.id, entry);
      }

      if (p.hitFlashSeq !== entry.lastFlashSeq) {
        entry.lastFlashSeq = p.hitFlashSeq;
        entry.recentlyHitTimer = 1.6;
        entry.mesh.triggerHitFlash(false);
      }

      if (entry.wasAlive && !p.alive) {
        entry.mesh.triggerDeath();
        debris.spawnBrickBurst(
          { x: p.pos.x, y: p.pos.y + 0.9, z: p.pos.z },
          18,
          p.team === 'red' ? 'red' : 'royalBlue',
          7.5,
        );
      } else if (!entry.wasAlive && p.alive) {
        entry.mesh.resetAlive();
      }
      entry.wasAlive = p.alive;
      entry.latest = p;
      entry.mesh.root.visible = true;
      entry.mesh.setWeapon(p.weaponId, this.brickBuilder);
      entry.mesh.setEvolutionVisual(p.evolution);

      const last = entry.buffer[entry.buffer.length - 1];
      if (!last || serverTimeMs >= last.time) {
        entry.buffer.push({ time: serverTimeMs, state: p });
        while (entry.buffer.length > 10) entry.buffer.shift();
      }
    }

    for (const [id, entry] of this.entries) {
      if (!seen.has(id)) {
        entry.mesh.dispose();
        this.root.remove(entry.mesh.root);
        this.entries.delete(id);
      }
    }
  }

  update(dt: number, estimatedServerTimeMs: number): void {
    const renderTime = estimatedServerTimeMs - NET_CONFIG.INTERPOLATION_DELAY_MS;

    for (const entry of this.entries.values()) {
      entry.recentlyHitTimer = Math.max(0, entry.recentlyHitTimer - dt);
      const buf = entry.buffer;
      if (!entry.latest.alive || buf.length === 0) {
        if (!entry.latest.alive) {
          entry.mesh.updateVisual(dt, entry.latest.pos, entry.latest.yaw, 0);
        }
        continue;
      }

      const last = buf[buf.length - 1];
      if (renderTime >= last.time) {
        // Bounded velocity extrapolation (up to 100 ms) so jitter doesn't freeze rivals.
        const extSec = Math.min(0.1, Math.max(0, (renderTime - last.time) / 1000));
        this.scratchPos.x = last.state.pos.x + last.state.vel.x * extSec;
        this.scratchPos.y = last.state.pos.y + last.state.vel.y * extSec;
        this.scratchPos.z = last.state.pos.z + last.state.vel.z * extSec;
        const speed = Math.hypot(last.state.vel.x, last.state.vel.z);
        const sinY = Math.sin(last.state.yaw);
        const cosY = Math.cos(last.state.yaw);
        const localFwd = -last.state.vel.x * sinY - last.state.vel.z * cosY;
        const localRight = last.state.vel.x * cosY - last.state.vel.z * sinY;
        entry.mesh.updateVisual(dt, this.scratchPos, last.state.yaw, speed, {
          grounded: last.state.grounded,
          crouching: last.state.sliding || last.state.height < 1.5,
          sliding: last.state.sliding,
          sprinting: last.state.sprinting,
          velY: last.state.vel.y,
          localFwd,
          localRight,
          aimPitch: last.state.pitch,
        });
        continue;
      }

      let older = buf[0];
      let newer = last;
      for (let i = 0; i < buf.length - 1; i++) {
        if (buf[i].time <= renderTime && buf[i + 1].time >= renderTime) {
          older = buf[i];
          newer = buf[i + 1];
          break;
        }
      }

      const span = Math.max(1, newer.time - older.time);
      const t = Math.max(0, Math.min(1, (renderTime - older.time) / span));
      this.scratchPos.x = older.state.pos.x + (newer.state.pos.x - older.state.pos.x) * t;
      this.scratchPos.y = older.state.pos.y + (newer.state.pos.y - older.state.pos.y) * t;
      this.scratchPos.z = older.state.pos.z + (newer.state.pos.z - older.state.pos.z) * t;
      const yaw = lerpAngle(older.state.yaw, newer.state.yaw, t);
      const speed = Math.hypot(newer.state.vel.x, newer.state.vel.z);
      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);
      const localFwd = -newer.state.vel.x * sinY - newer.state.vel.z * cosY;
      const localRight = newer.state.vel.x * cosY - newer.state.vel.z * sinY;
      entry.mesh.updateVisual(dt, this.scratchPos, yaw, speed, {
        grounded: newer.state.grounded,
        crouching: newer.state.sliding || newer.state.height < 1.5,
        sliding: newer.state.sliding,
        sprinting: newer.state.sprinting,
        velY: newer.state.vel.y,
        localFwd,
        localRight,
        aimPitch: lerpAngle(older.state.pitch, newer.state.pitch, t),
      });
    }
  }

  triggerShoot(id: string): void {
    this.entries.get(id)?.mesh.triggerShoot();
  }

  getMuzzleWorldPos(id: string): THREE.Vector3 | null {
    const entry = this.entries.get(id);
    if (!entry) return null;
    return entry.mesh.getMuzzleWorldPos();
  }

  getAll(): RemoteEntry[] {
    return Array.from(this.entries.values());
  }

  clear(): void {
    for (const entry of this.entries.values()) {
      entry.mesh.dispose();
    }
    this.entries.clear();
    this.root.clear();
  }
}
