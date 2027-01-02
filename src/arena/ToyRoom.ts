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
import type { GraphicsQuality } from '../core/Types.ts';
import { getToyPlasticMaps } from '../bricks/ProceduralSurfaceMaps.ts';
import { surface, surfacePlateMaps } from './ToySurfaces.ts';
import { kit } from './RoomKit.ts';
import { homes, covers } from './ToyLayout.ts';

export function makeToyRoom(low: boolean, quality: GraphicsQuality = low ? 'low' : 'high') {
  const root = new T.Group(),
    room = new T.Group(),
    board = new T.Group(),
    roofs = new T.Group(),
    upper = new T.Group(),
    ceiling = new T.Group();
  root.add(room, board, roofs, upper, ceiling);
  const wood = 0xb68055,
    darkWood = 0x875333,
    cream = 0xffe6bc,
    white = 0xf5ebd6,
    iron = 0x373c47,
    red = 0xc72d32,
    blue = 0x2679a6,
    yellow = 0xf0af32,
    green = 0x3c9964,
    violet = 0x7854af,
    pink = 0xdb637f;
  const colors = [red, blue, yellow, green, violet, pink, 0xe66b24];
  let state = 725;
  function rand() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  const pick = () => colors[Math.floor(rand() * colors.length)];
  const mat = new Map<string, T.Material>(),
    geo = new Map<string, T.BufferGeometry>(),
    ownedMaps: T.Texture[] = [];
  const batches = new Map<
    string,
    { g: T.BufferGeometry; m: T.Material; group: T.Group; inst: [T.Matrix4, T.Color][]; shadow: boolean }
  >();
  let into = room;
  const pi = Math.PI;
  function geometry(name: string) {
    let g = geo.get(name);
    if (g) return g;
    switch (name) {
      case 'plane':
        g = new T.PlaneGeometry();
        break;
      case 'round': {
        const corners: T.Vector3[] = [];
        for (const x of [-1, 1])
          for (const y of [-1, 1])
            for (const z of [-1, 1]) {
              for (let i = 0; i < 3; i++)
                corners.push(
                  new T.Vector3(
                    (i === 0 ? 0.5 : 0.463) * x,
                    (i === 1 ? 0.5 : 0.463) * y,
                    (i === 2 ? 0.5 : 0.463) * z,
                  ),
                );
            }
        g = new ConvexGeometry(corners);
        const p = g.attributes.position,
          n = g.attributes.normal,
          uv = [];
        for (let i = 0; i < p.count; i++) {
          uv.push(
            0.5 + (Math.abs(n.getX(i)) > 0.7 ? p.getZ(i) : p.getX(i)),
            0.5 + (Math.abs(n.getY(i)) > 0.7 ? p.getZ(i) : p.getY(i)),
          );
        }
        g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
        break;
      }
      case 'ball':
        g = new T.SphereGeometry(0.5, low ? 10 : 18, low ? 7 : 12);
        break;
      case 'tube':
        g = new T.CylinderGeometry(0.5, 0.5, 1, low ? 8 : 16);
        break;
      case 'stud':
        g = new T.CylinderGeometry(0.5, 0.5, 1, low ? 6 : 10);
        break;
      case 'cone':
        g = new T.CylinderGeometry(0.195, 0.5, 1, 16);
        break;
      case 'spike':
        g = new T.ConeGeometry(0.5, 1, 8);
        break;
      default:
        g = new T.BoxGeometry();
    }
    geo.set(name, g);
    return g;
  }
  function material(name: string) {
    let m = mat.get(name);
    if (m) return m;
    const bright = ['window', 'glow', 'shade', 'led'].includes(name);
    const tex = [
      'rug',
      'wood',
      'plate',
      'wall',
      'glow',
      'shade',
      'space',
      'robot',
      'quilt',
      'window',
    ].includes(name)
      ? surface(name, low)
      : null;
    if (bright) {
      if (!low && name === 'led') {
        const ledMat = new T.MeshStandardNodeMaterial({ roughness: 0.18, metalness: 0.0 });
        // Read per-instance color explicitly so pink/mint/violet/amber LEDs keep their hue in MRT bloom.
        const vivid = pow(instanceColor.max(vec3(0.0001)), vec3(1.25));
        ledMat.colorNode = materialColor.mul(float(0.30));
        ledMat.emissiveNode = vivid.mul(float(1.55));
        m = ledMat;
      } else if (!low && name === 'window') {
        const winMat = new T.MeshStandardNodeMaterial({
          ...(tex ? { map: tex } : {}),
          roughness: 0.2,
          metalness: 0.0,
        });
        winMat.colorNode = materialColor.mul(float(0.28));
        winMat.emissiveNode = materialColor.mul(vec3(1.38, 1.18, 0.88));
        m = winMat;
      } else {
        m = new T.MeshBasicMaterial({
          map: tex,
          toneMapped: false,
          transparent: name === 'glow' || name === 'shade',
          opacity: name === 'glow' ? 0.55 : name === 'shade' ? 0.62 : 1,
          depthWrite: name !== 'glow' && name !== 'shade',
          blending: name === 'glow' ? T.AdditiveBlending : T.NormalBlending,
        });
      }
    }
    else if (name === 'plastic' && !low) {
      const toyMaps = getToyPlasticMaps();
      const plasticMat = new T.MeshStandardNodeMaterial({
        normalMap: toyMaps.normalMap,
        normalScale: new T.Vector2(0.36, 0.36),
        roughnessMap: toyMaps.roughnessMap,
        roughness: 1.0,
        metalness: 0.055,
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
      const groundBase = smoothstep(float(0.0), float(0.45), positionWorld.y);
      const fortDelta = positionWorld.y.sub(float(3.44));
      const inFortBand = step(float(-0.04), fortDelta).mul(step(fortDelta, float(0.44)));
      const fortBase = mix(float(1.0), smoothstep(float(0.0), float(0.38), fortDelta), inFortBand);
      const baseAo = mix(float(1.0), mix(float(0.44), float(1.0), groundBase.mul(fortBase)), vertMask);

      const wNoise = mx_fractal_noise_float(positionWorld.mul(0.65), 2, 2.0, 0.5);
      const faceR = clamp(materialRoughness.add(wNoise.mul(0.06)), 0.16, 0.90);
      plasticMat.colorNode = materialColor
        .mul(mix(float(1.0), float(0.85), seamMask))
        .mul(float(1.0).add(wNoise.mul(0.07)));
      plasticMat.roughnessNode = mix(faceR, float(0.86), seamMask);
      plasticMat.aoNode = materialAO.mul(seamAo).mul(bottomAo).mul(baseAo);
      m = plasticMat;
    } else if (name === 'plate' && !low) {
      const pMaps = surfacePlateMaps(false);
      if (pMaps) ownedMaps.push(pMaps.normalMap, pMaps.roughnessMap);
      const plateMat = new T.MeshStandardNodeMaterial({
        map: tex,
        ...(pMaps
          ? {
              normalMap: pMaps.normalMap,
              normalScale: new T.Vector2(0.48, 0.48),
              roughnessMap: pMaps.roughnessMap,
              roughness: 1.0,
            }
          : { roughness: 0.44 }),
        metalness: 0.04,
      });
      const pNoise = mx_fractal_noise_float(positionWorld.xz.mul(0.18), 3, 2.0, 0.5);
      const pMicro = mx_noise_float(positionWorld.xz.mul(0.75));
      plateMat.colorNode = materialColor.mul(float(1.0).add(pNoise.mul(0.07)).add(pMicro.mul(0.025)));
      plateMat.roughnessNode = clamp(materialRoughness.add(pNoise.mul(0.09)), 0.28, 0.94);
      m = plateMat;
    } else if (name === 'wood' && !low) {
      m = new T.MeshStandardMaterial({ map: tex, roughness: 0.54, metalness: 0.02 });
    }
    else m = new T.MeshLambertMaterial({ map: tex });
    mat.set(name, m);
    return m;
  }
  function put(
    shape: string,
    style: string,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const k = into.id + '|' + shape + '|' + style;
    let b = batches.get(k);
    if (!b) {
      b = {
        g: geometry(shape),
        m: material(style),
        group: into,
        inst: [],
        shadow:
          !low &&
          into !== room &&
          into !== ceiling &&
          shape !== 'plane' &&
          style !== 'led' &&
          shape !== 'stud' &&
          style !== 'plate',
      };
      batches.set(k, b);
    }
    const q = new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ'));
    b.inst.push([new T.Matrix4().compose(new T.Vector3(x, y, z), q, new T.Vector3(w, h, d)), new T.Color(c)]);
  }
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
    style = 'matte',
    shape = 'box',
    yaw = 0,
  ) {
    put(shape, style, c, x, y + h / 2, z, w, h, d, 0, yaw);
  }
  function ball(x: number, y: number, z: number, w: number, h: number, d: number, c: number, rz = 0) {
    put('ball', 'matte', c, x, y, z, w, h, d, 0, 0, rz);
  }
  function flat(x: number, y: number, z: number, w: number, d: number, c: number, style: string, rot = 0) {
    put('plane', style, c, x, y, z, w, d, 1, -pi / 2, rot);
  }
  function shadow(x: number, z: number, w: number, d: number, y = -0.7) {
    flat(x, y, z, w, d, 0x1b100c, 'shade');
  }
  function model(name: string, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) {
    const palette: Record<string, number> = {
      body: 0xc83535,
      wheel: 0x303443,
      wood: 0xa96d3c,
      woodDark: 0x9a623d,
      metal: 0x454954,
      metalDark: 0x1f1b18,
      fur: 0xe9bc89,
      carpet: 0xfff1d3,
      plant: 0x608658,
      carpetWhite: white,
      carpetDarker: blue,
      metalMedium: 0x858585,
    };
    let sub = 0;
    for (const [key, p, ix] of kit[name]) {
      const id = name + sub++;
      if (!geo.has(id)) {
        const g = new T.BufferGeometry();
        g.setAttribute(
          'position',
          new T.Float32BufferAttribute(
            p.map((n) => n / 10000),
            3,
          ),
        );
        g.setIndex(ix);
        g.computeVertexNormals();
        geo.set(id, g);
      }
      put(id, 'matte', palette[key] ?? wood, x, y + h / 2, z, w, h, d, 0, yaw);
    }
  }
  // Bedroom. Units describe the toy arena, all furnishing is outside its collider.
  const floor = -0.74;
  for (let i = -13; i <= 13; i++)
    box(0, floor - 0.25, i * 4, 94, 0.25, 3.98, i % 2 ? 0xc09b7a : 0xbb9272, 'wood');
  box(0, floor, -0.2, 68, 0.29, 66, 0x557578, 'matte', 'round');
  flat(0, -0.44, -0.2, 67.25, 65.3, 0xffffff, 'rug');
  shadow(0, 0, 66, 65, -0.42);
  for (const s of [-1, 1]) {
    box(0, floor, 52 * s, 94, 53, 0.9, 0xffffff, 'wall');
    if (s === -1) box(-47, floor, 0, 0.9, 53, 104, 0xfff6e8, 'wall');
    for (const y of [floor, 49.8, 50.7]) {
      box(0, y, 51.25 * s, 94, 1.14, 0.86, white);
      box(46.3 * s, y, 0, 0.86, 1.14, 104, white);
    }
  }
  into = ceiling;
  box(0, 51.8, 0, 94, 0.8, 104, white);
  box(0, 50.55, 0, 8, 1.3, 8, cream, 'matte', 'tube');
  ball(0, 50.7, 0, 6.6, 3.3, 6.6, white);
  into = room;
  // Window with deep jambs, transoms, sill and folded curtains.
  for (const [z, d] of [
    [-47, 10],
    [13, 78],
  ])
    box(47, floor, z, 0.9, 53, d, 0xf5e4d1, 'wall');
  box(47, floor, -34, 1, 13.74, 16, white);
  box(47, 45, -34, 1, 7.2, 16, white);
  put('plane', 'window', 0xffffff, 47.51, 29, -34, 16, 32, 1, 0, -pi / 2);
  for (const z of [-42, -34, -26]) box(46.5, 12.7, z, 1.65, 32.8, 0.57, white);
  for (const y of [12, 26, 44.5]) box(46.34, y, -34, 2, y === 12 ? 1 : 0.55, 17.4, white);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const z = -34 + s * (6.75 + i * 0.87);
      box(
        44.6 + Math.sin(i * 2.7) * 0.54,
        1.2 + rand(),
        z,
        1.57,
        44,
        1.21,
        i % 2 ? 0x688597 : 0x536d82,
        'matte',
        'tube',
      );
    }
  }
  put('tube', 'matte', darkWood, 44.8, 46, -34, 0.48, 33, 0.48, pi / 2);
  for (let i = 0; i < 13; i++) box(45, 0.4, -41 + i * 1.17, 1.55, 9.5, 0.9, white, 'matte', 'round');
  put('plane', 'glow', 0xffeac3, 44, 29, -34, 34, 52, 1, 0, -pi / 2);
  flat(32, -0.7, -19, 26, 31, 0xffcd86, 'glow', -0.2);
  // Desk, stationery and wall art.
  model('desk', -37.1, floor, -18, 36, 19, 17, pi / 2);
  box(-37, 18.16, -18, 18, 0.87, 37, wood, 'wood', 'round');
  for (let i = 0; i < 4; i++) box(-28.44, 14.4 + i * 0.86, -18, 0.32, 0.71, 34.9, wood, 'wood');
  shadow(-35, -18, 28, 44);
  put('plane', 'shade', 0x2a1812, -46.41, 12, -18, 54, 31, 1, 0, pi / 2);
  put('plane', 'shade', 0x301b14, -3, 10, -51.4, 65, 41, 1);
  put('plane', 'glow', 0xffe9ad, 41, 19, -34, 36, 39, 1, 0, -pi / 2);
  model('chair', -29.1, floor, -21, 10.5, 21.8, 10.5, -pi / 2 - 0.27);
  for (const [z, id] of [
    [-11, 'space'],
    [-29, 'robot'],
  ] as const) {
    put('plane', id, 0xffffff, -46.47, 34.2, z, 14, 18, 1, 0, pi / 2, id === 'space' ? -0.044 : 0.053);
  }
  for (const [x, z, id] of [
    [-11, -51.48, 'space'],
    [20, -51.48, 'robot'],
  ] as const)
    put('plane', id, 0xffffff, x, 33, z, 9, 12, 1, 0, 0, -0.045);
  model('books', -39, 19.03, -26, 8, 5.5, 5, pi / 2);
  model('plantSmall1', -36, 19.03, -31.2, 3.4, 5.45, 3.4, pi / 2);
  for (let j = 0; j < 4; j++)
    box(-33.7, 19.04 + 0.54 * j, -8, 6, 0.52, 8, pick(), 'matte', 'round', rand() * 0.21);
  const metal = 0x4e5053;
  box(-35, 19, -15, 5.4, 0.56, 5.4, metal, 'matte', 'tube');
  put('tube', 'matte', metal, -36.7, 24, -15, 0.48, 10, 0.48, 0, 0, 0.36);
  put('tube', 'matte', metal, -33.5, 30.5, -15, 0.5, 10.3, 0.5, 0, 0, -1.23);
  for (const [x, y] of [
    [-35, 19.5],
    [-38.4, 28.7],
    [-28.7, 32.2],
  ])
    ball(x, y, -15, 1.5, 1.5, 1.5, metal);
  put('cone', 'matte', 0xbb5739, -28, 30.7, -15, 6.4, 4, 6.4, 0, 0, 0.48);
  put('ball', 'led', 0xffedb5, -27.1, 28.98, -15, 5.87, 0.57, 5.87, 0, 0, 0.48);
  put('plane', 'glow', 0xffb94c, -26.7, 28.5, -14, 12, 12, 1, 0, 0.44);
  flat(-31, 19.08, -15, 12, 13, 0xffc867, 'glow');
  model('cardboardBoxOpen', -38, floor, 8, 14, 10, 9, 0.29);
  shadow(-38, 8, 20, 16);
  for (let i = 0; i < 8; i++)
    box(
      -38 + rand() * 5,
      7 + rand() * 2,
      8 + rand() * 4,
      2.4,
      1.25,
      1.7,
      pick(),
      'plastic',
      'round',
      rand() * 2,
    );
  // Low-top sneaker with eyelets and tied laces.
  shadow(-29, 4, 11, 21, -0.415);
  ball(-29, 0.46, 4, 6, 2.05, 13, white);
  ball(-29, 1.81, 3.45, 5.7, 4.12, 11.6, 0x354967);
  ball(-29, 3.6, 0.12, 5.42, 4, 5, 0x364966);
  ball(-29, 5.46, 0.12, 4.36, 0.38, 4, iron);
  ball(-29, 1.53, 8.35, 5.1, 2.13, 4.1, white);
  for (let i = 0; i < 5; i++)
    put(
      'tube',
      'matte',
      white,
      -29,
      4.32 - i * 0.39,
      1.9 + i,
      0.23,
      4,
      0.23,
      0,
      0.1 * (i % 2 ? 1 : -1),
      pi / 2,
    );
  for (let i = 0; i < 3; i++) {
    const x = -25 - i * 1.6,
      z = 11 + i * 3.1;
    put('tube', 'matte', [yellow, red, green][i], x, 0.06, z, 0.91, 9, 0.91, pi / 2, -0.33, 0);
    put('spike', 'matte', 0xf3cb90, x - 1.68, 0.06, z + 4.9, 0.94, 1.5, 0.94, pi / 2, -0.33, 0);
  }
  // Bed, timber frame, blanket, pillows and bear.
  shadow(-3, -39, 58, 25);
  for (const s of [-1, 1]) {
    const x = -3 + s * 21;
    for (const z of [-49, -30]) {
      box(x, floor, z, 1.8, s < 0 ? 27 : 23, 1.8, wood, 'wood', 'round');
      ball(x, (s < 0 ? 27 : 23) + floor, z, 2.48, 2.48, 2.48, wood);
    }
    for (let i = 0; i < 10; i++) box(x, 9, -48 + 1.9 * i, 0.83, s < 0 ? 14 : 10, 0.81, wood, 'wood');
    box(x, s < 0 ? 23 : 19, -39.5, 1.54, 1.67, 19, wood, 'wood', 'round');
    box(-3, 6.4, -39.5 + 9.5 * s, 42, 4.35, 1.02, wood, 'wood', 'round');
  }
  box(-3, 10.4, -39.5, 41, 4.5, 18.55, 0xf1dfc5, 'matte', 'round');
  for (let i = 0; i < 2; i++)
    put('ball', 'matte', white, -19.3, 16.3, -35.3 - i * 8, 9.45, 4.82, 8.72, 0, 0, -0.4);
  const quilt = new T.PlaneGeometry(33, 24, low ? 20 : 52, low ? 14 : 38);
  const pos = quilt.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = -pos.getY(i),
      f = Math.max(0, z - 6.7);
    pos.setXYZ(
      i,
      x,
      0.31 * Math.sin(x * 1.5 + z * 0.44) + 0.17 * Math.sin(z * 1.42 + x * 0.72) - f * f * 0.234,
      Math.min(z, 6.7) + Math.sin(f * 0.4) * 1.6,
    );
  }
  quilt.computeVertexNormals();
  geo.set('quilt', quilt);
  put('quilt', 'quilt', 0xffffff, 0.5, 15.77, -37, 1, 1, 1);
  // Handmade plush, seated on the blanket.
  const fur = 0xb17a4f,
    paw = 0xf0cd91;
  ball(7.7, 19.65, -35, 7.36, 8.2, 5.83, fur);
  ball(7.7, 19.18, -32.58, 4.7, 5.25, 1.48, paw);
  for (const s of [-1, 1]) {
    ball(7.7 + 3.18 * s, 27.56, -35, 3.2, 3.24, 2.38, fur);
    ball(7.7 + 3.18 * s, 27.6, -34.07, 1.94, 1.96, 0.6, paw);
    ball(7.7 + 3.77 * s, 20, -34.32, 2.66, 6.12, 2.8, fur, 0.38 * s);
    ball(7.7 + 2.86 * s, 17.29, -32.2, 3.45, 3.71, 4.89, fur);
    ball(7.7 + 2.86 * s, 17.36, -29.97, 2.22, 2.51, 0.85, paw);
  }
  ball(7.7, 25, -35, 8.15, 7.31, 6.88, fur);
  ball(7.7, 24.27, -31.84, 4.1, 2.92, 1.95, paw);
  ball(7.7, 24.94, -30.87, 1.5, 0.92, 0.72, 0x382623);
  for (const s of [-1, 1]) {
    ball(7.7 + 1.6 * s, 25.79, -31.95, 0.68, 0.77, 0.62, 0x291e1b);
    ball(7.56 + 1.6 * s, 25.96, -31.65, 0.18, 0.17, 0.15, white);
    ball(7.7 + s * 0.46, 23.89, -30.93, 1, 0.12, 0.17, 0x603727, s * 0.32);
  }
  shadow(7.7, -35, 13, 10, 16.32);
  model('racer', 26.8, -0.428, 3, 4.2, 3.2, 7.3, 1.9);
  shadow(26.8, 3, 11, 7, -0.41);
  // Freestanding shelves with board games, books, storage bins.
  function shelf(cx: number, cz: number, yaw: number, w: number, h: number, n: number) {
    function part(
      x: number,
      y: number,
      z: number,
      a: number,
      b: number,
      d: number,
      c: number,
      style = 'matte',
    ) {
      box(
        cx + x * Math.cos(yaw) + z * Math.sin(yaw),
        floor + y,
        cz - x * Math.sin(yaw) + z * Math.cos(yaw),
        a,
        b,
        d,
        c,
        style,
        'box',
        yaw,
      );
    }
    part(0, 0, -3.88, w, h, 0.66, darkWood, 'wood');
    for (const s of [-1, 1]) part(s * (w / 2 - 0.53), 0, 0, 1.08, h, 8.5, wood, 'wood');
    for (let j = 0; j <= n; j++) {
      const y = ((h - 1) * j) / n;
      part(0, y, 0, w, 0.97, 8.63, wood, 'wood');
      if (j === n) break;
      const gap = (h - 1) / n - 1.09;
      let x = -w / 2 + 1.23;
      while (x < w / 2 - 2.7) {
        if (rand() < 0.24 && x + 8 < w / 2 - 1.2) {
          for (let i = 0; i < 3; i++) {
            part(x + 3.8, y + 0.98 + i * 1.35, 0.07, 7.41, 1.32, 6.6, pick());
            part(x + 3.4, y + 1.44 + i * 1.35, 3.39, 4.7, 0.26, 0.07, cream);
          }
          x += 7.56;
        } else {
          const a = 1.08 + rand() * 0.95,
            b = gap * (0.57 + rand() * 0.4);
          part(x + a / 2, 1 + y, 0.03, a, b, 5.8, pick());
          part(x + a / 2, 1.59 + y, 2.95, a * 0.8, 0.18, 0.07, cream);
          part(x + a / 2, b * 0.8 + y, 2.95, a * 0.72, 0.44, 0.07, cream);
          x += a + 0.13;
        }
      }
    }
  }
  shelf(32, -46.5, 0, 22, 32, 5);
  shelf(41.8, 1.2, -pi / 2, 30, 39, 5);
  shelf(-31, 46.6, pi, 24, 27, 4);
  model('radio', 31, 31.25, -46.5, 8, 5.8, 2.8);
  model('plantSmall1', 25, 31.25, -46, 3.6, 6, 3.75);
  box(0, 0, 51, 21, 35, 0.95, wood, 'wood');
  box(0, 0.01, 50.43, 18.3, 33.6, 0.48, 0xb88154, 'wood');
  ball(-7.12, 15, 49.75, 1.45, 1.45, 1.45, 0xc99343);
  for (let i = 0; i < 4; i++)
    box(36, floor + i * 7.7, 43, 16, 7.6, 14, i % 2 ? blue : cream, 'matte', 'round');
  put('plane', 'space', 0xffffff, 24, 28, 51.48, 14, 18, 1, 0, pi);
  for (let i = 0; i < 2; i++) {
    const x = 35 - i * 5,
      z = 13 + i * 19;
    box(x, floor, z, 12, 6, 9, 0x62899a, 'matte', 'round');
    box(x, 4.9, z, 12.4, 0.8, 9.37, 0x406571, 'matte', 'round');
    for (let j = 0; j < 20; j++)
      box(
        x + (rand() - 0.5) * 9,
        5.67 + rand() * 1.34,
        z + (rand() - 0.5) * 6.8,
        2.24,
        1.36,
        1.35,
        pick(),
        'plastic',
        'round',
        rand() * 2,
      );
  }
  // Ball: regular pentagons aligned with the twelve icosahedral directions.
  const bx = 30,
    bz = -7;
  ball(bx, 4.5, bz, 9.9, 9.9, 9.9, white);
  const ico = new T.IcosahedronGeometry(1, 0),
    seen = new Set<string>();
  for (let i = 0; i < ico.attributes.position.count; i++) {
    const normal = new T.Vector3().fromBufferAttribute(ico.attributes.position, i);
    const k = normal
      .toArray()
      .map((a) => a.toFixed(2))
      .join();
    if (seen.has(k)) continue;
    seen.add(k);
    const e = new T.Euler().setFromQuaternion(
      new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), normal),
      'YXZ',
    );
    if (!geo.has('pent')) geo.set('pent', new T.CylinderGeometry(0.5, 0.53, 1, 5));
    put(
      'pent',
      'matte',
      0x222326,
      bx + normal.x * 4.76,
      4.5 + normal.y * 4.76,
      bz + normal.z * 4.76,
      3.57,
      0.46,
      3.57,
      e.x,
      e.y,
      e.z,
    );
  }
  ico.dispose();
  shadow(30, -7, 14, 13, -0.41);
  // Toy dinosaur.
  const olive = 0x638d46;
  shadow(16, -26, 19, 8, -0.4);
  ball(16, 3.14, -26, 8.44, 4.87, 4.3, olive);
  ball(13, 5.24, -26, 3.31, 6.7, 3.4, olive, 0.49);
  ball(10.43, 7.88, -26, 5.76, 3.15, 3.79, olive);
  ball(9.54, 7.15, -25.94, 4.51, 1.2, 3.47, 0xd1c475);
  ball(10.6, 8.32, -24.3, 1, 0.97, 0.45, cream);
  ball(10.42, 8.34, -24.05, 0.48, 0.56, 0.27, iron);
  for (const s of [-1, 1]) {
    for (const i of [14.3, 18]) {
      ball(i, 1.79, -26 + s * 1.34, 2, 4.7, 1.7, olive);
      ball(i - 0.44, 0.17, -26 + s * 1.34, 2.46, 1.22, 1.89, olive);
    }
  }
  put('spike', 'matte', olive, 21, 3.85, -26, 3.37, 9.3, 3.37, 0, 0, -1.23);
  for (let i = 0; i < 6; i++)
    put('spike', 'matte', 0xdc8d43, 13.4 + i * 1.28, 5.8 - 0.17 * i, -26, 1.22, 2.05, 1.37);
  for (let i = 0; i < 24; i++) {
    const x = (i % 2 ? 1 : -1) * (24 + rand() * 9),
      z = 18 + rand() * 12;
    box(x, -0.42, z, 1.5, 0.9, 0.84, pick(), 'plastic', 'round', rand() * 2);
  }
  // Plate and architectural blocks
  into = board;
  box(0, -0.415, 0, 44.36, 0.41, 44.36, 0x32353b);
  flat(0, 0.001, 0, 44, 44, 0xdad7d5, 'plate');
  const stud = (x: number, y: number, z: number, c: number) =>
    box(x, y, z, 0.42, 0.155, 0.42, c, 'plastic', 'stud');
  function brick(x: number, y: number, z: number, w: number, h: number, d: number, c: number, top = false) {
    box(x, y, z, w - 0.027, h - 0.025, d - 0.026, c, 'plastic', low ? 'box' : 'round');
    if (top)
      for (let a = 0.5; a < w; a += 1)
        for (let b = 0.5; b < d; b += 1) stud(x + a - w / 2, y + h - 0.032, z + b - d / 2, c);
  }
  function led(x: number, y: number, z: number, w: number, d: number, c: number) {
    const hot = new T.Color(c).lerp(new T.Color(0xffffff), 0.44).getHex();
    box(x, y, z, w, 0.113, d, hot, 'led');
    if (!low) box(x, y - 0.05, z, w - 0.013, 0.22, d - 0.014, c, 'led');
  }
  for (let s of [-1, 1]) {
    box(0, 0, 21.85 * s, 44, 0.32, 0.45, iron);
    box(21.85 * s, 0, 0, 0.45, 0.32, 44, iron);
    led(0, 0.31, 21.85 * s, 44, 0.32, s > 0 ? 0xff7959 : 0x50c5f6);
    led(21.85 * s, 0.31, 0, 0.32, 44, 0xffcf74);
    for (let i = -21; i <= 21; i += 2) {
      box(i, 0.32, 21.85 * s, 0.55, 0.13, 0.5, iron);
      box(21.85 * s, 0.32, i, 0.5, 0.13, 0.55, iron);
    }
  }
  function cover(x: number, z: number, w: number, d: number, h: number) {
    const n = Math.max(1, Math.round(Math.max(w, d) / 1.62));
    for (let i = 0; i < Math.round(h / 0.7); i++)
      for (let j = 0; j < n; j++)
        brick(
          x + (w > d ? ((j + 0.5) / n - 0.5) * w : 0),
          i * 0.7,
          z + (w < d ? ((j + 0.5) / n - 0.5) * d : 0),
          w > d ? w / n : w,
          0.7,
          d > w ? d / n : d,
          pick(),
          i + 1 >= h / 0.7 - 0.01,
        );
    shadow(x, z, w + 1.25, d + 1.25, 0.018);
  }
  cover(0, 15, 4.6, 1, 1.4);
  for (const s of [-1, 1]) for (const [x, z, w, d, h] of covers) cover(s * x, s * z, w, d, h);
  for (const [x, z, col, light, n] of homes) {
    into = board;
    shadow(x, z, 10.2, 9.4, 0.016);
    const paint = () => (rand() < 0.84 ? col : pick());
    for (let j = 0; j < n; j++) {
      into = j === 0 ? board : upper;
      const y = j * 3.5;
      for (const s of [-1, 1]) {
        for (let i = 0; i < 5; i++) {
          const ypos = y + i * 0.7;
          for (const a of [-1, 1]) {
            brick(x + a * 2.55, ypos, z + s * 3, 2.1, 0.7, 0.6, paint());
            brick(x + s * 3.3, ypos, z + 2 * a, 0.6, 0.7, 1.4, paint());
          }
          if (i === 4 || j > 0)
            for (const a of [-1, 1]) brick(x + a * 0.75, ypos, z + s * 3, 1.5, 0.7, 0.6, paint());
          if (i === 4 || i < 2 || j > 0) brick(x + s * 3.3, ypos, z, 0.6, 0.7, 2.6, paint());
        }
        led(x, y + 3.37, z + s * 3.36, 7.38, 0.16, j === 0 ? light : 0xffbc58);
        led(x + s * 3.65, y + 3.37, z, 0.16, 6.78, j === 0 ? light : 0xffbc58);
        for (const a of [-1, 1]) box(x + a * 3.59, y, z + s * 3.3, 0.085, 3.4, 0.085, light, 'led');
        if (j === 0) {
          for (const a of [-1, 1]) led(x + a * 2.56, 0.058, z + s * 3.33, 2.05, 0.14, light);
          led(x + s * 3.63, 0.058, z, 0.14, 6.57, light);
          if (!low) {
            flat(x, 0.028, z + 3.45 * s, 9, 3.7, light, 'glow');
            flat(x + 3.61 * s, 0.028, z, 3.6, 8, light, 'glow');
          }
        }
      }
    }
    into = roofs;
    brick(x, n * 3.5, z, 7.62, 0.35, 7, 0x563651);
    for (let i = 0; i < 5; i++) {
      const w = 7.65 - 1.42 * i,
        y = n * 3.5 + 0.35 + 0.54 * i;
      const count = Math.max(1, 5 - i);
      for (let j = 0; j < count; j++) {
        for (let k = 0; k < 4; k++) {
          const c = colors[(j + k + i + Math.round(Math.abs(x + z))) % colors.length];
          const bx = x + ((j + 0.5) / count - 0.5) * w,
            bz = z + (k - 1.5) * 1.75;
          brick(bx, y, bz, w / count, 0.54, 1.75, c);
          if (!low && (j === 0 || j === count - 1))
            for (let b = 0; b < 2; b++)
              stud(bx + (j === 0 ? -0.41 : 0.41), y + 0.51, bz + (b - 0.5) * 0.81, c);
        }
      }
    }
  }
  // Two-level fort and accessible side stairs.
  into = board;
  shadow(0, 0, 11.2, 11.2, 0.019);
  for (const s of [-1, 1]) shadow(8.5 * s, 4 * s, 5, 12, 0.02);
  brick(0, 0, 0, 2.55, 1.35, 1.7, violet, true);
  for (const s of [-1, 1]) {
    for (const a of [-1, 1])
      for (let i = 0; i < 4; i++)
        brick(a * 3.45, 0.75 * i, 3.45 * s, 0.84, 0.75, 0.84, i === 0 ? 0x9a2c39 : red);
    for (let i = 0; i < 8; i++) {
      const z = (7.45 - 0.76 * i) * s;
      brick(8.5 * s, 0, z, 2.4, 0.43 * (i + 1), 0.76, i % 2 ? yellow : 0xe37c26, true);
    }
    brick(6.85 * s, 3, 0, 5.7, 0.44, 3.54, red, true);
  }
  into = upper;
  for (let i = -3.5; i < 4; i++) brick(i, 3, 0, 1, 0.44, 8, red, true);
  for (const s of [-1, 1]) {
    for (let i = -2; i <= 2; i++) brick(i * 1.12, 3.44, 3.75 * s, 1.12, 0.78, 0.5, 0xd35246, true);
    led(0, 3.06, 4 * s, 8.05, 0.105, 0xff8058);
  }
  brick(0, 3.44, 0, 2, 1.25, 1.8, red, true);
  // Single-batch rendering per shared geometry/material pair.
  for (const { group, g, m, inst, shadow: cast } of batches.values()) {
    const mesh = new T.InstancedMesh(g, m, inst.length);
    inst.forEach(([mx, c], i) => {
      mesh.setMatrixAt(i, mx);
      mesh.setColorAt(i, c);
    });
    mesh.castShadow = cast;
    mesh.receiveShadow = group !== room && group !== ceiling && !low && !(m instanceof T.MeshBasicMaterial);
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  const sun = new T.DirectionalLight(0xffad5c, 3.45);
  sun.position.set(44, 24, -31);
  Object.assign(sun.shadow.camera, { left: -29, right: 29, bottom: -29, top: 29, near: 14, far: 108 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00025;
  sun.shadow.autoUpdate = true;

  function setShadowQuality(q: GraphicsQuality): void {
    const cast = q !== 'low';
    sun.castShadow = cast;
    if (!cast) return;
    const isUltra = q === 'ultra';
    const targetSize = isUltra ? 2048 : 1024;
    sun.shadow.radius = isUltra ? 4.2 : 3.4;
    sun.shadow.normalBias = isUltra ? 0.024 : 0.036;
    if (sun.shadow.mapSize.width !== targetSize) {
      sun.shadow.mapSize.set(targetSize, targetSize);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    sun.shadow.needsUpdate = true;
  }
  setShadowQuality(quality);

  const hemi = new T.HemisphereLight(0x9fb8db, 0x8f5b3a, 0.56);
  const floorBounce = new T.DirectionalLight(0xffb56b, 0.42);
  floorBounce.position.set(14, -18, -12);
  floorBounce.castShadow = false;
  const wallFill = new T.DirectionalLight(0x88a8d8, 0.34);
  wallFill.position.set(-34, 16, 26);
  wallFill.castShadow = false;

  root.add(sun, hemi, floorBounce, wallFill);
  if (!low) {
    const lamp = new T.PointLight(0xffb051, 160, 29, 1.84);
    lamp.position.set(-27, 27, -15);
    root.add(lamp);
  }
  function dispose() {
    root.traverse((o) => {
      if (o instanceof T.InstancedMesh) o.dispose();
    });
    for (const g of geo.values()) g.dispose();
    for (const m of mat.values()) {
      (m as T.MeshBasicMaterial).map?.dispose();
      m.dispose();
    }
    for (const om of ownedMaps) om.dispose();
    sun.shadow.dispose();
  }
  root.name = 'toy-room';
  return { root, low, setShadowQuality, dispose };
}
