import type { PlasticColorName, TeamId, Vec3, WeaponEvolutionLevel, WeaponId } from './Types.ts';

export interface GameEvents {
  shot: { weaponId: WeaponId; isPlayer: boolean; evolution?: WeaponEvolutionLevel; position?: Vec3 };
  hit: { headshot: boolean; kill: boolean; distance: number; cracked?: boolean; amount?: number; point?: Vec3 };
  kill: {
    killerId: string;
    killerName: string;
    killerTeam: TeamId;
    victimId: string;
    victimName: string;
    victimTeam: TeamId;
    weaponId: WeaponId;
    headshot: boolean;
  };
  reloadStart: { weaponId: WeaponId; isDry?: boolean };
  reloadMagOut: { weaponId: WeaponId };
  reloadMagIn: { weaponId: WeaponId; isDry?: boolean };
  reloadBoltRack: { weaponId: WeaponId };
  reloadComplete: { weaponId: WeaponId; isDry?: boolean };
  weaponCycle: { weaponId: WeaponId; kind: 'pump' | 'bolt' };
  cubePickup: { entityId: string; totalCubes: number; isPlayer: boolean };
  weaponEvolve: { weaponId: WeaponId; level: WeaponEvolutionLevel; isPlayer: boolean };
  weaponDowngrade: {
    weaponId: WeaponId;
    prevLevel: WeaponEvolutionLevel;
    level: WeaponEvolutionLevel;
    keptTier: boolean;
    isPlayer: boolean;
  };
  brickBreak: { brickId: number; position: Vec3; color: PlasticColorName };
  brickBounce: { intensity: number };
  playerDamage: { amount: number; fromPos: Vec3 };
  footstep: { sprint: boolean; slide: boolean };
  slideCancel: { speed: number };
  adsChange: { active: boolean; weaponId: WeaponId };
  meleeSwing: { weaponId: WeaponId };
  meleeHit: { target: 'enemy' | 'brick' | 'wall'; kill?: boolean };
  matchEnd: { winnerTeam: TeamId | 'draw' | null; playerWon: boolean };
}

type Listener<T> = (payload: T) => void;

export class EventBus {
  private listeners = new Map<keyof GameEvents, Set<Listener<unknown>>>();

  on<K extends keyof GameEvents>(event: K, cb: Listener<GameEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(cb as Listener<unknown>);
    return () => {
      set?.delete(cb as Listener<unknown>);
    };
  }

  emit<K extends keyof GameEvents>(event: K, payload: GameEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const cb of set) {
      (cb as Listener<GameEvents[K]>)(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
