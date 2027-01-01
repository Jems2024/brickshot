export type TeamId = 'red' | 'blue';
export type GameMode = 'tdm' | 'ffa';
export type MatchRule = 'kills' | 'time';
export type MapId = 'neonBlocks' | 'cargoShip' | 'brickHouse';
export type Difficulty = 'easy' | 'normal' | 'veteran';

export type WeaponCategory = 'pistol' | 'smg' | 'rifle' | 'shotgun' | 'sniper';

export type WeaponId =
  | 'snap9'
  | 'eagle50'
  | 'arcBlaster'
  | 'brickP90'
  | 'brick8Rail'
  | 'ak47'
  | 'brickPump12'
  | 'auto12'
  | 'boltAwp'
  | 'block50Cal';

export type LoadoutPair = [WeaponId, WeaponId];

export type WeaponEvolutionLevel = 1 | 2 | 3 | 4;

export type PlasticColorName =
  | 'orange'
  | 'red'
  | 'darkRed'
  | 'cyan'
  | 'lime'
  | 'yellow'
  | 'amberTranslucent'
  | 'darkGreen'
  | 'olive'
  | 'darkBlue'
  | 'royalBlue'
  | 'purple'
  | 'woodBrown'
  | 'silver'
  | 'darkGray'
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
  | 'buildingDark'
  | 'adGraphite'
  | 'adConcrete'
  | 'adConcreteDark'
  | 'adSand'
  | 'adAmber'
  | 'adCyanMuted'
  | 'adGlass';

export type BrickPartGroup =
  | 'base'
  | 'magazine'
  | 'slide'
  | 'bolt'
  | 'pump'
  | 'evo2'
  | 'evo3'
  | 'evo4';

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

export type GraphicsQuality = 'low' | 'high' | 'ultra';
export type MenuPageId = 'play' | 'team' | 'arsenal' | 'settings';
export type RendererPreference = 'webgpu' | 'webgl2';

export interface MatchConfig {
  mode: GameMode;
  matchRule?: MatchRule;
  mapId?: MapId;
  difficulty: Difficulty;
  playerTeam: TeamId;
  loadout: LoadoutPair;
  graphicsQuality?: GraphicsQuality;
  autoFire?: boolean;
  fov?: number;
  invertY?: boolean;
  bloomEnabled?: boolean;
  floorReflections?: boolean;
  showFps?: boolean;
  showReticle?: boolean;
  sfxVolume?: number;
  uiVolume?: number;
  musicVolume?: number;
  sfxMuted?: boolean;
  musicMuted?: boolean;
  preferredRenderer?: RendererPreference;
  nickname?: string;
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
  melee: boolean;
  weaponSwitch: WeaponId | null;
  yawDelta: number;
  pitchDelta: number;
}

export type ReloadPhase = 'idle' | 'reloading';

export interface ReloadHudState {
  active: boolean;
  progress: number; // 0..1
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
  slot: number; // 1 or 2
  ammo: number;
  maxAmmo: number;
  evolution: WeaponEvolutionLevel;
}

export interface DamageNumberPopup {
  id: number;
  screenX: number;
  screenY: number;
  amount: number;
  headshot: boolean;
  cracked: boolean;
  kill: boolean;
  age: number;
}

export interface DamageIndicatorArc {
  id: number;
  fromPos: Vec3;
  intensity: number;
  life: number;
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
  isAds: boolean;
  crosshairTargetLocked: boolean;
  crosshairSpreadPx?: number;
  sniperScopeActive: boolean;
  sniperScopeTint: 'olive' | 'gray';
  isSprinting: boolean;
  isTacticalSprinting?: boolean;
  isSliding: boolean;
  reload: ReloadHudState;
  hitmarkerTimer: number;
  hitmarkerKind: 'body' | 'head' | 'kill';
  damageFlash: number;
  damageAngleRad: number;
  damageIndicators: DamageIndicatorArc[];
  killBannerTimer: number;
  killBannerText: string;
  evoBannerTimer: number;
  evoBannerText: string;
  redScore: number;
  blueScore: number;
  scoreLimit: number;
  timeRemainingSec: number;
  matchRule: MatchRule;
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
  mapName?: string;
  damageNumbers: DamageNumberPopup[];
  nameplates: WorldNameplate[];
  scoreboardOpen: boolean;
  scoreboard: ScoreboardRow[];
}

export interface MatchSummary {
  winnerText: string;
  winnerTeam: TeamId | 'draw' | null;
  won: boolean;
  redScore: number;
  blueScore: number;
  kills: number;
  deaths: number;
  maxStreak: number;
  cubesCollected: number;
  mode: GameMode;
  difficulty: Difficulty;
  playerTeam: TeamId;
  mapName?: string;
  scoreboard?: ScoreboardRow[];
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
