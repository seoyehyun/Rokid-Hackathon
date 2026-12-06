import test from 'node:test';
import assert from 'node:assert/strict';
import { createWeatherTool } from '../shared/weather-voice.js';
const position = { coords: { latitude: 37.51234, longitude: 127.059996, accuracy: 5 } };
test('voice weather uses the current coordinates and returns only fresh provider data', async () => {
  const now = Date.now();
  let shown;
  const tool = createWeatherTool({
    now: () => now,
    geo: { getCurrentPosition: (ok) => ok(position) },
    api: async (path, body) => {
      assert.equal(path, 'weather');
      assert.deepEqual(body, { latitude: 37.51234, longitude: 127.059996 });
      return {
        temperature: 10.5,
        probability: 6,
        rainSoon: false,
        message: '11° · 6% rain chance',
        observedAt: now,
      };
    },
    onWeather: (w) => (shown = w),
  });
  const result = await tool.execute({}, { signal: new AbortController().signal });
  assert.equal(result.available, true);
  assert.equal(result.temperatureC, 11);
  assert.equal(shown.temperature, 10.5);
});
test('permission failure never invents weather or triggers the character scene', async () => {
  const tool = createWeatherTool({
    geo: { getCurrentPosition: (_, fail) => fail({ code: 1 }) },
    api: () => assert.fail('must not fetch'),
    onWeather: () => assert.fail('must not display'),
  });
  const result = await tool.execute({}, {});
  assert.equal(result.available, false);
  assert.match(result.message, /allow location/);
});
test('stale provider result is not spoken as current weather', async () => {
  const tool = createWeatherTool({
    geo: { getCurrentPosition: (ok) => ok(position) },
    api: async () => ({ temperature: 10, observedAt: Date.now() - 4 * 3600000 }),
    onWeather: () => assert.fail('must not display'),
  });
  assert.equal((await tool.execute({}, {})).available, false);
});
test('cancelled weather command cannot update the screen', async () => {
  const controller = new AbortController();
  controller.abort();
  const tool = createWeatherTool({
    geo: { getCurrentPosition: () => assert.fail('no capture') },
    onWeather: () => assert.fail('no update'),
  });
  assert.equal((await tool.execute({}, { signal: controller.signal })).available, false);
});
