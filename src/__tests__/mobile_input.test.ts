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

  it('locks iOS Safari double-tap/pinch/wheel zoom at 1.0x and never traps a zoomed viewport', () => {
    const docListeners = new Map<string, (e: unknown) => void>();
    const winListeners = new Map<string, (e: unknown) => void>();
    const metaValues: string[] = [];
    let metaContent =
      'width=device-width, initial-scale=1.0, minimum-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover';
    const fakeMeta = {
      getAttribute: (name: string) => (name === 'content' ? metaContent : null),
      setAttribute: (name: string, val: string) => {
        if (name === 'content') {
          metaValues.push(val);
          metaContent = val;
        }
      },
    };
    const fakeDoc = {
      querySelector: (sel: string) => (sel === 'meta[name="viewport"]' ? fakeMeta : null),
      addEventListener: (type: string, cb: (e: unknown) => void) => { docListeners.set(type, cb); },
      removeEventListener: (type: string) => { docListeners.delete(type); },
    } as unknown as Document;

    let viewportScale = 1.0;
    const rafQueue: Array<() => void> = [];
    const fakeWin = {
      visualViewport: {
        get scale() {
          return viewportScale;
        },
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
      addEventListener: (type: string, cb: (e: unknown) => void) => { winListeners.set(type, cb); },
      removeEventListener: (type: string) => { winListeners.delete(type); },
      requestAnimationFrame: (cb: () => void) => {
        rafQueue.push(cb);
        return rafQueue.length;
      },
      scrollTo: vi.fn(),
    } as unknown as Window;

    const cleanup = installSafariZoomLock(fakeDoc, fakeWin);

    // 1. At 1.0x scale: pinch gestures, multi-touch outside mobile controls & dblclick are prevented.
    for (const evType of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) {
      const ev = { cancelable: true, preventDefault: vi.fn() };
      docListeners.get(evType)!(ev);
      expect(ev.preventDefault, `${evType} must preventDefault`).toHaveBeenCalledTimes(1);
    }

    const multiTouchNormal = {
      touches: [{ clientX: 10, clientY: 10 }, { clientX: 90, clientY: 90 }],
      target: { closest: () => null },
      cancelable: true,
      preventDefault: vi.fn(),
    };
    docListeners.get('touchstart')!(multiTouchNormal);
    expect(multiTouchNormal.preventDefault).toHaveBeenCalledTimes(1);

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

    // 4. When zoomed in (e.g. Safari cached 3.5x zoom): allow pinch-out escape & block pinch-in.
    viewportScale = 3.5;
    const gsZoomed = { cancelable: true, preventDefault: vi.fn() };
    docListeners.get('gesturestart')!(gsZoomed);
    expect(gsZoomed.preventDefault).not.toHaveBeenCalled();

    const gcPinchOut = { scale: 0.65, cancelable: true, preventDefault: vi.fn() };
    docListeners.get('gesturechange')!(gcPinchOut);
    expect(gcPinchOut.preventDefault).not.toHaveBeenCalled();

    const gcPinchIn = { scale: 1.25, cancelable: true, preventDefault: vi.fn() };
    docListeners.get('gesturechange')!(gcPinchIn);
    expect(gcPinchIn.preventDefault).toHaveBeenCalledTimes(1);

    const multiTouchZoomed = {
      touches: [{ clientX: 10, clientY: 10 }, { clientX: 90, clientY: 90 }],
      target: { closest: () => null },
      cancelable: true,
      preventDefault: vi.fn(),
    };
    docListeners.get('touchstart')!(multiTouchZoomed);
    expect(multiTouchZoomed.preventDefault).not.toHaveBeenCalled();

    // pageshow triggers viewport meta refresh + scrollTo(0, 0).
    winListeners.get('pageshow')!({});
    expect(fakeWin.scrollTo).toHaveBeenCalledWith(0, 0);
    expect(metaValues[0]).toContain('maximum-scale=1.0001');
    while (rafQueue.length > 0) rafQueue.shift()!();
    expect(metaContent).toContain('maximum-scale=1.0');
    expect(metaContent).not.toContain('maximum-scale=1.0001');

    cleanup();
    expect(docListeners.size).toBe(0);
    expect(winListeners.size).toBe(0);

    // 5. Verify install() itself resets zoomed viewport immediately on load.
    viewportScale = 3.5;
    metaValues.length = 0;
    const cleanup2 = installSafariZoomLock(fakeDoc, fakeWin);
    expect(metaValues[0]).toContain('maximum-scale=1.0001');
    while (rafQueue.length > 0) rafQueue.shift()!();
    cleanup2();

    // 6. Verify index.html, manifest.webmanifest & styles.css fullscreen rules.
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
    const htmlRule = css.match(/html\s*\{[^}]*\}/)?.[0] ?? '';
    expect(htmlRule).not.toContain('position: fixed');
    expect(htmlRule).not.toContain('100dvh');
    const appRule = css.match(/#app\s*\{[^}]*\}/)?.[0] ?? '';
    expect(appRule).toContain('position: fixed;');
    expect(appRule).toContain('height: 100dvh;');
    expect(css).toContain('overscroll-behavior: none;');
    expect(css).toContain('touch-action: manipulation;');
  });
});
