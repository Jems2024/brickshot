export type TeamId = 'red' | 'blue';
export type GameMode = 'tdm' | 'ffa';
export type Difficulty = 'easy' | 'normal' | 'veteran';
export type WeaponId = 'pistol' | 'blaster' | 'rifle' | 'sword';
export type WeaponEvolutionLevel = 1 | 2 | 3;

export type PlasticColorName =
  | 'orange'
  | 'red'
  | 'cyan'
  | 'lime'
  | 'yellow'
  | 'darkGreen'
  | 'darkBlue'
  | 'purple'
  | 'white'
  | 'slate'
  | 'sand'
  | 'visor'
  | 'energyGold'
  | 'energyCyan'
  | 'gunmetal'
  | 'carbon'
  | 'chrome'
  | 'neonCyan'
  | 'neonOrange'
  | 'neonMagenta'
  | 'buildingDark';

export type BrickPartGroup =
  | 'base'
  | 'magazine'
  | 'slide'
  | 'sightHinge'
  | 'energyCore'
  | 'pump'
  | 'bladeUpper'
  | 'evo2'
  | 'evo3';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AABB {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export interface MatchConfig {
  mode: GameMode;
  difficulty: Difficulty;
  playerTeam: TeamId;
  scoreLimit: number;
  timeLimitSec: number;
  sensitivity: number;
  volume: number;
}

export interface PlayerInputFrame {
  forward: number; // -1..1
  right: number;   // -1..1
  jump: boolean;
  sprint: boolean;
  crouch: boolean;
  fire: boolean;
  ads: boolean;
  reload: boolean;
  inspect: boolean;
  weaponSwitch: WeaponId | null;
  yawDelta: number;
  pitchDelta: number;
}

export type SnapReloadPhase =
  | 'idle'
  | 'disassembling'
  | 'snapWindow'
  | 'finishing'
  | 'jammed';

export interface ReloadHudState {
  active: boolean;
  phase: SnapReloadPhase;
  progress: number;     // 0..1
  windowStart: number;  // 0..1
  windowEnd: number;    // 0..1
  feedback: 'none' | 'perfect' | 'jammed';
  feedbackTimer: number;
}

export interface KillFeedEntry {
  id: number;
  killerName: string;
  killerTeam: TeamId;
  victimName: string;
  victimTeam: TeamId;
  weaponId: WeaponId;
  headshot: boolean;
  timestamp: number;
}

export interface RadarBlip {
  x: number;
  z: number;
  team: TeamId;
  isPlayer: boolean;
  isCube?: boolean;
  yaw?: number;
}

export interface WeaponHudSlot {
  id: WeaponId;
  label: string;
  slot: number;
  ammo: number;
  maxAmmo: number;
  evolution: WeaponEvolutionLevel;
  overclock: number;
}

export interface DamageNumberPopup {
  id: number;
  screenX: number; // 0..1 viewport normalized
  screenY: number; // 0..1 viewport normalized
  amount: number;
  headshot: boolean;
  cracked: boolean;
  kill: boolean;
  age: number;
}

export interface WorldNameplate {
  id: string;
  name: string;
  team: TeamId;
  screenX: number;
  screenY: number;
  hp: number;
  maxHp: number;
  isAlly: boolean;
  isBot: boolean;
  recentlyHit: boolean;
}

export interface ScoreboardRow {
  id: string;
  name: string;
  team: TeamId;
  kills: number;
  deaths: number;
  cubes: number;
  pingMs: number | null;
  isBot: boolean;
  isLocal: boolean;
}

export interface HudState {
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  activeWeapon: WeaponId;
  weaponName: string;
  ammo: number;
  maxAmmo: number;
  reserveLabel: string;
  evolution: WeaponEvolutionLevel;
  cubes: number;
  nextEvoCubes: number | null;
  streak: number;
  overclockCharges: number;
  isAds: boolean;
  isSprinting: boolean;
  isSliding: boolean;
  reload: ReloadHudState;
  hitmarkerTimer: number;
  hitmarkerKind: 'body' | 'head' | 'kill';
  damageFlash: number;
  damageAngleRad: number;
  killBannerTimer: number;
  killBannerText: string;
  evoBannerTimer: number;
  evoBannerText: string;
  redScore: number;
  blueScore: number;
  scoreLimit: number;
  timeRemainingSec: number;
  playerKills: number;
  playerDeaths: number;
  playerTeam: TeamId;
  mode: GameMode;
  difficulty: Difficulty;
  slots: WeaponHudSlot[];
  killFeed: KillFeedEntry[];
  radarBlips: RadarBlip[];
  playerPos: Vec3;
  playerYaw: number;
  fps: number;
  backend: string;
  pointerLocked: boolean;
  matchEnded: boolean;
  winnerText: string;
  isOnline: boolean;
  roomCode: string | null;
  pingMs: number | null;
  damageNumbers: DamageNumberPopup[];
  nameplates: WorldNameplate[];
  scoreboardOpen: boolean;
  scoreboard: ScoreboardRow[];
}

export interface MatchSummary {
  winnerText: string;
  won: boolean;
  redScore: number;
  blueScore: number;
  kills: number;
  deaths: number;
  maxStreak: number;
  cubesCollected: number;
  snapReloads: number;
  mode: GameMode;
  difficulty: Difficulty;
  playerTeam: TeamId;
}

export interface CombatantRecord {
  id: string;
  name: string;
  team: TeamId;
  isPlayer: boolean;
  kills: number;
  deaths: number;
  streak: number;
  cubes: number;
}
