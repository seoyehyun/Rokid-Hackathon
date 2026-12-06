import test from 'node:test';
import assert from 'node:assert/strict';
import { createRainWatch, rainAlert } from '../shared/rain-watch.js';
const start = 1800000000000;
const wet = (now = start) => ({
  observedAt: now,
  rainExpectedAt: now + 1800000,
  rainProbability: 80,
  expectedRain: 0.8,
});
const flush = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
function setup() {
  let time = start,
    response = wet(),
    requests = 0,
    callback;
  const tasks = new Map(),
    alerts = [],
    statuses = [],
    saved = new Map();
  let next = 0;
  const opts = {
    now: () => time,
    storage: { getItem: (k) => saved.get(k), setItem: (k, v) => saved.set(k, v) },
    geo: {
      getCurrentPosition: (ok) => {
        callback = ok;
        ok({ coords: { latitude: 37.5, longitude: 127, accuracy: 30 }, timestamp: time });
      },
    },
    api: async () => {
      requests++;
      return response;
    },
    onAlert: (a) => alerts.push(a),
    onStatus: (s) => statuses.push(s),
    schedule: (fn) => {
      tasks.set(++next, fn);
      return next;
    },
    cancel: (id) => tasks.delete(id),
  };
  return {
    opts,
    tasks,
    alerts,
    statuses,
    saved,
    setTime: (n) => (time = n),
    setResponse: (r) => (response = r),
    requests: () => requests,
    tick: async () => {
      const [id, fn] = tasks.entries().next().value;
      tasks.delete(id);
      fn();
      await flush();
    },
  };
}
test('only fresh, imminent and probable future rain creates an alert', () => {
  assert.ok(rainAlert(wet(), start));
  for (const patch of [
    { rainExpectedAt: start },
    { rainExpectedAt: start + 7200000 },
    { rainProbability: 59 },
    { expectedRain: 0 },
    { observedAt: start - 14400000 },
  ])
    assert.equal(rainAlert({ ...wet(), ...patch }, start), null);
});
test('checks automatically, suppresses repeats across reopen, and alerts on a later event', async () => {
  const x = setup(),
    watch = createRainWatch(x.opts);
  watch.start();
  watch.start();
  await flush();
  assert.equal(x.requests(), 1);
  assert.equal(x.alerts.length, 1);
  assert.equal(x.tasks.size, 1);
  await x.tick();
  assert.equal(x.alerts.length, 1);
  watch.stop();
  assert.equal(x.tasks.size, 0);
  const reopened = createRainWatch(x.opts);
  reopened.start();
  await flush();
  assert.equal(x.alerts.length, 1);
  x.setTime(start + 3600001);
  x.setResponse(wet(start + 3600001));
  await x.tick();
  assert.equal(x.alerts.length, 2);
  reopened.stop();
});
test('stopping aborts the request and ignores late responses without rescheduling', async () => {
  const x = setup();
  let resolve, signal;
  x.opts.api = (_p, _b, s) => {
    signal = s;
    return new Promise((r) => (resolve = r));
  };
  const w = createRainWatch(x.opts);
  w.start();
  await flush();
  w.stop();
  assert.equal(signal.aborted, true);
  resolve(wet());
  await flush();
  assert.equal(x.alerts.length, 0);
  assert.equal(x.tasks.size, 0);
});
test('permission errors retry later without fabricating rain or interrupting navigation', async () => {
  const x = setup();
  x.opts.geo.getCurrentPosition = (_ok, fail) => fail({ code: 1 });
  const w = createRainWatch(x.opts);
  w.start();
  await flush();
  assert.equal(x.requests(), 0);
  assert.equal(x.alerts.length, 0);
  assert.match(x.statuses.at(-1), /allow location/);
  assert.equal(x.tasks.size, 1);
  w.stop();
});
test('hiding during location acquisition prevents any subsequent network request', async () => {
  const x = setup();
  let resolve;
  x.opts.geo.getCurrentPosition = (ok) => (resolve = ok);
  const w = createRainWatch(x.opts);
  w.start();
  w.stop();
  resolve({ coords: { latitude: 37.5, longitude: 127, accuracy: 30 }, timestamp: start });
  await flush();
  assert.equal(x.requests(), 0);
  assert.equal(x.tasks.size, 0);
});
