export const MAX_SHAKE_PITCH_RAD = 0.018;
export const MAX_SHAKE_YAW_RAD = 0.014;
export const MAX_SHAKE_ROLL_RAD = 0.022;
const TRAUMA_DECAY_RATE = 2.6;

/**
 * Bounded deterministic trauma-based camera micro-shake (zero Three.js imports,
 * zero allocations). Automatically attenuated by 65% in ADS to protect aim precision.
 */
export class CameraShake {
  private trauma = 0;
  private time = 0;
  pitch = 0;
  yaw = 0;
  roll = 0;

  addTrauma(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  getTrauma(): number {
    return this.trauma;
  }

  reset(): void {
    this.trauma = 0;
    this.pitch = 0;
    this.yaw = 0;
    this.roll = 0;
  }

  update(rawDt: number, adsBlend = 0): void {
    const dt = Math.min(0.05, Math.max(0, Number.isFinite(rawDt) ? rawDt : 0));
    this.trauma = Math.max(0, this.trauma - TRAUMA_DECAY_RATE * dt);
    if (this.trauma <= 1e-4) {
      this.trauma = 0;
      this.pitch = 0;
      this.yaw = 0;
      this.roll = 0;
      return;
    }

    this.time += dt;
    const adsClamped = Math.max(0, Math.min(1, adsBlend));
    const amp = this.trauma * this.trauma * (1 - adsClamped * 0.65);

    this.pitch =
      (Math.sin(this.time * 31.4) * 0.65 + Math.sin(this.time * 57.1 + 1.1) * 0.35) *
      MAX_SHAKE_PITCH_RAD *
      amp;
    this.yaw =
      (Math.cos(this.time * 26.8 + 0.7) * 0.65 + Math.sin(this.time * 49.3 + 2.4) * 0.35) *
      MAX_SHAKE_YAW_RAD *
      amp;
    this.roll =
      (Math.sin(this.time * 22.5 + 1.9) * 0.65 + Math.cos(this.time * 43.7) * 0.35) *
      MAX_SHAKE_ROLL_RAD *
      amp;
  }
}
