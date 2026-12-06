import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dilate,
  largestComponent,
  maskToPolygon,
  polygonBounds,
  simplifyLoop,
  toEncoderInput,
  traceOuterLoop,
} from '../examples/server/segment.js';

function disc(width, height, cx, cy, r) {
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) mask[y * width + x] = 1;
  return mask;
}

test('maskToPolygon outlines an object and grows it outward', () => {
  const mask = disc(400, 300, 200, 150, 60);
  const polygon = maskToPolygon(mask, 400, 300);
  assert.ok(polygon.length >= 8 && polygon.length <= 48);
  const b = polygonBounds(polygon);
  // The true disc spans x 140..260 (0.35..0.65) and y 90..210 (0.3..0.7); the outline must cover it.
  assert.ok(b.x < 0.35 && b.x + b.width > 0.65, JSON.stringify(b));
  assert.ok(b.y < 0.3 && b.y + b.height > 0.7, JSON.stringify(b));
  // ...but only slightly: margin stays within ~8% of the longest side.
  assert.ok(b.x > 0.35 - 0.08 && b.x + b.width < 0.65 + 0.08);
  for (const [x, y] of polygon) assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1);
});

test('maskToPolygon keeps only the largest blob and ignores empty or tiny masks', () => {
  const big = disc(400, 300, 100, 150, 50);
  const speck = disc(400, 300, 350, 40, 3);
  for (let i = 0; i < speck.length; i++) if (speck[i]) big[i] = 1;
  const b = polygonBounds(maskToPolygon(big, 400, 300));
  assert.ok(b.x + b.width < 0.5, 'speck on the far right is dropped');
  assert.equal(maskToPolygon(new Uint8Array(400 * 300), 400, 300), null);
  assert.equal(maskToPolygon(disc(400, 300, 10, 10, 1), 400, 300), null);
});

test('outline stays closed at the image border', () => {
  const polygon = maskToPolygon(disc(400, 300, 20, 20, 60), 400, 300);
  assert.ok(polygon.length >= 4);
  for (const [x, y] of polygon) assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1);
});

test('geometry helpers behave on small grids', () => {
  const grid = Uint8Array.from([0, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0]); // 4x3, a 2x2 block
  assert.equal(largestComponent(grid, 4, 3).size, 4);
  const loop = traceOuterLoop(grid, 4, 3);
  assert.equal(loop.length, 8);
  assert.equal(simplifyLoop(loop, 0.5).length, 4, 'a square needs only its corners');
  assert.equal(dilate(grid, 4, 3, 1).reduce((a, b) => a + b, 0) > 4, true);
});

test('toEncoderInput scales the longest side to 1024 as HWC float RGB', () => {
  const width = 8;
  const height = 4;
  const data = new Uint8Array(width * height * 4).fill(200);
  const input = toEncoderInput({ width, height, data });
  assert.equal(input.width, 1024);
  assert.equal(input.height, 512);
  assert.equal(input.scale, 128);
  assert.equal(input.tensor.length, 1024 * 512 * 3);
  assert.equal(input.tensor[0], 200);
});
