// Optional object outlining for the "what is this?" feature.
//
// MobileSAM (ONNX) turns the bounding box the voice agent reports into a mask; the mask becomes a
// slightly enlarged polygon so the outline still covers the object when the wearer's head has moved.
// Everything here is lazy: without model files or the optional packages the server keeps working
// and the glasses fall back to a padded rectangle.

const SAM_EDGE = 1024; // MobileSAM resizes the longest image side to this
const GRID_EDGE = 160; // contour is traced on a coarse grid to keep the result small
const GROW = 0.03; // outward margin as a fraction of the longest side
const MAX_POINTS = 48;

/** Bilinear resize of an RGBA image to a float32 HWC RGB tensor (0-255, as the encoder expects). */
export function toEncoderInput({ width, height, data }) {
  const scale = SAM_EDGE / Math.max(width, height);
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(height - 1, Math.max(0, (y + 0.5) / scale - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(height - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < w; x++) {
      const sx = Math.min(width - 1, Math.max(0, (x + 0.5) / scale - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(width - 1, x0 + 1);
      const fx = sx - x0;
      for (let c = 0; c < 3; c++) {
        const top = data[(y0 * width + x0) * 4 + c] * (1 - fx) + data[(y0 * width + x1) * 4 + c] * fx;
        const bottom =
          data[(y1 * width + x0) * 4 + c] * (1 - fx) + data[(y1 * width + x1) * 4 + c] * fx;
        out[(y * w + x) * 3 + c] = top * (1 - fy) + bottom * fy;
      }
    }
  }
  return { tensor: out, width: w, height: h, scale };
}

/** Nearest-neighbour downsample of a width*height mask (truthy = object) onto a coarse grid. */
export function downsampleMask(mask, width, height, edge = GRID_EDGE) {
  const k = edge / Math.max(width, height);
  const gw = Math.max(1, Math.round(width * k));
  const gh = Math.max(1, Math.round(height * k));
  const grid = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++) {
    const sy = Math.min(height - 1, Math.floor(((y + 0.5) / gh) * height));
    for (let x = 0; x < gw; x++) {
      const sx = Math.min(width - 1, Math.floor(((x + 0.5) / gw) * width));
      grid[y * gw + x] = mask[sy * width + sx] ? 1 : 0;
    }
  }
  return { grid, width: gw, height: gh };
}

/** Grow a binary grid outward by `radius` cells (round structuring element). */
export function dilate(grid, width, height, radius) {
  if (radius <= 0) return grid.slice();
  const out = new Uint8Array(grid.length);
  const offsets = [];
  for (let dy = -radius; dy <= radius; dy++)
    for (let dx = -radius; dx <= radius; dx++)
      if (dx * dx + dy * dy <= radius * radius + 0.5) offsets.push([dx, dy]);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!grid[y * width + x]) continue;
      for (const [dx, dy] of offsets) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < width && ny < height) out[ny * width + nx] = 1;
      }
    }
  }
  return out;
}

/** Keep only the largest 4-connected component. Returns the kept grid and its cell count. */
export function largestComponent(grid, width, height) {
  const label = new Int32Array(grid.length);
  let best = { id: 0, size: 0 };
  let next = 0;
  const stack = [];
  for (let start = 0; start < grid.length; start++) {
    if (!grid[start] || label[start]) continue;
    const id = ++next;
    let size = 0;
    stack.push(start);
    label[start] = id;
    while (stack.length) {
      const i = stack.pop();
      size++;
      const x = i % width;
      const y = (i - x) / width;
      if (x > 0 && grid[i - 1] && !label[i - 1]) (label[i - 1] = id), stack.push(i - 1);
      if (x < width - 1 && grid[i + 1] && !label[i + 1]) (label[i + 1] = id), stack.push(i + 1);
      if (y > 0 && grid[i - width] && !label[i - width])
        (label[i - width] = id), stack.push(i - width);
      if (y < height - 1 && grid[i + width] && !label[i + width])
        (label[i + width] = id), stack.push(i + width);
    }
    if (size > best.size) best = { id, size };
  }
  const out = new Uint8Array(grid.length);
  if (best.id) for (let i = 0; i < grid.length; i++) if (label[i] === best.id) out[i] = 1;
  return { grid: out, size: best.size };
}

/** Outer boundary of a single component as a closed loop of grid-corner vertices. */
export function traceOuterLoop(grid, width, height) {
  const at = (x, y) => x >= 0 && y >= 0 && x < width && y < height && grid[y * width + x] === 1;
  const vertex = (x, y) => y * (width + 1) + x;
  const edges = new Map(); // vertex -> list of next vertices (clockwise around filled cells)
  const add = (a, b) => {
    const list = edges.get(a);
    if (list) list.push(b);
    else edges.set(a, [b]);
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!at(x, y)) continue;
      if (!at(x, y - 1)) add(vertex(x, y), vertex(x + 1, y));
      if (!at(x + 1, y)) add(vertex(x + 1, y), vertex(x + 1, y + 1));
      if (!at(x, y + 1)) add(vertex(x + 1, y + 1), vertex(x, y + 1));
      if (!at(x - 1, y)) add(vertex(x, y + 1), vertex(x, y));
    }
  }
  const loops = [];
  while (edges.size) {
    const [first] = edges.keys();
    const loop = [first];
    let current = first;
    for (;;) {
      const list = edges.get(current);
      if (!list) break;
      const target = list.shift();
      if (!list.length) edges.delete(current);
      if (target === first) break;
      loop.push(target);
      current = target;
    }
    loops.push(loop);
  }
  if (!loops.length) return [];
  loops.sort((a, b) => b.length - a.length);
  return loops[0].map((v) => [v % (width + 1), Math.floor(v / (width + 1))]);
}

function distanceToSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Douglas-Peucker on a closed loop (split at the two farthest-apart points). */
export function simplifyLoop(points, epsilon) {
  if (points.length <= 4) return points;
  let a = 0;
  let b = 0;
  let far = -1;
  for (let i = 0; i < points.length; i += Math.max(1, Math.floor(points.length / 64)))
    for (let j = i + 1; j < points.length; j += Math.max(1, Math.floor(points.length / 64))) {
      const d = Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]);
      if (d > far) (far = d), (a = i), (b = j);
    }
  const part = (from, to) => {
    const path = [];
    for (let i = from; i !== to; i = (i + 1) % points.length) path.push(points[i]);
    path.push(points[to]);
    return path;
  };
  const open = (path) => {
    const keep = new Uint8Array(path.length);
    keep[0] = keep[path.length - 1] = 1;
    const work = [[0, path.length - 1]];
    while (work.length) {
      const [s, e] = work.pop();
      let worst = -1;
      let index = -1;
      for (let i = s + 1; i < e; i++) {
        const d = distanceToSegment(path[i], path[s], path[e]);
        if (d > worst) (worst = d), (index = i);
      }
      if (worst > epsilon) (keep[index] = 1), work.push([s, index], [index, e]);
    }
    return path.filter((_, i) => keep[i]);
  };
  const first = open(part(a, b));
  const second = open(part(b, a));
  return [...first.slice(0, -1), ...second.slice(0, -1)];
}

/**
 * Mask (width*height, truthy = object) -> closed polygon in 0..1 coordinates, grown outward.
 * Returns null when the mask is empty or too small to be an object.
 */
export function maskToPolygon(mask, width, height, { grow = GROW, maxPoints = MAX_POINTS } = {}) {
  const small = downsampleMask(mask, width, height);
  const { grid, size } = largestComponent(small.grid, small.width, small.height);
  if (size < 12) return null;
  const radius = Math.max(1, Math.round(grow * Math.max(small.width, small.height)));
  // Pad one cell border so growth at the image edge keeps a closed loop.
  const grown = dilate(grid, small.width, small.height, radius);
  const loop = traceOuterLoop(grown, small.width, small.height);
  if (loop.length < 4) return null;
  let epsilon = 0.8;
  let simple = simplifyLoop(loop, epsilon);
  while (simple.length > maxPoints && epsilon < 12) simple = simplifyLoop(loop, (epsilon *= 1.4));
  return simple.map(([x, y]) => [
    Math.round((x / small.width) * 1000) / 1000,
    Math.round((y / small.height) * 1000) / 1000,
  ]);
}

/** Bounding box (0..1) of a polygon. */
export function polygonBounds(polygon) {
  const xs = polygon.map((p) => p[0]);
  const ys = polygon.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/**
 * Load MobileSAM lazily. `decodeImage(buffer)` must return { width, height, data: RGBA }.
 * Returns null when the optional packages or model files are not available.
 */
export async function createSegmenter({ encoderPath, decoderPath, decodeImage, log = () => {} }) {
  if (!encoderPath || !decoderPath) return null;
  let ort;
  let decode = decodeImage;
  try {
    ort = await import('onnxruntime-node');
    if (!decode) {
      const jpeg = await import('jpeg-js');
      decode = (buffer) => jpeg.decode(buffer, { useTArray: true, maxMemoryUsageInMB: 512 });
    }
  } catch (error) {
    log('segment.unavailable', { reason: 'MISSING_PACKAGE', message: error.message });
    return null;
  }
  const [encoder, decoder] = await Promise.all([
    ort.InferenceSession.create(encoderPath),
    ort.InferenceSession.create(decoderPath),
  ]);
  log('segment.ready', {});

  return {
    /** Photo bytes -> reusable state (decoded size + image embedding). Cached by the caller. */
    async prepare(buffer) {
      const image = decode(buffer);
      const input = toEncoderInput(image);
      const result = await encoder.run({
        input_image: new ort.Tensor('float32', input.tensor, [input.height, input.width, 3]),
      });
      return {
        embeddings: result.image_embeddings,
        scale: input.scale,
        width: image.width,
        height: image.height,
      };
    },
    /** Box in 0..1 photo coordinates -> grown polygon in 0..1 coordinates (or null). */
    async outline(prepared, box) {
      const { width, height, scale } = prepared;
      const x1 = box.x * width * scale;
      const y1 = box.y * height * scale;
      const x2 = (box.x + box.width) * width * scale;
      const y2 = (box.y + box.height) * height * scale;
      const result = await decoder.run({
        image_embeddings: prepared.embeddings,
        point_coords: new ort.Tensor('float32', Float32Array.of(x1, y1, x2, y2), [1, 2, 2]),
        point_labels: new ort.Tensor('float32', Float32Array.of(2, 3), [1, 2]),
        mask_input: new ort.Tensor('float32', new Float32Array(256 * 256), [1, 1, 256, 256]),
        has_mask_input: new ort.Tensor('float32', Float32Array.of(0), [1]),
        orig_im_size: new ort.Tensor('float32', Float32Array.of(height, width), [2]),
      });
      const logits = result.masks.data;
      const mask = new Uint8Array(width * height);
      for (let i = 0; i < mask.length; i++) mask[i] = logits[i] > 0 ? 1 : 0;
      return maskToPolygon(mask, width, height);
    },
  };
}
