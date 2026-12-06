import test from 'node:test';
import assert from 'node:assert/strict';
import { drawPet } from '../shared/renderer.js';
import { defaultPet } from '../shared/pet.js';
import { PRESETS } from '../shared/studio-engine.js';
import { sceneFrame } from '../shared/scenes.js';
test('every pet and its open umbrella stays inside portrait, square and glasses frames', () => {
  for (const [width, height] of [
    [240, 118],
    [240, 240],
    [180, 280],
  ])
    for (const preset of PRESETS)
      for (const t of [4, 8, 10, 18, 24]) {
        let image;
        const ctx = {
          clearRect() {},
          createImageData: (w, h) => ({
            width: w,
            height: h,
            data: new Uint8ClampedArray(w * h * 4),
          }),
          putImageData: (img) => (image = img),
        };
        const frame = sceneFrame('rain', t);
        drawPet(
          ctx,
          {
            ...defaultPet,
            appearance: { ...defaultPet.appearance, studio: { ...preset.cfg, acc: 'umbrella' } },
          },
          { width, height, time: t, green: true, outline: false, ...frame },
        );
        let pixels = 0;
        for (let y = 0; y < height; y++)
          for (let x = 0; x < width; x++)
            if (image.data[(y * width + x) * 4 + 3]) {
              pixels++;
              assert.ok(
                x > 0 && y > 0 && x < width - 1 && y < height - 1,
                `${preset.id} clipped at ${t}s, ${width}x${height}`,
              );
            }
        assert.ok(pixels > 0);
      }
});
