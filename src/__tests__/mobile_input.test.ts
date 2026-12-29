import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { BrickBuilder } from '../bricks/BrickBuilder.ts';
import { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import { PlasticPalette } from '../bricks/PlasticPalette.ts';
import { EventBus } from '../core/EventBus.ts';
import { InputManager } from '../core/InputManager.ts';
import { installSafariZoomLock } from '../core/SafariViewportLock.ts';
import { WeaponSystem } from '../weapons/WeaponSystem.ts';
import { getEffectiveStats } from '../weapons/WeaponStats.ts';

describe('Mobile Touch Input Controls & Auto-Fire', () => {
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

  it('toggles touch auto-fire cleanly and clears it when disabled or reset', () => {
    const fakeCanvas = {} as HTMLCanvasElement;
    const input = new InputManager(fakeCanvas, () => 'brick8Rail', () => ['brick8Rail', 'snap9']);
    input.setTouchMode(true);
    input.setTouchAutoFireEnabled(true);
    expect(input.isTouchAutoFireEnabled()).toBe(true);

    input.setTouchAutoFireHeld(true);
    expect(input.sampleFrame().fire).toBe(true);

    input.setTouchAutoFireEnabled(false);
    expect(input.isTouchAutoFireEnabled()).toBe(false);
    input.setTouchAutoFireHeld(true);
    expect(input.sampleFrame().fire).toBe(false);

    input.setTouchAutoFireEnabled(true);
    input.setTouchAutoFireHeld(true);
    input.resetState();
    expect(input.sampleFrame().fire).toBe(false);
  });

  it('fires semi-auto weapons repeatedly when autoFireTarget stays locked', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const sys = new WeaponSystem(builder, new EventBus(), palette);
    sys.resetForNewMatch(['eagle50', 'snap9']);

    const baseOpts = {
      fireHeld: false,
      adsHeld: false,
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

    // Clear brief equip dip.
    sys.update(0.25, 0.25, baseOpts);

    const shot1 = sys.update(0.016, 0.27, { ...baseOpts, autoFireTarget: true });
    expect(shot1?.fired).toBe(true);

    // Advance past semi-auto fire interval while keeping autoFireTarget held true.
    const interval = getEffectiveStats('eagle50', 1).fireIntervalSec;
    const shot2 = sys.update(interval + 0.05, 0.27 + interval + 0.05, {
      ...baseOpts,
      autoFireTarget: true,
    });
    expect(shot2?.fired).toBe(true);

    palette.dispose();
    geom.dispose();
  });

  it('locks iOS Safari double-tap/pinch/wheel zoom and declares 100dvh fullscreen PWA rules', () => {
    const docListeners = new Map<string, (e: unknown) => void>();
    const winListeners = new Map<string, (e: unknown) => void>();
    const fakeDoc = {
      addEventListener: (type: string, cb: (e: unknown) => void) => { docListeners.set(type, cb); },
      removeEventListener: (type: string) => { docListeners.delete(type); },
    } as unknown as Document;
    const fakeWin = {
      addEventListener: (type: string, cb: (e: unknown) => void) => { winListeners.set(type, cb); },
      removeEventListener: (type: string) => { winListeners.delete(type); },
      scrollTo: vi.fn(),
    } as unknown as Window;

    const cleanup = installSafariZoomLock(fakeDoc, fakeWin);

    // 1. Pinch gestures & dblclick are always prevented.
    for (const evType of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) {
      const ev = { cancelable: true, preventDefault: vi.fn() };
      docListeners.get(evType)!(ev);
      expect(ev.preventDefault, `${evType} must preventDefault`).toHaveBeenCalledTimes(1);
    }

    // 2. Ctrl+wheel zoom prevented; normal wheel allowed.
    const ctrlWheel = { ctrlKey: true, metaKey: false, cancelable: true, preventDefault: vi.fn() };
    winListeners.get('wheel')!(ctrlWheel);
    expect(ctrlWheel.preventDefault).toHaveBeenCalledTimes(1);

    const normalWheel = { ctrlKey: false, metaKey: false, cancelable: true, preventDefault: vi.fn() };
    winListeners.get('wheel')!(normalWheel);
    expect(normalWheel.preventDefault).not.toHaveBeenCalled();

    // 3. Rapid double-tap prevents zoom and forwards second click on buttons.
    const dateSpy = vi.spyOn(Date, 'now');
    const btnClick = vi.fn();
    const fakeBtn = {
      tagName: 'BUTTON',
      closest: (sel: string) => (sel.includes('button') ? { click: btnClick } : null),
    };
    dateSpy.mockReturnValue(1000);
    docListeners.get('touchstart')!({ touches: [{ clientX: 50, clientY: 50 }], target: fakeBtn, cancelable: true, preventDefault: vi.fn() });
    const tap1 = { changedTouches: [{ clientX: 50, clientY: 50 }], target: fakeBtn, cancelable: true, preventDefault: vi.fn() };
    docListeners.get('touchend')!(tap1);
    expect(tap1.preventDefault).not.toHaveBeenCalled();

    dateSpy.mockReturnValue(1180);
    docListeners.get('touchstart')!({ touches: [{ clientX: 52, clientY: 51 }], target: fakeBtn, cancelable: true, preventDefault: vi.fn() });
    const tap2 = { changedTouches: [{ clientX: 52, clientY: 51 }], target: fakeBtn, cancelable: true, preventDefault: vi.fn() };
    docListeners.get('touchend')!(tap2);
    expect(tap2.preventDefault).toHaveBeenCalledTimes(1);
    expect(btnClick).toHaveBeenCalledTimes(1);
    dateSpy.mockRestore();

    cleanup();
    expect(docListeners.size).toBe(0);
    expect(winListeners.size).toBe(0);

    // 4. Verify index.html, manifest.webmanifest & styles.css fullscreen rules.
    const root = process.cwd();
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    expect(html).toContain('maximum-scale=1.0');
    expect(html).toContain('user-scalable=no');
    expect(html).toContain('viewport-fit=cover');
    expect(html).toContain('/manifest.webmanifest');

    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, 'public/manifest.webmanifest'), 'utf8'),
    ) as { display: string; orientation: string };
    expect(manifest.display).toBe('fullscreen');
    expect(manifest.orientation).toBe('landscape');

    const css = fs.readFileSync(path.join(root, 'src/ui/styles.css'), 'utf8');
    expect(css).toContain('height: 100dvh;');
    expect(css).toContain('overscroll-behavior: none;');
    expect(css).toContain('touch-action: manipulation;');
  });
});
