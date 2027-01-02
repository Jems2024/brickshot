import * as T from 'three/webgpu';
import {
  abs,
  clamp,
  float,
  instanceColor,
  materialAO,
  materialColor,
  materialRoughness,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalLocal,
  normalWorld,
  positionLocal,
  positionWorld,
  pow,
  smoothstep,
  step,
  vec3,
} from 'three/tsl';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { PLASTIC_HEX } from '../bricks/PlasticPalette.ts';
import { getIndustrialBrickMaps } from '../bricks/ProceduralSurfaceMaps.ts';
import type { ArenaBlueprint } from './ArenaBlueprint.ts';

type Rotation = number | T.Quaternion | [number, number, number];
type Point = [number, number, number];
interface Batch {
  layer: T.Group;
  geo: T.BufferGeometry;
  m: T.Material;
  arr: [T.Matrix4, T.Color][];
}

/** Instanced decorative geometry. All playable volumes come from the shared blueprint. */
export function makeOutdoorScenery(map: ArenaBlueprint, low: boolean) {
  const ship = map.id === 'cargoShip',
    V = T.Vector3,
    pi = Math.PI;
  const root = new T.Group(),
    outside = new T.Group(),
    arena = new T.Group();
  root.name = ship ? 'cargo_deck' : 'neon_rooftop';
  root.add(arena, outside);
  let seed = 217;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  let layer = arena;
  function texture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
    if (typeof document === 'undefined') return new T.Texture();

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const context = canvas.getContext('2d');
    if (context) draw(context);
    let t = new T.CanvasTexture(canvas);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  const radial = texture(128, 128, (c) => {
    let g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [x, a] of [
      [0, 1],
      [0.14, 0.68],
      [0.34, 0.3],
      [0.62, 0.09],
      [1, 0],
    ])
      g.addColorStop(x, 'rgba(255,255,255,' + a + ')');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const standard = low
    ? new T.MeshLambertMaterial()
    : (() => {
        const wear = getIndustrialBrickMaps();
        const mat = new T.MeshStandardNodeMaterial({
          normalMap: wear.normalMap,
          normalScale: new T.Vector2(0.42, 0.42),
          roughnessMap: wear.roughnessMap,
          roughness: 1.0,
          metalness: ship ? 0.09 : 0.05,
        });
        const ax = abs(positionLocal.x);
        const ay = abs(positionLocal.y);
        const az = abs(positionLocal.z);
        const edgeXY = smoothstep(float(0.41), float(0.495), ax).mul(smoothstep(float(0.41), float(0.495), ay));
        const edgeXZ = smoothstep(float(0.41), float(0.495), ax).mul(smoothstep(float(0.41), float(0.495), az));
        const edgeYZ = smoothstep(float(0.41), float(0.495), ay).mul(smoothstep(float(0.41), float(0.495), az));
        const seamMask = clamp(edgeXY.add(edgeXZ).add(edgeYZ), 0.0, 1.0);
        const seamAo = mix(float(1.0), float(0.54), seamMask);
        const bottomAo = mix(float(1.0), float(0.5), smoothstep(float(-0.12), float(-0.72), normalLocal.y));
        const vertMask = float(1.0).sub(smoothstep(float(0.45), float(0.85), normalWorld.y));
        const groundBase = smoothstep(float(0.0), float(0.48), positionWorld.y);
        const deckDelta = positionWorld.y.sub(float(3.3));
        const inDeckBand = step(float(-0.04), deckDelta).mul(step(deckDelta, float(0.46)));
        const deckBase = mix(float(1.0), smoothstep(float(0.0), float(0.38), deckDelta), inDeckBand);
        const baseAo = mix(float(1.0), mix(float(0.44), float(1.0), groundBase.mul(deckBase)), vertMask);

        const wNoise = mx_fractal_noise_float(positionWorld.mul(0.45), 3, 2.0, 0.5);
        const microN = mx_noise_float(positionWorld.mul(2.4));
        const faceRough = clamp(materialRoughness.add(wNoise.mul(0.08)), 0.14, 0.94);

        mat.colorNode = materialColor
          .mul(mix(float(1.0), float(0.84), seamMask))
          .mul(float(1.0).add(wNoise.mul(0.09)).add(microN.mul(0.03)));
        if (ship) {
          const rainWet = smoothstep(float(0.15), float(0.85), normalWorld.y).mul(
            smoothstep(float(-0.2), float(0.35), wNoise),
          );
          const wetFace = mix(faceRough, float(0.14), rainWet.mul(0.75));
          mat.roughnessNode = mix(wetFace, float(0.84), seamMask);
        } else {
          mat.roughnessNode = mix(faceRough, float(0.86), seamMask);
        }
        mat.aoNode = materialAO.mul(seamAo).mul(bottomAo).mul(baseAo);
        return mat;
      })();
  const plain = low ? standard : new T.MeshLambertMaterial();
  const led = low
    ? new T.MeshBasicMaterial()
    : (() => {
        const m = new T.MeshStandardNodeMaterial({ roughness: 0.16, metalness: 0.0 });
        // Read per-instance color explicitly so emissiveNode keeps cyan/gold/amber hues in MRT bloom.
        const vivid = pow(instanceColor.max(vec3(0.0001)), vec3(1.18));
        m.colorNode = materialColor.mul(float(0.28));
        m.emissiveNode = vivid.mul(float(ship ? 1.85 : 1.75));
        return m;
      })();
  const glow = new T.MeshBasicMaterial({
    map: radial,
    blending: T.AdditiveBlending,
    transparent: true,
    opacity: 0.57,
    depthWrite: false,
    fog: false,
  });
  const contactBoxTex = texture(128, 128, (c) => {
    const img = c.createImageData(128, 128);
    const d = img.data;
    for (let y = 0; y < 128; y++) {
      const dy = Math.abs((y - 63.5) / 63.5);
      for (let x = 0; x < 128; x++) {
        const dx = Math.abs((x - 63.5) / 63.5);
        const boxDist = Math.max(dx, dy);
        const cornerDist = Math.hypot(Math.max(0, dx - 0.54), Math.max(0, dy - 0.54)) / 0.46;
        const edge = Math.max(0, Math.min(1, 1 - Math.max((boxDist - 0.66) / 0.34, cornerDist)));
        const a = Math.pow(edge, 1.35);
        const i = (y * 128 + x) * 4;
        d[i] = 10;
        d[i + 1] = 12;
        d[i + 2] = 18;
        d[i + 3] = Math.round(a * 255);
      }
    }
    c.putImageData(img, 0, 0);
  });
  const shadow = new T.MeshBasicMaterial({
    map: contactBoxTex,
    transparent: true,
    opacity: ship ? 0.80 : 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  // A 44-triangle chamfer instead of a tessellated rounded box.
  const corners: T.Vector3[] = [];
  if (!low)
    for (const x of [-1, 1])
      for (const y of [-1, 1])
        for (const z of [-1, 1]) {
          for (let a = 0; a < 3; a++)
            corners.push(
              new V(x * (a === 0 ? 0.5 : 0.466), y * (a === 1 ? 0.5 : 0.466), z * (a === 2 ? 0.5 : 0.466)),
            );
        }
  const cube = new T.BoxGeometry(),
    round = low
      ? cube
      : (() => {
          const g = new ConvexGeometry(corners);
          const p = g.attributes.position;
          const n = g.attributes.normal;
          const uv: number[] = [];
          for (let i = 0; i < p.count; i++) {
            uv.push(
              0.5 + (Math.abs(n.getX(i)) > 0.7 ? p.getZ(i) : p.getX(i)),
              0.5 + (Math.abs(n.getY(i)) > 0.7 ? p.getZ(i) : p.getY(i)),
            );
          }
          g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
          return g;
        })(),
    plane = new T.PlaneGeometry(),
    stud = new T.CylinderGeometry(0.5, 0.5, 1, low ? 6 : 8),
    bead = new T.SphereGeometry(0.5, 10, 7);
  const batches = new Map<string, Batch>(),
    tmp = new T.Object3D();
  function obj(
    geo: T.BufferGeometry,
    m: T.Material,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r: Rotation = 0,
  ) {
    let k = layer.id + '-' + geo.id + '-' + m.id;
    if (!batches.has(k)) batches.set(k, { layer, geo, m, arr: [] });
    tmp.position.set(x, y, z);
    tmp.scale.set(w, h, d);
    if (typeof r === 'number') tmp.rotation.set(0, r, 0);
    else if (r instanceof T.Quaternion) tmp.quaternion.copy(r);
    else tmp.rotation.set(...r);
    tmp.updateMatrix();
    batches.get(k)!.arr.push([tmp.matrix.clone(), new T.Color(c)]);
  }
  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
    m: T.Material = layer === outside ? plain : standard,
    r: Rotation = 0,
  ) => obj(cube, m, c, x, y, z, w, h, d, r);
  const body = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
    m: T.Material = standard,
  ) => obj(round, m, c, x, y, z, w, h, d);
  const light = (x: number, y: number, z: number, w: number, h: number, d: number, c: number) =>
    box(x, y, z, w, h, d, c, led);
  const cyl = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    c: number,
    m: T.Material = plain,
    r: Rotation = 0,
  ) => obj(stud, m, c, x, y, z, w, h, w, r);
  const pool = (x: number, y: number, z: number, w: number, d: number, c: number, m: T.Material = glow) =>
    obj(plane, m, c, x, y, z, w, d, 1, [-pi / 2, 0, 0]);
  const aura = (x: number, y: number, z: number, w: number, h: number, c: number, yaw = 0) =>
    obj(plane, glow, c, x, y, z, w, h, 1, yaw);
  function beam(a: Point, b: Point, w: number, c: number, m: T.Material = plain, g = cube) {
    let p = new V(...a),
      q = new V(...b),
      v = q.clone().sub(p);
    p.lerp(q, 0.5);
    obj(
      g,
      m,
      c,
      p.x,
      p.y,
      p.z,
      w,
      v.length(),
      w,
      new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), v.normalize()),
    );
  }
  function cable(a: Point, b: Point, w: number, c: number, sag = 1.5) {
    let p = new V(...a),
      q = new V(...b),
      r = p.clone().lerp(q, 0.5);
    r.y -= sag * 2;
    let pts = new T.QuadraticBezierCurve3(p, r, q).getPoints(low ? 6 : 14);
    for (let i = 1; i < pts.length; i++) beam(pts[i - 1].toArray(), pts[i].toArray(), w, c);
  }
  const signs: Record<string, T.MeshBasicMaterial> = {};
  function sign(str: string, x: number, y: number, z: number, w: number, h: number, col = '#f6ede0', yaw = 0) {
    if (low && h < 0.5) return;
    let k = str + col;
    if (!signs[k])
      signs[k] = new T.MeshBasicMaterial({
        map: texture(512, 160, (c) => {
          c.font = '1000 134px Arial';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillStyle = col;
          c.fillText(str, 256, 89, 500);
        }),
        alphaTest: 0.3,
      });
    obj(plane, signs[k], 0xffffff, x, y, z, w, h, 1, yaw);
  }
  // All practical lights share one additive batch. Face each quad toward the arena.
  function flare(x: number, y: number, z: number, c: number, size: number) {
    if (!low) aura(x, y, z, size, size, c, Math.atan2(-x, -z));
  }
  const gold = 0xffaa38,
    ice = 0x5cf5ff,
    white = 0xfff6df,
    steel = ship ? 0x435972 : 0x505664,
    dark = 0x1c2633,
    ash = 0xb3c2c7,
    yellow = 0xf09e19;
  for (let s of [-1, 1]) {
    let accent = s > 0 ? gold : ice;
    for (let x of [3.7, 9.3, 19.65]) {
      box(s * x, 0.008, 0, 0.087, 0.01, 42, ship ? yellow : ash);
      if (!low)
        for (let i = -19; i < 21; i += 2) box(s * (x + 0.18), 0.01, i, 0.13, 0.01, 0.46, ship ? yellow : ash);
    }
    for (let i = 0; i < 9; i++) light(s * 20, 0.02, -19 + i * 4.75, 0.11, 0.015, 1.3, accent);
    for (let j of [-1, 1]) {
      box(j * 10, 0.009, s * 13.9, 19.4, 0.01, 0.1, ship ? yellow : ash);
      for (let i = 0; i < 4; i++)
        box(j * 0.47, 0.017, s * (11 + i * 0.5), 1.2, 0.012, 0.16, 0xe3d7b6, plain, j * s * -0.54);
    }
  }
  function hazard(x: number, y: number, z: number, w: number, s: number) {
    box(x, y, z, w, 0.24, 0.046, dark);
    for (let i = 0; i < Math.floor(w / 0.34); i += low ? 2 : 1)
      box(x - w / 2 + 0.18 + i * 0.34, y, z + s * 0.03, 0.18, 0.235, 0.018, yellow, plain, [0, 0, -0.52]);
  }
  function studs(x: number, y: number, z: number, w: number, d: number, col: number) {
    const density = low ? 0.84 : 1.25;
    const n = Math.max(1, Math.round(w * density)),
      l = Math.max(1, Math.round(d * density));
    for (let i = 0; i < n; i++)
      for (let j = 0; j < l; j++)
        if (i === 0 || j === 0 || i === n - 1 || j === l - 1)
          cyl(x + w * ((i + 0.5) / n - 0.5), y + 0.045, z + d * ((j + 0.5) / l - 0.5), 0.31, 0.1, col, standard);
  }
  // Staggered courses keep the molded seams readable without per-brick draw calls.
  function masonry(x: number, y: number, z: number, w: number, h: number, d: number, base: number) {
    const rows = Math.max(1, Math.round(h / 0.74)),
      cols = Math.max(1, Math.round(w / 1.45));
    const accents = [0xf2ba25, 0x7850ca, 0x179755, 0xf16325, 0x288acb];
    for (let j = 0; j < rows; j++) {
      const n = cols + (cols > 1 ? j % 2 : 0);
      for (let i = 0; i < n; i++) {
        const c = (i + j) % 3 === 1 ? accents[(j + i + Math.round(Math.abs(z))) % accents.length] : base;
        body(x - w / 2 + (w * (i + 0.5)) / n, y + (h * (j + 0.5)) / rows, z, w / n - 0.015, h / rows - 0.015, d, c);
      }
    }
  }
  function cargo(x: number, y: number, z: number, w: number, h: number, d: number, col: number, open = false) {
    body(x, y + h / 2, z, w, h, d, col);
    for (let s of [-1, 1]) {
      let a = x + (s * w) / 2;
      for (let i = -d / 2 + 0.27; i < d / 2; i += low ? 1.18 : 0.57)
        box(a, y + h * 0.5, z + i, 0.085, h - 0.2, 0.24, col);
      for (let j of [0.1, h - 0.1]) box(a, y + j, z, 0.14, 0.18, d, col);
      if (open) continue;
      if (!low)
        for (let j of [-1, 1])
          box(x + j * (w / 2 - 0.06), y + h * 0.5, z + s * (d / 2 + 0.025), 0.13, h, 0.15, steel);
      if (!low)
        for (let j of [-1, 1])
          box(x + j * 0.26 * w, y + h * 0.5, z + s * (d / 2 + 0.062), w * 0.39, h * 0.85, 0.09, col);
      if (!low)
        for (let j = 0; j < 3; j++)
          box(x, y + h * (0.25 + 0.23 * j), z + s * (d / 2 + 0.12), w * 0.8, 0.039, 0.037, steel);
      if (low) box(x, y + h / 2, z + (s * d) / 2, w - 0.2, h - 0.2, 0.06, col);
      for (let u of [-0.42, -0.11, 0.11, 0.42])
        box(x + u * w, y + h / 2, z + s * (d / 2 + 0.112), 0.054, h - 0.12, 0.06, ash);
      for (let u of [-1, 1]) box(x + u * 0.44 * w, y + h * 0.47, z + s * (d / 2 + 0.12), 0.3, 0.12, 0.08, steel);
      sign('BX   605', x, y + h * 0.83, z + s * (d / 2 + 0.145), w * 0.66, 0.32, '#fffada', s < 0 ? pi : 0);
      hazard(x, y + 0.13, z + s * (d / 2 + 0.065), w - 0.2, s);
    }
  }
  for (const { x, y, z, w, h, d, tag, side: p = 0, color } of map.staticBlocks) {
    if (!tag) continue;
    const plastic = PLASTIC_HEX[color];
    const Y = y + h,
      s = p > 0 ? 1 : -1,
      accent = s === 1 ? gold : ice,
      paint = plastic;
    if (!y && tag !== 'border') pool(x, 0.024, z, w + 1.1, d + 1.1, 0, shadow);
    if (tag === 'pylon') {
      body(x, Y - h * 0.5, z, w, h, d, 0x542a9a);
      for (let j of [-1, 1]) {
        box(x, y + h * 0.54, z + (j * d) / 2, w * 0.77, h * 0.75, 0.07, paint);
        light(x, y + h * 0.5, z + j * (d / 2 + 0.065), w * 0.24, h * 0.72, 0.066, accent);
        box(x + (j * w) / 2, y + h * 0.5, z, 0.083, h * 0.82, d * 0.92, paint);
        if (!low)
          for (let k = 0; k < 4; k++)
            box(x + j * (w / 2 + 0.04), y + 0.23 + k * 0.15, z, 0.12, 0.08, d * 0.87, dark);
        light(x + j * (w / 2 + 0.062), Y - 0.4, z, 0.075, 0.088, d * 0.81, accent);
      }
      body(x, Y - 0.06, z, w + 0.14, 0.21, d + 0.14, steel);
      light(x, Y - 0.23, z, w + 0.06, 0.105, d + 0.06, accent);
      studs(x, Y + 0.05, z, w, d, plastic);
      if (d > 2)
        sign(s > 0 ? '01' : '02', x - s * (w / 2 + 0.067), y + h * 0.55, z, 2.5, 1.26, '#fff2d6', (-s * pi) / 2);
    } else if (tag === 'reel') {
      cyl(x, h * 0.5, z, w * 0.88, h - 0.2, 0x966040);
      for (let k = 0.22; k < h - 0.15; k += low ? 0.41 : 0.145) cyl(x, k, z, w * 0.91, 0.094, 0xd18d59);
      for (let k of [0.105, h - 0.105]) cyl(x, k, z, w, 0.21, steel);
      cyl(x, h + 0.013, z, w * 0.58, 0.039, 0xbe7938);
      cyl(x, h + 0.04, z, w * 0.32, 0.035, dark);
      if (!low)
        for (let j = 0; j < 8; j++)
          cyl(
            x + 0.39 * w * Math.sin((j * pi) / 4),
            h + 0.04,
            z + 0.39 * w * Math.cos((j * pi) / 4),
            0.15,
            0.095,
            ash,
          );
    } else if (tag === 'freight') {
      const base = Math.abs(x) > 8 ? 0x207c56 : 0xe67826;
      masonry(x, 0, z, w, h, d, base);
      studs(x, h, z, w, d, base);
      for (let j of [-1, 1]) {
        box(x + j * w * 0.32, h / 2, z, 0.17, h + 0.054, d + 0.07, dark);
        box(x, h / 2, z + j * d * 0.32, w + 0.07, h + 0.07, 0.17, dark);
        for (let k of [0.09, h - 0.09]) box(x, k, z, w + 0.085, 0.17, d + 0.085, 0xd69c54);
        sign('↑ ↑', x, h * 0.59, z + j * (d / 2 + 0.032), w * 0.55, h * 0.58, '#362b23', j < 0 ? pi : 0);
      }
    } else if (tag === 'border') {
      let side = w < 1;
      box(x, 0.18, z, w, 0.36, d, dark);
      box(x, 0.87, z, w, 0.085, d, steel);
      light(x, 0.93, z, w, 0.035, d, accent);
      for (let i = -21; i <= 21; i += 3) box(side ? x : i, 0.57, side ? i : z, 0.22, 0.93, 0.22, steel);
    } else if (tag === 'step' || tag === 'landing') {
      const tread = [plastic, 0xffa217, 0x219760, 0x8138ca, 0xef5931, 0x198fc3][Math.round(Y / 0.55) % 6];
      body(x, y + h / 2, z, w - 0.025, h - 0.018, d - 0.02, tread);
      box(x, Y - 0.103, z, w, 0.17, d, ship ? yellow : dark);
      for (let a of [-1, 1]) box(x + a * (w / 2 - 0.071), Y - 0.058, z, 0.12, 0.1, d, ash);
      studs(x, Y, z, w - 0.25, d - 0.15, tread);
    } else if (tag === 'cargo' || tag === 'side') {
      cargo(
        x,
        y,
        z,
        w,
        h,
        d,
        tag === 'side'
          ? s === 1
            ? 0x138e8a
            : 0xdf6e1d
          : Math.abs(p) === 2
            ? s > 0
              ? 0xc44035
              : 0x2a8991
            : s > 0
              ? 0xc63326
              : 0x275db6,
        tag === 'side',
      );
      if (tag === 'cargo' && Math.abs(p) === 2) studs(x, Y, z, w, d, plastic);
      if (tag === 'side') for (let j of [-1, 1]) light(x, h / 2, z + j * (d / 2 + 0.03), 0.184, h, 0.08, accent);
    } else if (['lid', 'bridge', 'arc'].includes(tag)) {
      body(x, Y - h / 2, z, w, h, d, plastic);
      if (tag !== 'lid') for (const j of [-1, 1]) studs(x, Y + 0.005, z + j * (d / 2 - 0.28), w, 0.5, plastic);
      for (let a of [-1, 1]) {
        let c = tag === 'bridge' ? (a > 0 ? gold : ice) : accent;
        light(x, Y - 0.11, z + a * (d / 2 + 0.02), w - 0.12, 0.095, 0.07, c);
        light(x + a * (w / 2 + 0.016), Y - 0.11, z, 0.06, 0.095, d, c);
        if (tag === 'bridge') {
          hazard(x, Y - 0.32, z + a * (d / 2 + 0.04), w - 0.05, a);
          aura(x, Y - 0.1, z + a * (d / 2 + 0.17), w * 1.35, 1.3, c, a < 0 ? pi : 0);
        }
        pool(x, 0.034, z + (a * d) / 2, w + 1, ship ? 8 : 4, c);
      }
      box(x, Y - 0.022, z, w - 0.12, 0.05, d - 0.12, dark);
      if (tag === 'lid')
        for (let k = -4.5; k < 4.67; k += low ? 0.95 : 0.37) box(x, Y + 0.02, z + k, w - 0.24, 0.04, 0.16, steel);
      if (tag === 'arc') {
        for (let i of [-1, 1]) {
          light(x + i * (w * 0.5 - 0.25), Y + 0.023, z, 0.065, 0.028, d - 0.2, accent);
          light(x, Y - 0.28, z + i * (d * 0.5 + 0.011), w - 0.3, 0.073, 0.03, accent);
          for (let j = 0; j < 4; j++)
            box(x + i * (w / 2 - 0.4), Y + 0.021, z - 1 + j * 0.52, 0.18, 0.035, 0.28, ash);
        }
        for (let a = -2; a < 3; a++) box(x + a, Y + 0.012, z, 0.024, 0.016, d - 0.24, steel);
      }
      if (tag === 'lid')
        for (let j of [-1, 0, 1]) {
          light(x, y - 0.04, z + j * 3.9, w - 0.35, 0.08, 0.2, white);
          pool(x, 0.04, z + j * 3.9, 3.8, 5, ice);
        }
      if (tag === 'bridge') {
        if (!ship) {
          for (let [rad, col] of [
            [2.3, dark],
            [2.16, ice],
            [2.06, steel],
            [1.68, dark],
            [1.2, ice],
            [1.05, 0x156578],
          ])
            cyl(x, Y + 0.013 + (2.31 - rad) * 0.045, z, rad * 2, 0.03, col, led);
          pool(0, Y + 0.115, 0, 6, 6, ice);
          for (let i = 0; i < 8; i++) {
            let a = (i * pi) / 4;
            box(x + Math.cos(a) * 1.9, Y + 0.065, z + Math.sin(a) * 1.9, 0.25, 0.034, 0.1, white, led, -a);
          }
        } else {
          for (let k = -5.8; k <= 5.9; k += low ? 0.88 : 0.32) box(k, Y + 0.01, z, 0.068, 0.011, 5.7, steel);
          box(x, Y + 0.006, z, 3.1, 0.01, 3.1, steel, plain, pi / 4);
          box(x, Y + 0.012, z, 2.72, 0.01, 2.72, dark, plain, pi / 4);
        }
        for (let a of [-1, 1]) light(x + a * 2.7, Y + 0.01, z, 0.12, 0.02, 3, cold(a));
      }
    } else if (['column', 'panel', 'fin'].includes(tag)) {
      masonry(x, y, z, w, h, d, plastic);
      for (let a of [-1, 1]) {
        box(x, y + h * 0.47, z + (a * d) / 2, w * 0.82, h * 0.83, 0.07, ship ? yellow : paint);
        light(x, y + h * 0.55, z + a * (d / 2 + 0.055), w * 0.14, h * 0.78, 0.048, accent);
        box(x + (a * w) / 2, y + h * 0.46, z, 0.075, h * 0.86, d * 0.87, steel);
        if (!low)
          for (let j = 0; j < 4; j++)
            box(x + a * (w / 2 + 0.049), y + 0.43 + j * 0.14, z, 0.052, 0.07, d * 0.68, dark);
        light(x + a * (w / 2 + 0.05), Y - 0.36, z, 0.052, 0.1, d * 0.83, accent);
      }
      body(x, y + 0.2, z, w + 0.14, 0.4, d + 0.13, steel);
    } else {
      let cache = tag === 'cache';
      masonry(x, y, z, w, h, d, plastic);
      for (let j of [-1, 1]) {
        const front = z + (j * d) / 2;
        box(x, Y - h / 2, front, w - 0.29, h - 0.29, 0.06, cache ? dark : 0x283244);
        for (let i of [-1, 1])
          box(x + i * (w * 0.5 - 0.16), Y - h / 2, z, 0.2, h + 0.03, d + 0.16, cache ? ash : steel);
        if (cache) {
          for (let k = 0; k < 4; k++) box(x, Y - 0.4 - k * 0.17, front + j * 0.07, w * 0.6, 0.08, 0.08, steel);
          light(x, Y - 0.2, front + j * 0.06, w * 0.53, 0.04, 0.05, accent);
        } else {
          sign(
            tag === 'shield' ? (s > 0 ? 'A   /   01' : 'B   /   02') : s > 0 ? 'A' : 'B',
            x,
            y + h * 0.54,
            front + j * 0.057,
            w * 0.63,
            h * 0.7,
            '#fff5df',
            j < 0 ? pi : 0,
          );
          light(x, y + 0.22, front + j * 0.064, w - 0.52, 0.075, 0.05, accent);
          pool(x, 0.03, front, w, 4, accent);
        }
      }
      studs(x, Y, z, w, d, plastic);
    }
  }
  function cold(s: number) {
    return s === 1 ? gold : ice;
  }
  layer = outside;
  box(0, -0.55, 0, 44.4, 1.05, 44.4, dark);
  const animate: Array<(t: number) => void> = [];
  if (!ship) {
    // Elevated train behind the rooftop.
    for (let a of [-1, 1]) {
      let z = a * 32;
      for (let x = -42; x < 44; x += 14) box(x, -7, z, 1.6, 22, 1.8, steel);
      box(0, 3.52, z, 100, 0.66, 1.6, dark);
      light(0, 3.64, z - a * 0.81, 100, 0.088, 0.05, cold(a));
      for (let i = 0; i < 4; i++) {
        let x = 10 * a + i * 6.6;
        body(x, 4.87, z, 6.53, 1.92, 1.7, ash);
        box(x, 5, z, 6.33, 0.75, 1.73, dark);
        for (let k = -2; k < 3; k++) light(x + k * 1.14, 5, z, 0.92, 0.44, 1.78, white);
      }
      for (let j of [-1, 1]) {
        let x = a * 24,
          z = j * 14;
        box(x, 2, z, 3.2, 15, 4, dark);
        body(x, 8.4, z, 3.55, 3.65, 4.35, steel);
        for (let i = 0; i < 6; i++) box(x - a * 1.8, 7.23 + i * 0.41, z, 0.15, 0.18, 3.21, dark);
        light(x - a * 1.82, 10, z, 0.12, 0.12, 4, cold(a));
        cyl(x, 12, z, 0.23, 5, dark);
        light(x, 14.57, z, 0.28, 0.21, 0.28, 0xff512a);
        if (j === 1) for (let i = 0; i < 2; i++) cable([x, 12 + i, z], [x, 12 + i, -z], 0.052, dark, 2 + i * 0.65);
      }
    }
    // Floating power core. The center stays open below it.
    const core = new T.Group();
    outside.add(core);
    core.position.y = 8.05;
    for (let i = 0; i < 3; i++) {
      let ring = new T.Mesh(
        new T.TorusGeometry(2.2 + i * 0.17, i === 0 ? 0.12 : 0.044, low ? 4 : 6, low ? 26 : 48, pi * 1.78),
        new T.MeshBasicMaterial({ color: [0x34415a, ice, gold][i] }),
      );
      ring.rotation.set(pi * 0.5 + (i - 1) * 0.39, 0, i * 1.82);
      core.add(ring);
    }
    const gem = new T.Mesh(
      new T.OctahedronGeometry(1.33),
      new T.MeshStandardMaterial({
        color: 0x078a9b,
        metalness: 0.48,
        roughness: 0.27,
        emissive: 0x0cc9de,
        emissiveIntensity: 1.35,
      }),
    );
    gem.add(new T.LineSegments(new T.EdgesGeometry(gem.geometry), new T.LineBasicMaterial({ color: 0x92ffff })));
    core.add(gem);
    if (!low) {
      const halo = new T.Sprite(
        new T.SpriteMaterial({
          map: radial,
          color: ice,
          blending: T.AdditiveBlending,
          opacity: 0.6,
          transparent: true,
          depthWrite: false,
        }),
      );
      halo.scale.setScalar(6);
      core.add(halo);
    }
    animate.push((t) => {
      core.rotation.y = t * 0.27;
      gem.position.y = 0.17 * Math.sin(t * 1.65);
      gem.rotation.y = t * 0.4;
    });
    for (let a of [-1, 1]) {
      let x = a * 25,
        z = -a * 5;
      box(x, 5, z, 1.1, 20, 5, dark);
      box(x, 11, z, 1.28, 7.5, 6.5, steel);
      light(x - 0.68 * a, 10.8, z, 0.08, 6.1, 5.6, a > 0 ? 0xda6526 : 0x067888);
      sign(a > 0 ? '01' : '02', x - a * 0.74, 11.3, z, 5.9, 4.4, '#fff3d4', (-a * pi) / 2);
    }
  } else {
    // Port skyline, bow, bridge and deckhouse.
    for (let i = 0; i < 54; i += low ? 3 : 2) {
      let a = (i * 2 * pi) / 54,
        x = 86 * Math.cos(a),
        z = 86 * Math.sin(a),
        h = rand() * 12;
      box(x, -6 + h / 2, z, 12, h, 11, dark);
      if (!low) for (let j = 0; j < 5; j += 2) light(x + j - 2, h - 7, z + 5.51, 0.51, 0.36, 0.15, gold);
      if (i % 5 === 0) {
        box(x, 1, z, 1.1, 22, 1.6, dark);
        beam([x - 6, 9, z], [x + 10, 14, z], 0.75, dark);
        light(x + 10, 14, z, 0.27, 0.39, 0.3, 0xff1313);
      }
    }
    box(0, -3.17, 0, 44.1, 5.6, 44, dark);
    box(0, -3.17, -27, 43, 6, 10, dark);
    for (let i = 0; i < 8; i++) box(0, -3.22, 23 + i * 2, 43 - i * 4.85, 6, 2.1, steel);
    for (let s of [-1, 1]) {
      light(s * 22.08, -1.4, 0, 0.1, 0.36, 44, cold(s));
      for (let i = 0; i < 8; i++) {
        let x = s * (21.1 - i * 2.39),
          z = 23 + 2 * i;
        cyl(x, 0.3, z, 0.134, 1.3, ash);
        beam([x, 0.88, z], [x - s * 2.39, 0.88, z + 2], 0.1, ash);
      }
      for (let z of [-17, -4, 8, 18]) {
        let x = s * 22.36;
        cyl(x, 2, z, 0.17, 5, steel);
        beam([x, 4.41, z], [x - s * 0.8, 4.41, z], 0.16, ash);
        light(x - s * 0.72, 4.35, z, 0.6, 0.16, 0.53, white);
        flare(x - s * 0.72, 4.22, z, 0xffd49f, 3.8);
        pool(x - s * 1.52, 0.04, z, 6, 9, 0xffb05b);
      }
      for (let i = 0; i < 4; i++) {
        let x = s * (11.2 + i * 2.95);
        // Stacks behind the rail only need their silhouette and door seams.
        for (let level = 0; level < (i < 2 ? 2 : 1); level++) {
          const y = 1.35 + level * 2.7;
          box(x, y, -24.3, 2.82, 2.65, 4.2, level ? 0x267d8e : [0xbd3b2b, 0x166c93, 0xd99029, 0x2f676c][i]);
          box(x, y, -22.18, 0.065, 2.62, 0.052, dark);
          if (!low) for (const j of [-1, 1]) box(x + j * 0.94, y, -22.18, 0.062, 2.46, 0.052, ash);
        }
      }
    }
    const hull = 0xc3d1d9;
    body(0, 3, -27, 18, 6.6, 8, hull);
    for (let i = 0; i < 2; i++) {
      let y = 6 + i * 3,
        w = 20 - i * 4;
      body(0, y, -26, w, 2.9, 6.5, hull);
      box(0, y, -26, w + 0.12, 1.48, 6.71, dark);
      for (let j = 1; j < w; j++) light(j - w / 2, y, -22.62, 0.82, 1.12, 0.09, j % 4 ? 0xffce84 : 0x7dc7e1);
      box(0, y + 1.4, -26, w + 1, 0.31, 7.3, steel);
      for (let j of [-1, 1]) {
        light(j * (w / 2), y + 1.61, -22.46, 0.24, 0.2, 0.3, cold(j));
        flare(j * (w / 2), y + 1.6, -22.3, cold(j), 3.7);
      }
    }
    sign('07', 0, 2.65, -22.95, 6, 3.6, '#244261');
    for (let s of [-1, 1]) {
      cyl(10 * s, 5.7, -28, 3.3, 12, 0xa73529);
      cyl(10 * s, 11.1, -28, 3.36, 1.4, dark);
      cyl(10 * s, 9.74, -28, 3.36, 0.6, white);
      obj(bead, plain, hull, s * 5, 11, -26, 2.35, 2.5, 2.35);
      beam([s * 4, 10, -26], [0, 16, -26], 0.1, steel);
    }
    cyl(0, 14, -26, 0.43, 8, hull);
    box(0, 15, -26, 7, 0.28, 0.39, hull);
    const radar = new T.Mesh(new T.BoxGeometry(5, 0.45, 0.54), new T.MeshStandardMaterial({ color: hull }));
    radar.position.set(0, 16.75, -26);
    outside.add(radar);
    animate.push((t) => (radar.rotation.y = t * 1.2));
    for (let y of [1, 3.8, 7.5, 10.6]) box(0, y, -22.56, 16, 0.22, 0.21, steel);
    for (let s of [-1, 1]) for (let x of [4, 6, 8]) box(s * x, 2.28, -22.83, 0.24, 4.21, 0.4, steel);
    // Travelling gantry, cargo and hoist.
    const Y = 0xffac20;
    for (let s of [-1, 1]) {
      let x = s * 22.9;
      for (let j of [-1, 1]) beam([x, -1, -5 + j * 7.7], [x, 16, -5 + j], 1.25, Y);
      for (let i = 0; i < 4; i++) box(x, i * 3, -5, 1.22, 0.44, 13 - i * 2.4, Y);
      body(x, 1.15, -5, 2, 2.55, 16, steel);
    }
    for (let a of [-1, 1]) {
      box(0, 15.2 + a * 1.13, -5, 48, 0.66, 2.6, Y);
      box(0, 15.2 + a * 1.13, -5 + 1.31, 48, 0.12, 0.06, 0xffca59);
      if (!low) for (let i = 0; i < 16; i++) beam([-24 + i * 3, 16.3, -5 + a], [i * 3 - 21, 14.2, -5 + a], 0.24, Y);
      for (let i = 0; i < 16; i++) beam([-24 + i * 3, 14.2, -5 + a], [i * 3 - 21, 16.3, -5 + a], 0.26, Y);
    }
    body(10, 14, -5, 4.6, 2.5, 3.28, Y);
    box(10, 14, -5, 4.72, 1.39, 3.33, dark);
    for (let i = 0; i < 4; i++) light(8.43 + i * 1.05, 14, -3.31, 0.86, 1, 0.08, 0xffc15d);
    for (let a of [-1, 1])
      for (let b of [-1, 1])
        beam([-9 + a * 3.7, 11, -5 + b * 1.32], [-9 + a * 0.76, 14, -5 + b * 0.72], 0.085, dark);
    body(-9, 9.52, -5, 8, 3, 2.84, 0xc5492d);
    for (let i = 0; i < 21; i++) box(-12.72 + i * 0.37, 9.5, -5, 0.23, 2.76, 3, 0xb13826);
    sign('B X    /    07', -9, 9.63, -3.484, 5, 1.3);
    hazard(-9, 8.15, -3.45, 7.84, 1);
    for (let a of [-1, 1]) {
      flare(a * 3.5, 13.6, -5, 0xffe6ce, 4.7);
      pool(a * 2, 0.044, 0, 7, 21, 0x4abce5);
    }
    if (!low)
      for (let i = 0; i < 68; i++) {
        let x = (rand() - 0.5) * 43,
          z = (rand() - 0.5) * 43;
        pool(x, 0.039, z, 0.03 + rand() * 0.36, 2 + rand() * 5, rand() > 0.49 ? 0x325981 : 0x8c6336);
      }
  }
  for (const { layer: g, geo, m, arr } of batches.values()) {
    let mesh = new T.InstancedMesh(geo, m, arr.length);
    mesh.castShadow = g === arena && m === standard && geo !== stud;
    mesh.receiveShadow = g === arena && m === standard;
    arr.forEach(([mat, c], i) => {
      mesh.setMatrixAt(i, mat);
      mesh.setColorAt(i, c);
    });
    g.add(mesh);
  }

  return {
    root,
    low,
    update(time: number) {
      for (const fn of animate) fn(time);
    },
    dispose() {
      root.removeFromParent();
      const resources = new Set<{ dispose(): void }>();
      root.traverse((node) => {
        if (node instanceof T.InstancedMesh) resources.add(node);
        if (node instanceof T.Mesh || node instanceof T.Line || node instanceof T.Sprite) {
          if (!(node instanceof T.Sprite)) resources.add(node.geometry);
          for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
            resources.add(mat);
            if (mat.map) resources.add(mat.map);
          }
        }
      });
      for (const r of resources) r.dispose();
      root.clear();
    },
  };
}
