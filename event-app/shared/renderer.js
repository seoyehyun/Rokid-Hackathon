import { assemble, renderParts } from './studio-engine.js';
// Shared software renderer: small faceted meshes, Canvas 2D only.
import { defaultPet } from './pet.js';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function motion(state, t, level = 0, energy = 0.5) {
  t *= 0.7 + energy * 0.6;
  return {
    bob:
      Math.sin(t * (state === 'sleeping' ? 0.8 : state === 'connecting' ? 3 : 2)) *
      (state === 'speaking' ? 0.09 : 0.06),
    tilt:
      state === 'thinking'
        ? 0.25
        : state === 'error'
          ? -0.22
          : state === 'listening'
            ? 0
            : Math.sin(t * 0.6) * 0.06,
    gaze: state === 'thinking' ? 0.05 : Math.sin(t * 0.7) * 0.025,
    ears: state === 'listening' ? 0.14 : state === 'connecting' ? Math.sin(t * 3) * 0.04 : 0,
    eye:
      state === 'sleeping'
        ? 0.08
        : t % 4 > 3.83
          ? 0.08
          : state === 'muted'
            ? 0.55
            : state === 'listening'
              ? 1.15
              : 1,
    mouth: state === 'speaking' ? clamp(level, 0, 1) : 0,
    wave: ['encounter', 'goodbye'].includes(state) ? Math.sin(t * 7) * 0.35 : 0,
  };
}
function sphere(center, radii, color, part, segments = 8, rings = 4) {
  const faces = [];
  const point = (i, j) => {
    const a = (Math.PI * i) / rings,
      b = (2 * Math.PI * j) / segments;
    return [
      center[0] + radii[0] * Math.sin(a) * Math.cos(b),
      center[1] + radii[1] * Math.cos(a),
      center[2] + radii[2] * Math.sin(a) * Math.sin(b),
    ];
  };
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < segments; j++) {
      const a = point(i, j),
        b = point(i + 1, j),
        c = point(i + 1, j + 1),
        d = point(i, j + 1);
      faces.push({ v: [a, b, c], color, part }, { v: [a, c, d], color, part });
    }
  return faces;
}
export function mesh(p = defaultPet, m = motion('idle', 0)) {
  const a = p.appearance,
    body = a.bodyColor,
    faces = [];
  const add = (c, r, color = body, part = 'body') => faces.push(...sphere(c, r, color, part));
  add([0, -0.65, 0], [0.57, a.bodyShape === 'tall' ? 0.85 : 0.6, 0.45]);
  add([0, 0.35, 0], [0.8, 0.72, 0.58], body, 'head');
  if (a.species !== 'blob')
    for (const x of [-0.48, 0.48])
      add(
        [x, (a.species === 'bunny' ? 1.35 : 1.05) + (m.ears || 0), -0.02],
        [
          a.earType === 'round' ? 0.28 : 0.2,
          a.species === 'bunny' || a.earType === 'long'
            ? 0.65
            : a.earType === 'round'
              ? 0.22
              : 0.32,
          0.18,
        ],
        body,
        'ears',
      );
  for (const x of [-0.3, 0.3]) {
    add(
      [x, 0.43, 0.53],
      [0.15, 0.19 * m.eye * (a.eyeType === 'sleepy' ? 0.5 : 1), 0.065],
      '#252538',
      'eyes',
    );
    add(
      [x + (m.gaze || 0), 0.47 + (m.gaze || 0) * 0.5, 0.59],
      [0.04, 0.045 * m.eye, 0.025],
      '#ffffff',
      'pupils',
    );
    add([x, -1.14, 0.1], [0.23, 0.17, 0.27], body, 'feet');
  }
  add([0, 0.08, 0.57], [0.12, 0.025 + 0.13 * m.mouth, 0.035], '#252538', 'mouth');
  add([-0.68, -0.52, 0], [0.19, 0.3, 0.2], body, 'arms');
  add([0.68, -0.52 + m.wave, 0], [0.19, 0.3, 0.2], body, 'arms');
  if (a.species === 'cat') add([0.7, -0.8, -0.35], [0.5, 0.12, 0.14], body, 'tail');
  if (a.accessory === 'ribbon') {
    add([-0.2, -0.27, 0.48], [0.22, 0.14, 0.08], '#c77d9e', 'accessory');
    add([0.2, -0.27, 0.48], [0.22, 0.14, 0.08], '#c77d9e', 'accessory');
  }
  if (a.accessory === 'crown')
    for (const x of [-0.25, 0, 0.25]) add([x, 1.05, 0], [0.12, 0.2, 0.15], '#e5b956', 'accessory');
  return faces;
}
export function drawPet(
  ctx,
  p = defaultPet,
  {
    width = 400,
    height = 260,
    time = 0,
    state = 'idle',
    level = 0,
    yaw = 0,
    green = false,
    clear = true,
    outline = true,
    pose,
    umbrellaOpen,
    umbrellaRaise,
    matOpen,
    restAmount,
    zoom = 1,
    shift = 0,
    lift = 0,
    x = width / 2,
    scale = Math.min(width / 3.8, height / 3.6),
  } = {},
) {
  if (clear) ctx.clearRect(0, 0, width, height);
  if (p.appearance.studio) {
    const m = pose || motion(state, time, level, p.behavior?.energy ?? 0.5);
    const parts = assemble(p.appearance.studio, {
      t: time,
      speech: m.mouth,
      state,
      umbrellaOpen,
      umbrellaRaise,
      matOpen,
      restAmount,
    });
    const tileWidth = Math.round(Math.abs(x - width / 2) < 1 ? width : width * 0.46);
    renderParts(ctx, parts, {
      W: tileWidth,
      H: height,
      S: scale,
      mono: green,
      outline,
      tri: 0.4,
      yaw: yaw + Math.sin(time * 0.45) * 0.045,
      pitch: m.tilt * 0.2,
      fit: true,
      ss: 1,
      zoom,
      shift,
      lift,
      fy:
        m.bob +
        (state === 'jump'
          ? Math.abs(Math.sin(time * 4)) * 0.65
          : ['running', 'walking'].includes(state)
            ? Math.abs(Math.sin(time * (state === 'walking' ? 4.2 : 7))) * 0.035
            : 0),
      offsetX: x - tileWidth / 2,
    });
    return;
  }

  const m = pose || motion(state, time, level, p.behavior?.energy ?? 0.5);
  const angle = yaw + Math.sin(time * 0.4) * 0.12;
  const rotate = (v) => {
    const xx = v[0] * Math.cos(angle) + v[2] * Math.sin(angle),
      z = -v[0] * Math.sin(angle) + v[2] * Math.cos(angle);
    return [
      xx * Math.cos(m.tilt) - v[1] * Math.sin(m.tilt),
      xx * Math.sin(m.tilt) + v[1] * Math.cos(m.tilt) + m.bob,
      z,
    ];
  };
  const fs = mesh(p, m).map((f) => ({ ...f, v: f.v.map(rotate) }));
  fs.sort((a, b) => a.v.reduce((s, v) => s + v[2], 0) - b.v.reduce((s, v) => s + v[2], 0));
  for (const f of fs) {
    const [a, b, c] = f.v,
      u = b.map((v, i) => v - a[i]),
      v = c.map((q, i) => q - a[i]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(...n) || 1;
    const shade = clamp(0.7 - ((-n[0] * 0.3 + n[1] * 0.6 + n[2] * 0.7) / len) * 0.3, 0.4, 1);
    let rgb = f.color.match(/\w\w/g).map((h) => parseInt(h, 16));
    if (green) {
      const bright = (rgb[0] + rgb[1] + rgb[2]) / 765;
      rgb = [40 * bright, 255 * bright, 80 * bright];
    }
    ctx.fillStyle = `rgb(${rgb.map((q) => Math.round(q * shade)).join(',')})`;
    ctx.beginPath();
    f.v.forEach((v, i) =>
      ctx[i ? 'lineTo' : 'moveTo'](x + v[0] * scale, height * 0.49 - v[1] * scale),
    );
    ctx.closePath();
    ctx.fill();
  }
}
