import { isCompactViewport, isTouchDevice } from '../core/isMobile.ts';
import type { GraphicsQuality, RendererPreference, TeamId } from '../core/Types.ts';
import { loadAutoFirePref, saveAutoFirePref } from './MobileControls.ts';

const SETTINGS_STORAGE_KEY = 'brickshot_settings_v2';
const LEGACY_QUALITY_KEY = 'brickshot_quality_v1';

export interface UserSettings {
  graphicsQuality: GraphicsQuality;
  qualityUserSelected: boolean;
  preferredRenderer: RendererPreference;
  bloomEnabled: boolean;
  floorReflections: boolean;
  showFps: boolean;
  fov: number;
  sensitivity: number;
  invertY: boolean;
  showReticle: boolean;
  autoFire: boolean;
  masterVolume: number;
  sfxVolume: number;
  uiVolume: number;
  musicVolume: number;
  sfxMuted: boolean;
  musicMuted: boolean;
  team: TeamId;
  nickname: string;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  graphicsQuality: 'ultra',
  qualityUserSelected: false,
  preferredRenderer: 'webgpu',
  bloomEnabled: true,
  floorReflections: true,
  showFps: true,
  fov: 82,
  sensitivity: 1.1,
  invertY: false,
  showReticle: true,
  autoFire: true,
  masterVolume: 0.7,
  sfxVolume: 1.0,
  uiVolume: 0.8,
  musicVolume: 1.0,
  sfxMuted: false,
  musicMuted: false,
  team: 'blue',
  nickname: 'JUGADOR_01',
};

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeNickname(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_USER_SETTINGS.nickname;
  const cleaned = raw.replace(/[^a-zA-Z0-9 _áéíóúÁÉÍÓÚñÑ-]/g, '').trim().slice(0, 16);
  return cleaned || DEFAULT_USER_SETTINGS.nickname;
}

export function loadUserSettings(): UserSettings {
  const mobile = isTouchDevice() || isCompactViewport();
  const autoFireDefault = loadAutoFirePref();
  let legacyQuality: GraphicsQuality | null = null;
  try {
    const lq = localStorage.getItem(LEGACY_QUALITY_KEY);
    if (lq === 'low' || lq === 'high' || lq === 'ultra') legacyQuality = lq;
  } catch {
    // Ignore storage access errors in headless/private contexts.
  }

  const base: UserSettings = {
    ...DEFAULT_USER_SETTINGS,
    graphicsQuality: mobile ? 'low' : (legacyQuality ?? DEFAULT_USER_SETTINGS.graphicsQuality),
    qualityUserSelected: false,
    bloomEnabled: !mobile,
    floorReflections: !mobile,
    autoFire: autoFireDefault,
  };

  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return base;
    const p = JSON.parse(raw) as Partial<UserSettings>;
    const userPickedQuality = p.qualityUserSelected === true;
    const q = p.graphicsQuality;
    const savedQuality: GraphicsQuality =
      q === 'low' || q === 'high' || q === 'ultra' ? q : base.graphicsQuality;

    // Rescue mobile devices stuck on the old 'ultra' default until the user explicitly picks quality.
    const rescueMobile = mobile && !userPickedQuality;

    return {
      graphicsQuality: rescueMobile ? 'low' : savedQuality,
      qualityUserSelected: userPickedQuality,
      preferredRenderer: p.preferredRenderer === 'webgl2' ? 'webgl2' : 'webgpu',
      bloomEnabled: rescueMobile
        ? false
        : typeof p.bloomEnabled === 'boolean'
          ? p.bloomEnabled
          : base.bloomEnabled,
      floorReflections: rescueMobile
        ? false
        : typeof p.floorReflections === 'boolean'
          ? p.floorReflections
          : base.floorReflections,
      showFps: typeof p.showFps === 'boolean' ? p.showFps : base.showFps,
      fov: Math.round(clampNum(p.fov, 70, 110, base.fov)),
      sensitivity: Number(clampNum(p.sensitivity, 0.3, 3.0, base.sensitivity).toFixed(2)),
      invertY: typeof p.invertY === 'boolean' ? p.invertY : base.invertY,
      showReticle: typeof p.showReticle === 'boolean' ? p.showReticle : base.showReticle,
      autoFire: typeof p.autoFire === 'boolean' ? p.autoFire : base.autoFire,
      masterVolume: Number(clampNum(p.masterVolume, 0, 1, base.masterVolume).toFixed(2)),
      sfxVolume: Number(clampNum(p.sfxVolume, 0, 1, base.sfxVolume).toFixed(2)),
      uiVolume: Number(clampNum(p.uiVolume, 0, 1, base.uiVolume).toFixed(2)),
      musicVolume: Number(clampNum(p.musicVolume, 0, 1, base.musicVolume).toFixed(2)),
      sfxMuted: p.sfxMuted === true,
      musicMuted: p.musicMuted === true,
      team: p.team === 'red' ? 'red' : 'blue',
      nickname: sanitizeNickname(p.nickname),
    };
  } catch {
    return base;
  }
}

export function saveUserSettings(settings: UserSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    localStorage.setItem(LEGACY_QUALITY_KEY, settings.graphicsQuality);
    saveAutoFirePref(settings.autoFire);
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

export function resetUserSettings(): UserSettings {
  const mobile = isTouchDevice() || isCompactViewport();
  const fresh: UserSettings = {
    ...DEFAULT_USER_SETTINGS,
    graphicsQuality: mobile ? 'low' : DEFAULT_USER_SETTINGS.graphicsQuality,
    bloomEnabled: !mobile,
    floorReflections: !mobile,
    qualityUserSelected: false,
  };
  saveUserSettings(fresh);
  return fresh;
}
