import * as T from 'three/webgpu';
export function surface(kind: string, low: boolean) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'),
    s = kind === 'rug' || kind === 'plate' ? 1024 : 512;
  c.width = c.height = low ? s / 2 : s;
  const g = c.getContext('2d')!;
  g.scale(c.width / 512, c.height / 512);
  let state = 42;
  const r = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  function rect(x: number, y: number, w: number, h: number, col: string) {
    g.fillStyle = col;
    g.fillRect(x, y, w, h);
  }
  function dot(x: number, y: number, n: number, col: string) {
    g.fillStyle = col;
    g.beginPath();
    g.arc(x, y, n, 0, Math.PI * 2);
    g.fill();
  }
  function triangle(x: number, y: number, s: number, col: string) {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(x, y - s);
    g.lineTo(x - s, y + s * 0.5);
    g.lineTo(x + s, y + s * 0.5);
    g.fill();
  }
  if (kind === 'wood') {
    rect(0, 0, 512, 512, '#e6bb93');
    for (let i = 0; i < 1800; i++) {
      const y = r() * 512;
      g.strokeStyle = r() > 0.48 ? '#70432018' : '#fff4d51b';
      g.lineWidth = 0.2 + r() * 2;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(100, y + r() * 17, 290, y - r() * 18, 512, y);
      g.stroke();
    }
  } else if (kind === 'rug') {
    rect(0, 0, 512, 512, '#8fa96a');
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const x = i * 128 + 16,
          y = j * 128 + 16;
        rect(x, y, 96, 96, '#728f50');
        rect(x + 3, y + 3, 90, 90, '#acbf7e');
        for (let b = 0; b < 3; b++) {
          const u = x + 6 + b * 30,
            v = y + 12;
          rect(u, v, 23, 20, '#f8deb4');
          rect(u + 8, v + 9, 6, 11, '#746147');
          triangle(u + 11, v, 14, ['#9d4342', '#3f8194', '#e6af4c'][b]);
          dot(u + 9, y + 77, 9, '#667548');
          dot(u + 7, y + 74, 7, '#719452');
        }
        rect(x + 10, y + 42, 75, 18, '#84b7c1');
      }
    for (let a = 0; a < 2; a++) {
      g.save();
      if (a) {
        g.translate(512, 0);
        g.rotate(Math.PI / 2);
      }
      for (let i = 0; i <= 4; i++) rect(i * 128 - 14, 0, 28, 512, '#efdbb6');
      for (let i = 0; i <= 4; i++) rect(i * 128 - 12, 0, 24, 512, '#747578');
      for (let i = 0; i <= 4; i++)
        for (let j = 0; j < 32; j++) rect(i * 128 - 1, j * 16 + 3, 1.8, 9, '#faf0ce');
      for (let i = 0; i <= 4; i++)
        for (let j = 0; j <= 4; j++)
          for (let b = 0; b < 5; b++) rect(i * 128 - 10 + b * 4, j * 128 + 13, 2.1, 7, '#fbedd5');
      g.restore();
    }
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 5; i++) {
        dot(i * 128, j * 128, 16, '#737579');
        dot(i * 128, j * 128, 8, '#efd794');
        dot(i * 128, j * 128, 6, '#628b4a');
      }
    for (let x = 0; x < 512; x += 1.3) {
      rect(x, 0, 0.4, 512, '#55452927');
      rect(0, x, 512, 0.38, '#fffff53a');
    }
    for (let i = 0; i < 40000; i++)
      rect(r() * 512, r() * 512, 0.85, 0.85, r() > 0.5 ? '#ffebc951' : '#443e3736');
  } else if (kind === 'plate') {
    rect(0, 0, 512, 512, '#73747b');
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 8; j++) {
        const x = i * 64 + 32,
          y = j * 64 + 32;
        dot(x, y, 22.8, '#3f4047');
        dot(x - 2, y + 4, 22, '#535358');
        dot(x + 1, y - 2, 21, '#adacae');
        dot(x, y, 20, '#72747c');
      }
  } else if (kind === 'quilt') {
    const cols = ['#548e9a', '#da7763', '#f3c269', '#f7e7c2', '#81957b', '#597498'];
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 8; j++) {
        const x = i * 64,
          y = j * 64;
        rect(x, y, 64, 64, cols[(i * 3 + j + Math.floor(r() * 3)) % 6]);
        rect(x, y, 64, 2, '#432d2744');
        rect(x, y, 2, 64, '#fff7d598');
        if (r() < 0.4) for (let k = 0; k < 8; k++) rect(x, y + 8 * k, 64, 3, '#ffffff2e');
        else
          for (let k = 0; k < 4; k++)
            for (let b = 0; b < 4; b++) dot(x + 8 + k * 16, y + 8 + b * 16, 2, '#fff9e8af');
      }
  } else if (kind === 'wall') {
    const grad = g.createLinearGradient(0, 0, 0, 512);
    ['#a78d79', '#eadac4', '#f3e7d6', '#e6d3bd', '#a3896f'].forEach((col, i) =>
      grad.addColorStop(i / 4, col),
    );
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 512);
    const leftCorner = g.createLinearGradient(0, 0, 42, 0);
    leftCorner.addColorStop(0, 'rgba(66, 46, 30, 0.24)');
    leftCorner.addColorStop(1, 'rgba(66, 46, 30, 0)');
    g.fillStyle = leftCorner;
    g.fillRect(0, 0, 42, 512);
    const rightCorner = g.createLinearGradient(470, 0, 512, 0);
    rightCorner.addColorStop(0, 'rgba(66, 46, 30, 0)');
    rightCorner.addColorStop(1, 'rgba(66, 46, 30, 0.24)');
    g.fillStyle = rightCorner;
    g.fillRect(470, 0, 42, 512);
    for (let i = 0; i < 17000; i++) rect(r() * 512, r() * 512, 0.83, 0.83, '#8259340f');
  } else if (kind === 'space' || kind === 'robot') {
    rect(0, 0, 512, 512, kind === 'space' ? '#243452' : '#458b99');
    for (let i = 0; i < 160; i++) dot(r() * 512, r() * 512, r() * 2.9, '#f9dfbb');
    if (kind === 'space') {
      dot(124, 108, 66, '#da8854');
      g.strokeStyle = '#edbd75';
      g.lineWidth = 9;
      g.beginPath();
      g.ellipse(124, 107, 105, 19, -0.28, 0, 6.29);
      g.stroke();
      dot(441, 444, 117, '#ba534c');
      dot(393, 421, 26, '#943d39');
      g.translate(265, 250);
      g.rotate(0.66);
      triangle(0, 36, 99, '#df634a');
      triangle(0, 163, 29, '#ffc549');
      g.fillStyle = '#ffedcd';
      g.beginPath();
      g.ellipse(0, -29, 52, 126, 0, 0, 6.29);
      g.fill();
      dot(0, -53, 34, '#ab5240');
      dot(0, -53, 25, '#427e9f');
      rect(-37, 82, 74, 16, '#728a93');
    } else {
      dot(250, 237, 196, '#ffc872');
      rect(248, 52, 12, 76, '#223b4c');
      dot(254, 51, 17, '#ce4535');
      rect(136, 115, 234, 121, '#e3543f');
      rect(159, 132, 188, 78, '#204559');
      for (const x of [202, 303]) {
        dot(x, 169, 22, '#fff2c5');
        rect(x - 25, 351, 50, 87, '#183b49');
        rect(x - 36, 414, 72, 37, '#ba4a3f');
      }
      rect(153, 244, 197, 122, '#d95140');
      rect(181, 262, 142, 78, '#f1e4be');
      for (const x of [74, 367]) {
        rect(x, 246, 64, 109, '#546575');
        dot(x + 32, 358, 37, '#a74638');
      }
      for (let i = 0; i < 3; i++) rect(192, 271 + i * 22, 116, 11, '#4e7587');
    }
  } else if (kind === 'glow' || kind === 'shade') {
    const grad = g.createRadialGradient(256, 256, 1, 256, 256, 255);
    grad.addColorStop(0, '#fff');
    grad.addColorStop(0.4, '#ffffff75');
    grad.addColorStop(1, '#ffffff00');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 512);
  } else if (kind === 'window') {
    const grad = g.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#bbd9fa');
    grad.addColorStop(0.65, '#fffef1');
    grad.addColorStop(1, '#fffad4');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 512);
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = low ? 1 : 4;
  if (kind === 'plate') {
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(8, 8);
  }
  return t;
}

/**
 * Generates paired normal + roughness CanvasTextures aligned pixel-for-pixel
 * with ToyRoom's 8×8 studded baseplate (glossy stud tops/flats, matte recessed collars/joints).
 */
export function surfacePlateMaps(
  low: boolean,
): { normalMap: T.CanvasTexture; roughnessMap: T.CanvasTexture } | null {
  if (typeof document === 'undefined') return null;
  const size = low ? 256 : 512;
  const hCanvas = document.createElement('canvas');
  hCanvas.width = hCanvas.height = size;
  const hctx = hCanvas.getContext('2d')!;
  hctx.scale(size / 512, size / 512);

  const rCanvas = document.createElement('canvas');
  rCanvas.width = rCanvas.height = size;
  const rctx = rCanvas.getContext('2d')!;
  rctx.scale(size / 512, size / 512);

  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, 512, 512);
  // Satin-glossy molded ABS baseplate flats (~0.39 roughness to preserve crisp specular without blowing out soldiers).
  rctx.fillStyle = '#646464';
  rctx.fillRect(0, 0, 512, 512);

  let state = 919;
  const rand = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  // Fine molded tile joint seams (matte ~0.86 roughness, recessed height).
  hctx.strokeStyle = '#282828';
  hctx.lineWidth = 3;
  rctx.strokeStyle = '#dcdcdc';
  rctx.lineWidth = 4;
  for (let i = 0; i <= 8; i++) {
    const p = i * 64;
    hctx.beginPath(); hctx.moveTo(p, 0); hctx.lineTo(p, 512); hctx.stroke();
    hctx.beginPath(); hctx.moveTo(0, p); hctx.lineTo(512, p); hctx.stroke();
    rctx.beginPath(); rctx.moveTo(p, 0); rctx.lineTo(p, 512); rctx.stroke();
    rctx.beginPath(); rctx.moveTo(0, p); rctx.lineTo(512, p); rctx.stroke();
  }

  // Subtle play scratches across the baseplate.
  for (let i = 0; i < 42; i++) {
    const ax = rand() * 512;
    const ay = rand() * 512;
    const ang = rand() * Math.PI * 2;
    const len = 18 + rand() * 42;
    const bx = ax + Math.cos(ang) * len;
    const by = ay + Math.sin(ang) * len;
    hctx.strokeStyle = 'rgba(72,72,72,0.55)';
    hctx.lineWidth = 1.2;
    hctx.beginPath(); hctx.moveTo(ax, ay); hctx.lineTo(bx, by); hctx.stroke();
    rctx.strokeStyle = 'rgba(130,130,130,0.65)';
    rctx.lineWidth = 1.5;
    rctx.beginPath(); rctx.moveTo(ax, ay); rctx.lineTo(bx, by); rctx.stroke();
  }

  // 8×8 raised studs: glossy smooth crowns (~0.24) + matte recessed collar rings (~0.84).
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 8; j++) {
      const cx = i * 64 + 32;
      const cy = j * 64 + 32;
      hctx.fillStyle = '#363636';
      hctx.beginPath(); hctx.arc(cx, cy, 23.2, 0, Math.PI * 2); hctx.fill();
      hctx.fillStyle = '#e4e4e4';
      hctx.beginPath(); hctx.arc(cx, cy, 20.2, 0, Math.PI * 2); hctx.fill();

      rctx.fillStyle = '#d6d6d6';
      rctx.beginPath(); rctx.arc(cx, cy, 23.4, 0, Math.PI * 2); rctx.fill();
      rctx.fillStyle = '#3d3d3d';
      rctx.beginPath(); rctx.arc(cx, cy, 19.6, 0, Math.PI * 2); rctx.fill();
    }
  }

  // Build tangent-space normal canvas from height canvas (3×3 Sobel).
  const src = hctx.getImageData(0, 0, size, size).data;
  const nCanvas = document.createElement('canvas');
  nCanvas.width = nCanvas.height = size;
  const nctx = nCanvas.getContext('2d')!;
  const outImg = nctx.createImageData(size, size);
  const out = outImg.data;
  const sample = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return src[(wy * size + wx) * 4] / 255;
  };
  const strength = 2.6;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);
      const dx = (tl + 2 * l + bl - (tr + 2 * r + br)) * strength;
      const dy = (tl + 2 * t + tr - (bl + 2 * b + br)) * strength;
      const dz = 1.0;
      const invLen = 1 / (Math.hypot(dx, dy, dz) || 1);
      const idx = (y * size + x) * 4;
      out[idx] = Math.round(((dx * invLen) * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round(((dy * invLen) * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round(((dz * invLen) * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  nctx.putImageData(outImg, 0, 0);

  const normalMap = new T.CanvasTexture(nCanvas);
  const roughnessMap = new T.CanvasTexture(rCanvas);
  for (const map of [normalMap, roughnessMap]) {
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.repeat.set(8, 8);
    map.anisotropy = low ? 1 : 4;
  }
  return { normalMap, roughnessMap };
}
