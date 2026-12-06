// 3D-looking guidance arrow, road backdrop and the companion's flight timeline.
// Pure math (no canvas/DOM) so it runs on the glasses, in the web preview and in Node tests.
// Coordinates: X right, Y up, Z forward (metres); the camera sits 2.3 m up, looking slightly down.
// Screen space is a virtual W x H canvas; callers scale it to the real canvas.

export const ARROW_TOP = 0.5 + 0.04; // arrow thickness + hover lift: height of its top face
// 75% green over the black (transparent) floor, pre-blended so faces never need alpha compositing.
export const ARROW_COLORS = { top: '#2cb042', wall: '#116020' };

export function makeCamera(W, H, { yaw = 0, pitch = 24, height = 2.3, horizon = 0.4 } = {}) {
  const F = W * (2 / 3);
  const a = (yaw * Math.PI) / 180,
    pt = (pitch * Math.PI) / 180;
  const ca = Math.cos(a),
    sa = Math.sin(a),
    cp = Math.cos(pt),
    sp = Math.sin(pt);
  return {
    F,
    project(p) {
      const x = p[0],
        y = p[1] - height,
        z = p[2];
      const xr = x * ca - z * sa,
        zr = x * sa + z * ca;
      const zc = -y * sp + zr * cp,
        yc = y * cp + zr * sp;
      if (zc < 0.15) return null;
      return { x: W / 2 + (F * xr) / zc, y: H * horizon - (F * yc) / zc, z: zc };
    },
  };
}

// Centre line of the arrow on the ground as [[x, z], ...] with uniform spacing.
export function centerline(kind, d0) {
  const pts = [],
    step = 0.35;
  const L1 = kind === 'forward' ? 6 : 3;
  let x = 0,
    z = d0;
  pts.push([x, z]);
  for (let s = 0; s < L1; s += step) {
    z += step;
    pts.push([x, z]);
  }
  if (kind === 'left' || kind === 'right' || kind === 'uturn') {
    const dir = kind === 'right' ? 1 : -1,
      R = kind === 'uturn' ? 1.5 : 2.6,
      total = kind === 'uturn' ? Math.PI : Math.PI / 2;
    const cx = x + dir * R,
      cz = z,
      n = Math.ceil((total * R) / step);
    for (let i = 1; i <= n; i++) {
      const th = (total * i) / n;
      x = cx - dir * R * Math.cos(th);
      z = cz + R * Math.sin(th);
      pts.push([x, z]);
    }
    const tx = dir * Math.sin(total),
      tz = Math.cos(total),
      run = kind === 'uturn' ? 2 : 2.7;
    for (let s = step; s < run; s += step) {
      x += tx * step;
      z += tz * step;
      pts.push([x, z]);
    }
  }
  return pts;
}

// Distance of the arrow's start from the camera grows a little with the distance to the turn.
export const arrowStart = (toTurn = 0) => 3 + Math.min(Math.max(toTurn, 0), 200) * 0.012;

// Flat slab: one shaft ribbon plus one triangular head; `tops` and `walls` are triangles of [x, y, z].
export function buildArrow(kind, d0) {
  if (kind === 'arrived') return buildRing(d0);
  const cl = centerline(kind, d0),
    w = 0.5,
    hw = 1.3,
    headLen = 1.9,
    th = 0.5;
  const tang = (i) => {
    const a = cl[Math.max(0, i - 1)],
      b = cl[Math.min(cl.length - 1, i + 1)];
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  };
  let cut = cl.length - 1,
    acc = 0;
  while (cut > 1 && acc < headLen) {
    const a = cl[cut],
      b = cl[cut - 1];
    acc += Math.hypot(a[0] - b[0], a[1] - b[1]);
    cut--;
  }
  const side = [];
  for (let i = 0; i <= cut; i++) {
    const t = tang(i),
      n = [-t[1], t[0]];
    side.push([
      [cl[i][0] + n[0] * w, cl[i][1] + n[1] * w],
      [cl[i][0] - n[0] * w, cl[i][1] - n[1] * w],
    ]);
  }
  const t = tang(cut),
    n = [-t[1], t[0]],
    base = cl[cut],
    tip = cl[cl.length - 1];
  const hl = [base[0] + n[0] * hw, base[1] + n[1] * hw],
    hr = [base[0] - n[0] * hw, base[1] - n[1] * hw];
  const tipP = [tip[0] + t[0] * 0.2, tip[1] + t[1] * 0.2];
  const V = (p, y) => [p[0], y, p[1]];
  const tops = [],
    walls = [];
  for (let i = 0; i < cut; i++) {
    const [a1, a2] = side[i],
      [b1, b2] = side[i + 1];
    tops.push([V(a1, th), V(b1, th), V(b2, th)], [V(a1, th), V(b2, th), V(a2, th)]);
  }
  const sl = side[cut];
  tops.push(
    [V(sl[0], th), V(hl, th), V(sl[1], th)],
    [V(sl[1], th), V(hl, th), V(hr, th)],
    [V(hl, th), V(tipP, th), V(hr, th)],
  );
  const loop = [];
  for (let i = 0; i <= cut; i++) loop.push(side[i][0]);
  loop.push(hl, tipP, hr);
  for (let i = cut; i >= 0; i--) loop.push(side[i][1]);
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i],
      b = loop[(i + 1) % loop.length];
    walls.push([V(a, 0), V(b, 0), V(b, th)], [V(a, 0), V(b, th), V(a, th)]);
  }
  return { tops, walls, path: cl, kind };
}

function buildRing(d0) {
  const tops = [],
    walls = [],
    n = 20,
    r0 = 1,
    r1 = 1.6,
    th = 0.5,
    cz = d0 + 3;
  const P = (r, a, y) => [r * Math.cos(a), y, cz + r * Math.sin(a)];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2,
      b = ((i + 1) / n) * Math.PI * 2;
    tops.push(
      [P(r0, a, th), P(r1, a, th), P(r1, b, th)],
      [P(r0, a, th), P(r1, b, th), P(r0, b, th)],
    );
    walls.push(
      [P(r1, a, 0), P(r1, b, 0), P(r1, b, th)],
      [P(r1, a, 0), P(r1, b, th), P(r1, a, th)],
      [P(r0, a, 0), P(r0, a, th), P(r0, b, th)],
      [P(r0, a, 0), P(r0, b, th), P(r0, b, 0)],
    );
  }
  return { tops, walls, path: [[0, d0], [0, cz]], kind: 'arrived' };
}

// Projected, depth-sorted triangles: walls far-to-near first, then the flat top (no overlap blending).
export function projectArrow(arrow, camera, lift = 0.04) {
  const run = (list, sort) => {
    const out = [];
    for (const f of list) {
      const q = f.map((p) => camera.project([p[0], p[1] + lift, p[2]]));
      if (q.some((v) => !v)) continue;
      out.push({ q, z: (q[0].z + q[1].z + q[2].z) / 3 });
    }
    if (sort) out.sort((a, b) => b.z - a.z);
    return out;
  };
  return { walls: run(arrow.walls, true), tops: run(arrow.tops, false) };
}

// Backdrop lane lines and building edges as 3D segments [a, b, alpha].
export function roadSegments(t) {
  const segs = [];
  const add = (a, b, al) => segs.push([a, b, al]);
  for (const x of [-3.2, 3.2]) add([x, 0, 0.3], [x, 0, 90], 0.5);
  const off = (t * 3) % 6;
  for (const x of [-1.6, 1.6])
    for (let z = -off; z < 90; z += 6) add([x, 0, Math.max(0.3, z)], [x, 0, Math.max(0.3, z + 2.6)], 0.28);
  for (let i = 0; i < 9; i++)
    for (const sx of [-1, 1]) {
      const z0 = 6 + i * 9,
        h = 5 + ((i * 7 + (sx > 0 ? 3 : 0)) % 5) * 2.2,
        x0 = sx * 5.2,
        x1 = sx * 9;
      const c = [
        [x0, z0],
        [x1, z0],
        [x1, z0 + 6],
        [x0, z0 + 6],
      ];
      for (let k = 0; k < 4; k++) {
        const a = c[k],
          b = c[(k + 1) % 4];
        add([a[0], h, a[1]], [b[0], h, b[1]], 0.16);
        add([a[0], 0, a[1]], [a[0], h, a[1]], 0.16);
      }
    }
  return segs;
}

// Point `s` metres along a path, continuing straight past its end.
export function along(path, s) {
  const len = [0];
  for (let i = 1; i < path.length; i++)
    len.push(len[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const total = len[len.length - 1];
  const last = path[path.length - 1],
    prev = path[Math.max(0, path.length - 4)];
  let dx = last[0] - prev[0],
    dz = last[1] - prev[1];
  const dl = Math.hypot(dx, dz) || 1;
  dx /= dl;
  dz /= dl;
  if (s >= total) {
    const e = s - total;
    return { x: last[0] + dx * e, z: last[1] + dz * e, tx: dx, tz: dz, total };
  }
  let i = 1;
  while (i < len.length - 1 && len[i] < s) i++;
  const k = (s - len[i - 1]) / (len[i] - len[i - 1] || 1),
    a = path[i - 1],
    b = path[i];
  const tx = b[0] - a[0],
    tz = b[1] - a[1],
    tl = Math.hypot(tx, tz) || 1;
  return { x: a[0] + tx * k, z: a[1] + tz * k, tx: tx / tl, tz: tz / tl, total };
}

// Companion timeline: hover/wave -> fly out along the arrow and leave the screen -> return from the
// side it left to a small top corner (top-left for left turns/U-turns, else top-right) -> float
// there -> fly again. When the guidance is "arrived" it never flies: it stands on the ring.
export const HOV = 1,
  FLY = 3.2,
  OFF = 0.8,
  RET = 3,
  IDLE = 6,
  CYC = HOV + FLY + OFF + RET + IDLE;
const ease = (x) => {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
};
const mixS = (a, b, k) =>
  a && b ? { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k } : null;

/**
 * @returns {null | {x:number,y:number,z:number,yaw:number,state:string,takeoff:boolean}}
 *   screen position (virtual px, z = camera depth), facing and pose; null while off screen.
 */
export function catPose(arrow, el, { W, H, camera, loop = true }) {
  if (el < 0) return null;
  const F = camera.F,
    path = arrow.path;
  if (arrow.kind === 'arrived') {
    const st = along(path, 1.7);
    const p = camera.project([st.x, ARROW_TOP + 0.66 + 0.015 * Math.sin(el * 2.2), st.z]);
    return p && { ...p, yaw: 0.3 * Math.sin(el * 0.9), state: 'idle', takeoff: false };
  }
  let cyc = Math.floor(el / CYC),
    local = el - cyc * CYC;
  if (!loop && cyc >= 1) {
    cyc = 1;
    local = HOV + FLY + OFF + RET + 0.5 + (el % 1);
  }
  const d0 = path[0][1],
    total = along(path, 0).total;
  const S0 = [-0.9, 1.05, d0 - 0.4];
  const left = arrow.kind === 'left' || arrow.kind === 'uturn';
  const rest = () => ({ x: left ? W * 0.092 : W * 0.908, y: H * 0.15 + 6 * Math.sin(el * 1.7), z: (F * 1.7) / (W * 0.094) });
  const far = along(path, total + 60);
  const bob = 0.1 * Math.sin(el * 3.1);
  let p,
    yaw = 0,
    state = 'idle';
  if (local < HOV) {
    state = 'wave';
    const s0 = camera.project([S0[0], S0[1] + bob, S0[2]]);
    p = cyc === 0 ? s0 : mixS(rest(), s0, ease(local / HOV));
  } else if (local < HOV + FLY) {
    const u = (local - HOV) / FLY,
      a = along(path, Math.pow(u, 1.7) * (total + 60)),
      join = ease(u * 4);
    p = camera.project([
      S0[0] + (a.x - S0[0]) * join,
      S0[1] + 0.35 * Math.min(1, u * 2),
      S0[2] + (a.z - S0[2]) * join,
    ]);
    yaw = (Math.PI + 0.5 * a.tx) * ease(u * 3);
    state = 'running';
  } else if (local < HOV + FLY + OFF) {
    return null;
  } else if (local < HOV + FLY + OFF + RET) {
    const u = (local - HOV - FLY - OFF) / RET,
      k = 1 - Math.pow(1 - u, 2.2);
    p = mixS(camera.project([far.x, 1.4, far.z]), rest(), k);
    yaw = Math.PI * (1 - ease((u - 0.45) / 0.55));
    state = 'running';
  } else {
    p = rest();
    yaw = 0.35 * Math.sin(el * 0.9);
  }
  return p && { ...p, yaw, state, takeoff: local >= HOV && local < HOV + 0.2, cycle: cyc };
}

// Pixel width of the companion's tile at camera depth z (height is 0.75 of it).
export const catWidth = (camera, z) => Math.max(6, (camera.F * 1.7) / z);
