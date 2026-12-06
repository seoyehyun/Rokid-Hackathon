import test from 'node:test';
import assert from 'node:assert/strict';
import { weatherSummary, routeProgress, destination } from '../shared/travel.js';
import { createTravelService, coordinates } from '../examples/server/travel.js';
import { createLiveHome } from '../shared/live-home.js';
import { sceneFrame } from '../shared/scenes.js';
const now = 1800000000000;
const forecast = {
  current: { time: now / 1000, temperature_2m: 12, weather_code: 3 },
  hourly: {
    time: [now / 1000, now / 1000 + 3600],
    precipitation_probability: [10, 75],
    rain: [0, 0.8],
  },
};
test('forecast only reports rain supported by fresh data', () => {
  assert.equal(weatherSummary(forecast, now).rainSoon, true);
  assert.equal(weatherSummary(forecast, now).rainExpectedAt, now + 3600000);
  assert.equal(weatherSummary(forecast, now).rainProbability, 75);
  assert.equal(
    weatherSummary(
      { ...forecast, hourly: { ...forecast.hourly, precipitation_probability: [10, 20] } },
      now,
    ).rainSoon,
    false,
  );
  assert.throws(() => weatherSummary(forecast, now + 86400000));
  assert.throws(() => coordinates({ latitude: 999, longitude: 0 }));
});
const origin = { latitude: 37.51, longitude: 127.07 };
const route = {
  geometry: [
    [127.07, 37.51],
    [127.071, 37.51],
    [127.071, 37.511],
  ],
  steps: [
    { distance: 88, modifier: 'straight' },
    { distance: 111, modifier: 'left' },
    { distance: 0, type: 'arrive' },
  ],
};
test('route progress uses geometry, accuracy, arrival and actual turn modifiers', () => {
  const p = routeProgress(route, { ...origin, accuracy: 5 });
  assert.equal(p.arrow, '←');
  assert.equal(p.offRoute, false);
  assert.equal(routeProgress(route, { ...origin, accuracy: 100 }).unreliable, true);
  assert.equal(
    routeProgress(route, { latitude: 37.511, longitude: 127.071, accuracy: 5 }).arrived,
    true,
  );
  assert.equal(
    routeProgress(route, { latitude: 37.52, longitude: 127.08, accuracy: 5 }).offRoute,
    true,
  );
  assert.equal(sceneFrame('forward', 2).arrow, '↑');
});
test('service caches weather and forces walking provider with fixed destination', async () => {
  const calls = [];
  const svc = createTravelService({
    now: () => now,
    fetcher: async (url) => {
      calls.push(String(url));
      return {
        ok: true,
        json: async () =>
          String(url).includes('open-meteo')
            ? forecast
            : {
                code: 'Ok',
                routes: [
                  {
                    geometry: { coordinates: route.geometry },
                    distance: 199,
                    duration: 160,
                    legs: [
                      {
                        steps: route.steps.map((s) => ({
                          ...s,
                          maneuver: {
                            type: s.type || 'turn',
                            modifier: s.modifier,
                            location: route.geometry[0],
                          },
                        })),
                      },
                    ],
                  },
                ],
              },
      };
    },
  });
  await svc.weather(origin);
  await svc.weather(origin);
  assert.equal(calls.length, 1);
  const result = await svc.route(origin);
  assert.match(calls[1], /routed-foot\/route\/v1\/foot/);
  assert.equal(result.destination.name, destination.name);
  await assert.rejects(() => svc.route({ ...origin, latitude: 37.515 }), { status: 429 });
});
test('leaving the home cancels pending operations and releases GPS watch', async () => {
  let resolvePosition;
  let watches = 0,
    cleared = 0;
  const updates = [];
  const geo = {
    getCurrentPosition(ok) {
      resolvePosition = ok;
    },
    watchPosition() {
      watches++;
      return 7;
    },
    clearWatch(id) {
      assert.equal(id, 7);
      cleared++;
    },
  };
  const app = createLiveHome({
    geo,
    now: () => now,
    api: async () => route,
    onUpdate: (p) => updates.push(p),
  });
  const pending = app.navigate();
  app.home();
  resolvePosition({ coords: { ...origin, accuracy: 5 }, timestamp: now });
  await pending;
  assert.equal(watches, 0);
  const running = app.navigate();
  resolvePosition({ coords: { ...origin, accuracy: 5 }, timestamp: now });
  await running;
  assert.equal(watches, 1);
  app.stop();
  assert.equal(cleared, 1);
});
