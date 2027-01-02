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
