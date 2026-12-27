import type { EventBus } from '../core/EventBus.ts';
import type { WeaponId } from '../core/Types.ts';
import { WEAPON_STATS } from '../weapons/WeaponStats.ts';

/**
 * Pure procedural Web Audio API synthesizer: category-distinct weapon reports,
 * authentic plastic toy *CLACK* transients, shotgun pump rack, sniper bolt cycle,
 * hitmarkers, cube pickups and evolution fanfares.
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
    bus.on('shot', ({ weaponId, isPlayer }) => {
      this.playShot(weaponId, isPlayer ? 1.0 : 0.25);
    });
    bus.on('hit', ({ headshot, kill, cracked }) => {
      this.playHitmarker(headshot, kill);
      if (cracked && !kill) {
        this.playArmorCrack();
      }
    });
    bus.on('reloadStart', () => this.playPlasticClack(0.55, 660));
    bus.on('reloadMagIn', () => this.playPlasticClack(0.68, 960));
    bus.on('reloadComplete', () => this.playPlasticClack(0.52, 1140));
    bus.on('weaponCycle', ({ kind }) => {
      if (kind === 'pump') this.playPumpRack();
      else this.playBoltAction();
    });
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
    bus.on('slideCancel', () => this.playSlideCancel());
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

  private playShot(weaponId: WeaponId, volScale: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const cat = WEAPON_STATS[weaponId].category;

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
    og.gain.setValueAtTime(bodyVol * volScale, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + bodyDur + 0.02);
    osc.connect(og).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + bodyDur + 0.03);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = noiseFreq;
    filter.Q.value = noiseQ;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(noiseVol * volScale, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + noiseDur);
    noise.connect(filter).connect(ng).connect(this.masterGain);
    noise.start(t);
    noise.stop(t + noiseDur + 0.02);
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
}
