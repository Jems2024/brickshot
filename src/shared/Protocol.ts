import type {
  Difficulty,
  GameMode,
  LoadoutPair,
  MapId,
  MatchRule,
  PlasticColorName,
  TeamId,
  Vec3,
  WeaponEvolutionLevel,
  WeaponId,
} from '../core/Types.ts';

export const NET_CONFIG = {
  SERVER_TICK_HZ: 30,
  SNAPSHOT_HZ: 20,
  CLIENT_INPUT_HZ: 30,
  INTERPOLATION_DELAY_MS: 100,
  LAG_COMP_WINDOW_MS: 400,
  HISTORY_RETENTION_MS: 1200,
  MAX_ROOMS: 32,
  MAX_PLAYERS_TDM: 8,
  MAX_PLAYERS_FFA: 6,
  EMPTY_ROOM_GRACE_MS: 30_000,
  SCORE_LIMIT: 100,
  TIME_LIMIT_SEC: 300,
} as const;

export function isValidMatchRule(v: unknown): v is MatchRule {
  return v === 'kills' || v === 'time';
}

export const VALID_MAPS: readonly MapId[] = ['neonBlocks', 'cargoShip', 'brickHouse'];

export function isValidMapId(v: unknown): v is MapId {
  return typeof v === 'string' && (VALID_MAPS as readonly string[]).includes(v);
}

export function getMatchRuleLimits(rule: MatchRule): { scoreLimit: number; timeLimitSec: number } {
  return rule === 'time'
    ? { scoreLimit: 0, timeLimitSec: NET_CONFIG.TIME_LIMIT_SEC }
    : { scoreLimit: NET_CONFIG.SCORE_LIMIT, timeLimitSec: 0 };
}

/** A tie for first place has no individual winner, regardless of team or cubes. */
export function getFfaWinnerId(players: Iterable<{ id: string; kills: number }>): string | null {
  let best = -1;
  let winner: string | null = null;
  for (const player of players) {
    if (player.kills > best) {
      best = player.kills;
      winner = player.id;
    } else if (player.kills === best) {
      winner = null;
    }
  }
  return winner;
}

export const VALID_WEAPONS: readonly WeaponId[] = [
  'snap9',
  'eagle50',
  'arcBlaster',
  'brickP90',
  'brick8Rail',
  'ak47',
  'brickPump12',
  'auto12',
  'boltAwp',
  'block50Cal',
];

export const DEFAULT_LOADOUT: LoadoutPair = ['brick8Rail', 'snap9'];

export function isValidWeaponId(v: unknown): v is WeaponId {
  return typeof v === 'string' && (VALID_WEAPONS as readonly string[]).includes(v);
}

export function sanitizeLoadoutPair(raw: unknown): LoadoutPair {
  if (Array.isArray(raw) && raw.length >= 2 && isValidWeaponId(raw[0]) && isValidWeaponId(raw[1])) {
    if (raw[0] !== raw[1]) {
      return [raw[0], raw[1]];
    }
    const fallbackSecond: WeaponId = raw[0] === 'snap9' ? 'brick8Rail' : 'snap9';
    return [raw[0], fallbackSecond];
  }
  return [DEFAULT_LOADOUT[0], DEFAULT_LOADOUT[1]];
}

export function sanitizeCallsign(raw: unknown): string {
  if (typeof raw !== 'string') return `OPERADOR-${Math.floor(10 + Math.random() * 89)}`;
  const cleaned = raw.replace(/[^a-zA-Z0-9 _áéíóúÁÉÍÓÚñÑ-]/g, '').trim().slice(0, 16);
  return cleaned || `OPERADOR-${Math.floor(10 + Math.random() * 89)}`;
}

export function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_ALPHABET[(Math.random() * ROOM_ALPHABET.length) | 0];
  }
  return code;
}

export function isValidTeam(v: unknown): v is TeamId {
  return v === 'red' || v === 'blue';
}

export function isValidMode(v: unknown): v is GameMode {
  return v === 'tdm' || v === 'ffa';
}

export function isValidDifficulty(v: unknown): v is Difficulty {
  return v === 'easy' || v === 'normal' || v === 'veteran';
}

export interface RoomSummary {
  roomCode: string;
  mode: GameMode;
  matchRule?: MatchRule;
  mapId?: MapId;
  difficulty: Difficulty;
  fillBots: boolean;
  humans: number;
  bots: number;
  maxPlayers: number;
  redScore: number;
  blueScore: number;
  timeRemainingSec: number;
}

export interface NetCombatantSnapshot {
  id: string;
  name: string;
  team: TeamId;
  isBot: boolean;
  alive: boolean;
  hp: number;
  maxHp: number;
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  pitch: number;
  eyeHeight: number;
  height: number;
  grounded: boolean;
  sliding: boolean;
  sprinting: boolean;
  weaponId: WeaponId;
  evolution: WeaponEvolutionLevel;
  cubes: number;
  kills: number;
  deaths: number;
  streak: number;
  lastInputSeq: number;
  pingMs: number;
  hitFlashSeq: number;
  respawnTimer: number;
}

export interface NetCubeSnapshot {
  id: number;
  pos: Vec3;
  colorIndex: number;
}

export interface NetInputCommand {
  seq: number;
  dt: number;
  forward: number;
  right: number;
  jump: boolean;
  sprint: boolean;
  crouch: boolean;
  ads: boolean;
  yaw: number;
  pitch: number;
  weaponId: WeaponId;
}

// Client -> Server packets
export type ClientPacket =
  | { type: 'c:list_rooms' }
  | {
      type: 'c:create_room';
      name: string;
      team?: TeamId;
      mode: GameMode;
      matchRule?: MatchRule;
      mapId?: MapId;
      difficulty: Difficulty;
      fillBots: boolean;
      loadout?: LoadoutPair;
      roomCode?: string;
    }
  | {
      type: 'c:join_room';
      roomCode: string;
      name: string;
      team?: TeamId;
      loadout?: LoadoutPair;
    }
  | {
      type: 'c:input';
      cmds: NetInputCommand[];
    }
  | {
      type: 'c:fire';
      fireSeq: number;
      weaponId: WeaponId;
      yaw: number;
      pitch: number;
      ads: boolean;
      shotServerTime: number;
    }
  | {
      type: 'c:melee';
      fireSeq: number;
      weaponId: WeaponId;
      yaw: number;
      pitch: number;
      shotServerTime: number;
    }
  | {
      type: 'c:reload';
      weaponId: WeaponId;
    }
  | {
      type: 'c:select_team';
      team: TeamId;
    }
  | {
      type: 'c:ping';
      clientTime: number;
    };

// Server -> Client packets
export type ServerPacket =
  | { type: 's:rooms'; rooms: RoomSummary[] }
  | {
      type: 's:welcome';
      playerId: string;
      roomCode: string;
      team: TeamId;
      mode: GameMode;
      matchRule?: MatchRule;
      mapId?: MapId;
      difficulty: Difficulty;
      fillBots: boolean;
      loadout: LoadoutPair;
      spawn: Vec3;
      yaw: number;
      serverTime: number;
      destroyedBricks: number[];
    }
  | {
      type: 's:snapshot';
      tick: number;
      serverTime: number;
      redScore: number;
      blueScore: number;
      timeRemainingSec: number;
      matchEnded: boolean;
      winnerTeam: TeamId | 'draw' | null;
      winnerId?: string | null;
      players: NetCombatantSnapshot[];
      cubes: NetCubeSnapshot[];
    }
  | {
      type: 's:hit';
      shooterId: string;
      victimId: string | null;
      weaponId: WeaponId;
      origin: Vec3;
      ends: Vec3[];
      damage: number;
      headshot: boolean;
      cracked: boolean;
      killed: boolean;
    }
  | {
      type: 's:kill';
      killerId: string;
      killerName: string;
      killerTeam: TeamId;
      victimId: string;
      victimName: string;
      victimTeam: TeamId;
      weaponId: WeaponId;
      headshot: boolean;
    }
  | {
      type: 's:brick_break';
      brickId: number;
      position: Vec3;
      color: PlasticColorName;
    }
  | {
      type: 's:cube_pickup';
      collectorId: string;
      cubeId: number;
      cubes: number;
      evolution: WeaponEvolutionLevel;
    }
  | { type: 's:pong'; clientTime: number; serverTime: number }
  | { type: 's:error'; message: string };
