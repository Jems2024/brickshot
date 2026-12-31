import * as T from 'three/webgpu';

// Cross sections in millimeters: longitudinal position, two radii and lateral offsets.
// One indexed surface per moving segment, including the leather seams and hard pads.
type Section = [number, number, number, number?, number?];
type Finish = number | ((ring: number) => number);
const fabric = 0x2d3542,
  seam = 0x14171c,
  leather = 0x41444a,
  rubber = 0x202126,
  pad = 0x58616a;
class Surface {
  private positions: number[] = [];
  private indices: number[] = [];
  private colors: number[] = [];

  add(profile: Section[], finish: Finish, segments = 10, exponent = 0.78) {
    const start = this.positions.length / 3;
    const c = new T.Color();
    const curve = (a: number) => Math.sign(a) * Math.pow(Math.abs(a), exponent);
    for (let i = 0; i < profile.length; i++) {
      const [z, w, h, x = 0, y = 0] = profile[i];
      c.setHex(typeof finish === 'function' ? finish(i) : finish);
      for (let j = 0; j < segments; j++) {
        const a = (2 * Math.PI * j) / segments;
        this.positions.push((x + w * curve(Math.cos(a))) * 0.001, (y + h * curve(Math.sin(a))) * 0.001, z * 0.001);
        this.colors.push(c.r, c.g, c.b);
        const here = start + i * segments + j,
          next = start + i * segments + ((j + 1) % segments);
        if (i > 0) this.indices.push(here - segments, next - segments, here, here, next - segments, next);
      }
    }
    const last = start + (profile.length - 1) * segments;
    for (let j = 1; j < segments - 1; j++) {
      this.indices.push(start, start + j + 1, start + j, last, last + j, last + j + 1);
    }
    return this;
  }

  mesh(material: T.Material, name: string) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    const mesh = new T.Mesh(geometry, material);
    mesh.name = name;
    return mesh;
  }
}

export function sculptGlove(left: boolean, textile: T.Material, armor: T.Material, trim: T.Material) {
  const side = left ? -1 : 1;
  const root = new T.Group();
  root.scale.setScalar(1.2);
  root.name = left ? 'support_glove' : 'trigger_glove';
  const forearmPivot = new T.Group();
  forearmPivot.name = left ? 'forearm_pivot_left' : 'forearm_pivot_right';
  forearmPivot.position.set(side * 0.009, -0.002, 0.048);
  root.add(forearmPivot);

  // Both links use fixed dimensions. The elbow pivots at the end of the sleeve.
  const sleeve = new Surface()
    .add(
      [
        [-6, 21, 22],
        [9, 24, 24],
        [13, 26, 26],
        [18, 25, 25],
        [27, 27, 27],
        [31, 26, 27],
        [46, 28, 29],
        [69, 32, 31],
        [99, 34, 32],
        [130, 36, 35],
        [150, 37, 35],
        [155, 35, 34],
        [163, 38, 36],
        [183, 40, 37],
        [218, 41, 38],
        [250, 42, 39],
      ],
      (i) => ([3, 5, 11].includes(i) ? seam : fabric),
      12,
      0.94,
    )
    .mesh(textile, 'sleeve');
  forearmPivot.add(sleeve);
  const elbow = new Surface()
    .add(
      [
        [-38, 9, 9],
        [-31, 27, 27],
        [-17, 39, 39],
        [0, 43, 43],
        [19, 42, 42],
        [36, 44, 44],
        [42, 42, 42],
        [51, 45, 45],
        [115, 49, 48],
        [192, 52, 50],
        [279, 52, 50],
      ],
      (i) => (i === 6 ? seam : fabric),
      10,
      0.93,
    )
    .mesh(textile, 'upper_arm');
  elbow.position.z = 0.25;
  forearmPivot.add(elbow);

  const bracer = new Surface().add(
    [
      [22, 24, 23],
      [25, 28, 27],
      [36, 29, 28],
      [39, 28, 27],
      [43, 29, 28],
      [95, 35, 32],
      [106, 35, 33],
      [110, 32, 31],
    ],
    (i) => (i === 3 ? seam : rubber),
    12,
  );
  for (const z of [40, 102]) {
    const radius = z === 40 ? 29 : 35;
    bracer.add(
      [
        [z - 2, radius, radius - 2],
        [z, radius + 1, radius],
        [z + 3, radius, radius - 2],
      ],
      pad,
      12,
    );
  }
  // Recessed inset and the two raised buckles share the cuff's mesh.
  bracer.add(
    [
      [41, 2, 12, side * 30, 5],
      [45, 3, 14, side * 31, 5],
      [75, 3, 14, side * 35, 5],
      [80, 2, 12, side * 35, 5],
    ],
    rubber,
    8,
    0.52,
  );
  for (const z of [49, 57, 65]) {
    const x = side * (33 + (z - 49) * 0.13);
    bracer.add(
      [
        [z, 2, 9, x, 5],
        [z + 3, 2, 9, x + side * 1.1, 5],
      ],
      pad,
      6,
      0.55,
    );
  }
  forearmPivot.add(bracer.mesh(textile, 'bracer_straps'));

  const plates = new Surface();
  plates.add(
    [
      [28, 20, 3, side * 2, 24],
      [33, 24, 6, side * 2, 25],
      [75, 27, 6, side * 2, 30],
      [91, 22, 6, side * 2, 31],
      [95, 18, 3, side * 2, 31],
    ],
    0xffffff,
    10,
    0.5,
  );
  plates.add(
    [
      [31, 3, 14, side * 24, 3],
      [37, 6, 20, side * 25, 4],
      [84, 6, 22, side * 30, 5],
      [90, 3, 15, side * 30, 5],
    ],
    0xffffff,
    10,
    0.55,
  );
  const plate = plates.mesh(armor, 'team_bracer');
  forearmPivot.add(plate);

  // Four molded studs echo the existing soldier's forearm armor.
  const caps = new Surface();
  for (const x of [-10, 10])
    for (const z of [46, 69]) {
      const height = z === 46 ? 32 : 35;
      caps.add(
        [
          [height - 3, 5.3, 5.3, x, -z],
          [height + 1.6, 5.3, 5.3, x, -z],
          [height + 2.6, 4.6, 4.6, x, -z],
        ],
        0xffffff,
        10,
        1,
      );
    }
  const studs = caps.mesh(armor, 'bracer_studs');
  studs.rotation.x = -Math.PI / 2;
  forearmPivot.add(studs);
  const stripe = new Surface()
    .add(
      [
        [34, 2, 2, side * 21, 29],
        [78, 2, 2, side * 24, 33],
      ],
      0xffffff,
      6,
    )
    .mesh(trim, 'team_piping');
  forearmPivot.add(stripe);

  // Wide knuckle arch, curved thenar pad and a narrower wrist.
  const glove = new Surface();
  glove.add(
    [
      [-34, 10, 21, side * 2, 1],
      [-29, 15, 28, side * 2, 1],
      [-15, 18, 31, side * 2, 1],
      [2, 19, 30, side * 2, 0],
      [17, 18, 26, side * 4, -1],
      [29, 17, 22, side * 7, -1],
      [48, 19, 21, side * 9, -2],
    ],
    leather,
    12,
    0.85,
  );
  glove.add(
    [
      [-13, 4, 6, -side * 10, 12],
      [-4, 10, 11, -side * 11, 12],
      [13, 11, 15, -side * 9, 10],
      [28, 6, 8, -side * 5, 8],
    ],
    fabric,
  );
  glove.add(
    [
      [-21, 3, 21, side * 17, 0],
      [-13, 5, 24, side * 18, 1],
      [9, 6, 22, side * 18, 1],
      [19, 3, 18, side * 17, 0],
    ],
    rubber,
  );
  for (let i = 0; i < 4; i++) {
    const y = 21 - 14 * i,
      z = -29 + (i === 3 ? 6 : i === 0 ? 2 : 0);
    glove.add(
      [
        [z - 6, 3, 4, side * 13, y],
        [z - 2, 7, 6.6, side * 15, y],
        [z + 5, 7.2, 6.7, side * 16, y],
        [z + 11, 4, 5, side * 17, y],
      ],
      (i) => (i === 0 ? seam : pad),
      8,
    );
  }
  for (const z of [2, 8, 14])
    glove.add(
      [
        [z, 2, 17, side * 23, 0],
        [z + 2, 2.1, 16, side * 23, 0],
      ],
      seam,
      8,
    );
  glove.add(
    [
      [26, 18, 21, side * 8, -2],
      [29, 23, 24, side * 9, -2],
      [32, 24, 25, side * 9, -2],
      [43, 24, 25, side * 9, -2],
      [47, 23, 24, side * 9, -2],
      [51, 21, 23, side * 9, -2],
    ],
    (i) => (i === 2 || i === 3 ? fabric : seam),
    12,
  );
  glove.add(
    [
      [30, 4, 10, side * 30, 1],
      [33, 5, 11, side * 30, 1],
      [42, 5, 11, side * 30, 1],
      [45, 4, 10, side * 30, 1],
    ],
    pad,
    8,
  );
  // Ribbed wrist closure, edge binding and contrasting stitch bars.
  for (const z of [31, 36, 41]) {
    glove.add(
      [
        [z, 23, 25, side * 9, -2],
        [z + 1, 25, 26, side * 9, -2],
        [z + 2, 23, 25, side * 9, -2],
      ],
      rubber,
      12,
    );
  }
  glove.add(
    [
      [31, 2, 8, side * 34, 1],
      [43, 2, 8, side * 34, 1],
    ],
    rubber,
    8,
    0.54,
  );
  for (const y of [-4, 0, 4])
    glove.add(
      [
        [33, 1.3, 1, side * 36, y],
        [41, 1.3, 1, side * 36, y],
      ],
      0xa9a294,
      6,
    );
  for (const y of [-19, 19]) {
    glove.add(
      [
        [-13, 2, 1.5, side * 21, y],
        [1, 2, 1.5, side * 22, y],
        [15, 2, 1.5, side * 17, y * 0.88],
      ],
      pad,
      6,
    );
  }
  root.add(glove.mesh(textile, 'glove_body'));
  const metacarpal = new Surface()
    .add(
      [
        [-17, 2, 14, side * 22, 0],
        [-14, 4, 19, side * 22, 1],
        [0, 4, 18, side * 23, 1],
        [3, 2, 15, side * 23, 0],
      ],
      0xffffff,
      10,
      0.6,
    )
    .mesh(armor, 'hand_guard');
  root.add(metacarpal);

  function digit(length: number, radius: number, thumb: boolean, label: string) {
    const proximal = new T.Group(),
      distal = new T.Group();
    proximal.name = label;
    distal.name = label + '_tip';
    const l = length,
      r = radius;
    const finger = new Surface().add(
      [
        [-l - 3, r * 0.72, r * 0.78],
        [-l + 2, r, r],
        [-l + 4, r * 0.9, r * 0.89],
        [-l + 6, r, r],
        [0, r * 1.1, r * 1.04],
        [5, r * 0.86, r * 0.87],
      ],
      (i) => (i === 2 ? seam : leather),
      8,
      0.9,
    );
    finger.add(
      [
        [-l + 5, 1.5, r * 0.66, side * r, 0],
        [-l + 7, 2.1, r * 0.84, side * r, 0],
        [-2, 2, r * 0.81, side * r, 0],
      ],
      rubber,
      8,
    );
    // Flex seams break up the phalanges without adding individual meshes.
    for (const z of [-l + 8, -l + 12]) {
      finger.add(
        [
          [z, 1.35, r * 0.61, side * (r + 1.6), 0],
          [z + 1.5, 1.38, r * 0.61, side * (r + 1.6), 0],
        ],
        pad,
        6,
      );
    }
    proximal.add(finger.mesh(textile, label + '_base'));
    distal.position.z = -l * 0.001;
    const tip = new Surface().add(
      [
        [-l, 3, 3, -side * 3, 0],
        [-l + 2, r * 0.75, r * 0.8, -side * 2.7, 0],
        [-l + 6, r * 0.92, r * 0.92, -side * 1.6, 0],
        [-l * 0.5, r * 0.85, r * 0.9, -side, 0],
        [-l * 0.5 + 2, r * 0.97, r * 0.98],
        [-2, r, r],
        [3, r * 0.86, r * 0.82],
      ],
      (i) => (i === 3 ? seam : i < 3 ? rubber : leather),
      8,
      0.95,
    );
    distal.add(tip.mesh(textile, label + '_end'));
    proximal.add(distal);
    root.add(proximal);
    if (thumb) proximal.position.set(-side * 0.012, 0.021, 0.014);
    return { proximal, distal };
  }
  const fingers = [24, 27, 25, 20].map((length, i) => {
    const finger = digit(length, i === 3 ? 6.2 : 7, false, ['index', 'middle', 'ring', 'little'][i]);
    finger.proximal.position.set(side * 0.006, 0.021 - i * 0.014, -0.029 + (i === 3 ? 0.005 : 0));
    return finger;
  });
  const thumb = digit(24, 8.5, true, 'thumb');
  return {
    root,
    forearmPivot,
    sleeve,
    elbow,
    fingers,
    thumbBase: thumb.proximal,
    thumbTip: thumb.distal,
    plate,
    studs,
    metacarpal,
    stripe,
  };
}
