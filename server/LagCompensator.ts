import type { TeamId, Vec3 } from '../src/core/Types.ts';
import { NET_CONFIG } from '../src/shared/Protocol.ts';

export interface PoseSample {
  time: number;
  pos: Vec3;
  height: number;
  alive: boolean;
  team: TeamId;
  spawnInvuln: number;
}

export interface ServerRayCombatantHit {
  hit: boolean;
  headshot: boolean;
  distance: number;
  point: Vec3;
}

/**
 * Pure server-side Lag Compensation buffer (Valve Source style):
 * Retains ~1.2s of historical combatant transforms so hitscan shots can rewind
 * rival hitboxes to match what the shooter saw on screen (clamped to 400ms).
 */
export class LagCompensator {
  private history = new Map<string, PoseSample[]>();

  record(id: string, sample: PoseSample): void {
    let buf = this.history.get(id);
    if (!buf) {
      buf = [];
      this.history.set(id, buf);
    }
    buf.push({
      time: sample.time,
      pos: { x: sample.pos.x, y: sample.pos.y, z: sample.pos.z },
      height: sample.height,
      alive: sample.alive,
      team: sample.team,
      spawnInvuln: sample.spawnInvuln,
    });
    const oldest = sample.time - NET_CONFIG.HISTORY_RETENTION_MS;
    while (buf.length > 1 && buf[0].time < oldest) {
      buf.shift();
    }
  }

  delete(id: string): void {
    this.history.delete(id);
  }

  resolveShotTime(clientShotServerTime: number, serverNow: number): number {
    if (!Number.isFinite(clientShotServerTime)) return serverNow;
    return Math.max(serverNow - NET_CONFIG.LAG_COMP_WINDOW_MS, Math.min(serverNow, clientShotServerTime));
  }

  getRewoundPose(id: string, targetTime: number): PoseSample | null {
    const buf = this.history.get(id);
    if (!buf || buf.length === 0) return null;

    if (targetTime <= buf[0].time) return buf[0];
    const last = buf[buf.length - 1];
    if (targetTime >= last.time) return last;

    for (let i = buf.length - 2; i >= 0; i--) {
      const a = buf[i];
      const b = buf[i + 1];
      if (a.time <= targetTime && b.time >= targetTime) {
        const span = Math.max(1, b.time - a.time);
        const t = (targetTime - a.time) / span;
        return {
          time: targetTime,
          pos: {
            x: a.pos.x + (b.pos.x - a.pos.x) * t,
            y: a.pos.y + (b.pos.y - a.pos.y) * t,
            z: a.pos.z + (b.pos.z - a.pos.z) * t,
          },
          height: a.height + (b.height - a.height) * t,
          alive: a.alive && b.alive,
          team: b.team,
          spawnInvuln: Math.max(a.spawnInvuln, b.spawnInvuln),
        };
      }
    }
    return last;
  }
}

/** Pure math ray-vs-combatant test mirroring BlockCharacterMesh.raycastCharacter 1:1. */
export function serverRaycastCombatant(
  origin: Vec3,
  dir: Vec3,
  maxDist: number,
  pos: Vec3,
  height: number,
): ServerRayCombatantHit {
  const headY = pos.y + height - 0.24;
  const headRadius = 0.29;
  const ocx = origin.x - pos.x;
  const ocy = origin.y - headY;
  const ocz = origin.z - pos.z;
  const b = ocx * dir.x + ocy * dir.y + ocz * dir.z;
  const c = ocx * ocx + ocy * ocy + ocz * ocz - headRadius * headRadius;
  const disc = b * b - c;
  if (disc >= 0) {
    const t = -b - Math.sqrt(disc);
    if (t >= 0 && t <= maxDist) {
      return {
        hit: true,
        headshot: true,
        distance: t,
        point: { x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t },
      };
    }
  }

  const halfW = 0.42;
  const minX = pos.x - halfW;
  const maxX = pos.x + halfW;
  const minY = pos.y;
  const maxY = pos.y + height - 0.44;
  const minZ = pos.z - halfW;
  const maxZ = pos.z + halfW;

  const invX = Math.abs(dir.x) > 1e-8 ? 1 / dir.x : Infinity;
  const invY = Math.abs(dir.y) > 1e-8 ? 1 / dir.y : Infinity;
  const invZ = Math.abs(dir.z) > 1e-8 ? 1 / dir.z : Infinity;

  const tx1 = (minX - origin.x) * invX;
  const tx2 = (maxX - origin.x) * invX;
  const ty1 = (minY - origin.y) * invY;
  const ty2 = (maxY - origin.y) * invY;
  const tz1 = (minZ - origin.z) * invZ;
  const tz2 = (maxZ - origin.z) * invZ;

  const tmin = Math.max(Math.min(tx1, tx2), Math.min(ty1, ty2), Math.min(tz1, tz2));
  const tmax = Math.min(Math.max(tx1, tx2), Math.max(ty1, ty2), Math.max(tz1, tz2));

  if (tmax >= Math.max(0, tmin) && tmin >= 0 && tmin <= maxDist) {
    return {
      hit: true,
      headshot: false,
      distance: tmin,
      point: { x: origin.x + dir.x * tmin, y: origin.y + dir.y * tmin, z: origin.z + dir.z * tmin },
    };
  }

  return { hit: false, headshot: false, distance: maxDist, point: { x: 0, y: 0, z: 0 } };
}
