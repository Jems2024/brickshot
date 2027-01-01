import type { EventBus } from '../core/EventBus.ts';
import type { MapId, Vec3, WeaponEvolutionLevel, WeaponId } from '../core/Types.ts';
import { WEAPON_STATS } from '../weapons/WeaponStats.ts';

/**
 * Verified CC0 1.0 Public Domain real firearm recordings from
 * The Free Firearm Sound Library (buddingmonkey/FreeFirearmsSFXLibrary).
 */
export const WEAPON_AUDIO_PATHS = {
  shots: {
    snap9: ['/assets/audio/weapons/snap9_0.mp3', '/assets/audio/weapons/snap9_1.mp3'],
    eagle50: ['/assets/audio/weapons/eagle50_0.mp3', '/assets/audio/weapons/eagle50_1.mp3'],
    arcBlaster: ['/assets/audio/weapons/arcBlaster_0.mp3', '/assets/audio/weapons/arcBlaster_1.mp3'],
    brickP90: ['/assets/audio/weapons/brickP90_0.mp3', '/assets/audio/weapons/brickP90_1.mp3'],
    brick8Rail: ['/assets/audio/weapons/brick8Rail_0.mp3', '/assets/audio/weapons/brick8Rail_1.mp3'],
    ak47: ['/assets/audio/weapons/ak47_0.mp3', '/assets/audio/weapons/ak47_1.mp3'],
    brickPump12: ['/assets/audio/weapons/brickPump12_0.mp3', '/assets/audio/weapons/brickPump12_1.mp3'],
    auto12: ['/assets/audio/weapons/auto12_0.mp3', '/assets/audio/weapons/auto12_1.mp3'],
    boltAwp: ['/assets/audio/weapons/boltAwp_0.mp3', '/assets/audio/weapons/boltAwp_1.mp3'],
    block50Cal: ['/assets/audio/weapons/block50Cal_0.mp3', '/assets/audio/weapons/block50Cal_1.mp3'],
  } as Record<WeaponId, readonly [string, string]>,
  mechanics: {
    magOut: '/assets/audio/weapons/mag_out.mp3',
    magIn: '/assets/audio/weapons/mag_in.mp3',
    boltRelease: '/assets/audio/weapons/bolt_release.mp3',
    pumpRack: '/assets/audio/weapons/pump_rack.mp3',
    boltCycle: '/assets/audio/weapons/bolt_cycle.mp3',
    shellInsert: '/assets/audio/weapons/shell_insert.mp3',
  },
} as const;

export type CombatMusicTrackId = 'combatNeon' | 'combatShip' | 'combatWobble';
export type MusicTrackId = 'menu' | CombatMusicTrackId | 'victory' | 'defeat';
export type MusicState = 'menu' | 'combat' | 'victory' | 'defeat' | 'silent';

export interface MusicLoopSpec {
  loopStart: number;
  loopEnd: number;
  origStart: number;
  origEnd: number;
  bpm: number;
  crossfadeSec: number;
}

export const MUSIC_AUDIO_PATHS = {
  menu: '/assets/audio/music/docks_at_dusk.mp3',
  combat: '/assets/audio/music/neon_noir_drop.mp3',
  combatNeon: '/assets/audio/music/neon_noir_drop.mp3',
  combatShip: '/assets/audio/music/naval_thunder.mp3',
  combatWobble: '/assets/audio/music/fps_wobble.mp3',
  victory: '/assets/audio/music/victory_protocol.mp3',
  defeat: '/assets/audio/music/mournful_loop.mp3',
} as const;

export const MUSIC_LOOP_SPECS: Record<MusicTrackId, MusicLoopSpec> = {
  menu: {
    loopStart: 0.299,
    loopEnd: 53.8235,
    origStart: 26.07,
    origEnd: 79.60,
    bpm: 107.6,
    crossfadeSec: 0.25,
  },
  combatNeon: {
    loopStart: 0.2978,
    loopEnd: 41.5028,
    origStart: 8.95,
    origEnd: 50.15,
    bpm: 139.7,
    crossfadeSec: 0.25,
  },
  combatShip: {
    loopStart: 0.3004,
    loopEnd: 39.4682,
    origStart: 5.36,
    origEnd: 44.53,
    bpm: 122.54,
    crossfadeSec: 0.25,
  },
  combatWobble: {
    loopStart: 0.2974,
    loopEnd: 48.4411,
    origStart: 17.44,
    origEnd: 65.58,
    bpm: 139.6,
    crossfadeSec: 0.25,
  },
  victory: {
    loopStart: 0.3005,
    loopEnd: 29.2335,
    origStart: 14.70,
    origEnd: 43.64,
    bpm: 132.6,
    crossfadeSec: 0.25,
  },
  defeat: {
    loopStart: 0.3009,
    loopEnd: 31.7088,
    origStart: 22.09,
    origEnd: 53.50,
    bpm: 122.39,
    crossfadeSec: 0.25,
  },
};

export const MUSIC_STATE_MIX = {
  menu: 0.60,
  combat: 0.68,
  victory: 0.65,
  defeat: 0.65,
} as const;

export function getCombatTrackForMap(mapId: MapId): CombatMusicTrackId {
  if (mapId === 'cargoShip') return 'combatShip';
  if (mapId === 'brickHouse') return 'combatWobble';
  return 'combatNeon';
}

export const MUSIC_FADE_SEC = 0.5;
export const MUSIC_HEADROOM = 0.85;

export const GAMEPLAY_SFX_PATHS = {
  steps: ['/assets/audio/sfx/step_0.mp3', '/assets/audio/sfx/step_1.mp3'] as readonly [string, string],
  explosion: '/assets/audio/sfx/explosion_0.mp3',
  impact: '/assets/audio/sfx/impact_0.mp3',
} as const;

/**
 * Smooth exponential distance air-absorption low-pass cutoff (Hz) for enemy gunshots.
 * Full bandwidth (14 kHz) within 8 m, rolling down to 1.4 kHz at >= 55 m.
 */
export function computeDistanceLowpassHz(distanceMeters: number): number {
  const near = 8;
  const far = 55;
  const maxHz = 14000;
  const minHz = 1400;
  if (distanceMeters <= near) return maxHz;
  if (distanceMeters >= far) return minHz;
  const t = (distanceMeters - near) / (far - near);
  return maxHz * Math.pow(minHz / maxHz, t);
}

/**
 * Hybrid Web Audio API engine: CC0 1.0 real firearm recordings with round-robin
 * playback, micro-variation, gentle saturation + dynamics compression, procedural
 * urban convolution reverb, 3D HRTF enemy spatialization with distance air-absorption,
 * mechanical reload/pump/bolt samples, plus procedural fallback and Pack-a-Brick
 * / Omega-Brick evolution audio overlays.
 */
type NavigatorWithAudioSession = Navigator & {
  audioSession?: { type: string };
};

let cachedSilentWavUri: string | null = null;

function isAppleMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  return navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1;
}

function createSilentWavDataUri(): string {
  if (cachedSilentWavUri) return cachedSilentWavUri;
  const sampleRate = 8000;
  const numSamples = 800;
  const dataSize = numSamples;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const writeAscii = (offset: number, str: string): void => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true); // byte rate
  view.setUint16(32, 1, true); // block align
  view.setUint16(34, 8, true); // 8-bit unsigned PCM
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);
  new Uint8Array(buf, 44).fill(0x80);

  let binary = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const encoded = typeof btoa === 'function' ? btoa(binary) : '';
  cachedSilentWavUri = `data:audio/wav;base64,${encoded}`;
  return cachedSilentWavUri;
}

export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private silentMediaEl: HTMLAudioElement | null = null;
  private interruptionResumeBound = false;
  private rainDesired = false;
  private stormNodes: {
    rain: { source: AudioBufferSourceNode; gain: GainNode };
    wind?: { source: AudioBufferSourceNode; lfo: OscillatorNode; gain: GainNode };
    waves?: { source: AudioBufferSourceNode; lfo: OscillatorNode; gain: GainNode };
  } | null = null;
  private masterGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private sampleBuffers = new Map<string, AudioBuffer>();
  private prefetchedBytes = new Map<string, ArrayBuffer>();
  private decodingUrls = new Set<string>();
  private prefetchStarted = false;
  private preloadStarted = false;
  private visibilityBound = false;
  private shotVariantCursor = new Map<WeaponId, number>();
  private stepCursor = 0;
  private listenerPos: Vec3 = { x: 0, y: 0, z: 0 };
  private volume = 0.7;
  private sfxVolume = 1.0;
  private uiVolume = 0.8;
  private musicVolume = 1.0;
  private musicMuted = false;
  private sfxMuted = false;
  private isMusicPaused = false;
  private desiredMusicState: MusicState = 'silent';
  private currentCombatMapId: MapId = 'neonBlocks';
  private currentCombatTrack: CombatMusicTrackId = 'combatNeon';
  private activeMusicNode: {
    source: AudioBufferSourceNode;
    gain: GainNode;
    track: MusicTrackId;
  } | null = null;
  private fadingOutNodes: Array<{
    source: AudioBufferSourceNode;
    gain: GainNode;
  }> = [];
  private duckUntilMs = 0;
  private isLowHpDuck = false;
  private lastBounceMs = 0;
  private lastBrickSfxMs = 0;
  private lastHurtMs = 0;
  private heartbeatCooldown = 0;

  private get effectiveSfxVolume(): number {
    return this.sfxMuted ? 0 : this.sfxVolume;
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain) {
      this.masterGain.gain.value = this.volume;
    }
  }

  setSfxVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    this.syncSfxBusGain();
  }

  setSfxMuted(muted: boolean): void {
    this.sfxMuted = muted;
    this.syncSfxBusGain();
  }

  isSfxMuted(): boolean {
    return this.sfxMuted;
  }

  private syncSfxBusGain(): void {
    if (!this.sfxBus) return;
    this.sfxBus.gain.value = this.sfxMuted ? 0 : 1.0;
    if (this.reverbSend) {
      this.reverbSend.gain.value = this.sfxMuted ? 0 : 1.0;
    }
    this.syncRainAmbience();
  }

  /**
   * Loops balanced 3-layer marine storm soundscape (rain + sea wind + ocean waves)
   * routed into sfxBus and capped strictly under footsteps/gunshots/hitmarkers.
   */
  setRainAmbience(active: boolean): void {
    this.rainDesired = active;
    this.syncRainAmbience();
  }

  isRainAmbienceActive(): boolean {
    return this.rainDesired;
  }

  /**
   * Schedules a low-passed distant thunder rumble after a lightning flash.
   */
  playThunder(delaySec: number, intensity = 0.8): void {
    if (!this.ctx || !this.sfxBus || !this.noiseBuffer || this.sfxMuted) return;
    if (this.effectiveSfxVolume <= 0.01) return;
    if (typeof this.ctx.createBiquadFilter !== 'function') return;
    if (this.ctx.state !== undefined && this.ctx.state !== 'running') return;

    const start = this.ctx.currentTime + Math.max(0, delaySec);
    const dur = 2.6;
    const peak = Math.max(0.02, Math.min(0.24, 0.19 * intensity * this.effectiveSfxVolume));

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(160, start);
    lp.frequency.exponentialRampToValueAtTime(55, start + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(peak, start + 0.18);
    g.gain.exponentialRampToValueAtTime(peak * 0.42, start + 0.72);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    src.connect(lp).connect(g).connect(this.sfxBus);
    src.start(start);
    src.stop(start + dur + 0.06);
  }

  private syncRainAmbience(): void {
    if (!this.ctx || !this.sfxBus || !this.noiseBuffer) return;
    if (typeof this.ctx.createBiquadFilter !== 'function') return;
    const t = this.ctx.currentTime;
    const activeScale = this.rainDesired && !this.sfxMuted ? this.effectiveSfxVolume : 0;
    const rainGain = 0.062 * activeScale;
    const windGain = 0.036 * activeScale;
    const wavesGain = 0.048 * activeScale;

    if (!this.rainDesired) {
      if (this.stormNodes) {
        const old = this.stormNodes;
        this.stormNodes = null;
        const stopAndFade = (src: AudioBufferSourceNode, g: GainNode, lfo?: OscillatorNode): void => {
          try {
            g.gain.cancelScheduledValues(t);
            g.gain.setValueAtTime(g.gain.value, t);
            g.gain.linearRampToValueAtTime(0.0001, t + 0.3);
            src.stop(t + 0.32);
            lfo?.stop(t + 0.32);
            src.onended = () => {
              try {
                src.disconnect();
                g.disconnect();
                lfo?.disconnect();
              } catch {
                // Ignore cleanup errors.
              }
            };
          } catch {
            // Ignore already-stopped nodes.
          }
        };
        stopAndFade(old.rain.source, old.rain.gain);
        if (old.wind) stopAndFade(old.wind.source, old.wind.gain, old.wind.lfo);
        if (old.waves) stopAndFade(old.waves.source, old.waves.gain, old.waves.lfo);
      }
      return;
    }

    if (this.ctx.state !== undefined && this.ctx.state !== 'running') return;

    if (!this.stormNodes) {
      // Layer 1: Dense wind-driven rain bed
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = this.noiseBuffer;
      rainSrc.loop = true;
      const rainBp = this.ctx.createBiquadFilter();
      rainBp.type = 'bandpass';
      rainBp.frequency.value = 1250;
      rainBp.Q.value = 0.65;
      const rainLp = this.ctx.createBiquadFilter();
      rainLp.type = 'lowpass';
      rainLp.frequency.value = 3400;
      const rainG = this.ctx.createGain();
      rainG.gain.setValueAtTime(0.0001, t);
      rainG.gain.setTargetAtTime(rainGain, t, 0.22);
      rainSrc.connect(rainBp).connect(rainLp).connect(rainG).connect(this.sfxBus);
      rainSrc.start(t);

      // Layer 2: Slow LFO sea wind gusts
      let windEntry: { source: AudioBufferSourceNode; lfo: OscillatorNode; gain: GainNode } | undefined;
      let wavesEntry: { source: AudioBufferSourceNode; lfo: OscillatorNode; gain: GainNode } | undefined;
      if (typeof this.ctx.createOscillator === 'function') {
        const windSrc = this.ctx.createBufferSource();
        windSrc.buffer = this.noiseBuffer;
        windSrc.loop = true;
        const windBp = this.ctx.createBiquadFilter();
        windBp.type = 'bandpass';
        windBp.frequency.value = 420;
        windBp.Q.value = 1.1;
        const windLfo = this.ctx.createOscillator();
        windLfo.type = 'sine';
        windLfo.frequency.value = 0.14;
        const windLfoGain = this.ctx.createGain();
        windLfoGain.gain.value = 180;
        windLfo.connect(windLfoGain).connect(windBp.frequency);
        const windG = this.ctx.createGain();
        windG.gain.setValueAtTime(0.0001, t);
        windG.gain.setTargetAtTime(windGain, t, 0.35);
        windSrc.connect(windBp).connect(windG).connect(this.sfxBus);
        windSrc.start(t);
        windLfo.start(t);
        windEntry = { source: windSrc, lfo: windLfo, gain: windG };

        // Layer 3: Rolling ocean waves
        const waveSrc = this.ctx.createBufferSource();
        waveSrc.buffer = this.noiseBuffer;
        waveSrc.loop = true;
        const waveLp = this.ctx.createBiquadFilter();
        waveLp.type = 'lowpass';
        waveLp.frequency.value = 220;
        const waveLfo = this.ctx.createOscillator();
        waveLfo.type = 'sine';
        waveLfo.frequency.value = 0.11;
        const waveLfoGain = this.ctx.createGain();
        waveLfoGain.gain.value = 95;
        waveLfo.connect(waveLfoGain).connect(waveLp.frequency);
        const waveG = this.ctx.createGain();
        waveG.gain.setValueAtTime(0.0001, t);
        waveG.gain.setTargetAtTime(wavesGain, t, 0.45);
        waveSrc.connect(waveLp).connect(waveG).connect(this.sfxBus);
        waveSrc.start(t);
        waveLfo.start(t);
        wavesEntry = { source: waveSrc, lfo: waveLfo, gain: waveG };
      }

      this.stormNodes = {
        rain: { source: rainSrc, gain: rainG },
        wind: windEntry,
        waves: wavesEntry,
      };
    } else {
      this.stormNodes.rain.gain.gain.setTargetAtTime(rainGain, t, 0.15);
      this.stormNodes.wind?.gain.gain.setTargetAtTime(windGain, t, 0.18);
      this.stormNodes.waves?.gain.gain.setTargetAtTime(wavesGain, t, 0.18);
    }
  }

  setUiVolume(vol: number): void {
    this.uiVolume = Math.max(0, Math.min(1, vol));
  }

  setMusicVolume(vol: number): void {
    this.musicVolume = Math.max(0, Math.min(1, vol));
    this.syncMusicBusGain();
  }

  setMusicMuted(muted: boolean): void {
    this.musicMuted = muted;
    this.syncMusicBusGain();
  }

  isMusicMuted(): boolean {
    return this.musicMuted;
  }

  setMusicPaused(paused: boolean): void {
    if (this.isMusicPaused === paused) return;
    this.isMusicPaused = paused;
    this.syncMusicBusGain();
  }

  isMusicPausedState(): boolean {
    return this.isMusicPaused;
  }

  getMusicState(): MusicState {
    return this.desiredMusicState;
  }

  getActiveTrackId(): MusicTrackId | null {
    return this.activeMusicNode?.track ?? null;
  }

  getCurrentCombatTrackId(): CombatMusicTrackId {
    return this.currentCombatTrack;
  }

  private resolveDesiredTrackId(): MusicTrackId | null {
    if (this.desiredMusicState === 'menu') return 'menu';
    if (this.desiredMusicState === 'victory') return 'victory';
    if (this.desiredMusicState === 'defeat') return 'defeat';
    if (this.desiredMusicState === 'combat') {
      return getCombatTrackForMap(this.currentCombatMapId);
    }
    return null;
  }

  setMusicState(state: MusicState, mapId?: MapId): void {
    if (state === 'combat') {
      if (mapId) this.currentCombatMapId = mapId;
      this.currentCombatTrack = getCombatTrackForMap(this.currentCombatMapId);
    }
    const prevState = this.desiredMusicState;
    this.desiredMusicState = state;
    const targetId = this.resolveDesiredTrackId();
    if (state === prevState && (targetId === null || this.activeMusicNode?.track === targetId)) {
      this.syncMusicBusGain();
      return;
    }
    this.applyMusicTransition();
  }

  getTargetMusicBusGain(): number {
    if (this.musicMuted || this.musicVolume <= 0.001 || this.desiredMusicState === 'silent') {
      return 0;
    }
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const stateMix = MUSIC_STATE_MIX[this.desiredMusicState];
    const pauseMult = this.isMusicPaused ? 0.5 : 1.0;
    const duckMult = this.isLowHpDuck || nowMs < this.duckUntilMs ? 0.78 : 1.0;
    return this.musicVolume * stateMix * pauseMult * duckMult * MUSIC_HEADROOM;
  }

  private syncMusicBusGain(): void {
    if (!this.ctx || !this.musicBus) return;
    const target = this.getTargetMusicBusGain();
    this.musicBus.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  isContextRunning(): boolean {
    return this.ctx?.state === 'running';
  }

  private applyMusicTransition(): void {
    if (!this.ctx || !this.musicBus) return;
    // Do not consume desired track while AudioContext is suspended (iOS Safari waits for gesture).
    if (this.ctx.state !== undefined && this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const targetTrack = this.resolveDesiredTrackId();

    if (this.activeMusicNode && this.activeMusicNode.track === targetTrack) {
      this.syncMusicBusGain();
      return;
    }

    // Stop any previously fading-out track immediately so never >1 outgoing + 1 incoming overlap.
    while (this.fadingOutNodes.length > 0) {
      const stale = this.fadingOutNodes.pop()!;
      try {
        stale.gain.gain.cancelScheduledValues(t);
        stale.gain.gain.setValueAtTime(0, t);
        stale.source.stop(t);
        stale.source.disconnect();
        stale.gain.disconnect();
      } catch {
        // Ignore already-stopped source.
      }
    }

    if (this.activeMusicNode) {
      const old = this.activeMusicNode;
      this.activeMusicNode = null;
      this.fadingOutNodes.push({ source: old.source, gain: old.gain });
      try {
        old.gain.gain.cancelScheduledValues(t);
        old.gain.gain.setValueAtTime(old.gain.gain.value, t);
        old.gain.gain.linearRampToValueAtTime(0.0001, t + MUSIC_FADE_SEC);
        old.source.stop(t + MUSIC_FADE_SEC + 0.03);
        old.source.onended = () => {
          const idx = this.fadingOutNodes.findIndex((n) => n.source === old.source);
          if (idx !== -1) this.fadingOutNodes.splice(idx, 1);
          try {
            old.source.disconnect();
            old.gain.disconnect();
          } catch {
            // Ignore cleanup errors.
          }
        };
      } catch {
        // Ignore already-stopped source.
      }
    }

    if (!targetTrack) {
      this.syncMusicBusGain();
      return;
    }

    const url = MUSIC_AUDIO_PATHS[targetTrack];
    const buf = this.sampleBuffers.get(url);
    if (!buf) {
      this.ensureTrackDecoded(targetTrack);
      return;
    }

    const spec = MUSIC_LOOP_SPECS[targetTrack];
    const loopStart = Math.max(0, Math.min(spec.loopStart, Math.max(0, buf.duration - 0.1)));
    const loopEnd = Math.max(loopStart + 0.05, Math.min(spec.loopEnd, buf.duration));

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = loopStart;
    src.loopEnd = loopEnd;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(1.0, t + MUSIC_FADE_SEC);
    src.connect(gain).connect(this.musicBus);
    // Start directly at loopStart (zero intro, zero MP3 encoder padding!)
    src.start(t, loopStart);
    this.activeMusicNode = { source: src, gain, track: targetTrack };
    this.syncMusicBusGain();
  }

  playUiClick(accent = false): void {
    if (!this.ctx || !this.masterGain || this.uiVolume <= 0.01) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const startFreq = accent ? 1120 : 840;
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(accent ? 640 : 480, t + 0.045);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime((accent ? 0.14 : 0.09) * this.uiVolume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  playTeamSwitch(team: 'red' | 'blue'): void {
    if (!this.ctx || !this.masterGain || this.uiVolume <= 0.01) return;
    const t = this.ctx.currentTime;
    const gainScale = this.uiVolume;

    // Subtle filtered swoosh for the 0.7s spotlight swap
    if (this.noiseBuffer && typeof this.ctx.createBiquadFilter === 'function') {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(team === 'red' ? 420 : 580, t);
      bp.frequency.exponentialRampToValueAtTime(team === 'red' ? 1180 : 1620, t + 0.24);
      bp.Q.value = 1.4;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.001, t);
      ng.gain.linearRampToValueAtTime(0.09 * gainScale, t + 0.06);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      noise.connect(bp).connect(ng).connect(this.masterGain);
      noise.start(t);
      noise.stop(t + 0.3);
    }

    // Team-tuned harmonic 2-note confirmation chime
    const f1 = team === 'red' ? 293.66 : 392.0; // D4 / G4
    const f2 = team === 'red' ? 440.0 : 587.33; // A4 / D5
    for (const [freq, delay, dur] of [
      [f1, 0.0, 0.14],
      [f2, 0.075, 0.22],
    ] as const) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + delay);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t + delay);
      g.gain.linearRampToValueAtTime(0.11 * gainScale, t + delay + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + delay + dur);
      osc.connect(g).connect(this.masterGain);
      osc.start(t + delay);
      osc.stop(t + delay + dur + 0.02);
    }
  }

  /**
   * Switches iOS Safari out of the default 'ambient' audio session (which is muted by
   * the hardware Silent Switch / Silent Mode on built-in speakers) into 'playback'.
   * Uses navigator.audioSession on iOS 16.4+/17/18+ and falls back to a tiny looping
   * silent HTML5 <audio> element on older iOS Safari / WebViews.
   */
  private activatePlaybackAudioSession(fromUserGesture: boolean): void {
    const nav = typeof navigator !== 'undefined' ? (navigator as NavigatorWithAudioSession) : null;
    if (nav?.audioSession) {
      try {
        nav.audioSession.type = 'playback';
        return;
      } catch {
        // Fall through to HTMLAudioElement fallback if rejected.
      }
    }
    if (!fromUserGesture || !isAppleMobileDevice() || typeof document === 'undefined') {
      return;
    }
    try {
      if (!this.silentMediaEl) {
        const el = document.createElement('audio');
        el.loop = true;
        el.preload = 'auto';
        el.muted = false;
        el.volume = 1;
        el.setAttribute('playsinline', '');
        el.setAttribute('webkit-playsinline', '');
        el.setAttribute('x-webkit-airplay', 'deny');
        (el as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
        el.src = createSilentWavDataUri();
        this.silentMediaEl = el;
      }
      void this.silentMediaEl.play?.().catch(() => {});
    } catch {
      // Ignore environments without HTMLAudioElement support.
    }
  }

  private bindInterruptionRecovery(): void {
    if (this.interruptionResumeBound || typeof window === 'undefined') return;
    this.interruptionResumeBound = true;
    const detach = (): void => {
      window.removeEventListener('pointerdown', onGesture, true);
      window.removeEventListener('touchend', onGesture, true);
      this.interruptionResumeBound = false;
    };
    const onGesture = (): void => {
      this.unlock();
      if (this.isContextRunning()) {
        detach();
      }
    };
    window.addEventListener('pointerdown', onGesture, { passive: true, capture: true });
    window.addEventListener('touchend', onGesture, { passive: true, capture: true });
  }

  private ensureContext(): boolean {
    if (this.ctx) return true;
    this.activatePlaybackAudioSession(false);
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;
    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.volume;
    this.masterGain.connect(this.ctx.destination);

    // Dedicated looping music bus with state mix (60/40/60), pause halving, mute & ducking.
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = this.getTargetMusicBusGain();
    this.musicBus.connect(this.masterGain);

    // SFX bus -> gentle tanh soft-clipper -> dynamics compressor -> masterGain.
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = this.sfxMuted ? 0 : 1.0;
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.createSoftClipCurve(1.45);
    shaper.oversample = '2x';
    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.value = -12;
    compressor.knee.value = 12;
    compressor.ratio.value = 5;
    compressor.attack.value = 0.002;
    compressor.release.value = 0.14;
    this.sfxBus.connect(shaper).connect(compressor).connect(this.masterGain);

    // Urban convolution reverb send (outdoor street early reflections + diffused tail).
    this.reverbSend = this.ctx.createGain();
    this.reverbSend.gain.value = this.sfxMuted ? 0 : 1.0;
    const convolver = this.ctx.createConvolver();
    convolver.buffer = this.createUrbanImpulseResponse(this.ctx);
    const reverbReturn = this.ctx.createGain();
    reverbReturn.gain.value = 0.42;
    this.reverbSend.connect(convolver).connect(reverbReturn).connect(this.masterGain);

    this.noiseBuffer = this.createNoiseBuffer(this.ctx);

    this.ctx.onstatechange = () => {
      if (!this.ctx) return;
      if (this.ctx.state === 'running') {
        this.applyMusicTransition();
        this.syncMusicBusGain();
        this.syncRainAmbience();
      } else if (
        (this.ctx.state as string) === 'interrupted' &&
        (typeof document === 'undefined' || !document.hidden)
      ) {
        this.bindInterruptionRecovery();
      }
    };

    if (!this.visibilityBound && typeof document !== 'undefined') {
      this.visibilityBound = true;
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) {
          this.silentMediaEl?.pause?.();
          this.ctx.suspend().catch(() => {});
        } else {
          this.activatePlaybackAudioSession(false);
          if (this.silentMediaEl) {
            void this.silentMediaEl.play?.().catch(() => {});
          }
          this.ctx
            .resume()
            .then(() => {
              this.applyMusicTransition();
              this.syncMusicBusGain();
              this.syncRainAmbience();
            })
            .catch(() => {});
        }
      });
    }
    return true;
  }

  /**
   * Attempts immediate background audio startup (works instantly on browsers/PWAs
   * that allow autoplay, and preloads/decodes buffers so first gesture is instant on Safari).
   */
  tryAutoStart(): void {
    this.activatePlaybackAudioSession(false);
    this.prefetchAudioBuffers();
    if (!this.ensureContext() || !this.ctx) return;
    void this.preloadWeaponSamples();
    if (this.ctx.state !== 'running' && this.ctx.state !== 'closed') {
      this.ctx
        .resume()
        .then(() => {
          this.applyMusicTransition();
          this.syncMusicBusGain();
          this.syncRainAmbience();
        })
        .catch(() => {});
    } else {
      this.applyMusicTransition();
      this.syncRainAmbience();
    }
  }

  unlock(): void {
    this.activatePlaybackAudioSession(true);
    if (!this.ensureContext() || !this.ctx) return;
    // Play a 1-sample silent buffer synchronously inside the user gesture (iOS Safari unlock).
    try {
      const silentBuf = this.ctx.createBuffer(1, 1, 22050);
      const silentSrc = this.ctx.createBufferSource();
      silentSrc.buffer = silentBuf;
      silentSrc.connect(this.ctx.destination);
      silentSrc.start(0);
    } catch {
      // Ignore if context is not yet writable.
    }
    if (this.ctx.state !== 'running' && this.ctx.state !== 'closed') {
      this.ctx
        .resume()
        .then(() => {
          this.applyMusicTransition();
          this.syncMusicBusGain();
          this.syncRainAmbience();
        })
        .catch(() => {});
    }
    this.applyMusicTransition();
    this.syncRainAmbience();
    void this.preloadWeaponSamples();
  }

  updateListener(pos: Vec3, yaw: number, pitch: number): void {
    this.listenerPos.x = pos.x;
    this.listenerPos.y = pos.y;
    this.listenerPos.z = pos.z;
    const listener = this.ctx?.listener;
    if (!listener || !this.ctx) return;

    const cp = Math.cos(pitch);
    const fx = -Math.sin(yaw) * cp;
    const fy = Math.sin(pitch);
    const fz = -Math.cos(yaw) * cp;
    const t = this.ctx.currentTime;

    if (typeof listener.positionX !== 'undefined') {
      listener.positionX.setValueAtTime(pos.x, t);
      listener.positionY.setValueAtTime(pos.y, t);
      listener.positionZ.setValueAtTime(pos.z, t);
      listener.forwardX.setValueAtTime(fx, t);
      listener.forwardY.setValueAtTime(fy, t);
      listener.forwardZ.setValueAtTime(fz, t);
      listener.upX.setValueAtTime(0, t);
      listener.upY.setValueAtTime(1, t);
      listener.upZ.setValueAtTime(0, t);
    } else if (typeof (listener as unknown as { setPosition?: unknown }).setPosition === 'function') {
      const legacy = listener as unknown as {
        setPosition(x: number, y: number, z: number): void;
        setOrientation(fx: number, fy: number, fz: number, ux: number, uy: number, uz: number): void;
      };
      legacy.setPosition(pos.x, pos.y, pos.z);
      legacy.setOrientation(fx, fy, fz, 0, 1, 0);
    }
  }

  /**
   * Prefetches only the menu track first so character GLBs get full startup bandwidth.
   */
  prefetchAudioBuffers(): void {
    if (this.prefetchStarted || typeof fetch !== 'function') return;
    this.prefetchStarted = true;
    const url = MUSIC_AUDIO_PATHS.menu;
    void fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => {
        if (!arr) return;
        if (this.ctx && !this.sampleBuffers.has(url)) {
          return this.ctx
            .decodeAudioData(arr.slice(0))
            .then((buf) => {
              this.sampleBuffers.set(url, buf);
              const wanted = this.resolveDesiredTrackId();
              if (wanted && url === MUSIC_AUDIO_PATHS[wanted] && !this.activeMusicNode) {
                this.applyMusicTransition();
              }
            })
            .catch(() => {});
        }
        this.prefetchedBytes.set(url, arr);
      })
      .catch(() => {});
  }

  private ensureTrackDecoded(track: MusicTrackId): void {
    if (!this.ctx || typeof fetch !== 'function') return;
    const url = MUSIC_AUDIO_PATHS[track];
    if (this.sampleBuffers.has(url) || this.decodingUrls.has(url)) return;
    void this.loadAndDecodeUrl(url);
  }

  private async loadAndDecodeUrl(url: string): Promise<void> {
    if (!this.ctx || this.sampleBuffers.has(url) || this.decodingUrls.has(url)) return;
    this.decodingUrls.add(url);
    try {
      let arr = this.prefetchedBytes.get(url);
      if (arr) {
        this.prefetchedBytes.delete(url);
        arr = arr.slice(0);
      } else {
        const res = await fetch(url);
        if (!res.ok) return;
        arr = await res.arrayBuffer();
      }
      const buf = await this.ctx.decodeAudioData(arr);
      this.sampleBuffers.set(url, buf);
      const wanted = this.resolveDesiredTrackId();
      if (wanted && url === MUSIC_AUDIO_PATHS[wanted] && !this.activeMusicNode) {
        this.applyMusicTransition();
      }
    } catch {
      // Graceful fallback to procedural synthesis if fetch/decode fails.
    } finally {
      this.decodingUrls.delete(url);
    }
  }

  private async preloadWeaponSamples(): Promise<void> {
    if (this.preloadStarted || !this.ctx || typeof fetch !== 'function') return;
    this.preloadStarted = true;
    const menuUrl = MUSIC_AUDIO_PATHS.menu;
    const restUrls: string[] = [
      MUSIC_AUDIO_PATHS.combatNeon,
      MUSIC_AUDIO_PATHS.combatShip,
      MUSIC_AUDIO_PATHS.combatWobble,
      MUSIC_AUDIO_PATHS.victory,
      MUSIC_AUDIO_PATHS.defeat,
    ];
    for (const pair of Object.values(WEAPON_AUDIO_PATHS.shots)) {
      restUrls.push(pair[0], pair[1]);
    }
    for (const url of Object.values(WEAPON_AUDIO_PATHS.mechanics)) {
      restUrls.push(url);
    }
    restUrls.push(
      GAMEPLAY_SFX_PATHS.steps[0],
      GAMEPLAY_SFX_PATHS.steps[1],
      GAMEPLAY_SFX_PATHS.explosion,
      GAMEPLAY_SFX_PATHS.impact,
    );

    // Decode menu music immediately, then stagger remaining tracks & SFX in small batches (2 at a time).
    await this.loadAndDecodeUrl(menuUrl);
    for (let i = 0; i < restUrls.length; i += 2) {
      const batch = restUrls.slice(i, i + 2);
      await Promise.all(batch.map((url) => this.loadAndDecodeUrl(url)));
      if (i + 2 < restUrls.length) {
        await new Promise<void>((resolve) => setTimeout(resolve, 30));
      }
    }
  }

  private createSoftClipCurve(drive: number): Float32Array<ArrayBuffer> {
    const samples = 256;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    const norm = Math.tanh(drive);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = Math.tanh(x * drive) / norm;
    }
    return curve;
  }

  private createUrbanImpulseResponse(ctx: AudioContext): AudioBuffer {
    const duration = 0.85;
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    // Discrete outdoor street building reflections (ms, gain, L/R bias).
    const reflections: [number, number, number][] = [
      [0.022, 0.42, -0.35],
      [0.041, 0.34, 0.45],
      [0.068, 0.28, -0.55],
      [0.105, 0.22, 0.35],
      [0.155, 0.16, -0.25],
      [0.215, 0.12, 0.5],
      [0.295, 0.08, -0.4],
    ];
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      const sign = ch === 0 ? -1 : 1;
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const sec = i / ctx.sampleRate;
        // Fast initial decay + smoothed diffuse tail, rolling off harsh high fizz.
        const env = Math.exp(-sec * 5.6) * Math.min(1, sec / 0.006);
        const white = Math.random() * 2 - 1;
        lp += (white - lp) * (sec < 0.08 ? 0.55 : 0.24);
        data[i] = lp * env * 0.48;
      }
      for (const [delaySec, gain, bias] of reflections) {
        const idx = Math.floor(delaySec * ctx.sampleRate);
        if (idx > 0 && idx < len) {
          const chScale = 1 + bias * sign * 0.35;
          data[idx] += gain * chScale;
        }
      }
      // Gentle high-pass DC removal
      let prevIn = 0;
      let prevOut = 0;
      for (let i = 0; i < len; i++) {
        const out = data[i] - prevIn + 0.992 * prevOut;
        prevIn = data[i];
        prevOut = out;
        data[i] = out;
      }
    }
    return buf;
  }

  attachBus(bus: EventBus): void {
    bus.on('shot', ({ weaponId, isPlayer, evolution, position }) => {
      this.playShot(weaponId, isPlayer, evolution ?? 1, position);
    });
    bus.on('hit', ({ headshot, kill, cracked }) => {
      this.playHitmarker(headshot, kill);
      if (kill) {
        this.playSample(GAMEPLAY_SFX_PATHS.explosion, 0.24, 0.96);
      } else if (cracked) {
        this.playArmorCrack();
      }
    });
    bus.on('reloadMagOut', () => {
      if (!this.playSample(WEAPON_AUDIO_PATHS.mechanics.magOut, 0.58)) {
        this.playPlasticClack(0.55, 660);
      }
    });
    bus.on('reloadMagIn', ({ weaponId }) => {
      const url =
        WEAPON_STATS[weaponId].reloadMode === 'shellByShell'
          ? WEAPON_AUDIO_PATHS.mechanics.shellInsert
          : WEAPON_AUDIO_PATHS.mechanics.magIn;
      if (!this.playSample(url, 0.68)) {
        this.playPlasticClack(0.68, 960);
      }
    });
    bus.on('reloadBoltRack', ({ weaponId }) => {
      const action = WEAPON_STATS[weaponId].cycleAction === 'bolt'
        ? WEAPON_AUDIO_PATHS.mechanics.boltCycle
        : WEAPON_AUDIO_PATHS.mechanics.boltRelease;
      if (!this.playSample(action, 0.62)) this.playPlasticClack(0.52, 1140);
    });
    bus.on('reloadComplete', ({ weaponId }) => {
      if (WEAPON_STATS[weaponId].reloadMode === 'shellByShell' &&
          !this.playSample(WEAPON_AUDIO_PATHS.mechanics.pumpRack, 0.54)) {
        this.playPumpRack();
      }
    });
    bus.on('weaponCycle', ({ kind }) => {
      if (kind === 'pump') {
        if (!this.playSample(WEAPON_AUDIO_PATHS.mechanics.pumpRack, 0.72)) {
          this.playPumpRack();
        }
      } else {
        if (!this.playSample(WEAPON_AUDIO_PATHS.mechanics.boltCycle, 0.76)) {
          this.playBoltAction();
        }
      }
    });
    bus.on('cubePickup', ({ isPlayer }) => {
      if (isPlayer) this.playCubePickup();
    });
    bus.on('weaponEvolve', ({ level, isPlayer }) => {
      if (isPlayer) {
        this.duckUntilMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 1200;
        this.syncMusicBusGain();
        this.playEvolutionFanfare(level);
      }
    });
    bus.on('weaponDowngrade', ({ level, isPlayer }) => {
      if (isPlayer) this.playEvolutionReset(level);
    });
    bus.on('brickBreak', () => {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now - this.lastBrickSfxMs < 90) return;
      this.lastBrickSfxMs = now;
      if (!this.playSample(GAMEPLAY_SFX_PATHS.impact, 0.42)) {
        this.playPlasticClack(0.65, 520);
      }
    });
    bus.on('brickBounce', ({ intensity }) => {
      const now = performance.now();
      if (now - this.lastBounceMs > 95) {
        this.lastBounceMs = now;
        this.playPlasticClack(0.18 * intensity, 1150 + Math.random() * 260);
      }
    });
    bus.on('footstep', ({ sprint, slide }) => {
      if (slide) {
        this.playSlideWhoosh();
      } else {
        const url = GAMEPLAY_SFX_PATHS.steps[this.stepCursor % GAMEPLAY_SFX_PATHS.steps.length];
        this.stepCursor++;
        if (!this.playSample(url, sprint ? 0.24 : 0.14, sprint ? 1.12 : 0.96)) {
          this.playPlasticClack(sprint ? 0.14 : 0.08, sprint ? 360 : 280);
        }
      }
    });
    bus.on('slideCancel', () => this.playSlideCancel());
    bus.on('adsChange', ({ active }) => this.playAdsTransition(active));
    bus.on('meleeSwing', () => this.playMeleeSwing());
    bus.on('meleeHit', ({ target, kill }) => this.playMeleeHit(target, Boolean(kill)));
    bus.on('playerDamage', ({ amount }) => this.playPlayerHurt(amount));
  }

  updateLowHealth(hpRatio: number, alive: boolean, dt: number): void {
    const nextDuck = alive && hpRatio <= 0.3;
    if (nextDuck !== this.isLowHpDuck) {
      this.isLowHpDuck = nextDuck;
      this.syncMusicBusGain();
    } else if (this.duckUntilMs > 0 && (typeof performance !== 'undefined' ? performance.now() : Date.now()) >= this.duckUntilMs) {
      this.duckUntilMs = 0;
      this.syncMusicBusGain();
    }
    if (!alive || hpRatio > 0.32) {
      this.heartbeatCooldown = 0;
      return;
    }
    if (hpRatio > 0.3) return;
    this.heartbeatCooldown -= dt;
    if (this.heartbeatCooldown > 0) return;

    const clampedRatio = Math.max(0, hpRatio);
    const severity = 1 - clampedRatio / 0.3;
    this.heartbeatCooldown = 0.62 + (clampedRatio / 0.3) * 0.43;

    if (!this.ctx || !this.masterGain || this.effectiveSfxVolume <= 0.01) return;
    const t = this.ctx.currentTime;
    const peak = (0.09 + severity * 0.11) * this.effectiveSfxVolume;

    [0, 0.16].forEach((offset, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 58 : 52, t + offset);
      osc.frequency.exponentialRampToValueAtTime(idx === 0 ? 38 : 34, t + offset + 0.11);
      const g = this.ctx!.createGain();
      const gain = idx === 0 ? peak : peak * 0.72;
      g.gain.setValueAtTime(gain, t + offset);
      g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.13);
      osc.connect(g).connect(this.masterGain!);
      osc.start(t + offset);
      osc.stop(t + offset + 0.14);
    });
  }

  private playPlayerHurt(amount: number): void {
    if (!this.ctx || !this.masterGain || this.effectiveSfxVolume <= 0.01) return;
    const now = performance.now();
    if (now - this.lastHurtMs < 70) return;
    this.lastHurtMs = now;

    const t = this.ctx.currentTime;
    const scale = Math.min(1, 0.45 + amount / 55) * this.effectiveSfxVolume;

    // Punchy low chest-thump.
    const thump = this.ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(135, t);
    thump.frequency.exponentialRampToValueAtTime(46, t + 0.13);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.32 * scale, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    thump.connect(tg).connect(this.masterGain);
    thump.start(t);
    thump.stop(t + 0.15);

    // Muffled bandpass armor-hit noise burst.
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1650, t);
      bp.frequency.exponentialRampToValueAtTime(650, t + 0.09);
      bp.Q.value = 1.4;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.24 * scale, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
      src.connect(bp).connect(ng).connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.11);
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 0.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private playSample(url: string, gainScale: number, playbackRate = 1.0): boolean {
    if (!this.ctx || !this.masterGain) return false;
    const buf = this.sampleBuffers.get(url);
    if (!buf) return false;
    const target = this.sfxBus ?? this.masterGain;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = playbackRate * (0.97 + Math.random() * 0.06);
    const g = this.ctx.createGain();
    g.gain.value = gainScale * this.effectiveSfxVolume;
    src.connect(g).connect(target);
    src.start(this.ctx.currentTime);
    return true;
  }

  private pickShotBuffer(weaponId: WeaponId): AudioBuffer | null {
    const pair = WEAPON_AUDIO_PATHS.shots[weaponId];
    const cursor = this.shotVariantCursor.get(weaponId) ?? 0;
    this.shotVariantCursor.set(weaponId, (cursor + 1) % pair.length);
    const primary = this.sampleBuffers.get(pair[cursor]);
    if (primary) return primary;
    for (const url of pair) {
      const alt = this.sampleBuffers.get(url);
      if (alt) return alt;
    }
    return null;
  }

  private playShot(
    weaponId: WeaponId,
    isPlayer: boolean,
    evolution: WeaponEvolutionLevel = 1,
    position?: Vec3,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const volScale = (isPlayer ? 1.0 : 0.78) * this.effectiveSfxVolume;
    if (volScale <= 0.01) return;

    const targetBus = this.sfxBus ?? this.masterGain;
    const t = this.ctx.currentTime;
    const cat = WEAPON_STATS[weaponId].category;
    const sampleBuf = this.pickShotBuffer(weaponId);

    if (sampleBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = sampleBuf;
      const microRate = 0.965 + Math.random() * 0.07;
      src.playbackRate.value = microRate;
      const microGain = 0.93 + Math.random() * 0.14;
      const catGain =
        cat === 'sniper'
          ? 0.98
          : cat === 'shotgun'
            ? 0.94
            : cat === 'rifle'
              ? 0.88
              : cat === 'pistol'
                ? 0.84
                : 0.78;

      if (!isPlayer && position) {
        const dx = position.x - this.listenerPos.x;
        const dy = position.y - this.listenerPos.y;
        const dz = position.z - this.listenerPos.z;
        const dist = Math.hypot(dx, dy, dz);

        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = computeDistanceLowpassHz(dist);
        lp.Q.value = 0.7;

        const g = this.ctx.createGain();
        g.gain.value = volScale * catGain * microGain * 0.9;

        const panner = this.ctx.createPanner();
        panner.panningModel = 'HRTF';
        panner.distanceModel = 'inverse';
        panner.refDistance = 6;
        panner.maxDistance = 75;
        panner.rolloffFactor = 1.15;
        if (typeof panner.positionX !== 'undefined') {
          panner.positionX.setValueAtTime(position.x, t);
          panner.positionY.setValueAtTime(position.y, t);
          panner.positionZ.setValueAtTime(position.z, t);
        } else if (typeof (panner as unknown as { setPosition?: unknown }).setPosition === 'function') {
          (panner as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(
            position.x,
            position.y,
            position.z,
          );
        }

        src.connect(lp).connect(g).connect(panner).connect(targetBus);

        if (this.reverbSend) {
          const wet = this.ctx.createGain();
          const distWet = 0.22 + Math.min(0.23, (dist / 55) * 0.23);
          wet.gain.value = distWet * this.effectiveSfxVolume;
          panner.connect(wet).connect(this.reverbSend);
        }
      } else {
        const g = this.ctx.createGain();
        g.gain.value = (isPlayer ? 1.0 : 0.32) * this.effectiveSfxVolume * catGain * microGain;
        src.connect(g).connect(targetBus);

        if (this.reverbSend) {
          const wetAmount =
            cat === 'sniper' ? 0.32 : cat === 'shotgun' ? 0.26 : cat === 'rifle' ? 0.22 : 0.14;
          const wet = this.ctx.createGain();
          wet.gain.value = wetAmount * (isPlayer ? 1.0 : 0.45);
          g.connect(wet).connect(this.reverbSend);
        }

        // Tactile sub-bass punch on heavy weapons so shots hit cleanly even on laptop speakers.
        if (
          isPlayer &&
          (weaponId === 'eagle50' ||
            weaponId === 'brickPump12' ||
            weaponId === 'boltAwp' ||
            weaponId === 'block50Cal')
        ) {
          const sub = this.ctx.createOscillator();
          sub.type = 'sine';
          sub.frequency.setValueAtTime(weaponId === 'block50Cal' ? 88 : 96, t);
          sub.frequency.exponentialRampToValueAtTime(34, t + 0.12);
          const sg = this.ctx.createGain();
          const subGain =
            weaponId === 'block50Cal' ? 0.22 : weaponId === 'boltAwp' ? 0.2 : 0.16;
          sg.gain.setValueAtTime(subGain * this.effectiveSfxVolume, t);
          sg.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
          sub.connect(sg).connect(targetBus);
          sub.start(t);
          sub.stop(t + 0.14);
        }
      }

      src.start(t);
    } else if (this.noiseBuffer) {
      // Procedural fallback when sample buffer is not yet loaded.
      const fallbackVol = (isPlayer ? 1.0 : 0.25) * this.effectiveSfxVolume;
      let oscType: OscillatorType = 'triangle';
      let baseFreq = 240;
      let endFreq = 48;
      let bodyDur = 0.12;
      let bodyVol = 0.34;
      let noiseFreq = 1400;
      let noiseQ = 1.1;
      let noiseDur = 0.1;
      let noiseVol = 0.3;

      if (weaponId === 'snap9') {
        baseFreq = 275;
        noiseFreq = 1750;
        bodyDur = 0.1;
        noiseDur = 0.085;
      } else if (weaponId === 'eagle50') {
        oscType = 'sawtooth';
        baseFreq = 140;
        endFreq = 38;
        bodyDur = 0.22;
        bodyVol = 0.48;
        noiseFreq = 1050;
        noiseQ = 0.9;
        noiseDur = 0.2;
        noiseVol = 0.42;
      } else if (weaponId === 'arcBlaster') {
        oscType = 'sawtooth';
        baseFreq = 215;
        noiseFreq = 1380;
        bodyDur = 0.09;
        bodyVol = 0.28;
        noiseDur = 0.08;
        noiseVol = 0.26;
      } else if (weaponId === 'brickP90') {
        oscType = 'triangle';
        baseFreq = 250;
        noiseFreq = 1850;
        bodyDur = 0.075;
        bodyVol = 0.25;
        noiseDur = 0.07;
        noiseVol = 0.24;
      } else if (weaponId === 'brick8Rail') {
        baseFreq = 170;
        noiseFreq = 1120;
        bodyDur = 0.14;
        bodyVol = 0.38;
        noiseDur = 0.13;
        noiseVol = 0.32;
      } else if (weaponId === 'ak47') {
        oscType = 'sawtooth';
        baseFreq = 132;
        endFreq = 40;
        bodyDur = 0.17;
        bodyVol = 0.42;
        noiseFreq = 820;
        noiseQ = 0.95;
        noiseDur = 0.16;
        noiseVol = 0.36;
      } else if (cat === 'shotgun') {
        oscType = 'sawtooth';
        baseFreq = weaponId === 'brickPump12' ? 98 : 118;
        endFreq = 30;
        bodyDur = weaponId === 'brickPump12' ? 0.28 : 0.21;
        bodyVol = weaponId === 'brickPump12' ? 0.56 : 0.44;
        noiseFreq = weaponId === 'brickPump12' ? 620 : 760;
        noiseQ = 0.7;
        noiseDur = weaponId === 'brickPump12' ? 0.26 : 0.18;
        noiseVol = weaponId === 'brickPump12' ? 0.5 : 0.4;
      } else if (cat === 'sniper') {
        oscType = 'sawtooth';
        baseFreq = weaponId === 'block50Cal' ? 84 : 112;
        endFreq = 26;
        bodyDur = weaponId === 'block50Cal' ? 0.42 : 0.34;
        bodyVol = weaponId === 'block50Cal' ? 0.65 : 0.58;
        noiseFreq = weaponId === 'block50Cal' ? 680 : 940;
        noiseQ = 0.65;
        noiseDur = weaponId === 'block50Cal' ? 0.4 : 0.32;
        noiseVol = weaponId === 'block50Cal' ? 0.55 : 0.48;
      }

      const osc = this.ctx.createOscillator();
      osc.type = oscType;
      osc.frequency.setValueAtTime(baseFreq, t);
      osc.frequency.exponentialRampToValueAtTime(endFreq, t + bodyDur);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(bodyVol * fallbackVol, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + bodyDur + 0.02);
      osc.connect(og).connect(targetBus);
      osc.start(t);
      osc.stop(t + bodyDur + 0.03);

      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = noiseFreq;
      filter.Q.value = noiseQ;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(noiseVol * fallbackVol, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + noiseDur);
      noise.connect(filter).connect(ng).connect(targetBus);
      noise.start(t);
      noise.stop(t + noiseDur + 0.02);
    }

    // Pack-a-Brick audio signature (layered on top of real sample or fallback).
    const evoVol = (isPlayer ? 1.0 : 0.25) * this.effectiveSfxVolume;
    if (evolution === 2) {
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(115, t);
      sub.frequency.exponentialRampToValueAtTime(42, t + 0.11);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.14 * evoVol, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      sub.connect(sg).connect(targetBus);
      sub.start(t);
      sub.stop(t + 0.13);

      const harm = this.ctx.createOscillator();
      harm.type = 'triangle';
      harm.frequency.setValueAtTime(920, t);
      harm.frequency.exponentialRampToValueAtTime(420, t + 0.075);
      const hg = this.ctx.createGain();
      hg.gain.setValueAtTime(0.12 * evoVol, t);
      hg.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      harm.connect(hg).connect(targetBus);
      harm.start(t);
      harm.stop(t + 0.09);
    } else if (evolution === 3) {
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(130, t);
      sub.frequency.exponentialRampToValueAtTime(36, t + 0.16);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.22 * evoVol, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
      sub.connect(sg).connect(targetBus);
      sub.start(t);
      sub.stop(t + 0.18);

      const pew = this.ctx.createOscillator();
      pew.type = 'sine';
      pew.frequency.setValueAtTime(1620, t);
      pew.frequency.exponentialRampToValueAtTime(340, t + 0.135);
      const pg = this.ctx.createGain();
      pg.gain.setValueAtTime(0.16 * evoVol, t);
      pg.gain.exponentialRampToValueAtTime(0.001, t + 0.145);
      pew.connect(pg).connect(targetBus);
      pew.start(t);
      pew.stop(t + 0.155);

      const det = this.ctx.createOscillator();
      det.type = 'triangle';
      det.frequency.setValueAtTime(1180, t);
      det.frequency.exponentialRampToValueAtTime(260, t + 0.12);
      const dg = this.ctx.createGain();
      dg.gain.setValueAtTime(0.13 * evoVol, t);
      dg.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      det.connect(dg).connect(targetBus);
      det.start(t);
      det.stop(t + 0.14);
    } else if (evolution === 4) {
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(155, t);
      sub.frequency.exponentialRampToValueAtTime(28, t + 0.22);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.28 * evoVol, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.23);
      sub.connect(sg).connect(targetBus);
      sub.start(t);
      sub.stop(t + 0.24);

      const pew1 = this.ctx.createOscillator();
      pew1.type = 'sine';
      pew1.frequency.setValueAtTime(2150, t);
      pew1.frequency.exponentialRampToValueAtTime(380, t + 0.16);
      const pg1 = this.ctx.createGain();
      pg1.gain.setValueAtTime(0.18 * evoVol, t);
      pg1.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
      pew1.connect(pg1).connect(targetBus);
      pew1.start(t);
      pew1.stop(t + 0.18);

      const pew2 = this.ctx.createOscillator();
      pew2.type = 'sawtooth';
      pew2.frequency.setValueAtTime(1420, t);
      pew2.frequency.exponentialRampToValueAtTime(240, t + 0.15);
      const pf = this.ctx.createBiquadFilter();
      pf.type = 'lowpass';
      pf.frequency.value = 2600;
      const pg2 = this.ctx.createGain();
      pg2.gain.setValueAtTime(0.14 * evoVol, t);
      pg2.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      pew2.connect(pf).connect(pg2).connect(targetBus);
      pew2.start(t);
      pew2.stop(t + 0.17);

      const ring = this.ctx.createOscillator();
      ring.type = 'triangle';
      ring.frequency.setValueAtTime(2637, t + 0.015);
      const rg = this.ctx.createGain();
      rg.gain.setValueAtTime(0.08 * evoVol, t + 0.015);
      rg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      ring.connect(rg).connect(targetBus);
      ring.start(t + 0.015);
      ring.stop(t + 0.19);
    }
  }

  private playPumpRack(): void {
    this.playPlasticClackAt(0.55, 580, 0.14);
    this.playPlasticClackAt(0.62, 820, 0.31);
  }

  private playBoltAction(): void {
    this.playPlasticClackAt(0.36, 980, 0.18);
    this.playPlasticClackAt(0.45, 680, 0.3);
    this.playPlasticClackAt(0.48, 760, 0.5);
    this.playPlasticClackAt(0.55, 1180, 0.64);
  }

  private playPlasticClack(volume: number, freq: number): void {
    this.playPlasticClackAt(volume, freq, 0);
  }

  private playPlasticClackAt(volume: number, freq: number, offsetSec: number): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime + offsetSec;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.42, t + 0.042);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq * 1.1;
    filter.Q.value = 3.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(volume * this.effectiveSfxVolume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
    osc.connect(filter).connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  private playHitmarker(headshot: boolean, kill: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    if (this.noiseBuffer) {
      const tick = this.ctx.createBufferSource();
      tick.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = headshot ? 3800 : 2400;
      bp.Q.value = headshot ? 2.8 : 2.0;
      const tg = this.ctx.createGain();
      tg.gain.setValueAtTime(headshot ? 0.2 : 0.16, t);
      tg.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
      tick.connect(bp).connect(tg).connect(this.masterGain);
      tick.start(t);
      tick.stop(t + 0.038);
    }

    if (headshot) {
      // Bright metallic-polymer double harmonic ping.
      [1980, 2970].forEach((freq, idx) => {
        const osc = this.ctx!.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.12, t + 0.085);
        const g = this.ctx!.createGain();
        g.gain.setValueAtTime(idx === 0 ? 0.22 : 0.13, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
        osc.connect(g).connect(this.masterGain!);
        osc.start(t);
        osc.stop(t + 0.1);
      });
    } else {
      // Punchy tactile body snap.
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(980, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.048);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.2, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      osc.connect(g).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.06);
    }

    if (kill) {
      // Low sub-punch.
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(155, t);
      sub.frequency.exponentialRampToValueAtTime(58, t + 0.11);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.28, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      sub.connect(sg).connect(this.masterGain);
      sub.start(t);
      sub.stop(t + 0.13);

      // Two-step ascending kill confirmation chime.
      const k1 = this.ctx.createOscillator();
      k1.type = 'sine';
      k1.frequency.setValueAtTime(587, t + 0.025);
      k1.frequency.exponentialRampToValueAtTime(880, t + 0.11);
      const kg1 = this.ctx.createGain();
      kg1.gain.setValueAtTime(0.2, t + 0.025);
      kg1.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      k1.connect(kg1).connect(this.masterGain);
      k1.start(t + 0.025);
      k1.stop(t + 0.16);

      const k2 = this.ctx.createOscillator();
      k2.type = 'triangle';
      k2.frequency.setValueAtTime(1174, t + 0.065);
      const kg2 = this.ctx.createGain();
      kg2.gain.setValueAtTime(0.14, t + 0.065);
      kg2.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      k2.connect(kg2).connect(this.masterGain);
      k2.start(t + 0.065);
      k2.stop(t + 0.23);
    }
  }

  private playAdsTransition(entering: boolean): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const dur = entering ? 0.06 : 0.05;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(entering ? 650 : 950, t);
    filter.frequency.exponentialRampToValueAtTime(entering ? 1100 : 520, t + dur);
    filter.Q.value = 1.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(entering ? 0.042 : 0.03, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.008);
    src.connect(filter).connect(g).connect(this.masterGain);
    src.start(t);
    src.stop(t + dur + 0.012);
  }

  private playArmorCrack(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(2800, t);
    hp.frequency.exponentialRampToValueAtTime(4200, t + 0.14);
    hp.Q.value = 3.6;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.28, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    src.connect(hp).connect(ng).connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.2);

    const freqs = [2200, 3420];
    freqs.forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t + i * 0.02);
      osc.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.16);
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.14, t + i * 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g).connect(this.masterGain!);
      osc.start(t + i * 0.02);
      osc.stop(t + 0.2);
    });
  }

  private playCubePickup(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, t);
    osc.frequency.exponentialRampToValueAtTime(1480, t + 0.09);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  private playEvolutionFanfare(level: number): void {
    if (!this.ctx || !this.masterGain) return;
    // Crisp mechanical brick-snap assembly clacks before the power-up chime.
    this.playPlasticClackAt(0.45, 760, 0);
    this.playPlasticClackAt(0.55, 1140, 0.07);
    if (level === 4) {
      this.playPlasticClackAt(0.68, 1480, 0.13);
    }

    const t = this.ctx.currentTime + (level === 4 ? 0.16 : 0.11);
    const chord =
      level === 4
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093.0]
        : level === 3
          ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
          : [440, 554.37, 659.25];
    chord.forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = level >= 3 && i >= 3 ? 'sine' : 'triangle';
      const step = level === 4 ? 0.055 : 0.065;
      osc.frequency.setValueAtTime(f, t + i * step);
      const g = this.ctx!.createGain();
      const dur = level === 4 ? 0.56 : level === 3 ? 0.42 : 0.34;
      g.gain.setValueAtTime(level === 4 ? 0.25 : level === 3 ? 0.24 : 0.2, t + i * step);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * step + dur);
      osc.connect(g).connect(this.masterGain!);
      osc.start(t + i * step);
      osc.stop(t + i * step + dur + 0.04);
    });
  }

  private playEvolutionReset(keptLevel: number): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = keptLevel > 1 ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(keptLevel > 1 ? 420 : 380, t);
    osc.frequency.exponentialRampToValueAtTime(keptLevel > 1 ? 185 : 120, t + 0.34);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = keptLevel > 1 ? 1400 : 900;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(keptLevel > 1 ? 0.16 : 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    osc.connect(filter).connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.4);
  }

  private playSlideWhoosh(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.exponentialRampToValueAtTime(220, t + 0.25);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    src.connect(filter).connect(g).connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.28);
  }

  private playSlideCancel(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;

    // Upward air/cloth snap cutting the slide momentum.
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(320, t);
    filter.frequency.exponentialRampToValueAtTime(1450, t + 0.11);
    filter.Q.value = 1.6;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.16, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    src.connect(filter).connect(ng).connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.13);

    // Grounded sprint-plant thump.
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, t);
    osc.frequency.exponentialRampToValueAtTime(95, t + 0.065);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.14, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    osc.connect(og).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.08);

    this.playPlasticClackAt(0.18, 540, 0.02);
  }

  private playMeleeSwing(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;

    // Fast bandpass-swept whoosh for heavy weapon bash.
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(220, t);
    filter.frequency.exponentialRampToValueAtTime(950, t + 0.08);
    filter.frequency.exponentialRampToValueAtTime(300, t + 0.19);
    filter.Q.value = 1.4;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, t);
    ng.gain.linearRampToValueAtTime(0.24 * this.effectiveSfxVolume, t + 0.055);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    src.connect(filter).connect(ng).connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.21);

    this.playPlasticClackAt(0.14 * this.effectiveSfxVolume, 460, 0.015);
  }

  private playMeleeHit(target: 'enemy' | 'brick' | 'wall', kill: boolean): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const vol = this.effectiveSfxVolume;

    // Punchy low-end body/brick thud.
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(target === 'enemy' ? 155 : 130, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime((kill ? 0.42 : target === 'enemy' ? 0.34 : 0.24) * vol, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.125);
    osc.connect(og).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.13);

    // Layer real impact sample when decoded.
    this.playSample(
      GAMEPLAY_SFX_PATHS.impact,
      (target === 'enemy' ? 0.8 : 0.55) * vol,
      target === 'brick' ? 1.15 : 0.92,
    );

    // Crisp filtered crunch burst.
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(target === 'brick' ? 1650 : 980, t);
    bp.Q.value = 1.2;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime((target === 'enemy' ? 0.26 : 0.2) * vol, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    src.connect(bp).connect(ng).connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.09);
  }
}
