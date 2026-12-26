import type { EventBus } from '../core/EventBus.ts';
import type { WeaponId } from '../core/Types.ts';

/**
 * Pure procedural Web Audio API synthesizer: punchy shots, authentic plastic toy
 * *CLACK* transients, active Snap Reload chime, hitmarkers, cube pickups and fanfares.
 */
export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.7;
  private lastBounceMs = 0;

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain) {
      this.masterGain.gain.value = this.volume;
    }
  }

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  attachBus(bus: EventBus): void {
    bus.on('shot', ({ weaponId, isPlayer, overclock }) => {
      this.playShot(weaponId, isPlayer ? 1.0 : 0.25, overclock);
    });
    bus.on('hit', ({ headshot, kill, cracked }) => {
      this.playHitmarker(headshot, kill);
      if (cracked && !kill) {
        this.playArmorCrack();
      }
    });
    bus.on('reloadStart', () => this.playPlasticClack(0.55, 720));
    bus.on('reloadSnap', ({ result }) => {
      if (result === 'perfect') this.playSnapSuccess();
      else if (result === 'jammed') this.playJamBuzz();
    });
    bus.on('reloadComplete', () => this.playPlasticClack(0.45, 980));
    bus.on('cubePickup', ({ isPlayer }) => {
      if (isPlayer) this.playCubePickup();
    });
    bus.on('weaponEvolve', ({ level, isPlayer }) => {
      if (isPlayer) this.playEvolutionFanfare(level);
    });
    bus.on('brickBreak', () => this.playPlasticClack(0.65, 520));
    bus.on('brickBounce', ({ intensity }) => {
      const now = performance.now();
      if (now - this.lastBounceMs > 95) {
        this.lastBounceMs = now;
        this.playPlasticClack(0.18 * intensity, 1150 + Math.random() * 260);
      }
    });
    bus.on('footstep', ({ sprint, slide }) => {
      if (slide) this.playSlideWhoosh();
      else this.playPlasticClack(sprint ? 0.14 : 0.08, sprint ? 360 : 280);
    });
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

  private playShot(weaponId: WeaponId, volScale: number, overclock: boolean): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;

    if (weaponId === 'sword') {
      // Crisp air whoosh + plastic edge chime.
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(600, t);
      filter.frequency.exponentialRampToValueAtTime(1900, t + 0.11);
      filter.Q.value = 1.8;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.28 * volScale, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      src.connect(filter).connect(g).connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.17);
      return;
    }

    // Punchy low body oscillator.
    const osc = this.ctx.createOscillator();
    osc.type = weaponId === 'blaster' ? 'sawtooth' : 'triangle';
    const baseFreq = weaponId === 'pistol' ? 260 : weaponId === 'blaster' ? 190 : 145;
    osc.frequency.setValueAtTime(overclock ? baseFreq * 1.25 : baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + (weaponId === 'rifle' ? 0.18 : 0.11));

    const og = this.ctx.createGain();
    og.gain.setValueAtTime((weaponId === 'rifle' ? 0.45 : 0.34) * volScale, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + (weaponId === 'rifle' ? 0.2 : 0.12));
    osc.connect(og).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.22);

    // Filtered noise crack + plastic snap.
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = weaponId === 'pistol' ? 1650 : weaponId === 'blaster' ? 1100 : 880;
    filter.Q.value = 1.1;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.32 * volScale, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + (weaponId === 'rifle' ? 0.19 : 0.095));
    noise.connect(filter).connect(ng).connect(this.masterGain);
    noise.start(t);
    noise.stop(t + 0.21);
  }

  private playPlasticClack(volume: number, freq: number): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.42, t + 0.042);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq * 1.1;
    filter.Q.value = 3.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
    osc.connect(filter).connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  private playHitmarker(headshot: boolean, kill: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = headshot ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(headshot ? 1950 : 1280, t);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 2450 : 720, t + 0.055);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(headshot ? 0.28 : 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.07);

    if (kill) {
      const kOsc = this.ctx.createOscillator();
      kOsc.type = 'sine';
      kOsc.frequency.setValueAtTime(523, t + 0.03);
      kOsc.frequency.exponentialRampToValueAtTime(1046, t + 0.14);
      const kg = this.ctx.createGain();
      kg.gain.setValueAtTime(0.24, t + 0.03);
      kg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      kOsc.connect(kg).connect(this.masterGain);
      kOsc.start(t + 0.03);
      kOsc.stop(t + 0.2);
    }
  }

  private playArmorCrack(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    // High-clarity crystalline glass/shield shatter cue (Apex Legends "cracked" style).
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

  private playSnapSuccess(): void {
    if (!this.ctx || !this.masterGain) return;
    this.playPlasticClack(0.75, 1320);
    const t = this.ctx.currentTime;
    const notes = [659.25, 987.77, 1318.5];
    notes.forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + idx * 0.035);
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.18, t + idx * 0.035);
      g.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.035 + 0.14);
      osc.connect(g).connect(this.masterGain!);
      osc.start(t + idx * 0.035);
      osc.stop(t + idx * 0.035 + 0.16);
    });
  }

  private playJamBuzz(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.linearRampToValueAtTime(95, t + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.18);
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
    const t = this.ctx.currentTime;
    const chord = level === 3 ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    chord.forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t + i * 0.06);
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.22, t + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.35);
      osc.connect(g).connect(this.masterGain!);
      osc.start(t + i * 0.06);
      osc.stop(t + i * 0.06 + 0.38);
    });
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
}
