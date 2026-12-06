import { createTravelService } from './travel.js';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, randomBytes, randomInt, createHash } from 'node:crypto';
import { defaultPet, validatePet, publicPet } from '../../shared/pet.js';
const hash = (s) => createHash('sha256').update(s).digest('hex');
const secret = () => randomBytes(32).toString('hex');
const fail = (status, message) => {
  throw Object.assign(Error(message), { status });
};
export function createFamiliarStore(file, now = Date.now) {
  let db = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : { users: {}, devices: {}, pairs: {}, rooms: {} };
  const save = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(db), { mode: 0o600 });
    fs.renameSync(file + '.tmp', file);
  };
  const auth = (token, kind) => {
    const h = hash(token || '');
    const table = kind === 'device' ? db.devices : db.users;
    const value = table[h];
    if (!value || value.expires < now()) fail(401, 'Please reconnect');
    return value;
  };
  const owner = (token) => {
    const h = hash(token || '');
    const d = db.devices[h];
    if (d && d.expires > now() && d.owner) return d.owner;
    const u = db.users[h];
    return u && u.expires > now() ? u.id : null;
  };
  const user = (id) => Object.values(db.users).find((u) => u.id === id);
  const profile = (id) => user(id)?.pet || defaultPet;
  const roomView = (r, id) => ({
    code: r.code,
    status: r.expires < now() ? 'ended' : r.status,
    accepted: r.accepted.includes(id),
    participants: r.members.map((k) => publicPet(profile(k))),
  });
  return {
    owner,
    profile,
    account() {
      const token = secret(),
        id = randomUUID();
      const pet = { ...structuredClone(defaultPet), petId: randomUUID(), ownerId: id };
      db.users[hash(token)] = { id, pet, expires: now() + 30 * 864e5 };
      save();
      return { token, pet };
    },
    get(token) {
      return auth(token, 'user').pet;
    },
    update(token, input) {
      const u = auth(token, 'user'),
        p = validatePet(input);
      p.petId = u.pet.petId;
      p.ownerId = u.id;
      u.pet = p;
      save();
      return p;
    },
    pair() {
      const token = secret(),
        id = randomUUID();
      let code;
      do {
        code = String(randomInt(100000, 1000000));
      } while (db.pairs[code]?.expires > now());
      db.devices[hash(token)] = { id, owner: null, expires: now() + 24 * 36e5 };
      db.pairs[code] = { device: hash(token), expires: now() + 5 * 60e3 };
      save();
      return { token, code, expiresAt: db.pairs[code].expires };
    },
    claim(token, code) {
      const u = auth(token, 'user'),
        p = db.pairs[code];
      if (!p || p.expires < now()) fail(400, 'Pairing code expired or invalid');
      db.devices[p.device].owner = u.id;
      delete db.pairs[code];
      save();
      return { paired: true };
    },
    devices(token) {
      const u = auth(token, 'user');
      return Object.values(db.devices)
        .filter((d) => d.owner === u.id && d.expires > now())
        .map((d) => ({ id: d.id, expiresAt: d.expires }));
    },
    disconnect(token) {
      const u = auth(token, 'user');
      for (const d of Object.values(db.devices))
        if (d.owner === u.id) {
          d.owner = null;
          d.expires = 0;
        }
      for (const r of Object.values(db.rooms)) if (r.members.includes(u.id)) r.status = 'ended';
      save();
      return { paired: false };
    },
    device(token) {
      const d = auth(token, 'device');
      return {
        paired: !!d.owner,
        profile: d.owner ? profile(d.owner) : null,
        encounters: d.owner
          ? Object.values(db.rooms)
              .filter((r) => r.members.includes(d.owner) && r.expires > now())
              .map((r) => roomView(r, d.owner))
          : [],
      };
    },
    encounter(token, action, code) {
      const u = auth(token, 'user');
      if (!['create', 'join', 'accept', 'get', 'end'].includes(action))
        fail(400, 'Unknown encounter action');
      if (action === 'create') {
        if (!u.pet.social.discoverable) fail(403, 'Turn on discoverability first');
        const c = randomBytes(4).toString('hex').toUpperCase();
        db.rooms[c] = {
          code: c,
          members: [u.id],
          accepted: [],
          status: 'waiting',
          expires: now() + 10 * 60e3,
        };
        save();
        return roomView(db.rooms[c], u.id);
      }
      const r = db.rooms[code];
      if (!r || r.expires < now() || r.status === 'ended') fail(404, 'Encounter has ended');
      if (action === 'join') {
        if (!u.pet.social.discoverable) fail(403, 'Turn on discoverability first');
        if (!r.members.includes(u.id)) {
          if (r.members.length >= 2) fail(409, 'Room is full');
          r.members.push(u.id);
          r.status = 'invited';
        }
      } else if (!r.members.includes(u.id)) fail(403, 'Not your encounter');
      if (action === 'accept') {
        if (r.members.length !== 2) fail(409, 'Wait for the other companion');
        if (!r.accepted.includes(u.id)) r.accepted.push(u.id);
        if (r.accepted.length === 2) r.status = 'active';
      }
      if (action === 'end') r.status = 'ended';
      save();
      return roomView(r, u.id);
    },
  };
}
export function createFamiliarHandler(store, { root, mode = 'LIVE' } = {}) {
  const counts = new Map();
  const travel = createTravelService();
  return async (req, res) => {
    const url = new URL(req.url, 'http://local'),
      p = url.pathname;
    if (
      !p.startsWith('/api/') &&
      ![
        '/',
        '/app.js',
        '/style.css',
        '/rokid.html',
        '/rokid-live.html',
        '/voice-simulator.html',
        '/voice-simulator.css',
        '/voice-simulator.bundle.js',
        '/rokid-live.js',
        '/rokid.js',
        '/rokid.css',
        '/reference-studio',
      ].includes(p) &&
      !p.startsWith('/shared/')
    )
      return false;
    const send = (code, data) => {
      res.writeHead(code, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(JSON.stringify(data));
    };
    try {
      if (req.method === 'GET' && !p.startsWith('/api/')) {
        const files = {
          '/': 'web/index.html',
          '/rokid.html': 'web/rokid.html',
          '/voice-simulator.html': 'web/voice-simulator.html',
          '/voice-simulator.css': 'web/voice-simulator.css',
          '/voice-simulator.bundle.js': 'web/voice-simulator.bundle.js',
          '/rokid-live.html': 'web/rokid-live.html',
          '/rokid-live.js': 'web/rokid-live.js',
          '/rokid.js': 'web/rokid.js',
          '/rokid.css': 'web/rokid.css',
          '/app.js': 'web/app.js',
          '/style.css': 'web/style.css',
          '/shared/pet.js': 'shared/pet.js',
          '/shared/renderer.js': 'shared/renderer.js',
          '/shared/studio-engine.js': 'shared/studio-engine.js',
          '/shared/scenes.js': 'shared/scenes.js',
          '/shared/travel.js': 'shared/travel.js',
          '/shared/live-home.js': 'shared/live-home.js',
          '/shared/rain-watch.js': 'shared/rain-watch.js',
          '/reference-studio': 'web/reference-studio.html',
        };
        if (!files[p]) fail(404, 'Not found');
        res.writeHead(200, {
          'Content-Type':
            p === '/' ||
            p === '/reference-studio' ||
            p === '/rokid.html' ||
            p === '/rokid-live.html' ||
            p === '/voice-simulator.html'
              ? 'text/html'
              : p.endsWith('.css')
                ? 'text/css'
                : 'text/javascript',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy':
            p === '/voice-simulator.html'
              ? "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; connect-src 'self' https://*.agora.io wss://*.agora.io https://*.sd-rtn.com wss://*.sd-rtn.com https://*.agoraio.cn wss://*.agoraio.cn; media-src 'self' blob:; worker-src 'self' blob:; img-src 'self' data:; frame-ancestors 'none'"
              : "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'",
        });
        res.end(fs.readFileSync(path.join(root, files[p])));
        return true;
      }
      if (
        req.headers.origin &&
        req.headers.origin !== `http://${req.headers.host}` &&
        req.headers.origin !== `https://${req.headers.host}`
      )
        fail(403, 'Origin denied');
      const key = req.socket.remoteAddress,
        window = Math.floor(Date.now() / 60000);
      if (counts.size > 1000) counts.clear();
      const counter = counts.get(key);
      const n = counter?.window === window ? counter.n + 1 : 1;
      counts.set(key, { window, n });
      if (n > 240) fail(429, 'Please slow down');
      let body = {};
      if (['POST', 'PATCH'].includes(req.method)) {
        let raw = '';
        for await (const chunk of req) {
          raw += chunk;
          if (Buffer.byteLength(raw) > 8192) fail(413, 'Profile too large');
        }
        if (raw)
          try {
            body = JSON.parse(raw);
          } catch {
            fail(400, 'Invalid JSON');
          }
      }
      const token = (req.headers.authorization || '').replace(/^Bearer /, '');
      let result;
      if (p === '/api/status' && req.method === 'GET')
        result = { mode, voices: [{ id: 'gentle', label: 'Gentle · English', preview: false }] };
      else if (p === '/api/users' && req.method === 'POST') result = store.account();
      else if (p === '/api/pets' && req.method === 'GET') result = store.get(token);
      else if (p === '/api/pets' && ['POST', 'PATCH'].includes(req.method)) {
        try {
          result = store.update(token, body);
        } catch (e) {
          if (e.status) throw e;
          fail(400, e.message);
        }
      } else if (p === '/api/pairing/create' && req.method === 'POST') result = store.pair();
      else if (p === '/api/pairing/claim' && req.method === 'POST')
        result = store.claim(token, String(body.code));
      else if (p === '/api/devices' && req.method === 'GET') result = store.devices(token);
      else if (p === '/api/pairing/disconnect' && req.method === 'POST')
        result = store.disconnect(token);
      else if (p === '/api/device/profile' && req.method === 'GET') result = store.device(token);
      else if (p === '/api/encounters' && req.method === 'POST')
        result = store.encounter(token, body.action, body.code);
      else if (['/api/weather', '/api/route'].includes(p) && req.method === 'POST') {
        if (!store.owner(token)) fail(401, 'Pair your glasses first.');
        result = await travel[p === '/api/weather' ? 'weather' : 'route'](body);
      } else fail(404, 'Not found');
      send(200, result);
    } catch (e) {
      send(e.status || 500, { error: e.status ? e.message : 'Server unavailable' });
    }
    return true;
  };
}
