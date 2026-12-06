import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { defaultPet, validatePet, persona } from '../shared/pet.js';
import { mesh, motion, drawPet } from '../shared/renderer.js';
import { createFamiliarStore, createFamiliarHandler } from '../examples/server/familiar.js';
function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'familiar-test-'));
  return { dir, file: path.join(dir, 'db.json') };
}
test('schema rejects executable, unknown, invalid and unsupported settings', () => {
  assert.equal(validatePet(defaultPet).name, 'Nyangkku');
  for (const p of [
    { ...defaultPet, url: 'https://bad' },
    { ...defaultPet, name: '<script>' },
    { ...defaultPet, voice: { preset: 'invented', language: 'en' } },
    { ...defaultPet, appearance: { ...defaultPet.appearance, bodyColor: 'url(x)' } },
  ])
    assert.throws(() => validatePet(p));
  assert.match(persona({ ...defaultPet, name: 'Luna' }), /Luna/);
});
test('all states render finite bounded meshes for three distinguishable species', () => {
  const sizes = [];
  for (const species of ['cat', 'bunny', 'blob']) {
    const p = {
      ...defaultPet,
      appearance: { ...defaultPet.appearance, studio: undefined, species },
    };
    sizes.push(mesh(p).length);
    for (const state of [
      'idle',
      'listening',
      'thinking',
      'speaking',
      'sleeping',
      'connecting',
      'muted',
      'error',
      'encounter',
      'goodbye',
    ]) {
      const m = motion(state, 3.9, 0.7);
      assert.ok(
        mesh(p, m)
          .flatMap((f) => f.v.flat())
          .every(Number.isFinite),
      );
      let draws = 0;
      drawPet(
        {
          clearRect() {},
          beginPath() {},
          moveTo(x, y) {
            assert.ok(Number.isFinite(x + y));
          },
          lineTo() {},
          closePath() {},
          fill() {
            draws++;
          },
        },
        p,
        { state, time: 3.9 },
      );
      assert.ok(draws > 0 && draws < 2000);
    }
  }
  assert.equal(new Set(sizes).size, 3);
  assert.ok(motion('speaking', 1, 0.8).mouth > 0.5);
});
test('two owner/device pairs persist, isolate identities, sync and mutually consent', () => {
  const { dir, file } = fixture();
  try {
    let now = 1000;
    let s = createFamiliarStore(file, () => now);
    const a = s.account(),
      b = s.account();
    const da = s.pair(),
      db = s.pair();
    s.claim(a.token, da.code);
    s.claim(b.token, db.code);
    assert.throws(() => s.claim(b.token, da.code));
    let pa = s.update(a.token, { ...a.pet, name: 'Momo', social: { discoverable: true } });
    s.update(b.token, {
      ...b.pet,
      name: 'Luna',
      appearance: { ...b.pet.appearance, species: 'bunny' },
      social: { discoverable: true },
    });
    assert.equal(s.device(da.token).profile.name, 'Momo');
    assert.equal(s.device(db.token).profile.name, 'Luna');
    assert.throws(() => s.get(da.token));
    const room = s.encounter(a.token, 'create');
    s.encounter(b.token, 'join', room.code);
    assert.equal(s.encounter(a.token, 'accept', room.code).status, 'invited');
    assert.equal(s.device(da.token).encounters[0].status, 'invited');
    assert.equal(s.encounter(b.token, 'accept', room.code).status, 'active');
    assert.ok(!('ownerId' in s.device(da.token).encounters[0].participants[1]));
    s.encounter(a.token, 'end', room.code);
    assert.equal(s.device(db.token).encounters[0].status, 'ended');
    s = createFamiliarStore(file, () => now);
    assert.equal(s.device(da.token).profile.name, 'Momo');
    s.disconnect(a.token);
    assert.throws(() => s.device(da.token));
    now += 6 * 60e3;
    const expired = s.pair();
    now += 6 * 60e3;
    assert.throws(() => s.claim(b.token, expired.code));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test('HTTP authentication, profile validation, pairing and static paths', async () => {
  const { dir, file } = fixture();
  const handler = createFamiliarHandler(createFamiliarStore(file), {
    root: process.cwd(),
    mode: 'TEST',
  });
  const server = createServer(async (q, r) => {
    if (!(await handler(q, r))) {
      r.writeHead(404);
      r.end();
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    assert.equal((await fetch(base + '/api/pets')).status, 401);
    const a = await (await fetch(base + '/api/users', { method: 'POST', body: '{}' })).json();
    const headers = { Authorization: 'Bearer ' + a.token, 'Content-Type': 'application/json' };
    assert.equal(
      (
        await fetch(base + '/api/pets', {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ ...a.pet, name: 'Fern' }),
        })
      ).status,
      200,
    );
    assert.equal(
      (await fetch(base + '/api/pets', { method: 'PATCH', headers, body: '{}' })).status,
      400,
    );
    assert.equal((await fetch(base + '/shared/unknown.js')).status, 404);
    assert.equal((await fetch(base + '/api/status')).status, 200);
    assert.equal(
      (
        await fetch(base + '/api/users', {
          method: 'POST',
          headers: { Origin: 'https://evil.example' },
          body: '{}',
        })
      ).status,
      403,
    );
  } finally {
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('authenticated pet persona reaches the real Agora SDK join payload', async () => {
  const { createAgoraAgentFactory } = await import('../examples/server/agora.js');
  let payload;
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    if (req.url.endsWith('/join')) payload = JSON.parse(body);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(req.url.endsWith('/join') ? { agent_id: 'test-pet' } : {}));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const previous = process.env.AGORA_AGENTS_API_BASE_URL;
  process.env.AGORA_AGENTS_API_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  try {
    const factory = createAgoraAgentFactory({
      appId: 'a'.repeat(32),
      certificate: 'b'.repeat(32),
      seoulGuide: true,
      profileForOwner(owner) {
        assert.equal(owner, 'owner-luna');
        return { ...defaultPet, name: 'Luna', behavior: { personality: 'curious', energy: 0.8 } };
      },
    });
    const bot = factory({
      owner: 'owner-luna',
      sessionId: 'familiar-test',
      channel: 'test',
      uid: 'human',
      botUid: 'pet',
      maxDurationSeconds: 60,
    });
    await bot.start();
    assert.match(payload.properties.llm.system_messages[0].content, /Luna.*curious/);
    assert.match(payload.properties.llm.greeting_message, /Luna/);
    assert.equal(
      payload.properties.tts.params.voice_setting.voice_id,
      'English_captivating_female1',
    );
    await bot.stop();
  } finally {
    if (previous === undefined) delete process.env.AGORA_AGENTS_API_BASE_URL;
    else process.env.AGORA_AGENTS_API_BASE_URL = previous;
    await new Promise((r) => server.close(r));
  }
});

test('all five upstream presets validate and rasterize distinct visible pixels', async () => {
  const { PRESETS } = await import('../shared/studio-engine.js');
  assert.deepEqual(
    PRESETS.map((p) => p.title),
    ['Mongi', 'Nyangkku', 'Tori', 'Jjong', 'Gaegul'],
  );
  const fingerprints = [];
  for (const preset of PRESETS) {
    const { name, ...studio } = preset.cfg;
    const p = validatePet({
      ...defaultPet,
      name,
      appearance: { ...defaultPet.appearance, preset: preset.id, studio },
    });
    let pixels;
    drawPet(
      {
        clearRect() {},
        createImageData(w, h) {
          return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
        },
        putImageData(img) {
          pixels = img.data;
        },
      },
      p,
      { width: 120, height: 110, time: 0.5 },
    );
    assert.ok(pixels.some((x) => x > 0));
    fingerprints.push(Buffer.from(pixels).toString('base64'));
    assert.throws(() =>
      validatePet({ ...p, appearance: { ...p.appearance, studio: { ...studio, script: 'bad' } } }),
    );
  }
  assert.equal(new Set(fingerprints).size, 5);
});
