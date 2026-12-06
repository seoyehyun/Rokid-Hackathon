import { defaultPet } from '../../lib/familiar/pet.js';
export function createFamiliarClient(baseURL, onUpdate) {
  let credential,
    profile = defaultPet,
    stopped = false,
    timer,
    busy = false,
    code = '',
    controller;
  try {
    credential = JSON.parse(localStorage.getItem('familiar-device') || 'null');
    profile = JSON.parse(localStorage.getItem('familiar-profile') || 'null') || defaultPet;
  } catch {}
  if (!profile?.appearance?.studio) profile = defaultPet;
  const emit = (extra = {}) => {
    if (!stopped) onUpdate({ profile, code, ...extra });
  };
  async function request(path, options = {}) {
    controller = new AbortController();
    const timeout = setTimeout(() => controller?.abort(), 10000);
    try {
      const response = await fetch(baseURL + path, { ...options, signal: controller.signal });
      const data = await response.json();
      return { ok: response.ok, status: response.status, data };
    } finally {
      clearTimeout(timeout);
      controller = null;
    }
  }
  async function tick() {
    if (stopped || busy) return;
    busy = true;
    try {
      if (!credential || credential.expiresAt < Date.now()) {
        const r = await request('/api/pairing/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        });
        if (!r.ok) throw Error('Pairing unavailable');
        const data = r.data;
        credential = { token: data.token, expiresAt: Date.now() + 23 * 3600000 };
        code = data.code;
        credential.codeExpires = data.expiresAt;
        credential.code = code;
        try {
          localStorage.setItem('familiar-device', JSON.stringify(credential));
        } catch {}
      }
      const r = await request('/api/device/profile', {
        headers: { Authorization: 'Bearer ' + credential.token },
      });
      if (r.status === 401) {
        credential = null;
        throw Error('Reconnect glasses');
      }
      if (!r.ok) throw Error('Sync unavailable');
      const d = r.data;
      if (d.paired) {
        profile = d.profile;
        code = '';
        try {
          localStorage.setItem('familiar-profile', JSON.stringify(profile));
        } catch {}
        const room = d.encounters.find((r) => r.status === 'active');
        emit({
          paired: true,
          visitor: room?.participants.find((p) => p.petId !== profile.petId),
          status: 'Connected',
        });
      } else {
        code = credential.code || '';
        emit({ paired: false, status: 'Server connected · enter the code on your phone', visitor: null });
        if (credential.codeExpires < Date.now()) credential = null;
      }
    } catch {
      emit({ status: 'Server unavailable · reconnecting' });
    } finally {
      busy = false;
      if (!stopped) timer = setTimeout(tick, 3000);
    }
  }
  return {
    start() {
      stopped = false;
      emit();
      void tick();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      controller?.abort();
    },
    authorization: async () => {
      if (!credential) throw Error('Pair your glasses first');
      return 'Bearer ' + credential.token;
    },
  };
}
