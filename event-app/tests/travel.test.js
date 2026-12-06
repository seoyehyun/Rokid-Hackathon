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
import test from 'node:test';
import assert from 'node:assert/strict';
import { weatherSummary, routeProgress, destination, customDestination, findDestination } from '../shared/travel.js';
import { createCallTools } from '../../pages/call/tools.js';
import { extractPlace } from '../shared/voice-place.js';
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

function fakeMaps({ supported = true, modes = ['walking'], reject = false } = {}) {
  const listeners = {};
  let finish;
  const finished = new Promise((r) => (finish = r));
  const session = {
    state: 'navigating',
    addEventListener: (n, f) => (listeners[n] = f),
    removeEventListener: (n) => delete listeners[n],
    finished,
    end: async () => finish({ reason: 'requested' }),
  };
  const calls = [];
  const maps = {
    currentSession: null,
    getCapabilities: async () => ({ supported, travelModes: modes }),
    navigate: async (o) => {
      calls.push(o);
      if (reject) throw Object.assign(Error('nope'), { reason: 'unsupported' });
      maps.currentSession = session;
      return session;
    },
  };
  return { maps, session, calls, finish, listeners };
}

test('system navigation starts a walking session to the fixed destination', async () => {
  const f = fakeMaps();
  const updates = [];
  const app = createLiveHome({ maps: f.maps, geo: {}, api: async () => assert.fail('no OSM'), onUpdate: (p) => updates.push(p) });
  await app.navigate();
  assert.deepEqual(f.calls[0], {
    destination: { type: 'address', address: 'Sports Complex Station, Olympic-ro, Songpa-gu, Seoul' },
    travelMode: 'walking',
  });
  assert.match(updates.at(-1).detail, /System navigation/);
  f.finish({ reason: 'arrived' });
  await new Promise((r) => setImmediate(r));
  assert.equal(updates.at(-1).scene.kind, 'arrived');
});

test('system navigation falls back to the OSM route when unsupported or rejected', async () => {
  for (const opts of [{ supported: false }, { modes: ['driving'] }, { reject: true }]) {
    const f = fakeMaps(opts);
    let routed = 0;
    const geo = {
      getCurrentPosition: (ok) => ok({ coords: { ...origin, accuracy: 5 }, timestamp: now }),
      watchPosition: () => 1,
      clearWatch() {},
    };
    const app = createLiveHome({ maps: f.maps, geo, now: () => now, api: async () => { routed++; return route; }, onUpdate() {} });
    await app.navigate();
    app.stop();
    assert.equal(routed, 1);
    assert.equal(f.calls.length, opts.reject ? 1 : 0);
  }
});

test('pressing navigation again ends the active system session and leaving keeps it running', async () => {
  const f = fakeMaps();
  const updates = [];
  const app = createLiveHome({ maps: f.maps, geo: {}, api: async () => route, onUpdate: (p) => updates.push(p) });
  await app.navigate();
  app.stop();
  assert.equal(Object.keys(f.listeners).length, 0);
  assert.ok(f.maps.currentSession);
  const app2 = createLiveHome({ maps: f.maps, geo: {}, api: async () => route, onUpdate: (p) => updates.push(p) });
  await app2.navigate();
  assert.equal(f.calls.length, 1);
});

test('navigation emits structured guidance (kind, distance to turn, remaining) and keeps U-turns apart', async () => {
  const uturnRoute = {
    ...route,
    steps: [
      { distance: 88, modifier: 'straight' },
      { distance: 111, modifier: 'uturn' },
      { distance: 0, type: 'arrive' },
    ],
  };
  const p = routeProgress(uturnRoute, { ...origin, accuracy: 5 });
  assert.equal(p.kind, 'uturn');
  assert.equal(p.arrow, '↶');
  const updates = [];
  const geo = {
    getCurrentPosition: (ok) => ok({ coords: { ...origin, accuracy: 5 }, timestamp: now }),
    watchPosition: () => 1,
    clearWatch() {},
  };
  const app = createLiveHome({ geo, now: () => now, api: async () => uturnRoute, onUpdate: (u) => updates.push(u) });
  await app.navigate();
  app.stop();
  const g = updates.findLast((u) => u.guide)?.guide;
  assert.equal(g.kind, 'uturn');
  assert.ok(g.toTurn >= 0 && g.remaining > 0 && g.minutes >= 1);
  const scene = updates.findLast((u) => u.scene)?.scene;
  assert.ok(['left', 'right', 'forward', 'arrived'].includes(scene.kind), 'character scenes stay on known kinds');
  app.home();
  assert.equal(updates.at(-1).guide, null);
});

test('preset destinations: Seoul Station is routable, unknown ids and far starts are rejected', async () => {
  const calls = [];
  const svc = createTravelService({
    now: () => now,
    fetcher: async (url) => {
      calls.push(String(url));
      return {
        ok: true,
        json: async () => ({
          code: 'Ok',
          routes: [
            {
              geometry: { coordinates: route.geometry },
              distance: 199,
              duration: 160,
              legs: [{ steps: route.steps.map((s) => ({ ...s, maneuver: { type: s.type || 'turn', modifier: s.modifier, location: route.geometry[0] } })) }],
            },
          ],
        }),
      };
    },
  });
  const seoul = { latitude: 37.5536, longitude: 126.9697 };
  const r = await svc.route({ ...seoul, destinationId: 'seoul-station' });
  assert.equal(r.destination.id, 'seoul-station');
  assert.match(calls[0], /126\.9706069/);
  await assert.rejects(() => svc.route({ ...seoul, destinationId: 'nowhere' }), { status: 400 });
  // Sports Complex Station is ~9 km from Seoul Station: allowed; the 30 km rule is per destination.
  const far = { latitude: 35.1796, longitude: 129.0756, destinationId: 'seoul-station' };
  await assert.rejects(() => svc.route(far), { status: 400, message: /Seoul Station/ });
  assert.equal(routeProgress({ ...route, destination: r.destination }, { latitude: 37.511, longitude: 127.071, accuracy: 5 }).text, 'You have arrived at Seoul Station.');
});

test('live navigation sends the chosen preset and reports it', async () => {
  const sent = [];
  const geo = {
    getCurrentPosition: (ok) => ok({ coords: { ...origin, accuracy: 5 }, timestamp: now }),
    watchPosition: () => 1,
    clearWatch() {},
  };
  const updates = [];
  const app = createLiveHome({
    geo,
    now: () => now,
    api: async (path, body) => (sent.push(body), route),
    onUpdate: (u) => updates.push(u),
  });
  await app.navigate('seoul-station');
  app.stop();
  assert.equal(sent[0].destinationId, 'seoul-station');
  assert.equal(app.destination.id, 'seoul-station');
  assert.equal(updates[0].title, 'Seoul Station');
  await app.navigate('nope');
  assert.equal(updates.at(-1).error, true);
});

test('free-form destinations are validated before use', () => {
  const ok = customDestination({ name: ' 서울역 \n', latitude: 37.55, longitude: 126.97, address: 'Seoul' });
  assert.equal(ok.id, 'custom');
  assert.equal(ok.name, '서울역');
  assert.equal(customDestination({ name: 'x', latitude: 0, longitude: 0 }), null);
  assert.equal(customDestination({ name: '', latitude: 37.5, longitude: 127 }), null);
  assert.equal(customDestination({ name: 'x', latitude: '37.5', longitude: 127 }), null);
  assert.equal(findDestination({ name: 'x', latitude: 99, longitude: 127 }), null);
  assert.equal(findDestination('seoul-station').id, 'seoul-station');
});

test('place search is cached, rate limited and returns bounded results', async () => {
  const calls = [];
  let clock = now;
  const svc = createTravelService({
    now: () => clock,
    fetcher: async (url) => {
      calls.push(String(url));
      return {
        ok: true,
        json: async () => [
          { name: '서울역', display_name: '서울역, 중구, 서울', lat: '37.5546788', lon: '126.9706069' },
          { display_name: 'Broken', lat: 'x', lon: '1' },
        ],
      };
    },
  });
  const r = await svc.search({ query: '서울역' });
  assert.deepEqual(r.results, [{ name: '서울역', address: '서울역, 중구, 서울', latitude: 37.5546788, longitude: 126.9706069 }]);
  assert.match(calls[0], /nominatim\.openstreetmap\.org\/search/);
  assert.match(calls[0], /countrycodes=kr/);
  await svc.search({ query: '서울역' });
  assert.equal(calls.length, 1, 'cached');
  await assert.rejects(() => svc.search({ query: '남산타워' }), { status: 429 });
  clock += 1500;
  await svc.search({ query: '남산타워' });
  assert.equal(calls.length, 2);
  await assert.rejects(() => svc.search({ query: 'a' }), { status: 400 });
  await assert.rejects(() => svc.search({}), { status: 400 });
});

test('routes to a searched free-form destination and rejects invalid ones', async () => {
  const calls = [];
  const svc = createTravelService({
    now: () => now,
    fetcher: async (url) => {
      calls.push(String(url));
      return {
        ok: true,
        json: async () => ({
          code: 'Ok',
          routes: [{ geometry: { coordinates: route.geometry }, distance: 199, duration: 160, legs: [{ steps: route.steps.map((s) => ({ ...s, maneuver: { type: s.type || 'turn', modifier: s.modifier, location: route.geometry[0] } })) }] }],
        }),
      };
    },
  });
  const dest = { name: 'Namsan Tower', latitude: 37.5512, longitude: 126.9882, address: 'Namsan' };
  const r = await svc.route({ latitude: 37.5536, longitude: 126.9697, destination: dest });
  assert.equal(r.destination.name, 'Namsan Tower');
  assert.match(calls[0], /126\.9882,37\.5512/);
  await assert.rejects(() => svc.route({ latitude: 37.5536, longitude: 126.9697, destination: { ...dest, latitude: 5 } }), { status: 400 });
});

test('live navigation sends a free-form destination as an object', async () => {
  const sent = [];
  const geo = { getCurrentPosition: (ok) => ok({ coords: { ...origin, accuracy: 5 }, timestamp: now }), watchPosition: () => 1, clearWatch() {} };
  const app = createLiveHome({ geo, now: () => now, api: async (p, b) => (sent.push(b), route), onUpdate() {} });
  const dest = { name: 'Namsan Tower', latitude: 37.5512, longitude: 126.9882, address: 'Namsan' };
  await app.navigate(dest);
  app.stop();
  assert.equal(sent[0].destinationId, undefined);
  assert.equal(sent[0].destination.name, 'Namsan Tower');
  assert.equal(app.destination.name, 'Namsan Tower');
});

test('voice tool navigateTo searches and opens navigation, and handles no match', async () => {
  const opened = [];
  const make = (result) => createCallTools(() => {}, { find: async () => result, open: (d) => opened.push(d) });
  const tool = (tools) => tools.find((x) => x.name === 'navigateTo');
  const signal = new AbortController().signal;
  const hit = { name: '서울역', address: 'Seoul', latitude: 37.55, longitude: 126.97 };
  assert.deepEqual(await tool(make(hit)).execute({ place: '서울역' }, { signal }), { found: true, name: '서울역', address: 'Seoul' });
  assert.equal(opened.length, 1);
  assert.deepEqual(await tool(make(null)).execute({ place: '없는곳' }, { signal }), { found: false });
  assert.equal(opened.length, 1);
  assert.equal(createCallTools(() => {}).some((x) => x.name === 'navigateTo'), false);
});

test('spoken requests reduce to a searchable place name', () => {
  const cases = {
    '서울역까지 안내해줘': '서울역',
    '서울역 가자': '서울역',
    '남산타워로 가는 길 알려줘': '남산타워',
    '강남역에 가고 싶어': '강남역',
    '좀 서울역까지 길안내 해줘요': '서울역',
    '롯데월드타워 가줘': '롯데월드타워',
    'Take me to Seoul Station': 'Seoul Station',
    'navigate to Namsan Tower.': 'Namsan Tower',
    'How do I get to Gangnam Station?': 'Gangnam Station',
    서울역: '서울역',
    가자: '',
    안내해줘: '',
    '': '',
  };
  for (const [said, place] of Object.entries(cases)) assert.equal(extractPlace(said), place, said);
  assert.equal(extractPlace(undefined), '');
  assert.equal(extractPlace('가'.repeat(100)), '');
});
