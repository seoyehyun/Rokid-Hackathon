// Adapted from seoyehyun/Rokid-Hachathon character-studio.html, commit 24a2b3c.
// Original five presets, geometry and depth rasterizer. DOM-free Canvas ImageData adapter.
const G = '64,255,94';
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const rotX = (v, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
};
const rotY = (v, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
};
const rotZ = (v, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
};
const LIGHT = norm([-0.45, 0.65, 0.6]);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const hex = (h) => {
  let t = h.slice(1);
  if (t.length === 3)
    t = t
      .split('')
      .map((c) => c + c)
      .join('');
  const n = parseInt(t, 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};

/* =====================================================================
   2. primitive meshes (all low-poly triangle soups)
   ===================================================================== */
const MESH_CACHE = new Map();
function finish(tris, convex) {
  const sgn = tris.map(([a, b, c]) => {
    if (!convex) return 1;
    const n = cross(sub(b, a), sub(c, a)),
      g = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    return dot(n, g) < 0 ? -1 : 1;
  });
  const cen = tris.map(([a, b, c]) => [
    (a[0] + b[0] + c[0]) / 3,
    (a[1] + b[1] + c[1]) / 3,
    (a[2] + b[2] + c[2]) / 3,
  ]);
  return { tris, sgn, cen, convex };
}
function icoTris(n) {
  const q = (1 + Math.sqrt(5)) / 2;
  const V = [
    [-1, q, 0],
    [1, q, 0],
    [-1, -q, 0],
    [1, -q, 0],
    [0, -1, q],
    [0, 1, q],
    [0, -1, -q],
    [0, 1, -q],
    [q, 0, -1],
    [q, 0, 1],
    [-q, 0, -1],
    [-q, 0, 1],
  ].map(norm);
  const F = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  let f = F.map(([a, b, c]) => [V[a], V[b], V[c]]);
  const mid = (a, b) => norm([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
  for (let i = 0; i < n; i++) {
    const o = [];
    for (const [a, b, c] of f) {
      const ab = mid(a, b),
        bc = mid(b, c),
        ca = mid(c, a);
      o.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    f = o;
  }
  return f;
}
const ring = (n, y, r = 1) =>
  Array.from({ length: n }, (_, i) => {
    const a = (Math.PI * 2 * i) / n;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });
function torusTris(r, segU, segV, u0, u1) {
  const P = (u, v) => [
      (1 + r * Math.cos(v)) * Math.cos(u),
      (1 + r * Math.cos(v)) * Math.sin(u),
      r * Math.sin(v),
    ],
    T = [];
  for (let i = 0; i < segU; i++)
    for (let j = 0; j < segV; j++) {
      const ua = u0 + ((u1 - u0) * i) / segU,
        ub = u0 + ((u1 - u0) * (i + 1)) / segU,
        va = (Math.PI * 2 * j) / segV,
        vb = (Math.PI * 2 * (j + 1)) / segV;
      const a = P(ua, va),
        b = P(ub, va),
        c = P(ub, vb),
        d = P(ua, vb);
      T.push([a, b, c], [a, c, d]);
    }
  return T;
}
function prismTris(poly, dz) {
  const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length,
    cy = poly.reduce((s, p) => s + p[1], 0) / poly.length,
    T = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length];
    T.push(
      [
        [cx, cy, dz],
        [a[0], a[1], dz],
        [b[0], b[1], dz],
      ],
      [
        [cx, cy, -dz],
        [b[0], b[1], -dz],
        [a[0], a[1], -dz],
      ],
    );
    T.push(
      [
        [a[0], a[1], dz],
        [a[0], a[1], -dz],
        [b[0], b[1], -dz],
      ],
      [
        [a[0], a[1], dz],
        [b[0], b[1], -dz],
        [b[0], b[1], dz],
      ],
    );
  }
  return T;
}
const POLY = {
  star: Array.from({ length: 10 }, (_, i) => {
    const a = Math.PI / 2 + (Math.PI * i) / 5,
      r = i % 2 ? 0.45 : 1;
    return [Math.cos(a) * r, Math.sin(a) * r];
  }),
  heart: Array.from({ length: 16 }, (_, i) => {
    const t = (Math.PI * 2 * i) / 16;
    return [
      (16 * Math.pow(Math.sin(t), 3)) / 17,
      (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17 + 0.05,
    ];
  }),
  diamond: [
    [0, 1],
    [0.6, 0],
    [0, -1],
    [-0.6, 0],
  ],
  leaf: [
    [0, 1],
    [0.5, 0.25],
    [0.42, -0.5],
    [0, -1],
    [-0.42, -0.5],
    [-0.5, 0.25],
  ],
  drop: [
    [0, 1],
    [0.5, 0.1],
    [0.72, -0.4],
    [0.45, -0.85],
    [0, -1],
    [-0.45, -0.85],
    [-0.72, -0.4],
    [-0.5, 0.1],
  ],
  crown: [
    [-1, -0.6],
    [1, -0.6],
    [1, 0.55],
    [0.5, -0.05],
    [0, 0.75],
    [-0.5, -0.05],
    [-1, 0.55],
  ],
};
const clampI = (x, lo, hi) => Math.max(lo, Math.min(hi, Math.round(x)));
function subTri(a, b, c, f, proj) {
  const P = (i, j) => {
    const k = f - i - j,
      p = [
        (a[0] * k + b[0] * i + c[0] * j) / f,
        (a[1] * k + b[1] * i + c[1] * j) / f,
        (a[2] * k + b[2] * i + c[2] * j) / f,
      ];
    return proj ? norm(p) : p;
  };
  const T = [];
  for (let i = 0; i < f; i++)
    for (let j = 0; i + j < f; j++) {
      T.push([P(i, j), P(i + 1, j), P(i, j + 1)]);
      if (i + j < f - 1) T.push([P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]);
    }
  return T;
}
function quadGrid(o, u, v, nu, nv) {
  const T = [],
    P = (i, j) => [
      o[0] + u[0] * (i / nu) + v[0] * (j / nv),
      o[1] + u[1] * (i / nu) + v[1] * (j / nv),
      o[2] + u[2] * (i / nu) + v[2] * (j / nv),
    ];
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++)
      T.push([P(i, j), P(i + 1, j), P(i + 1, j + 1)], [P(i, j), P(i + 1, j + 1), P(i, j + 1)]);
  return T;
}
const ringPts = (seg, y, r) =>
  Array.from({ length: seg }, (_, i) => {
    const a = (Math.PI * 2 * i) / seg;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });
function discTris(seg, rings, y) {
  const T = [],
    c = [0, y, 0];
  for (let k = 0; k < rings; k++) {
    const A = ringPts(seg, y, (k + 1) / rings),
      B = k ? ringPts(seg, y, k / rings) : null;
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg;
      if (!B) T.push([c, A[i], A[j]]);
      else T.push([B[i], A[i], A[j]], [B[i], A[j], B[j]]);
    }
  }
  return T;
}
/** Every generator takes small integers, so tessellation follows the part's world size and the cache stays bounded. */
function meshFor(prim, s, L) {
  const [sx, sy, sz] = s,
    R = Math.max(sx, sy, sz);
  let key, make;
  if (prim === 'sphere') {
    const v = clampI((1.05 * R) / L, 1, 9);
    key = 'sphere' + v;
    make = () => {
      const T = [];
      for (const [a, b, c] of icoTris(0)) T.push(...subTri(a, b, c, v, true));
      return finish(T, true);
    };
  } else if (prim === 'box') {
    const nx = clampI((2 * sx) / L, 1, 12),
      ny = clampI((2 * sy) / L, 1, 12),
      nz = clampI((2 * sz) / L, 1, 12);
    key = `box${nx}.${ny}.${nz}`;
    make = () =>
      finish(
        [
          ...quadGrid([-1, -1, 1], [2, 0, 0], [0, 2, 0], nx, ny),
          ...quadGrid([-1, -1, -1], [2, 0, 0], [0, 2, 0], nx, ny),
          ...quadGrid([1, -1, -1], [0, 2, 0], [0, 0, 2], ny, nz),
          ...quadGrid([-1, -1, -1], [0, 2, 0], [0, 0, 2], ny, nz),
          ...quadGrid([-1, 1, -1], [2, 0, 0], [0, 0, 2], nx, nz),
          ...quadGrid([-1, -1, -1], [2, 0, 0], [0, 0, 2], nx, nz),
        ],
        true,
      );
  } else if (prim === 'cylinder') {
    const rw = Math.max(sx, sz),
      seg = clampI((Math.PI * 2 * rw) / L, 5, 28),
      rings = clampI((2 * sy) / L, 1, 10),
      cap = clampI(rw / L, 1, 7);
    key = `cyl${seg}.${rings}.${cap}`;
    make = () => {
      const T = [];
      for (let k = 0; k < rings; k++) {
        const A = ringPts(seg, 1 - (2 * k) / rings, 1),
          B = ringPts(seg, 1 - (2 * (k + 1)) / rings, 1);
        for (let i = 0; i < seg; i++) {
          const j = (i + 1) % seg;
          T.push([A[i], A[j], B[j]], [A[i], B[j], B[i]]);
        }
      }
      T.push(...discTris(seg, cap, 1), ...discTris(seg, cap, -1));
      return finish(T, true);
    };
  } else if (prim === 'umbrella') {
    key = 'umbrella-dome';
    make = () => {
      const T = [];
      const point = (r, i) => {
        const a = (Math.PI * 2 * i) / 32;
        return [
          r * Math.cos(a),
          Math.cos((r * Math.PI) / 2) + (r === 1 ? 0.12 * Math.abs(Math.sin(a * 4)) : 0),
          r * Math.sin(a),
        ];
      };
      for (let k = 0; k < 5; k++)
        for (let i = 0; i < 32; i++) {
          const a = point(k / 5, i),
            b = point(k / 5, i + 1);
          const c = point((k + 1) / 5, i + 1),
            d = point((k + 1) / 5, i);
          T.push([a, b, c], [a, c, d]);
        }
      return finish(T, false);
    };
  } else if (prim === 'cone') {
    const rw = Math.max(sx, sz),
      seg = clampI((Math.PI * 2 * rw) / L, 5, 28),
      rings = clampI(Math.hypot(2 * sy, rw) / L, 1, 10),
      cap = clampI(rw / L, 1, 7);
    key = `cone${seg}.${rings}.${cap}`;
    make = () => {
      const T = [];
      for (let k = 0; k < rings; k++) {
        const t0 = k / rings,
          t1 = (k + 1) / rings,
          A = ringPts(seg, -1 + 2 * t0, 1 - t0);
        if (k === rings - 1)
          for (let i = 0; i < seg; i++) T.push([A[i], A[(i + 1) % seg], [0, 1, 0]]);
        else {
          const B = ringPts(seg, -1 + 2 * t1, 1 - t1);
          for (let i = 0; i < seg; i++) {
            const j = (i + 1) % seg;
            T.push([A[i], A[j], B[j]], [A[i], B[j], B[i]]);
          }
        }
      }
      T.push(...discTris(seg, cap, -1));
      return finish(T, true);
    };
  } else if (
    prim === 'torus' ||
    prim === 'torusT' ||
    prim === 'arcUp' ||
    prim === 'arcDown' ||
    prim === 'arcUpT'
  ) {
    const r = prim === 'torus' || prim === 'arcUp' || prim === 'arcDown' ? 0.25 : 0.07;
    const [u0, u1] =
      prim === 'arcUp'
        ? [0.52, 2.62]
        : prim === 'arcDown'
          ? [3.66, 5.76]
          : prim === 'arcUpT'
            ? [0, Math.PI]
            : [0, Math.PI * 2];
    const rw = Math.max(sx, sy),
      segU = clampI((rw * (u1 - u0)) / L, 3, 48),
      segV = clampI((Math.PI * 2 * r * rw) / L, 3, 8);
    key = `${prim}${segU}.${segV}`;
    make = () => finish(torusTris(r, segU, segV, u0, u1), false);
  } else if (POLY[prim]) {
    const f = clampI((2 * Math.max(sx, sy)) / L, 1, 10),
      nv = clampI((0.56 * sz) / L, 1, 4);
    key = `${prim}${f}.${nv}`;
    make = () => {
      const poly = POLY[prim],
        dz = 0.28,
        cx = poly.reduce((q, p) => q + p[0], 0) / poly.length,
        cy = poly.reduce((q, p) => q + p[1], 0) / poly.length,
        T = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i],
          b = poly[(i + 1) % poly.length];
        T.push(
          ...subTri([cx, cy, dz], [a[0], a[1], dz], [b[0], b[1], dz], f, false),
          ...subTri([cx, cy, -dz], [b[0], b[1], -dz], [a[0], a[1], -dz], f, false),
        );
        const nu = clampI((Math.hypot(b[0] - a[0], b[1] - a[1]) * f) / 2, 1, 10);
        T.push(
          ...quadGrid([a[0], a[1], dz], [b[0] - a[0], b[1] - a[1], 0], [0, 0, -2 * dz], nu, nv),
        );
      }
      return finish(T, false);
    };
  } else throw new Error('no mesh ' + prim);
  let m = MESH_CACHE.get(key);
  if (!m) {
    m = make();
    MESH_CACHE.set(key, m);
  }
  return m;
}
const PRIM_NAMES = [
  ['sphere', 'Sphere'],
  ['cone', 'Cone'],
  ['cylinder', 'Cylinder'],
  ['box', 'Box'],
  ['torus', 'Torus'],
  ['arcUp', 'Arc'],
  ['star', 'Star'],
  ['heart', 'Heart'],
  ['diamond', 'Diamond'],
  ['leaf', 'Leaf'],
  ['drop', 'Drop'],
  ['crown', 'Crown'],
];

/* =====================================================================
   3. character parts library (what each option is made of)
   ===================================================================== */
const HEADS = {
  round: { prim: 'sphere', s: [1.05, 0.95, 0.95] },
  wide: { prim: 'sphere', s: [1.25, 0.9, 0.95] },
  tall: { prim: 'sphere', s: [0.9, 1.1, 0.9] },
  onion: { prim: 'sphere', s: [1.0, 0.95, 0.95] },
  cube: { prim: 'box', s: [0.95, 0.88, 0.9] },
  gem: { prim: 'sphere', s: [1.1, 0.95, 0.95], d: 0 },
  tub: { prim: 'cylinder', s: [1.0, 0.85, 0.95] },
};
const BODIES = {
  egg: { prim: 'sphere', s: [0.62, 0.72, 0.55] },
  round: { prim: 'sphere', s: [0.72, 0.62, 0.6] },
  tall: { prim: 'sphere', s: [0.62, 0.9, 0.55] },
  cylinder: { prim: 'cylinder', s: [0.55, 0.62, 0.5] },
  cube: { prim: 'box', s: [0.55, 0.55, 0.5] },
  onigiri: { prim: 'cone', s: [0.75, 0.75, 0.6] },
};
const CATS = [
  {
    k: 'head',
    label: 'Head shape',
    o: [
      ['round', 'Round'],
      ['wide', 'Wide'],
      ['tall', 'Tall'],
      ['onion', 'Onion'],
      ['cube', 'Cube'],
      ['gem', 'Gem'],
      ['tub', 'Tubby'],
    ],
  },
  {
    k: 'ears',
    label: 'Ears',
    o: [
      ['none', 'None'],
      ['bear', 'Bear ears'],
      ['cat', 'Cat ears'],
      ['bunny', 'Bunny ears'],
      ['floppy', 'Floppy ears'],
      ['mouse', 'Mouse ears'],
      ['horn', 'Horns'],
    ],
  },
  {
    k: 'eyes',
    label: 'Eyes',
    o: [
      ['tiny', 'Tiny eyes'],
      ['dot', 'Round eyes'],
      ['oval', 'Large eyes'],
      ['sparkle', 'Sparkling eyes'],
      ['happy', 'Happy eyes'],
      ['sleepy', 'Sleepy eyes'],
      ['x', 'X eyes'],
      ['star', 'Star eyes'],
      ['bulge', 'Bulging eyes'],
    ],
  },
  {
    k: 'mouth',
    label: 'Mouth',
    o: [
      ['none', 'None'],
      ['dot', 'Tiny mouth'],
      ['w', 'Cat mouth'],
      ['smile', 'Smile'],
      ['open', 'Open mouth'],
      ['beak', 'Beak'],
      ['snout', 'Snout'],
    ],
  },
  {
    k: 'cheeks',
    label: 'Cheeks',
    o: [
      ['none', 'None'],
      ['blush', 'Blush'],
      ['round', 'Round cheeks'],
    ],
  },
  {
    k: 'marking',
    label: 'Markings',
    o: [
      ['none', 'None'],
      ['cap', 'Forehead marking'],
      ['spots', 'Spots'],
      ['belly', 'Belly marking'],
      ['freckles', 'Freckles'],
    ],
  },
  {
    k: 'body',
    label: 'Body',
    o: [
      ['egg', 'Egg'],
      ['round', 'Round'],
      ['tall', 'Tall'],
      ['cylinder', 'Cylinder'],
      ['cube', 'Cube'],
      ['onigiri', 'Triangle'],
    ],
  },
  {
    k: 'arms',
    label: 'Arms',
    o: [
      ['none', 'None'],
      ['nub', 'Nub arms'],
      ['stub', 'Short arms'],
      ['wing', 'Wings'],
      ['raised', 'Raised arms'],
    ],
  },
  {
    k: 'legs',
    label: 'Legs',
    o: [
      ['none', 'Floating'],
      ['nub', 'Nub feet'],
      ['cyl', 'Cylinder legs'],
      ['paw', 'Paws'],
    ],
  },
  {
    k: 'tail',
    label: 'Tail',
    o: [
      ['none', 'None'],
      ['pom', 'Pom'],
      ['cat', 'Tall'],
      ['cone', 'Pointed'],
      ['leaf', 'Leaf'],
    ],
  },
  {
    k: 'acc',
    label: 'Accessory',
    o: [
      ['none', 'None'],
      ['bow', 'Bow'],
      ['party', 'Party hat'],
      ['beret', 'Beret'],
      ['crown', 'Crown'],
      ['scarf', 'Scarf'],
      ['glasses', 'Glasses'],
      ['antenna', 'Antenna'],
      ['sprout', 'Sprout'],
      ['headphones', 'Headphones'],
      ['mushroom', 'Mushroom hat'],
      ['flower', 'Flower'],
      ['halo', 'Halo'],
      ['umbrella', 'Umbrella'],
    ],
  },
  {
    k: 'sparkle',
    label: 'Sparkles',
    o: [
      ['none', 'None'],
      ['stars', 'Stars'],
      ['hearts', 'Hearts'],
      ['orbs', 'Orbs'],
      ['diamonds', 'Gem'],
      ['drops', 'Drop'],
      ['petals', 'Petals'],
    ],
  },
];
const SLIDERS = [
  ['headSize', 'Head size', 0.8, 1.3, 0.01],
  ['bodySize', 'Body size', 0.6, 1.3, 0.01],
  ['earSize', 'Ear size', 0.6, 1.6, 0.01],
  ['eyeGap', 'Eye spacing', 0.2, 0.7, 0.01],
  ['eyeY', 'Eye height', -0.35, 0.35, 0.01],
  ['eyeSize', 'Eye size', 0.6, 2.0, 0.01],
];
const COLOR_FIELDS = [
  ['main', 'Body color'],
  ['sub', 'Secondary color'],
  ['accent', 'Accessory'],
  ['eye', 'Eye color'],
  ['cheek', 'Blush'],
  ['spark', 'Sparkle color'],
];
const SWATCHES = [
  '#fff4e6',
  '#ffd9e3',
  '#ffe27a',
  '#bfe3ff',
  '#c9f2a8',
  '#d9c9ff',
  '#ff9eb5',
  '#8ecae6',
  '#7bd389',
  '#f4a259',
  '#e8e8e8',
  '#3a3340',
];

const PRESETS = [
  {
    id: 'mongi',
    title: 'Mongi',
    blurb: 'A shy cream bear with tiny eyes and a pom tail.',
    cfg: {
      name: 'Mongi',
      head: 'round',
      ears: 'bear',
      eyes: 'tiny',
      mouth: 'dot',
      cheeks: 'blush',
      marking: 'belly',
      body: 'egg',
      arms: 'nub',
      legs: 'nub',
      tail: 'pom',
      acc: 'sprout',
      sparkle: 'orbs',
      headSize: 1.12,
      bodySize: 0.86,
      earSize: 1,
      eyeGap: 0.5,
      eyeY: -0.1,
      eyeSize: 0.85,
      main: '#fff1dc',
      sub: '#ffc8cf',
      accent: '#7bd389',
      eye: '#2b2024',
      cheek: '#ff9eb5',
      spark: '#ffe9a8',
    },
  },
  {
    id: 'nyangkku',
    title: 'Nyangkku',
    blurb: 'A playful blue cat with sparkling eyes and a yellow scarf.',
    cfg: {
      name: 'Nyangkku',
      head: 'wide',
      ears: 'cat',
      eyes: 'sparkle',
      mouth: 'w',
      cheeks: 'round',
      marking: 'cap',
      body: 'egg',
      arms: 'stub',
      legs: 'nub',
      tail: 'cat',
      acc: 'scarf',
      sparkle: 'stars',
      headSize: 1.1,
      bodySize: 0.88,
      earSize: 1.1,
      eyeGap: 0.46,
      eyeY: -0.05,
      eyeSize: 1.15,
      main: '#e9f3ff',
      sub: '#8ecae6',
      accent: '#ffd45e',
      eye: '#3a7bd5',
      cheek: '#ffb3c6',
      spark: '#fff2a8',
    },
  },
  {
    id: 'tori',
    title: 'Tori',
    blurb: 'An energetic yellow rabbit with long ears and a red bow.',
    cfg: {
      name: 'Tori',
      head: 'round',
      ears: 'bunny',
      eyes: 'happy',
      mouth: 'open',
      cheeks: 'blush',
      marking: 'none',
      body: 'egg',
      arms: 'raised',
      legs: 'cyl',
      tail: 'pom',
      acc: 'bow',
      sparkle: 'hearts',
      headSize: 1.05,
      bodySize: 0.9,
      earSize: 1.2,
      eyeGap: 0.48,
      eyeY: 0,
      eyeSize: 1,
      main: '#ffe27a',
      sub: '#ffb1b8',
      accent: '#ff5d73',
      eye: '#2b2024',
      cheek: '#ff8fa3',
      spark: '#ff9eb5',
    },
  },
  {
    id: 'jjong',
    title: 'Jjong',
    blurb: 'A little pig with floppy ears, large paws and a beret.',
    cfg: {
      name: 'Jjong',
      head: 'wide',
      ears: 'floppy',
      eyes: 'dot',
      mouth: 'snout',
      cheeks: 'none',
      marking: 'spots',
      body: 'round',
      arms: 'nub',
      legs: 'paw',
      tail: 'cone',
      acc: 'beret',
      sparkle: 'petals',
      headSize: 1.0,
      bodySize: 1.0,
      earSize: 1.1,
      eyeGap: 0.58,
      eyeY: 0.08,
      eyeSize: 0.8,
      main: '#ffb3c1',
      sub: '#ff8fa3',
      accent: '#7a5cff',
      eye: '#2b2024',
      cheek: '#ff8fa3',
      spark: '#ffd9e3',
    },
  },
  {
    id: 'gulgul',
    title: 'Gaegul',
    blurb: 'A thoughtful green frog with a big umbrella.',
    cfg: {
      name: 'Gaegul',
      head: 'wide',
      ears: 'none',
      eyes: 'bulge',
      mouth: 'smile',
      cheeks: 'blush',
      marking: 'belly',
      body: 'round',
      arms: 'stub',
      legs: 'cyl',
      tail: 'none',
      acc: 'umbrella',
      sparkle: 'drops',
      headSize: 1.0,
      bodySize: 0.9,
      earSize: 1,
      eyeGap: 0.55,
      eyeY: 0,
      eyeSize: 1,
      main: '#9ee493',
      sub: '#e9ffd9',
      accent: '#ff9f43',
      eye: '#2b2024',
      cheek: '#ffb3c6',
      spark: '#8ecae6',
    },
  },
];
const DEFAULT = PRESETS[0].cfg;
/* per-category fine tuning: size, stretch (w/h/d), spread, offsets, tilt */
const TWD = { size: 1, w: 1, h: 1, d: 1, spread: 0, y: 0, z: 0, rot: 0 };
const TWK = [
  ['size', 'Size', 0.4, 2.4, 1],
  ['w', 'Width', 0.4, 2.4, 1],
  ['h', 'Height', 0.4, 2.4, 1],
  ['d', 'Depth', 0.4, 2.4, 1],
  ['spread', 'Spread', -0.5, 0.7, 0],
  ['y', 'Vertical offset', -0.7, 0.7, 0],
  ['z', 'Depth offset', -0.5, 0.7, 0],
  ['rot', 'Tilt', -1.3, 1.3, 0],
];
const TWMODE = {
  ears: 'side',
  eyes: 'side',
  cheeks: 'side',
  arms: 'side',
  legs: 'side',
  mouth: 'whole',
  tail: 'whole',
  acc: 'whole',
  sparkle: 'self',
};
const TWEAKABLE = [
  'head',
  'ears',
  'eyes',
  'cheeks',
  'mouth',
  'body',
  'arms',
  'legs',
  'tail',
  'acc',
  'sparkle',
];
const tweakOf = (cfg, cat) => ({ ...TWD, ...((cfg.tw && cfg.tw[cat]) || {}) });
function applyTweaks(parts, cfg) {
  for (const cat in TWMODE) {
    const t = tweakOf(cfg, cat);
    if (Object.keys(TWD).every((k) => t[k] === TWD[k])) continue;
    const mode = TWMODE[cat],
      groups = new Map();
    for (const p of parts) {
      if (p.cat !== cat) continue;
      const key =
        mode === 'self'
          ? p
          : mode === 'whole'
            ? 0
            : Math.abs(p.p[0]) < 0.02
              ? 0
              : Math.sign(p.p[0]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    }
    for (const [key, g] of groups) {
      const piv = [0, 0, 0];
      g.forEach((p) => {
        piv[0] += p.p[0] / g.length;
        piv[1] += p.p[1] / g.length;
        piv[2] += p.p[2] / g.length;
      });
      const sg = typeof key === 'number' ? key : Math.sign(piv[0]);
      for (const p of g) {
        p.p = [
          piv[0] + (p.p[0] - piv[0]) * t.size + (mode === 'whole' ? 0 : sg * t.spread),
          piv[1] + (p.p[1] - piv[1]) * t.size + t.y,
          piv[2] + (p.p[2] - piv[2]) * t.size + t.z,
        ];
        p.s = [p.s[0] * t.size * t.w, p.s[1] * t.size * t.h, p.s[2] * t.size * t.d];
        if (t.rot) p.r = [p.r[0], p.r[1], p.r[2] - (sg || 1) * t.rot];
      }
    }
  }
}

/* =====================================================================
   4. assemble a character from config -> list of primitive instances
   ===================================================================== */
function assemble(cfg, st, only) {
  const parts = [],
    t = st.t,
    sp = st.speech;
  let cur = '';
  const DECAL = { eyes: 0.12, cheeks: 0.1, mouth: 0.12, marking: 0.05 };
  const add = (prim, color, p, s, o = {}) => {
    const part = {
      prim,
      color,
      p,
      s,
      r: o.r || [0, 0, 0],
      flat: !!o.flat,
      d: o.d,
      keep: o.keep,
      cat: o.cat || cur,
      zb: (DECAL[cur] || 0) + parts.length * 0.0004,
    };
    parts.push(part);
    return part;
  };
  const H = cfg.headSize,
    B = cfg.bodySize,
    twH = tweakOf(cfg, 'head'),
    twB = tweakOf(cfg, 'body');
  const HT = HEADS[cfg.head] || HEADS.round,
    hw = HT.s[0] * H * twH.w,
    hh = HT.s[1] * H * twH.h,
    hd = HT.s[2] * H * twH.d,
    hy = 0.55,
    ht = hy + hh;
  const BT = BODIES[cfg.body] || BODIES.egg,
    bw = BT.s[0] * B * twB.w,
    bh = BT.s[1] * B * twB.h,
    bd = BT.s[2] * B * twB.d,
    by = -0.25 - bh;
  const faceZ = (x, y) => {
    const lx = x / hw,
      ly = (y - hy) / hh;
    if (cfg.head === 'cube') return hd + 0.02;
    if (cfg.head === 'tub') return hd * Math.sqrt(Math.max(0.02, 1 - lx * lx)) * 0.97 + 0.02;
    return hd * Math.sqrt(Math.max(0.02, 1 - lx * lx - ly * ly)) * 0.96 + 0.025;
  };
  const onFace = (x, y) => {
    const lx = x / hw,
      ly = (y - hy) / hh;
    return {
      p: [x, y, faceZ(x, y)],
      r: [-Math.asin(clamp(ly, -0.9, 0.9)) * 0.9, Math.asin(clamp(lx, -0.9, 0.9)) * 0.9, 0],
    };
  };
  const BLACK = cfg.eye === '#2b2024' ? '#2b2024' : '#2b2024';
  const both = (fn) => {
    for (const sx of [-1, 1]) fn(sx);
  };
  const wiggle = (1 + sp * 2) * Math.sin(t * 4);
  const loc = (p, r, o) => {
    const q = rotY(rotX(o, r[0]), r[1]);
    return [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
  }; // offset in the eye's own tilted frame

  cur = 'head';
  const headPart = add(HT.prim, cfg.main, [0, hy, 0], [hw, hh, hd], { d: HT.d });
  if (cfg.head === 'onion')
    add('cone', cfg.main, [0, ht + 0.18 * H, 0], [0.32 * H, 0.42 * H, 0.32 * H]);
  cur = 'body';
  const bodyPart = add(BT.prim, cfg.main, [0, by, 0], [bw, bh, bd]);
  cur = 'marking';
  // markings are painted onto the very same triangles of the head/body, so they sit exactly on the surface
  if (cfg.marking === 'cap') {
    headPart.paint = [{ keep: (c) => c[1] > 0.42, color: cfg.sub }];
    headPart.solo = 'marking';
  }
  if (cfg.marking === 'spots') {
    const dirs = [norm([-0.55, 0.5, 0.67]), norm([0.62, 0.35, 0.7]), norm([0.1, 0.9, 0.4])];
    headPart.paint = [{ keep: (c) => dirs.some((d) => dot(norm(c), d) > 0.92), color: cfg.sub }];
    headPart.solo = 'marking';
  }
  if (cfg.marking === 'belly') {
    bodyPart.paint = [{ keep: (c) => c[2] > 0.5 && c[1] < 0.35, color: cfg.sub }];
    bodyPart.solo = 'marking';
  }
  if (cfg.marking === 'freckles')
    both((sx) => {
      for (let i = 0; i < 3; i++) {
        const q = onFace(
          sx * (hw * (cfg.eyeGap + 0.12) + (i - 1) * 0.06),
          hy + cfg.eyeY * hh - 0.2 * H - (i % 2) * 0.03,
        );
        add('sphere', '#c97b5a', q.p, [0.022, 0.022, 0.015], { r: q.r, d: 0 });
      }
    });

  // ---- eyes
  cur = 'eyes';
  const ES = cfg.eyeSize * 1.4,
    blink = t % 4 > 3.85 ? 0.12 : 1,
    ex = cfg.eyeGap * hw,
    ey = hy + cfg.eyeY * hh;
  const lookY = st.state === 'listening' ? 1.12 : 1;
  const eyeAt = (sx, fn) => {
    const q = onFace(sx * ex, ey);
    fn(q.p, q.r, sx);
  };
  if (cfg.eyes === 'bulge') {
    both((sx) => {
      const p = [sx * hw * cfg.eyeGap * 1.05, ht + 0.02, hd * 0.25];
      add('sphere', '#ffffff', p, [0.3 * ES, 0.3 * ES * blink, 0.3 * ES], { d: 1 });
      add('sphere', BLACK, [p[0], p[1], p[2] + 0.26 * ES], [0.13 * ES, 0.13 * ES * blink, 0.08], {
        d: 0,
      });
      add(
        'sphere',
        '#ffffff',
        [p[0] - 0.05 * ES, p[1] + 0.06 * ES, p[2] + 0.37 * ES],
        [0.05 * ES, 0.05 * ES, 0.03],
        { flat: true },
      );
    });
  } else {
    both((sx) =>
      eyeAt(sx, (p, r) => {
        const E = ES * lookY,
          at = (o) => loc(p, r, o),
          HL = '#ffffff',
          hl = (o, k) => add('sphere', HL, at(o), [k * E, k * E, 0.014], { r, flat: true });
        if (cfg.eyes === 'tiny') {
          add('sphere', BLACK, p, [0.065 * E, 0.085 * E * blink, 0.04], { r });
          hl([-0.022, 0.03, 0.062], 0.022);
        } else if (cfg.eyes === 'dot') {
          add('sphere', BLACK, p, [0.1 * E, 0.12 * E * blink, 0.05], { r });
          hl([-0.035, 0.04, 0.07], 0.032);
        } else if (cfg.eyes === 'oval') {
          add('sphere', BLACK, p, [0.13 * E, 0.19 * E * blink, 0.05], { r });
          hl([-0.045, 0.075, 0.072], 0.048);
          hl([0.045, -0.07, 0.072], 0.022);
        } else if (cfg.eyes === 'sparkle') {
          add('sphere', BLACK, p, [0.17 * E, 0.22 * E * blink, 0.05], { r });
          add('sphere', cfg.eye, at([0, -0.02 * E, 0.03]), [0.135 * E, 0.18 * E * blink, 0.04], {
            r,
          });
          add('sphere', BLACK, at([0, -0.02 * E, 0.052]), [0.07 * E, 0.1 * E * blink, 0.03], { r });
          hl([-0.062, 0.085, 0.1], 0.058);
          hl([0.06, -0.09, 0.1], 0.028);
        } else if (cfg.eyes === 'happy') add('arcUp', BLACK, p, [0.13 * E, 0.13 * E, 0.05], { r });
        else if (cfg.eyes === 'sleepy') add('arcDown', BLACK, p, [0.13 * E, 0.13 * E, 0.05], { r });
        else if (cfg.eyes === 'x') {
          add('box', BLACK, p, [0.14 * E, 0.028 * E, 0.03], { r: [r[0], r[1], 0.78] });
          add('box', BLACK, p, [0.14 * E, 0.028 * E, 0.03], { r: [r[0], r[1], -0.78] });
        } else if (cfg.eyes === 'star')
          add('star', cfg.eye, at([0, 0, 0.02]), [0.17 * E, 0.17 * E, 0.12], { r, flat: true });
      }),
    );
  }

  // ---- cheeks
  cur = 'cheeks';
  if (cfg.cheeks !== 'none')
    both((sx) => {
      const q = onFace(sx * hw * (cfg.eyeGap + 0.16), ey - 0.2 * H);
      const rr = cfg.cheeks === 'round' ? 0.1 : 0.12;
      add(
        'sphere',
        cfg.cheek,
        q.p,
        [rr * (cfg.cheeks === 'round' ? 1 : 1.2), rr * (cfg.cheeks === 'round' ? 1 : 0.7), 0.03],
        { r: q.r, d: 0 },
      );
    });

  // ---- mouth
  cur = 'mouth';
  const my = ey - 0.3 * H,
    mq = onFace(0, my),
    open = clamp(0.25 + sp, 0, 1.2);
  if (cfg.mouth === 'dot')
    add('sphere', BLACK, mq.p, [0.04, 0.03 + sp * 0.07, 0.03], { r: mq.r, d: 0 });
  else if (cfg.mouth === 'w')
    both((sx) => {
      const q = onFace(sx * 0.065, my);
      add('arcDown', BLACK, q.p, [0.065, 0.055 + sp * 0.05, 0.03], { r: q.r, d: 0 });
    });
  else if (cfg.mouth === 'smile') add('arcDown', BLACK, mq.p, [0.12, 0.1, 0.03], { r: mq.r, d: 0 });
  else if (cfg.mouth === 'open') {
    add('sphere', '#7a1f33', mq.p, [0.11, 0.04 + 0.1 * open, 0.04], { r: mq.r, d: 1 });
    add(
      'sphere',
      '#ff8fa3',
      [mq.p[0], mq.p[1] - 0.03 - 0.03 * open, mq.p[2] + 0.02],
      [0.065, 0.03, 0.02],
      { r: mq.r, d: 0 },
    );
  } else if (cfg.mouth === 'beak')
    add(
      'cone',
      '#ffb347',
      [0, ey - 0.12 * H, faceZ(0, ey) + 0.12],
      [0.13, 0.22 + sp * 0.04, 0.13],
      { r: [Math.PI / 2 - 0.15, 0, 0], d: 1 },
    );
  else if (cfg.mouth === 'snout') {
    const z = faceZ(0, ey - 0.15 * H);
    add('cylinder', cfg.sub, [0, ey - 0.15 * H, z + 0.02], [0.24, 0.1, 0.17], {
      r: [Math.PI / 2, 0, 0],
      d: 1,
    });
    both((sx) =>
      add('sphere', '#7a3b4b', [sx * 0.08, ey - 0.15 * H, z + 0.11], [0.03, 0.04, 0.02], { d: 0 }),
    );
    if (sp > 0.1)
      add('sphere', '#7a1f33', [0, ey - 0.33 * H, z - 0.02], [0.08, 0.02 + sp * 0.08, 0.03], {
        d: 0,
      });
  }

  // ---- ears
  cur = 'ears';
  const ES2 = cfg.earSize,
    ax = (sx) => sx * hw * 0.62,
    ay = hy + hh * 0.72;
  both((sx) => {
    const wg = 0.06 * wiggle * sx + (st.state === 'listening' ? 0.08 * sx : 0),
      up = st.state === 'listening' ? 1.12 : 1;
    if (cfg.ears === 'bear') {
      add('sphere', cfg.main, [ax(sx), ay + 0.05, -0.02], [0.3 * ES2, 0.3 * ES2, 0.17 * ES2], {
        d: 1,
      });
      add('sphere', cfg.sub, [ax(sx), ay + 0.05, 0.1 * ES2], [0.17 * ES2, 0.17 * ES2, 0.1 * ES2], {
        d: 0,
      });
    } else if (cfg.ears === 'cat') {
      add(
        'cone',
        cfg.main,
        [ax(sx) * 1.05, ay + 0.12, -0.02],
        [0.28 * ES2, 0.38 * ES2 * up, 0.14 * ES2],
        { r: [0, 0, -sx * 0.32 + wg], d: 0 },
      );
      add(
        'cone',
        cfg.sub,
        [ax(sx) * 1.05, ay + 0.1, 0.07 * ES2],
        [0.17 * ES2, 0.27 * ES2 * up, 0.08 * ES2],
        { r: [0, 0, -sx * 0.32 + wg], d: 0 },
      );
    } else if (cfg.ears === 'bunny') {
      add(
        'sphere',
        cfg.main,
        [ax(sx) * 0.8, ay + 0.55 * ES2, -0.03],
        [0.2 * ES2, 0.62 * ES2 * up, 0.13 * ES2],
        { r: [0, 0, -sx * 0.14 + wg], d: 1 },
      );
      add(
        'sphere',
        cfg.sub,
        [ax(sx) * 0.8, ay + 0.55 * ES2, 0.07 * ES2],
        [0.11 * ES2, 0.44 * ES2 * up, 0.07 * ES2],
        { r: [0, 0, -sx * 0.14 + wg], d: 1 },
      );
    } else if (cfg.ears === 'floppy')
      add(
        'sphere',
        cfg.sub,
        [sx * hw * 0.92, hy + hh * 0.38, -0.02],
        [0.2 * ES2, 0.4 * ES2, 0.11 * ES2],
        { r: [0, 0, sx * 0.4 + wg], d: 1 },
      );
    else if (cfg.ears === 'mouse') {
      add(
        'sphere',
        cfg.main,
        [ax(sx) * 1.1, ay + 0.1, -0.02],
        [0.42 * ES2, 0.42 * ES2, 0.09 * ES2],
        { d: 1 },
      );
      add(
        'sphere',
        cfg.sub,
        [ax(sx) * 1.1, ay + 0.1, 0.06 * ES2],
        [0.3 * ES2, 0.3 * ES2, 0.06 * ES2],
        { d: 1 },
      );
    } else if (cfg.ears === 'horn')
      add('cone', cfg.sub, [ax(sx) * 0.95, ay + 0.15, 0], [0.12 * ES2, 0.3 * ES2, 0.12 * ES2], {
        r: [0, 0, -sx * 0.3],
        d: 0,
      });
  });

  // ---- arms
  cur = 'arms';
  const shy = by + bh * 0.25,
    wave = st.state === 'speaking' ? Math.sin(t * 10) * 0.35 : Math.sin(t * 1.6) * 0.06;
  both((sx) => {
    if (cfg.arms === 'nub')
      add('sphere', cfg.main, [sx * (bw + 0.02), shy - 0.05, 0.08], [0.16, 0.17, 0.16], { d: 1 });
    else if (cfg.arms === 'stub') {
      add('cylinder', cfg.main, [sx * (bw + 0.08), shy - 0.05, 0.05], [0.1, 0.2, 0.1], {
        r: [0, 0, sx * 0.9 + (sx > 0 ? wave : 0)],
        d: 1,
      });
      add('sphere', cfg.main, [sx * (bw + 0.2), shy - 0.18, 0.05], [0.12, 0.12, 0.12], { d: 0 });
    } else if (cfg.arms === 'wing')
      add('sphere', cfg.sub, [sx * (bw + 0.04), shy - 0.1, -0.02], [0.09, 0.34, 0.22], {
        r: [0, 0, sx * 0.4 + wave * sx],
        d: 1,
      });
    else if (cfg.arms === 'raised') {
      add('cylinder', cfg.main, [sx * (bw + 0.1), shy + 0.2, 0.05], [0.1, 0.24, 0.1], {
        r: [0, 0, sx * 0.5 + wave * sx],
        d: 1,
      });
      add('sphere', cfg.main, [sx * (bw + 0.22), shy + 0.44, 0.05], [0.14, 0.14, 0.14], { d: 1 });
    }
  });

  // ---- legs
  cur = 'legs';
  const ly = by - bh + 0.02;
  both((sx) => {
    if (cfg.legs === 'nub')
      add('sphere', cfg.main, [sx * bw * 0.5, ly - 0.02, 0.12], [0.2, 0.15, 0.25], { d: 1 });
    else if (cfg.legs === 'cyl') {
      add('cylinder', cfg.main, [sx * bw * 0.45, ly - 0.12, 0.04], [0.12, 0.2, 0.12], { d: 1 });
      add('sphere', cfg.main, [sx * bw * 0.45, ly - 0.3, 0.12], [0.17, 0.09, 0.25], { d: 1 });
    } else if (cfg.legs === 'paw')
      add('sphere', cfg.main, [sx * bw * 0.5, ly - 0.04, 0.16], [0.27, 0.13, 0.36], { d: 1 });
  });

  // ---- tail
  cur = 'tail';
  const tw = Math.sin(t * 3) * (st.state === 'speaking' ? 0.3 : 0.15);
  if (cfg.tail === 'pom')
    add('sphere', cfg.sub, [bw * 0.6, by - bh * 0.35, -bd * 0.95], [0.2, 0.2, 0.2], { d: 1 });
  else if (cfg.tail === 'cat')
    for (let i = 0; i < 4; i++)
      add(
        'sphere',
        i === 3 ? cfg.sub : cfg.main,
        [
          bw * 0.75 + i * 0.16 + Math.sin(i * 0.6 + tw * 3) * 0.04,
          by - bh * 0.3 + Math.pow(i, 1.4) * 0.1,
          -bd * 0.9 - i * 0.04,
        ],
        [0.11 - i * 0.008, 0.11 - i * 0.008, 0.11],
        { d: 0 },
      );
  else if (cfg.tail === 'cone')
    add('cone', cfg.main, [bw * 0.85, by - bh * 0.35, -bd * 0.8], [0.15, 0.32, 0.15], {
      r: [0, 0, -1.15 + tw],
      d: 0,
    });
  else if (cfg.tail === 'leaf')
    add('leaf', cfg.sub, [bw * 0.85, by - bh * 0.1, -bd * 0.85], [0.28, 0.4, 0.25], {
      r: [0, 0, -0.9 + tw],
    });

  // ---- accessories
  cur = 'acc';
  const A = cfg.accent;
  if (cfg.acc === 'bow') {
    const bx = hw * 0.5,
      byy = ht - 0.06;
    add('sphere', A, [bx, byy, hd * 0.55], [0.07, 0.07, 0.07], { d: 0 });
    both((sx) =>
      add('cone', A, [bx + sx * 0.17, byy, hd * 0.55], [0.11, 0.17, 0.07], {
        r: [0, 0, -sx * 1.5],
        d: 0,
      }),
    );
  } else if (cfg.acc === 'party') {
    add('cone', A, [0, ht + 0.35, 0], [0.34, 0.5, 0.34], { r: [0, 0, 0.12], d: 1 });
    add('sphere', cfg.sub, [0.1, ht + 0.88, 0], [0.09, 0.09, 0.09], { d: 0 });
  } else if (cfg.acc === 'beret') {
    add('sphere', A, [-0.05 * hw, ht - 0.06, 0], [hw * 0.78, 0.2, hd * 0.78], {
      r: [0, 0, 0.18],
      d: 1,
    });
    add('sphere', A, [-0.1, ht + 0.1, 0], [0.05, 0.07, 0.05], { d: 0 });
  } else if (cfg.acc === 'crown')
    add('crown', A, [0, ht + 0.1, 0], [0.42, 0.3, 0.9], { r: [-0.15, 0, 0], flat: false });
  else if (cfg.acc === 'scarf') {
    add('torus', A, [0, by + bh * 0.86, 0.01], [bw * 0.72, bw * 0.72, bw * 0.9], {
      r: [Math.PI / 2, 0, 0],
      d: 1,
    });
    add('box', A, [bw * 0.3, by + bh * 0.5, bd * 0.78], [0.09, 0.28, 0.04], { r: [0, 0, 0.12] });
  } else if (cfg.acc === 'glasses') {
    both((sx) =>
      add(
        'torus',
        A,
        [sx * ex, ey, faceZ(sx * ex, ey) + 0.08],
        [0.2 * ES + 0.06, 0.2 * ES + 0.06, 0.4],
        { r: onFace(sx * ex, ey).r, d: 1 },
      ),
    );
    add('box', A, [0, ey, faceZ(0, ey) + 0.1], [0.08, 0.02, 0.02]);
  } else if (cfg.acc === 'antenna') {
    add('cylinder', A, [0, ht + 0.22, 0], [0.025, 0.24, 0.025], {
      d: 0,
      r: [0, 0, 0.1 * Math.sin(t * 3)],
    });
    add('sphere', cfg.sub, [0.03 * Math.sin(t * 3), ht + 0.5, 0], [0.09, 0.09, 0.09], { d: 1 });
  } else if (cfg.acc === 'sprout')
    both((sx) =>
      add('leaf', A, [sx * 0.11, ht + 0.2, 0], [0.12, 0.2, 0.12], {
        r: [0, 0, -sx * 0.7 + 0.08 * Math.sin(t * 2) * sx],
      }),
    );
  else if (cfg.acc === 'headphones') {
    add('arcUpT', A, [0, hy, 0], [hw * 1.07, hh * 1.1, 0.5], {});
    both((sx) =>
      add('cylinder', A, [sx * hw * 1.04, hy, 0], [0.2, 0.09, 0.2], {
        r: [0, 0, Math.PI / 2],
        d: 1,
      }),
    );
  } else if (cfg.acc === 'mushroom') {
    add('sphere', A, [0, ht + 0.02, 0], [hw * 0.72, 0.3, hd * 0.72], { d: 1 });
    for (const [x, z] of [
      [-0.25, 0.3],
      [0.2, 0.25],
      [0.02, -0.1],
    ])
      add('sphere', '#ffffff', [x * hw, ht + 0.25, z * hd], [0.08, 0.04, 0.08], { d: 0 });
  } else if (cfg.acc === 'flower') {
    const fx = hw * 0.52,
      fy = ht - 0.02;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      add(
        'sphere',
        A,
        [fx + Math.cos(a) * 0.1, fy + Math.sin(a) * 0.1, hd * 0.45],
        [0.07, 0.07, 0.05],
        { d: 0 },
      );
    }
    add('sphere', cfg.sub, [fx, fy, hd * 0.5], [0.05, 0.05, 0.05], { d: 0 });
  } else if (cfg.acc === 'halo')
    add('torusT', '#ffe27a', [0, ht + 0.32 + Math.sin(t * 2) * 0.03, 0], [0.4, 0.4, 0.4], {
      r: [Math.PI / 2 - 0.2, 0, 0],
      d: 1,
      flat: true,
    });
  else if (cfg.acc === 'umbrella') {
    const open = clamp(st.umbrellaOpen ?? 1, 0, 1);
    const raise = clamp(st.umbrellaRaise ?? 1, 0, 1);
    const gripX = bw + 0.24,
      gripY = shy + 0.04 + raise * 0.2,
      gripZ = 0.15;
    const top = ht + 0.72 + raise * 0.16;
    const topX = gripX * (1 - open) + 0.12 * open;
    const shaftAngle = -Math.atan2(topX - gripX, top - gripY);
    // The shaft touches the paw. A narrow wrapped canopy opens radially above the ears.
    add(
      'cylinder',
      '#c9bda0',
      [(gripX + topX) / 2, (gripY + top) / 2, gripZ],
      [0.025, Math.hypot(top - gripY, topX - gripX) / 2, 0.025],
      { r: [0, 0, shaftAngle], d: 0 },
    );
    const radius = 0.1 + open * 1.52;
    const depth = 0.85 - open * 0.23;
    const rimY = top - depth;
    add('umbrella', '#b5e4c4', [topX, rimY, gripZ], [radius, depth, radius], { d: 1 });
    // Eight curved ribs make the opening readable even on a monochrome display.
    for (let rib = 0; rib < 8; rib++) {
      const angle = (Math.PI * 2 * rib) / 8;
      for (let j = 0; j < 5; j++) {
        const point = (r) => [
          topX + radius * r * Math.cos(angle),
          rimY + depth * Math.cos((r * Math.PI) / 2) + 0.012,
          gripZ + radius * r * Math.sin(angle),
        ];
        const a = point(j / 5),
          b = point((j + 1) / 5);
        const dx = b[0] - a[0],
          dy = b[1] - a[1],
          dz = b[2] - a[2];
        add(
          'cylinder',
          '#435e49',
          a.map((v, i) => (v + b[i]) / 2),
          [0.013, Math.hypot(dx, dy, dz) / 2, 0.013],
          { r: [Math.atan2(dz, Math.hypot(dx, dy)), 0, -Math.atan2(dx, dy)], d: 0 },
        );
      }
    }
    add('sphere', '#eee1bd', [topX, top + 0.04, gripZ], [0.045, 0.06, 0.045], { d: 0 });
    // Replace the free right arm with a bent holding arm, so it never swings through the shaft.
    for (let i = parts.length - 1; i >= 0; i--)
      if (parts[i].cat === 'arms' && parts[i].p[0] > 0) parts.splice(i, 1);
    add('cylinder', cfg.main, [bw + 0.1, shy + raise * 0.1, 0.14], [0.11, 0.22, 0.11], {
      r: [0, 0, -0.9],
      cat: 'umbrella-arm',
      d: 1,
    });
    add('sphere', cfg.main, [gripX, gripY, gripZ + 0.025], [0.13, 0.13, 0.13], {
      cat: 'umbrella-arm',
      d: 1,
    });
  }

  // ---- floating sparkles
  cur = 'sparkle';
  const SP = {
    stars: 'star',
    hearts: 'heart',
    orbs: 'sphere',
    diamonds: 'diamond',
    drops: 'drop',
    petals: 'leaf',
  }[cfg.sparkle];
  if (SP)
    for (let i = 0; i < 7; i++) {
      const a = t * 0.7 + (i * Math.PI * 2) / 7,
        tw2 = 0.65 + 0.35 * Math.sin(t * 3 + i * 1.7),
        sz = (0.13 + 0.05 * (i % 3)) * tw2;
      add(
        SP,
        cfg.spark,
        [
          Math.cos(a) * (1.75 + 0.15 * (i % 2)),
          Math.sin(a * 1.3 + i) * 0.8 + 0.35,
          Math.sin(a) * 0.6 - 0.3,
        ],
        [sz, sz, SP === 'sphere' ? sz : 0.2],
        { r: [0, 0, Math.sin(t + i) * 0.4], flat: true, d: 0 },
      );
    }
  // Articulate original upstream meshes without replacing their geometry.
  const walking = st.state === 'walking';
  const stride = Math.sin(t * (walking ? 4.2 : 7)),
    run = walking || st.state === 'running';
  const eyelidScale = st.state === 'sleeping' ? 0.13 : t % 4.6 > 4.43 ? 0.1 : 1;
  for (const p of parts) {
    const side = p.p[0] < 0 ? -1 : 1;
    if (p.cat === 'legs' && run) {
      p.p[1] += Math.max(0, stride * side) * (walking ? 0.08 : 0.14);
      p.p[2] += stride * side * (walking ? 0.12 : 0.18);
      p.r[0] += stride * side * (walking ? 0.28 : 0.4);
    }
    if (p.cat === 'arms') {
      if (run) {
        p.r[0] -= stride * side * (walking ? 0.2 : 0.4);
        p.p[2] -= stride * side * 0.15;
      }
      if (['wave', 'jump'].includes(st.state) && side > 0) {
        p.p[1] += 0.3;
        p.r[2] += 0.7 + Math.sin(t * 3.5) * 0.18;
      }
      if (st.state === 'grooming') {
        p.p[1] += 0.3;
        p.p[2] += 0.3;
        p.r[0] += Math.sin(t * 3) * 0.15;
      }
      if (st.state === 'stretch') {
        p.p[1] += 0.3;
        p.r[2] += side * 0.8;
      }
    }
    if (p.cat === 'eyes') p.s[1] *= eyelidScale;
    if (p.cat === 'body') {
      p.s[1] *= 1 + Math.sin(t * 1.4) * 0.012;
    }
    if (p.cat === 'ears') {
      p.r[2] += side * Math.sin(t * 3.5) * 0.035;
    }
    if (p.cat === 'tail') {
      p.p[2] += Math.sin(t * (run ? 2.8 : 1.3) - 0.5) * 0.055;
    }
  }
  const rest = clamp(st.restAmount || 0, 0, 1);
  const ground = ly - (cfg.legs === 'cyl' ? 0.4 : 0.18);
  if (rest)
    for (const p of parts) {
      if (p.cat === 'sparkle') continue;
      p.p[1] = ground + (p.p[1] - ground) * (1 - rest * 0.23);
      if (p.cat === 'legs') {
        p.p[2] += rest * 0.3;
        p.r[0] -= rest * 0.4;
      }
      if (p.cat === 'eyes') p.s[1] *= 1 - rest * 0.55;
      if (p.cat === 'arms') {
        p.r[2] += (p.p[0] > 0 ? 1 : -1) * rest * 0.4;
      }
    }
  applyTweaks(parts, cfg);
  const mat = clamp(st.matOpen || 0, 0, 1);
  if (mat > 0.001) {
    cur = 'picnic-mat';
    const length = 0.12 + mat * 2.0;
    for (let x = 0; x < 6; x++)
      for (let z = 0; z < 5; z++) {
        add(
          'box',
          (x + z) % 2 ? '#b6dbb2' : '#466b46',
          [-1.5 + (x + 0.5) * 0.5, ground - 0.035, -0.65 + ((z + 0.5) * length) / 5],
          [0.25, 0.025, length / 10],
          { d: 0 },
        );
      }
    if (mat < 0.99)
      add('cylinder', '#a6cba2', [0, ground + 0.06, -0.65 + length], [0.08, 1.5, 0.08], {
        r: [0, 0, Math.PI / 2],
        d: 0,
      });
  }
  return only ? parts.filter((p) => p.cat === only || p.solo === only) : parts;
}

/* =====================================================================
   5. software rasterizer: transform, shade, painter's-sort, outline
   ===================================================================== */
const DECAL_CATS = new Set(['eyes', 'cheeks', 'mouth', 'marking']);
const RBUF = new Map();
function getBuf(w, h, ctx) {
  const k = w + 'x' + h;
  let b = RBUF.get(k);
  if (!b) {
    b = {
      img: ctx.createImageData(w, h),
      depth: new Float32Array(w * h),
      ids: new Int32Array(w * h),
      mask: new Uint8Array(w * h),
      tmp: new Uint8Array(w * h),
    };
    RBUF.set(k, b);
  }
  return b;
}
/** Z-buffered triangle rasterizer: exact per-pixel depth, so intersecting primitives never "clip" wrongly. */
function renderParts(ctx, parts, v) {
  const { W, H, S, mono, outline, yaw, pitch, fit } = v,
    cy0 = v.cy ?? 0,
    ss = v.ss || 1.5;
  const prep = [];
  let minx = 1e9,
    maxx = -1e9,
    miny = 1e9,
    maxy = -1e9;
  for (let pid = 0; pid < parts.length; pid++) {
    const pt = parts[pid],
      mesh = meshFor(pt.prim, pt.s, v.tri || 0.34),
      base0 = hex(pt.color),
      paint = pt.paint ? pt.paint.map((q) => ({ keep: q.keep, rgb: hex(q.color) })) : null,
      [sx, sy, sz] = pt.s,
      [rx, ry, rz] = pt.r;
    for (let i = 0; i < mesh.tris.length; i++) {
      if (pt.keep && !pt.keep(mesh.cen[i])) continue;
      const tr = mesh.tris[i],
        w = [];
      for (let k = 0; k < 3; k++) {
        let q = [tr[k][0] * sx, tr[k][1] * sy, tr[k][2] * sz];
        if (rz) q = rotZ(q, rz);
        if (rx) q = rotX(q, rx);
        if (ry) q = rotY(q, ry);
        w.push([q[0] + pt.p[0], q[1] + pt.p[1], q[2] + pt.p[2]]);
      }
      let n = norm(cross(sub(w[1], w[0]), sub(w[2], w[0])));
      if (mesh.convex) n = n.map((x) => x * mesh.sgn[i]);
      let rn = rotX(rotY(n, yaw), pitch);
      if (mesh.convex) {
        if (rn[2] <= 0.01) continue;
      } else if (rn[2] < 0) rn = rn.map((x) => -x);
      const sc = w.map((p) => {
        const r = rotX(rotY(p, yaw), pitch),
          f = 7 / (7 - r[2]);
        return [r[0] * f, r[1] * f, r[2]];
      });
      for (const q of sc) {
        minx = Math.min(minx, q[0]);
        maxx = Math.max(maxx, q[0]);
        miny = Math.min(miny, q[1]);
        maxy = Math.max(maxy, q[1]);
      }
      let base = base0;
      if (paint) for (const q of paint) if (q.keep(mesh.cen[i])) base = q.rgb;
      const lit = Math.max(0, dot(rn, LIGHT)),
        k = pt.flat ? 1 : 0.6 + 0.5 * lit,
        [r, g, b] = base;
      let cr, cg, cb;
      if (mono) {
        const L = ((0.299 * r + 0.587 * g + 0.114 * b) / 255) * k,
          vv = clamp(0.05 + 0.95 * Math.pow(L, 1.5), 0, 1);
        cr = 64 * vv;
        cg = 255 * vv;
        cb = 94 * vv;
      } else {
        cr = clamp(r * k, 0, 255);
        cg = clamp(g * k, 0, 255);
        cb = clamp(b * k, 0, 255);
      }
      prep.push({ sc, pid, cr, cg, cb });
    }
  }
  // Fit after zoom and body motion, including the entire accessory and all sparkles.
  // Clamp the translated bounding box, never crop geometry to manufacture depth.
  const w = Math.max(0.001, maxx - minx),
    h = Math.max(0.001, maxy - miny);
  const padX = W * 0.045,
    padY = H * 0.07;
  const baseScale = fit && isFinite(minx) ? Math.min((W * 0.82) / w, (H * 0.82) / h) : S;
  const sScale = Math.min(
    baseScale * Math.max(0.001, v.zoom ?? 1),
    (W - 2 * padX) / w,
    (H - 2 * padY) / h,
  );
  const fx = (v.fx || 0) * sScale,
    fy = (v.fy || 0) * sScale;
  let ox = W / 2 - ((minx + maxx) / 2) * sScale + (v.shift || 0) * W;
  let oy = H / 2 + ((miny + maxy) / 2) * sScale + cy0 + (v.lift || 0) * H;
  ox = clamp(ox, padX - minx * sScale - fx, W - padX - maxx * sScale - fx);
  oy = clamp(oy, padY + maxy * sScale + fy, H - padY + miny * sScale + fy);
  const BW = Math.round(W * ss),
    BH = Math.round(H * ss),
    buf = getBuf(BW, BH, ctx),
    { depth, ids, mask, tmp, img } = buf,
    data = img.data;
  depth.fill(-1e9);
  ids.fill(-1);
  data.fill(0);
  let bx0 = BW,
    bx1 = 0,
    by0 = BH,
    by1 = 0;
  for (const o of prep) {
    const [p0, p1, p2] = o.sc,
      ax = (ox + p0[0] * sScale + fx) * ss,
      ay = (oy - p0[1] * sScale - fy) * ss,
      bx = (ox + p1[0] * sScale + fx) * ss,
      by = (oy - p1[1] * sScale - fy) * ss,
      cx = (ox + p2[0] * sScale + fx) * ss,
      cy = (oy - p2[1] * sScale - fy) * ss;
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(den) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
      x1 = Math.min(BW - 1, Math.ceil(Math.max(ax, bx, cx))),
      y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))),
      y1 = Math.min(BH - 1, Math.ceil(Math.max(ay, by, cy)));
    if (x0 > x1 || y0 > y1) continue;
    if (x0 < bx0) bx0 = x0;
    if (x1 > bx1) bx1 = x1;
    if (y0 < by0) by0 = y0;
    if (y1 > by1) by1 = y1;
    const d0x = (by - cy) / den,
      d0y = (cx - bx) / den,
      d1x = (cy - ay) / den,
      d1y = (ax - cx) / den;
    const za = p0[2],
      zb = p1[2],
      zc = p2[2],
      r = o.cr | 0,
      g = o.cg | 0,
      b = o.cb | 0;
    for (let y = y0; y <= y1; y++) {
      const px0 = x0 + 0.5,
        py = y + 0.5;
      let w0 = ((by - cy) * (px0 - cx) + (cx - bx) * (py - cy)) / den,
        w1 = ((cy - ay) * (px0 - cx) + (ax - cx) * (py - cy)) / den,
        idx = y * BW + x0;
      for (let x = x0; x <= x1; x++, idx++, w0 += d0x, w1 += d1x) {
        const w2 = 1 - w0 - w1;
        if (w0 < -0.002 || w1 < -0.002 || w2 < -0.002) continue;
        const z = w0 * za + w1 * zb + w2 * zc;
        if (z > depth[idx]) {
          depth[idx] = z;
          ids[idx] = o.pid;
          const j = idx * 4;
          data[j] = r;
          data[j + 1] = g;
          data[j + 2] = b;
          data[j + 3] = 255;
        }
      }
    }
  }
  if (outline && bx1 > bx0) {
    const ocol = mono ? [64, 255, 94] : [42, 29, 34],
      t = Math.max(2, Math.round(sScale * 0.03 * ss));
    const X0 = Math.max(0, bx0 - t - 1),
      X1 = Math.min(BW - 1, bx1 + t + 1),
      Y0 = Math.max(0, by0 - t - 1),
      Y1 = Math.min(BH - 1, by1 + t + 1);
    mask.fill(0);
    tmp.fill(0);
    for (let y = by0; y <= by1; y++)
      for (let x = bx0; x <= bx1; x++)
        if (ids[y * BW + x] >= 0)
          for (let d = -t; d <= t; d++) {
            const xx = x + d;
            if (xx >= 0 && xx < BW) tmp[y * BW + xx] = 1;
          }
    for (let y = Y0; y <= Y1; y++)
      for (let x = X0; x <= X1; x++)
        if (tmp[y * BW + x])
          for (let d = -t; d <= t; d++) {
            const yy = y + d;
            if (yy >= 0 && yy < BH) mask[yy * BW + x] = 1;
          }
    for (let y = Y0; y <= Y1; y++)
      for (let x = X0; x <= X1; x++) {
        const i = y * BW + x;
        if (mask[i] && ids[i] < 0) {
          const j = i * 4;
          data[j] = ocol[0];
          data[j + 1] = ocol[1];
          data[j + 2] = ocol[2];
          data[j + 3] = 255;
        }
      }
    // inner contour lines where one primitive passes in front of another (face decals are exempt)
    tmp.fill(0);
    for (let y = by0; y < by1; y++)
      for (let x = bx0; x < bx1; x++) {
        const i = y * BW + x,
          a = ids[i];
        if (a < 0) continue;
        for (const n of [i + 1, i + BW]) {
          const b = ids[n];
          if (b < 0 || b === a) continue;
          const near = depth[i] > depth[n] ? i : n,
            far = near === i ? n : i,
            pn = parts[ids[near]],
            pf = parts[ids[far]];
          if (Math.abs(depth[i] - depth[n]) < 0.004 || DECAL_CATS.has(pn.cat) || pn.cat === pf.cat)
            continue;
          tmp[far] = 1;
        }
      }
    for (let y = by0; y <= by1; y++)
      for (let x = bx0; x <= bx1; x++)
        if (tmp[y * BW + x]) {
          const j = (y * BW + x) * 4;
          data[j] = ocol[0];
          data[j + 1] = ocol[1];
          data[j + 2] = ocol[2];
          data[j + 3] = 255;
        }
  }
  ctx.putImageData(img, Math.round(v.offsetX || 0), 0);
  return { S: sScale, ox, oy };
}

export { PRESETS, CATS, SLIDERS, COLOR_FIELDS, assemble, renderParts };
