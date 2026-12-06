// ASCII-art 3D character ("Pah", a floating cat-like assistant).
// Pure math, no canvas/DOM: renderFrame() returns one string per text row so it can be
// unit-tested in Node and drawn with fillText on the glasses.

export const COLS = 64;
export const ROWS = 18;
export const CELL_W = 7; // px per column
export const CELL_H = 12; // px per row
export const FONT = '11px monospace';

const SCALE = 56; // px per world unit
const RAMP = ' .,:;-=+*#%@';
const LIGHT = normalize([-0.45, 0.6, 0.65]); // toward the viewer, from upper left
const HEAD_MAX = 0.78; // keep the body below full brightness so eyes/mouth stand out

function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Expression targets per call phase. Values are smoothed by the caller via blend(). */
export function moodFor(phase) {
  switch (phase) {
    case 'speaking':
      return { sway: 0.12, bob: 1.6, eyes: 1, ears: 1, speed: 1.4 };
    case 'listening':
      return { sway: 0.06, bob: 1, eyes: 1.15, ears: 1.25, speed: 1 };
    case 'thinking':
    case 'connecting':
    case 'recovering':
      return { sway: 0.5, bob: 1.2, eyes: 0.8, ears: 1, speed: 2 };
    case 'muted':
    case 'quiet':
    case 'paused':
    case 'stopping':
    case 'stopped':
      return { sway: 0.2, bob: 0.6, eyes: 0.12, ears: 0.8, speed: 0.6 };
    default:
      return { sway: 0.35, bob: 1, eyes: 1, ears: 1, speed: 0.8 };
  }
}

export function blend(from, to, k) {
  const out = {};
  for (const key of Object.keys(to))
    out[key] = (from?.[key] ?? to[key]) + (to[key] - (from?.[key] ?? to[key])) * k;
  return out;
}

function rotate(v, yaw, pitch) {
  // yaw about Y, then pitch about X
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const x1 = v[0] * cy + v[2] * sy;
  const z1 = -v[0] * sy + v[2] * cy;
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  return [x1, v[1] * cp - z1 * sp, v[1] * sp + z1 * cp];
}

function unrotate(v, yaw, pitch) {
  const cp = Math.cos(-pitch);
  const sp = Math.sin(-pitch);
  const y1 = v[1] * cp - v[2] * sp;
  const z1 = v[1] * sp + v[2] * cp;
  const cy = Math.cos(-yaw);
  const sy = Math.sin(-yaw);
  return [v[0] * cy + z1 * sy, y1, -v[0] * sy + z1 * cy];
}

/**
 * @param {number} t seconds
 * @param {{sway:number,bob:number,eyes:number,ears:number,speed:number}} mood
 * @param {number} speech 0..1 mouth openness driver
 */
export function renderFrame(t, mood, speech = 0) {
  const s = mood.speed;
  const yaw = Math.sin(t * 0.9 * s) * mood.sway;
  const pitch = Math.sin(t * 0.7 * s + 1) * 0.06;
  const floatX = Math.sin(t * 0.35) * 1.5;
  const floatY = Math.sin(t * 1.3 * s) * 0.08 * mood.bob;

  // Blink every ~4s, closed for ~0.15s, on top of the mood's eye openness.
  const phase = t % 4;
  const blink = phase > 3.85 ? 0.1 : 1;
  const eyeH = 0.2 * mood.eyes * blink;
  const mouthH = 0.03 + 0.2 * speech;
  const earLift = 0.5 * mood.ears;

  // Model-space ellipsoids: [cx, cy, cz, rx, ry, rz, kind]
  const shapes = [
    [0, 0, 0, 1.25, 1, 1, 'body'], // head
    [-0.85, 0.85 + (earLift - 0.5) * 0.4, 0, 0.34, earLift, 0.25, 'body'], // ears
    [0.85, 0.85 + (earLift - 0.5) * 0.4, 0, 0.34, earLift, 0.25, 'body'],
    [0, -1.5, 0, 0.8, 0.7, 0.65, 'body'], // torso
    [-0.5, -1.9, 0.5, 0.25, 0.22, 0.25, 'body'], // paws
    [0.5, -1.9, 0.5, 0.25, 0.22, 0.25, 'body'],
    [1.0, -1.7, -0.3, 0.55, 0.16, 0.16, 'body'], // tail
    [-0.46, 0.18, 0.9, 0.17, eyeH, 0.14, 'eye'],
    [0.46, 0.18, 0.9, 0.17, eyeH, 0.14, 'eye'],
    [0, -0.32, 0.92, 0.22, mouthH, 0.1, 'mouth'],
  ];

  const rows = [];
  for (let r = 0; r < ROWS; r++) {
    let line = '';
    for (let c = 0; c < COLS; c++) {
      // Orthographic ray along -z in world (camera at +z) space, then into model space.
      const wx = ((c + 0.5 - COLS / 2) * CELL_W) / SCALE - floatX;
      const wy = (-(r + 0.5 - ROWS / 2) * CELL_H) / SCALE - floatY;
      const o = unrotate([wx / 1.0, wy / 1.0, 10], yaw, pitch);
      const d = unrotate([0, 0, -1], yaw, pitch);
      let best = Infinity;
      let hit = null;
      for (const sh of shapes) {
        const px = (o[0] - sh[0]) / sh[3];
        const py = (o[1] - sh[1]) / sh[4];
        const pz = (o[2] - sh[2]) / sh[5];
        const dx = d[0] / sh[3];
        const dy = d[1] / sh[4];
        const dz = d[2] / sh[5];
        const a = dx * dx + dy * dy + dz * dz;
        const b = px * dx + py * dy + pz * dz;
        const cc = px * px + py * py + pz * pz - 1;
        const disc = b * b - a * cc;
        if (disc < 0) continue;
        const tt = (-b - Math.sqrt(disc)) / a;
        if (tt < best) {
          best = tt;
          hit = { sh, n: [(px + tt * dx) / sh[3], (py + tt * dy) / sh[4], (pz + tt * dz) / sh[5]] };
        }
      }
      if (!hit) {
        line += ' ';
        continue;
      }
      const kind = hit.sh[6];
      if (kind === 'eye') {
        line += '@';
        continue;
      }
      if (kind === 'mouth') {
        line += speech > 0.08 ? ' ' : '-';
        continue;
      }
      const n = rotate(normalize(hit.n), yaw, pitch);
      const lit = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
      const rim = Math.pow(1 - Math.max(0, n[2]), 3) * 0.15;
      const v = Math.min(HEAD_MAX, 0.14 + lit * 0.7 + rim);
      line += RAMP[Math.min(RAMP.length - 1, Math.floor(v * RAMP.length))];
    }
    rows.push(line);
  }
  return rows;
}
