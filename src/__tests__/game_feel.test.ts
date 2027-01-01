import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeDistanceLowpassHz,
  MUSIC_AUDIO_PATHS,
  MUSIC_FADE_SEC,
  MUSIC_HEADROOM,
  MUSIC_LOOP_SPECS,
  MUSIC_STATE_MIX,
  ProceduralAudio,
  WEAPON_AUDIO_PATHS,
} from '../audio/ProceduralAudio.ts';
import {
  loadUserSettings,
  resetUserSettings,
  saveUserSettings,
} from '../ui/SettingsStore.ts';
import { BrickBuilder } from '../bricks/BrickBuilder.ts';
import { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import { PlasticPalette } from '../bricks/PlasticPalette.ts';
import {
  CameraShake,
  MAX_SHAKE_PITCH_RAD,
  MAX_SHAKE_ROLL_RAD,
  MAX_SHAKE_YAW_RAD,
} from '../core/CameraShake.ts';
import { EventBus } from '../core/EventBus.ts';
import { InputManager } from '../core/InputManager.ts';
import { WeaponSystem } from '../weapons/WeaponSystem.ts';

describe('Paso 5 Game Feel (CameraShake, Smooth ADS, Sensitivity Scaling & Audio)', () => {
  it('bounds trauma CameraShake, attenuates cleanly in ADS, and decays back to exact 0', () => {
    const shake = new CameraShake();
    expect(shake.pitch).toBe(0);
    expect(shake.yaw).toBe(0);
    expect(shake.roll).toBe(0);

    shake.addTrauma(5.0);
    expect(shake.getTrauma()).toBe(1.0);
    shake.update(0.016, 0);
    expect(Math.abs(shake.pitch)).toBeLessThanOrEqual(MAX_SHAKE_PITCH_RAD);
    expect(Math.abs(shake.yaw)).toBeLessThanOrEqual(MAX_SHAKE_YAW_RAD);
    expect(Math.abs(shake.roll)).toBeLessThanOrEqual(MAX_SHAKE_ROLL_RAD);
    expect(Number.isFinite(shake.pitch + shake.yaw + shake.roll)).toBe(true);

    // ADS reduces shake amplitude by 65%.
    const hipPitch = new CameraShake();
    const adsPitch = new CameraShake();
    hipPitch.addTrauma(0.8);
    adsPitch.addTrauma(0.8);
    hipPitch.update(0.02, 0);
    adsPitch.update(0.02, 1.0);
    expect(Math.abs(adsPitch.pitch)).toBeCloseTo(Math.abs(hipPitch.pitch) * 0.35, 5);

    // Decays smoothly to exact zero.
    for (let i = 0; i < 40; i++) {
      shake.update(0.02, 0);
    }
    expect(shake.getTrauma()).toBe(0);
    expect(shake.pitch).toBe(0);
    expect(shake.yaw).toBe(0);
    expect(shake.roll).toBe(0);

    shake.addTrauma(0.5);
    shake.addHitFlinch(30, 1, 0);
    expect(shake.flinchPitch).toBeGreaterThan(0.03);
    expect(shake.flinchYaw).toBeGreaterThan(0.01);
    expect(shake.flinchRoll).toBeGreaterThan(0.04);

    // Flinch stays strong (65%) even in full ADS and decays cleanly back to 0.
    const adsFlinch = new CameraShake();
    adsFlinch.addHitFlinch(30, -1, 1.0);
    expect(adsFlinch.flinchPitch).toBeCloseTo(shake.flinchPitch * 0.65, 5);
    expect(adsFlinch.flinchRoll).toBeLessThan(0);
    for (let i = 0; i < 60; i++) {
      adsFlinch.update(0.02, 1.0);
    }
    expect(adsFlinch.flinchPitch).toBe(0);
    expect(adsFlinch.flinchYaw).toBe(0);
    expect(adsFlinch.flinchRoll).toBe(0);

    shake.reset();
    expect(shake.getTrauma()).toBe(0);
    expect(shake.flinchPitch).toBe(0);
    expect(shake.flinchYaw).toBe(0);
    expect(shake.flinchRoll).toBe(0);
  });

  it('eases ADS smoothly with S-curve and emits adsChange only on state transitions', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const bus = new EventBus();
    const events: boolean[] = [];
    bus.on('adsChange', ({ active }) => events.push(active));

    const sys = new WeaponSystem(builder, bus, palette);
    sys.resetForNewMatch(['brick8Rail', 'snap9']);

    const base = {
      fireHeld: false,
      reloadPressed: false,
      inspectPressed: false,
      switchTo: null,
      speedRatio: 0,
      isGrounded: true,
      isSprinting: false,
      isSliding: false,
      yawDelta: 0,
      pitchDelta: 0,
      alive: true,
    };

    // Enter ADS (smoothstep starts slower than linear at t=0.25).
    sys.update(0.04, 0.04, { ...base, adsHeld: true });
    const midEnter = sys.getAdsBlend();
    expect(midEnter).toBeGreaterThan(0);
    expect(midEnter).toBeLessThan(0.25);
    expect(events).toEqual([true]);

    for (let i = 0; i < 20; i++) {
      sys.update(0.02, 0.06 + i * 0.02, { ...base, adsHeld: true });
    }
    expect(sys.getAdsBlend()).toBeCloseTo(1.0, 4);
    expect(events).toEqual([true]);

    // Exit ADS cleanly.
    sys.update(0.04, 0.5, { ...base, adsHeld: false });
    expect(sys.getAdsBlend()).toBeLessThan(1.0);
    expect(events).toEqual([true, false]);

    for (let i = 0; i < 20; i++) {
      sys.update(0.02, 0.52 + i * 0.02, { ...base, adsHeld: false });
    }
    expect(sys.getAdsBlend()).toBe(0);

    palette.dispose();
    geom.dispose();
  });

  it('scales touch look sensitivity proportionally in ADS and resets on resetState()', () => {
    const fakeCanvas = {} as HTMLCanvasElement;
    const input = new InputManager(fakeCanvas, () => 'boltAwp', () => ['boltAwp', 'snap9']);
    input.setTouchMode(true);

    input.setAdsSensitivityScale(1.0);
    input.addTouchLookDelta(100, 0);
    const hipYaw = input.sampleFrame().yawDelta;

    input.setAdsSensitivityScale(0.5);
    input.addTouchLookDelta(100, 0);
    const adsYaw = input.sampleFrame().yawDelta;
    expect(adsYaw).toBeCloseTo(hipYaw * 0.5, 5);

    // Clamp bounds [0.25, 1.0].
    input.setAdsSensitivityScale(0.05);
    input.addTouchLookDelta(100, 0);
    expect(input.sampleFrame().yawDelta).toBeCloseTo(hipYaw * 0.25, 5);

    input.resetState();
    input.addTouchLookDelta(100, 0);
    expect(input.sampleFrame().yawDelta).toBeCloseTo(hipYaw, 5);
  });

  it('handles layered hit, headshot, kill, slideCancel, and adsChange events safely in headless Node', () => {
    const bus = new EventBus();
    const audio = new ProceduralAudio();
    audio.attachBus(bus);

    expect(() => {
      bus.emit('adsChange', { active: true, weaponId: 'brick8Rail' });
      bus.emit('adsChange', { active: false, weaponId: 'brick8Rail' });
      bus.emit('hit', { headshot: false, kill: false, distance: 12 });
      bus.emit('hit', { headshot: true, kill: false, distance: 18 });
      bus.emit('hit', { headshot: true, kill: true, distance: 25 });
      bus.emit('slideCancel', { speed: 11.4 });
      bus.emit('meleeSwing', { weaponId: 'brick8Rail' });
      bus.emit('meleeHit', { target: 'enemy', kill: false });
      bus.emit('meleeHit', { target: 'brick', kill: false });
      bus.emit('meleeHit', { target: 'wall', kill: false });
      bus.emit('playerDamage', { amount: 28, fromPos: { x: 4, y: 0, z: -6 } });
      bus.emit('shot', { weaponId: 'ak47', isPlayer: true, evolution: 1 });
      bus.emit('shot', { weaponId: 'boltAwp', isPlayer: false, position: { x: 18, y: 1, z: -24 } });
      bus.emit('reloadStart', { weaponId: 'ak47' });
      bus.emit('reloadMagIn', { weaponId: 'ak47' });
      bus.emit('reloadMagIn', { weaponId: 'brickPump12' });
      bus.emit('reloadComplete', { weaponId: 'brickPump12' });
      bus.emit('weaponCycle', { weaponId: 'brickPump12', kind: 'pump' });
      bus.emit('weaponCycle', { weaponId: 'boltAwp', kind: 'bolt' });
      audio.updateListener({ x: 0, y: 1.7, z: 0 }, 0.3, -0.1);
      audio.setMusicVolume(0.5);
      audio.setMusicState('menu');
      audio.setMusicState('combat');
      audio.setMusicState('silent');
      bus.emit('footstep', { sprint: true, slide: false });
      bus.emit('brickBreak', { brickId: 1, position: { x: 0, y: 1, z: 0 }, color: 'orange' });
      audio.updateLowHealth(0.18, true, 0.1);
      audio.updateLowHealth(1, false, 0.1);
    }).not.toThrow();

    expect(WEAPON_AUDIO_PATHS.shots.ak47.length).toBe(2);
    expect(computeDistanceLowpassHz(4)).toBe(14000);
    expect(computeDistanceLowpassHz(8)).toBe(14000);
    const midHz = computeDistanceLowpassHz(25);
    expect(midHz).toBeGreaterThan(1400);
    expect(midHz).toBeLessThan(14000);
    expect(computeDistanceLowpassHz(55)).toBe(1400);
    expect(computeDistanceLowpassHz(120)).toBe(1400);
  });

  it('loops 4 music tracks with loopStart/loopEnd, 0.5s transitions, non-repeating combat, pause halving & mute persistence', () => {
    const audio = new ProceduralAudio();
    const sources: Array<{
      loop: boolean;
      loopStart: number;
      loopEnd: number;
      startedOffset: number | null;
      stoppedAt: number | null;
      gainRamps: Array<{ value: number; time: number }>;
    }> = [];

    const makeParam = (init = 1) => {
      const ramps: Array<{ value: number; time: number }> = [];
      return {
        value: init,
        ramps,
        setValueAtTime: (v: number) => { ramps.push({ value: v, time: 0 }); },
        linearRampToValueAtTime: (v: number, t: number) => { ramps.push({ value: v, time: t }); },
        setTargetAtTime: (v: number) => { /* track via target getter */ void v; },
        cancelScheduledValues: () => {},
      };
    };

    const fakeCtx = {
      currentTime: 10,
      sampleRate: 44100,
      createBufferSource: () => {
        const gRamps: Array<{ value: number; time: number }> = [];
        const node = {
          buffer: null as unknown,
          loop: false,
          loopStart: 0,
          loopEnd: 0,
          onended: null as (() => void) | null,
          connect: (g: { gain: { ramps: Array<{ value: number; time: number }> } }) => {
            node.gainRamps = g.gain.ramps;
            return g;
          },
          disconnect: () => {},
          start: (_when?: number, offset?: number) => {
            node.startedOffset = offset ?? 0;
          },
          stop: (when?: number) => {
            node.stoppedAt = when ?? fakeCtx.currentTime;
          },
          startedOffset: null as number | null,
          stoppedAt: null as number | null,
          gainRamps: gRamps,
        };
        sources.push(node);
        return node;
      },
      createGain: () => ({
        gain: makeParam(1),
        connect: function () { return this; },
        disconnect: () => {},
      }),
    };

    const bufMap = new Map<string, { duration: number }>();
    for (const url of [
      MUSIC_AUDIO_PATHS.menu,
      MUSIC_AUDIO_PATHS.combatNeon,
      MUSIC_AUDIO_PATHS.combatShip,
      MUSIC_AUDIO_PATHS.combatWobble,
      MUSIC_AUDIO_PATHS.victory,
      MUSIC_AUDIO_PATHS.defeat,
    ]) {
      bufMap.set(url, { duration: 60 });
    }

    // Inject mock Web Audio graph for deterministic headless verification.
    const intern = audio as unknown as {
      ctx: unknown;
      musicBus: { gain: { value: number; setTargetAtTime: (v: number) => void } };
      sfxBus: { gain: { value: number } };
      sampleBuffers: Map<string, { duration: number }>;
    };
    intern.ctx = fakeCtx;
    intern.musicBus = { gain: { value: 1, setTargetAtTime: () => {} } };
    intern.sfxBus = { gain: { value: 1 } };
    intern.sampleBuffers = bufMap;

    // 1. Menu starts at loopStart with 60% mix and does NOT restart on tab switches.
    audio.setMusicVolume(1.0);
    audio.setMusicState('menu');
    expect(sources.length).toBe(1);
    expect(sources[0].loop).toBe(true);
    expect(sources[0].loopStart).toBeCloseTo(MUSIC_LOOP_SPECS.menu.loopStart, 4);
    expect(sources[0].loopEnd).toBeCloseTo(MUSIC_LOOP_SPECS.menu.loopEnd, 4);
    expect(sources[0].startedOffset).toBeCloseTo(MUSIC_LOOP_SPECS.menu.loopStart, 4);
    expect(audio.getTargetMusicBusGain()).toBeCloseTo(MUSIC_STATE_MIX.menu * MUSIC_HEADROOM, 4);
    // Repeated menu calls (switching tabs) keep same source alive.
    audio.setMusicState('menu');
    audio.setMusicState('menu');
    expect(sources.length).toBe(1);

    // 2. Menu -> Combat uses deterministic per-map track, 0.5s fade & 40% mix & starts instantly at loopStart.
    audio.setMusicState('combat', 'neonBlocks');
    expect(sources.length).toBe(2);
    expect(sources[0].stoppedAt).toBeCloseTo(10 + MUSIC_FADE_SEC + 0.03, 2);
    expect(sources[0].gainRamps.some((r) => Math.abs(r.time - (10 + MUSIC_FADE_SEC)) < 0.01)).toBe(true);
    expect(audio.getTargetMusicBusGain()).toBeCloseTo(MUSIC_STATE_MIX.combat * MUSIC_HEADROOM, 4);
    expect(audio.getActiveTrackId()).toBe('combatNeon');
    expect(audio.getCurrentCombatTrackId()).toBe('combatNeon');
    // Repeated starts on the same map keep the exact same track (no randomness).
    audio.setMusicState('combat', 'neonBlocks');
    expect(sources.length).toBe(2);
    expect(audio.getActiveTrackId()).toBe('combatNeon');

    // 3. Pause halves combat music gain without switching tracks; resume restores.
    audio.setMusicPaused(true);
    expect(sources.length).toBe(2);
    expect(audio.getTargetMusicBusGain()).toBeCloseTo(MUSIC_STATE_MIX.combat * 0.5 * MUSIC_HEADROOM, 4);
    audio.setMusicPaused(false);
    expect(audio.getTargetMusicBusGain()).toBeCloseTo(MUSIC_STATE_MIX.combat * MUSIC_HEADROOM, 4);

    // 4. cargoShip -> naval_thunder (combatShip), brickHouse -> fps_wobble (combatWobble).
    audio.setMusicState('combat', 'cargoShip');
    expect(audio.getActiveTrackId()).toBe('combatShip');
    expect(sources[sources.length - 1].loopStart).toBeCloseTo(MUSIC_LOOP_SPECS.combatShip.loopStart, 4);
    audio.setMusicState('combat', 'brickHouse');
    expect(audio.getActiveTrackId()).toBe('combatWobble');
    expect(sources[sources.length - 1].loopStart).toBeCloseTo(MUSIC_LOOP_SPECS.combatWobble.loopStart, 4);

    // 5. Combat -> Victory uses 0.5s fade & 60% mix; leaving Victory returns to menu.
    audio.setMusicState('victory');
    expect(audio.getActiveTrackId()).toBe('victory');
    expect(sources[sources.length - 1].loopStart).toBeCloseTo(MUSIC_LOOP_SPECS.victory.loopStart, 4);
    expect(audio.getTargetMusicBusGain()).toBeCloseTo(MUSIC_STATE_MIX.victory * MUSIC_HEADROOM, 4);
    audio.setMusicState('menu');
    expect(audio.getActiveTrackId()).toBe('menu');

    // 6. Combat -> Defeat plays mournful_loop (60% mix, 0.5s fade); leaving Defeat returns to menu.
    audio.setMusicState('defeat');
    expect(audio.getActiveTrackId()).toBe('defeat');
    expect(sources[sources.length - 1].loopStart).toBeCloseTo(MUSIC_LOOP_SPECS.defeat.loopStart, 4);
    expect(audio.getTargetMusicBusGain()).toBeCloseTo(MUSIC_STATE_MIX.defeat * MUSIC_HEADROOM, 4);
    audio.setMusicState('menu');
    expect(audio.getActiveTrackId()).toBe('menu');

    // 7. Mute toggles silence music & SFX independently without erasing volumes.
    audio.setMusicMuted(true);
    expect(audio.getTargetMusicBusGain()).toBe(0);
    audio.setMusicMuted(false);
    expect(audio.getTargetMusicBusGain()).toBeCloseTo(MUSIC_STATE_MIX.menu * MUSIC_HEADROOM, 4);

    audio.setSfxMuted(true);
    expect(intern.sfxBus.gain.value).toBe(0);
    audio.setSfxMuted(false);
    expect(intern.sfxBus.gain.value).toBe(1);

    // 7. SettingsStore persists musicMuted & sfxMuted.
    const store = new Map<string, string>();
    const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
      },
    });
    try {
      const base = resetUserSettings();
      expect(base.musicMuted).toBe(false);
      expect(base.sfxMuted).toBe(false);
      saveUserSettings({ ...base, musicVolume: 0.65, sfxVolume: 0.85, musicMuted: true, sfxMuted: true });
      const loaded = loadUserSettings();
      expect(loaded.musicVolume).toBe(0.65);
      expect(loaded.sfxVolume).toBe(0.85);
      expect(loaded.musicMuted).toBe(true);
      expect(loaded.sfxMuted).toBe(true);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prevStorage });
    }
  });

  it('guards GameEngine startLocalMatch and pauseMatch against reverting music to menu', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/game/GameEngine.ts'), 'utf8');
    const startMatchBody = src.slice(
      src.indexOf('startLocalMatch(cfg: MatchConfig)'),
      src.indexOf('private leaveToMenu()'),
    );
    expect(startMatchBody).toContain("this.audio.setMusicState('combat', mapId);");
    expect(startMatchBody).not.toContain("this.audio.setMusicState('menu')");

    const endMatchBody = src.slice(
      src.indexOf('private finishMatch('),
      src.indexOf('private buildCurrentScoreboard()'),
    );
    expect(endMatchBody).toContain("'victory'");
    expect(endMatchBody).toContain("'defeat'");

    const pauseMatchBody = src.slice(
      src.indexOf('private pauseMatch()'),
      src.indexOf('private resumeMatch()'),
    );
    expect(pauseMatchBody).toContain('this.audio.setMusicPaused(true);');
    expect(pauseMatchBody).not.toContain("this.audio.setMusicState('menu')");
  });

  it('defers starting menu music while AudioContext is suspended and starts immediately once running', () => {
    const audio = new ProceduralAudio();
    let startedCount = 0;
    let lastOffset = -1;
    const fakeCtx = {
      state: 'suspended' as AudioContextState,
      currentTime: 0,
      sampleRate: 44100,
      createBuffer: () => ({}),
      createBufferSource: () => ({
        buffer: null as unknown,
        loop: false,
        loopStart: 0,
        loopEnd: 0,
        connect: function () { return this; },
        disconnect: () => {},
        start: (_w?: number, offset?: number) => {
          startedCount++;
          lastOffset = offset ?? 0;
        },
        stop: () => {},
      }),
      createGain: () => ({
        gain: {
          value: 1,
          setValueAtTime: () => {},
          linearRampToValueAtTime: () => {},
          setTargetAtTime: () => {},
          cancelScheduledValues: () => {},
        },
        connect: function () { return this; },
        disconnect: () => {},
      }),
      resume: async () => {
        fakeCtx.state = 'running';
      },
    };
    const intern = audio as unknown as {
      ctx: typeof fakeCtx;
      musicBus: { gain: { value: number; setTargetAtTime: () => void } };
      sampleBuffers: Map<string, { duration: number }>;
    };
    intern.ctx = fakeCtx;
    intern.musicBus = { gain: { value: 1, setTargetAtTime: () => {} } };
    intern.sampleBuffers = new Map([[MUSIC_AUDIO_PATHS.menu, { duration: 60 }]]);

    // While suspended (e.g., before iOS Safari gesture), do not prematurely lock activeMusicNode.
    audio.setMusicState('menu');
    expect(audio.isContextRunning()).toBe(false);
    expect(audio.getActiveTrackId()).toBeNull();
    expect(startedCount).toBe(0);

    // Once context enters 'running', menu starts immediately at loopStart.
    fakeCtx.state = 'running';
    audio.unlock();
    expect(audio.isContextRunning()).toBe(true);
    expect(audio.getActiveTrackId()).toBe('menu');
    expect(lastOffset).toBeCloseTo(MUSIC_LOOP_SPECS.menu.loopStart, 4);
  });

  it('sets navigator.audioSession to playback for iOS loudspeaker output in Silent Mode', () => {
    const audioSession = { type: 'ambient' };
    const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X)', audioSession },
    });
    try {
      const audio = new ProceduralAudio();
      const intern = audio as unknown as {
        ctx: {
          state: string;
          currentTime: number;
          createBuffer: () => unknown;
          createBufferSource: () => {
            buffer: unknown;
            connect: () => void;
            start: () => void;
          };
          destination: unknown;
          resume: () => Promise<void>;
        };
        musicBus: { gain: { value: number; setTargetAtTime: () => void } };
      };
      intern.ctx = {
        state: 'suspended',
        currentTime: 0,
        createBuffer: () => ({}),
        createBufferSource: () => ({ buffer: null, connect: () => {}, start: () => {} }),
        destination: {},
        resume: async () => {},
      };
      intern.musicBus = { gain: { value: 1, setTargetAtTime: () => {} } };

      audio.tryAutoStart();
      expect(audioSession.type).toBe('playback');

      audioSession.type = 'ambient';
      audio.unlock();
      expect(audioSession.type).toBe('playback');
    } finally {
      if (origNavDesc) Object.defineProperty(globalThis, 'navigator', origNavDesc);
    }
  });

  it('resumes AudioContext from iOS interrupted state (headphone unplug) and plays menu track', async () => {
    const audio = new ProceduralAudio();
    let resumeCalls = 0;
    const fakeCtx = {
      state: 'interrupted' as unknown as AudioContextState,
      currentTime: 0,
      sampleRate: 44100,
      createBuffer: () => ({}),
      createBufferSource: () => ({
        buffer: null as unknown,
        loop: false,
        loopStart: 0,
        loopEnd: 0,
        connect: function () { return this; },
        disconnect: () => {},
        start: () => {},
        stop: () => {},
      }),
      createGain: () => ({
        gain: {
          value: 1,
          setValueAtTime: () => {},
          linearRampToValueAtTime: () => {},
          setTargetAtTime: () => {},
          cancelScheduledValues: () => {},
        },
        connect: function () { return this; },
        disconnect: () => {},
      }),
      resume: async () => {
        resumeCalls++;
        fakeCtx.state = 'running';
      },
    };
    const intern = audio as unknown as {
      ctx: typeof fakeCtx;
      musicBus: { gain: { value: number; setTargetAtTime: () => void } };
      sampleBuffers: Map<string, { duration: number }>;
    };
    intern.ctx = fakeCtx;
    intern.musicBus = { gain: { value: 1, setTargetAtTime: () => {} } };
    intern.sampleBuffers = new Map([[MUSIC_AUDIO_PATHS.menu, { duration: 60 }]]);

    audio.setMusicState('menu');
    expect(audio.getActiveTrackId()).toBeNull();

    audio.unlock();
    await Promise.resolve();

    expect(resumeCalls).toBe(1);
    expect(audio.isContextRunning()).toBe(true);
    expect(audio.getActiveTrackId()).toBe('menu');
  });

  it('falls back to a looping inline silent WAV <audio> element on older iOS without audioSession', () => {
    const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const origDocDesc = Object.getOwnPropertyDescriptor(globalThis, 'document');
    let playCalls = 0;
    const attrs = new Map<string, string>();
    const fakeEl = {
      loop: false,
      preload: '',
      muted: true,
      volume: 0,
      src: '',
      playsInline: false,
      setAttribute: (k: string, v: string) => { attrs.set(k, v); },
      play: () => {
        playCalls++;
        return Promise.resolve();
      },
      pause: () => {},
    };
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_7 like Mac OS X)', platform: 'iPhone' },
    });
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        createElement: (tag: string) => {
          if (tag === 'audio') return fakeEl;
          throw new Error(`Unexpected tag: ${tag}`);
        },
      },
    });
    try {
      const audio = new ProceduralAudio();
      const intern = audio as unknown as {
        ctx: {
          state: string;
          currentTime: number;
          createBuffer: () => unknown;
          createBufferSource: () => {
            buffer: unknown;
            connect: () => void;
            start: () => void;
          };
          destination: unknown;
          resume: () => Promise<void>;
        };
        musicBus: { gain: { value: number; setTargetAtTime: () => void } };
      };
      intern.ctx = {
        state: 'running',
        currentTime: 0,
        createBuffer: () => ({}),
        createBufferSource: () => ({ buffer: null, connect: () => {}, start: () => {} }),
        destination: {},
        resume: async () => {},
      };
      intern.musicBus = { gain: { value: 1, setTargetAtTime: () => {} } };

      audio.unlock();
      expect(fakeEl.loop).toBe(true);
      expect(fakeEl.muted).toBe(false);
      expect(fakeEl.playsInline).toBe(true);
      expect(fakeEl.src.startsWith('data:audio/wav;base64,')).toBe(true);
      expect(attrs.get('x-webkit-airplay')).toBe('deny');
      expect(playCalls).toBe(1);
    } finally {
      if (origNavDesc) Object.defineProperty(globalThis, 'navigator', origNavDesc);
      else delete (globalThis as { navigator?: unknown }).navigator;
      if (origDocDesc) Object.defineProperty(globalThis, 'document', origDocDesc);
      else delete (globalThis as { document?: unknown }).document;
    }
  });

  it('toggles night-rain ambience cleanly and restores neonBlocks menu skyline in GameEngine', () => {
    const audio = new ProceduralAudio();
    expect(audio.isRainAmbienceActive()).toBe(false);
    expect(() => audio.setRainAmbience(true)).not.toThrow();
    expect(audio.isRainAmbienceActive()).toBe(true);
    expect(() => audio.setRainAmbience(false)).not.toThrow();
    expect(audio.isRainAmbienceActive()).toBe(false);
    expect(() => audio.playThunder(1.1, 0.85)).not.toThrow();
    expect(() => audio.playTeamSwitch('red')).not.toThrow();
    expect(() => audio.playTeamSwitch('blue')).not.toThrow();

    const engineSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/game/GameEngine.ts'), 'utf8');
    expect(engineSrc).toContain('this.audio.setRainAmbience(isNightRain);');
    expect(engineSrc).toContain('this.entities.setNightVisibilityBoost(isNightRain);');
    expect(engineSrc).toContain('this.audio.playThunder(thunder.delaySec, thunder.intensity);');
    expect(engineSrc).toContain('shipSwellRoll');
    expect(engineSrc).toContain('mapName: this.arenaBlueprint.name,');
    const leaveBody = engineSrc.slice(
      engineSrc.indexOf('private leaveToMenu()'),
      engineSrc.indexOf('private pauseMatch()'),
    );
    expect(leaveBody).toContain("this.buildWorld('neonBlocks');");
  });

  it('bounds and decays synchronized reload camera micro-impulses cleanly', () => {
    const shake = new CameraShake();
    shake.addReloadImpulse(0.5, -0.5);
    expect(shake.reloadPitch).toBeLessThanOrEqual(0.026);
    expect(shake.reloadRoll).toBeGreaterThanOrEqual(-0.032);
    for (let i = 0; i < 60; i++) shake.update(0.02, 0);
    expect(shake.reloadPitch).toBe(0);
    expect(shake.reloadRoll).toBe(0);
  });
});
