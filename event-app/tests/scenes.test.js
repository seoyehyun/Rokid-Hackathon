import test from 'node:test';
import assert from 'node:assert/strict';
import { sceneFrame, sceneKinds, idleFrame, sceneDuration } from '../shared/scenes.js';
import { assemble, PRESETS } from '../shared/studio-engine.js';
test('depth scenes cross text briefly then clear and preserve the turn direction', () => {
  for (const kind of sceneKinds) {
    for (let t = 0; t < 25; t += 0.1) {
      const f = sceneFrame(kind, t);
      for (const field of ['zoom', 'shift', 'lift', 'yaw'])
        assert.ok(Number.isFinite(f[field]), kind + ':' + field);
    }
    assert.equal(sceneFrame(kind, sceneDuration(kind) + 1).done, true);
  }
  assert.ok(sceneFrame('rain', 10).zoom <= 0.92);
  assert.ok(sceneFrame('rain', 25).zoom < 0.1);
  assert.equal(sceneFrame('rain', 10).foreground, true);
  assert.equal(sceneFrame('left', 6).arrow, '←');
  assert.ok(sceneFrame('left', 7).shift < 0);
  assert.ok(sceneFrame('right', 15).shift > 0);
  assert.ok(sceneFrame('forward', 10).yaw > 3);
  assert.ok(sceneFrame('forward', 18).zoom < 0.1);
});
test('upstream cat gains articulated running, waving and sleepy eyes', () => {
  const cfg = PRESETS.find((p) => p.id === 'nyangkku').cfg;
  const pose = (state) => assemble(cfg, { state, t: 0.1, speech: 0 });
  const idle = pose('idle'),
    running = pose('running'),
    sleeping = pose('sleeping'),
    waving = pose('wave');
  const pick = (parts, cat) => parts.filter((p) => p.cat === cat);
  assert.notDeepEqual(pick(idle, 'legs'), pick(running, 'legs'));
  assert.notDeepEqual(pick(idle, 'arms'), pick(waving, 'arms'));
  assert.ok(pick(sleeping, 'eyes')[0].s[1] < pick(idle, 'eyes')[0].s[1]);
  assert.equal(idleFrame(24).state, 'idle');
  assert.equal(sceneFrame('rain', 26).visible, false);
  assert.equal(sceneFrame('rain', 4).state, 'walking');
  assert.equal(sceneFrame('rain', 10).state, 'listening');
});

test('umbrella is carried closed, opens near the viewer, and remains open on departure', () => {
  assert.equal(sceneFrame('rain', 4).umbrellaOpen, 0);
  assert.ok(sceneFrame('rain', 8).umbrellaOpen > 0 && sceneFrame('rain', 8).umbrellaOpen < 1);
  assert.equal(sceneFrame('rain', 10).umbrellaOpen, 1);
  const cfg = { ...PRESETS.find((p) => p.id === 'nyangkku').cfg, acc: 'umbrella' };
  const closed = assemble(cfg, {
    state: 'walking',
    t: 4,
    speech: 0,
    umbrellaOpen: 0,
    umbrellaRaise: 0,
  });
  const open = assemble(cfg, {
    state: 'listening',
    t: 10,
    speech: 0,
    umbrellaOpen: 1,
    umbrellaRaise: 1,
  });
  assert.ok(
    open.find((p) => p.prim === 'umbrella' && p.cat === 'acc').s[0] >
      closed.find((p) => p.prim === 'umbrella' && p.cat === 'acc').s[0],
  );
  assert.ok(open.some((p) => p.cat === 'umbrella-arm'));
});
