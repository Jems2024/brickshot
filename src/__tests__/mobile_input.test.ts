import { describe, expect, it } from 'vitest';
import { InputManager } from '../core/InputManager.ts';

describe('Mobile Touch Input Controls', () => {
  it('merges analog thumbstick movement, auto-sprint, look delta, ADS toggle and weapon switch', () => {
    const fakeCanvas = {} as HTMLCanvasElement;
    const input = new InputManager(fakeCanvas, () => 'brick8Rail', () => ['brick8Rail', 'snap9']);
    input.setTouchMode(true);

    expect(input.isLocked()).toBe(true);

    input.setTouchMove(0, -0.95);
    input.addTouchLookDelta(20, -10);
    input.setTouchFire(true);
    expect(input.toggleTouchAds()).toBe(true);
    input.triggerReload();
    input.triggerWeaponSwitch('snap9');

    const frame = input.sampleFrame();
    expect(frame.forward).toBeCloseTo(0.95, 2);
    expect(frame.right).toBe(0);
    expect(frame.sprint).toBe(true);
    expect(frame.fire).toBe(true);
    expect(frame.ads).toBe(true);
    expect(frame.reload).toBe(true);
    expect(frame.weaponSwitch).toBe('snap9');
    expect(frame.yawDelta).toBeLessThan(0);
    expect(frame.pitchDelta).toBeGreaterThan(0);

    input.resetState();
    const after = input.sampleFrame();
    expect(after.forward).toBe(0);
    expect(after.fire).toBe(false);
    expect(after.ads).toBe(false);
    expect(after.sprint).toBe(false);
  });
});
