import { sceneFrame } from '/shared/scenes.js';
import { PRESETS, CATS } from '/shared/studio-engine.js';
import { defaultPet, choices, states, validatePet } from '/shared/pet.js';
import { drawPet } from '/shared/renderer.js';
const $ = (id) => document.getElementById(id);
let pet = structuredClone(defaultPet),
  token = localStorage.getItem('familiar-owner'),
  step = 0,
  yaw = 0,
  drag = null,
  room = null,
  devices = [],
  green = false,
  demo = null;
async function api(path, body, method) {
  const r = await fetch('/api/' + path, {
    method: method || (body ? 'POST' : 'GET'),
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error);
  return data;
}
function notice(s) {
  $('notice').textContent = s;
}
function usePreset(preset) {
  const { name, ...cfg } = preset.cfg;
  pet.name = name;
  pet.appearance.studio = structuredClone(cfg);
  pet.appearance.preset = preset.id;
  pet.appearance.bodyColor = cfg.main;
}
const names = ['Customize', 'Personality', 'Name', 'Connect glasses'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const silhouettes = {
  cat: '<path d="M7 17 5 4 16 11Q22 8 28 11L39 4 37 18Q42 39 22 40 2 39 7 17Z"/><circle cx="15" cy="25" r="2"/><circle cx="29" cy="25" r="2"/>',
  bunny:
    '<path d="M11 19Q1 -4 10 2L19 17 25 17Q30 -6 36 2L34 20Q44 39 23 41 2 40 11 19Z"/><circle cx="16" cy="28" r="2"/><circle cx="29" cy="28" r="2"/>',
  blob: '<path d="M4 30Q2 12 14 12 20 -1 29 10 41 11 42 29 44 41 23 40 2 42 4 30Z"/><circle cx="16" cy="26" r="2"/><circle cx="29" cy="26" r="2"/>',
};
function markChanged() {
  $('save-state').textContent = 'Unsaved changes';
  updatePreview();
}
function updatePreview() {
  $('pet-name').textContent = pet.name || 'Your familiar';
  $('rokid-name').textContent = pet.name || 'Your familiar';
  $('pet-trait').textContent = {
    gentle: 'Gentle soul',
    playful: 'Little spark',
    curious: 'World explorer',
    calm: 'Quiet company',
  }[pet.behavior.personality];
  document.querySelector('.preview-counter').textContent =
    '0' +
    (Math.max(
      0,
      PRESETS.findIndex((p) => p.id === pet.appearance.preset),
    ) +
      1) +
    ' / 05';
}
function field(label, options, value, change) {
  const group = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = label;
  group.append(legend);
  const grid = document.createElement('div');
  grid.className = 'choice-grid' + (label === 'Species' ? ' species' : '');
  for (const v of options) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'choice' + (v === value ? ' selected' : '');
    b.setAttribute('aria-pressed', String(v === value));
    if (label === 'Species') {
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('viewBox', '0 0 46 44');
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = silhouettes[v];
      b.append(icon);
    }
    const title = document.createElement('span');
    title.textContent = cap(v);
    b.append(title);
    b.onclick = () => {
      change(v);
      grid.querySelectorAll('button').forEach((x) => {
        x.classList.toggle('selected', x === b);
        x.setAttribute('aria-pressed', String(x === b));
      });
      markChanged();
    };
    grid.append(b);
  }
  group.append(grid);
  $('fields').append(group);
  return group;
}
function input(label, value, change, type = 'text') {
  const l = document.createElement('label');
  l.textContent = label;
  const e = document.createElement('input');
  e.type = type;
  e.value = value;
  if (type === 'text') e.maxLength = 24;
  e.oninput = () => {
    change(e.value);
    markChanged();
  };
  l.append(e);
  $('fields').append(l);
  return e;
}
function text(s, cls = 'muted') {
  const p = document.createElement('p');
  p.className = cls;
  p.textContent = s;
  $('fields').append(p);
}
function action(label, fn) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'secondary-action';
  b.textContent = label;
  b.onclick = () =>
    Promise.resolve()
      .then(fn)
      .catch((e) => notice(e.message));
  $('fields').append(b);
}
function render() {
  $('steps').replaceChildren(
    ...names.flatMap((n, i) => {
      if (i === 1 || i === 2) return [];
      const e = document.createElement('button');
      e.type = 'button';
      e.textContent = n;
      e.setAttribute('aria-current', i === step ? 'page' : 'false');
      e.onclick = () => {
        step = i;
        render();
      };
      e.className = i === step ? 'active' : '';
      return e;
    }),
  );
  $('fields').replaceChildren();
  const h = document.createElement('h2');
  h.textContent = [
    'Pick your little companion',
    'What makes them, them.',
    'A name that feels right.',
    'Meet you on your glasses.',
  ][step];
  $('fields').append(h);
  if (step === 0) {
    const presets = document.createElement('fieldset');
    const title = document.createElement('legend');
    title.textContent = 'Companion';
    presets.append(title);
    const grid = document.createElement('div');
    grid.className = 'preset-grid';
    for (const preset of PRESETS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'preset-card' + (pet.appearance.preset === preset.id ? ' selected' : '');
      b.setAttribute('aria-pressed', String(pet.appearance.preset === preset.id));
      const cv = document.createElement('canvas');
      cv.width = 120;
      cv.height = 110;
      cv.setAttribute('aria-hidden', 'true');
      const { name, ...cfg } = preset.cfg;
      drawPet(
        cv.getContext('2d'),
        { ...pet, appearance: { ...pet.appearance, studio: cfg } },
        { width: 120, height: 110, time: 0.5 },
      );
      const label = document.createElement('span');
      label.textContent = preset.title;
      b.append(cv, label);
      b.onclick = () => {
        usePreset(preset);
        markChanged();
        render();
      };
      grid.append(b);
    }
    presets.append(grid);
    $('fields').append(presets);
    const colors = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = 'Color';
    colors.append(legend);
    const swatches = document.createElement('div');
    swatches.className = 'swatch-row';
    for (const color of ['#F4DBB8', '#D4C3EB', '#B9D4C0', '#E7B5B2', '#B4CBDD', '#D6CFC4']) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className =
        'swatch' + (pet.appearance.bodyColor.toUpperCase() === color ? ' selected' : '');
      b.style.backgroundColor = color;
      b.setAttribute('aria-label', 'Coat ' + color);
      b.setAttribute('aria-pressed', String(pet.appearance.bodyColor.toUpperCase() === color));
      b.onclick = () => {
        pet.appearance.bodyColor = color;
        if (pet.appearance.studio) pet.appearance.studio.main = color;
        markChanged();
        render();
      };
      swatches.append(b);
    }
    const custom = document.createElement('input');
    custom.type = 'color';
    custom.className = 'custom-color';
    custom.value = pet.appearance.bodyColor;
    custom.setAttribute('aria-label', 'Custom coat color');
    custom.oninput = () => {
      pet.appearance.bodyColor = custom.value;
      if (pet.appearance.studio) pet.appearance.studio.main = custom.value;
      swatches.querySelectorAll('button').forEach((b) => {
        b.classList.remove('selected');
        b.setAttribute('aria-pressed', 'false');
      });
      markChanged();
    };
    swatches.append(custom);
    colors.append(swatches);
    $('fields').append(colors);
    if (pet.appearance.studio) {
      const category = CATS.find((c) => c.k === 'acc');
      const label = document.createElement('label');
      label.textContent = 'Accessory';
      const select = document.createElement('select');
      for (const [value, name] of category.o) select.add(new Option(name, value));
      select.value = pet.appearance.studio.acc;
      select.onchange = () => {
        pet.appearance.studio.acc = select.value;
        markChanged();
      };
      label.append(select);
      $('fields').append(label);
    } else {
      text(
        'Choose one of the five original companions to start customizing. Your previous pet is kept until you choose.',
      );
    }
  }
  if (step === 1) {
    field(
      'Personality',
      choices.personality,
      pet.behavior.personality,
      (v) => (pet.behavior.personality = v),
    );
    field('Voice', ['gentle'], pet.voice.preset, (v) => (pet.voice.preset = v));
    text(
      'Gentle English voice · Changes take effect in your next conversation. Audio preview is not available.',
    );
    input(
      'Energy',
      pet.behavior.energy,
      (v) => (pet.behavior.energy = Number(v)),
      'range',
    ).setAttribute('step', '.1');
    const range = $('fields').querySelector('input');
    range.min = 0;
    range.max = 1;
    range.value = pet.behavior.energy;
  }
  if (step === 2) {
    input('Companion name', pet.name, (v) => (pet.name = v));
    text('Your companion is an AI, made to help you enjoy your own world.');
  }
  if (step === 3) {
    text(
      devices.length
        ? `${devices.length} glasses connected. Saved changes sync automatically.`
        : 'Open FAMILIAR on your glasses, then enter the six-digit code shown there.',
    );
    let code = '';
    input('Pairing code', '', (v) => (code = v)).maxLength = 6;
    action('Connect glasses', async () => {
      await api('pairing/claim', { code });
      devices = await api('devices');
      notice('Connected. Your familiar is on its way.');
      render();
    });
    action('Disconnect glasses', async () => {
      await api('pairing/disconnect', {});
      ((devices = []), (green = false));
      render();
      notice('Disconnected.');
    });
    text('ENCOUNTERS · Invite someone you know. Room codes do not detect physical proximity.');
    const l = document.createElement('label'),
      c = document.createElement('input');
    c.type = 'checkbox';
    c.checked = pet.social.discoverable;
    c.onchange = async () => {
      pet.social.discoverable = c.checked;
      try {
        pet = await api('pets', validatePet(pet), 'PATCH');
      } catch (e) {
        notice(e.message);
      }
    };
    l.append(c, ' Allow encounter invitations');
    $('fields').append(l);
    let roomCode = '';
    input('Room code', '', (v) => (roomCode = v)).maxLength = 8;
    action('Invite a companion', async () => {
      room = await api('encounters', { action: 'create' });
      render();
    });
    action('Join room', async () => {
      room = await api('encounters', { action: 'join', code: roomCode.toUpperCase() });
      render();
    });
    if (room) {
      text(room.code, 'code');
      text('Encounter: ' + room.status);
      action('Accept encounter', async () => {
        room = await api('encounters', { action: 'accept', code: room.code });
        render();
      });
      action('End encounter', async () => {
        await api('encounters', { action: 'end', code: room.code });
        room = null;
        render();
      });
    }
    action('Back to appearance', () => {
      step = 0;
      render();
    });
  }
  updatePreview();
}
for (const [id, kind] of [
  ['demo-rain', 'rain'],
  ['demo-left', 'left'],
  ['demo-right', 'right'],
])
  $(id).onclick = () => {
    demo = { kind, start: performance.now() };
    setView(true);
  };
$('demo-stop').onclick = () => {
  demo = null;
  $('scene-message').textContent = '';
};
$('form').onsubmit = async (e) => {
  e.preventDefault();
  $('next').disabled = true;
  try {
    pet = await api('pets', validatePet(pet), 'PATCH');
    devices = await api('devices');
    $('save-state').textContent = 'All changes saved';
    notice(devices.length ? 'Saved · syncing to your glasses' : 'Saved · ready whenever you are');
    updatePreview();
  } catch (e) {
    notice(e.message);
  } finally {
    $('next').disabled = false;
  }
};
function setView(value) {
  green = value;
  document.querySelector('.preview-panel').classList.toggle('rokid', green);
  for (const [id, selected] of [
    ['view-color', !green],
    ['view-rokid', green],
  ]) {
    $(id).classList.toggle('selected', selected);
    $(id).setAttribute('aria-pressed', String(selected));
  }
  $('stage-hint').textContent = green
    ? 'Display preview · not a connected device'
    : 'Drag to turn · Made to be yours';
}
$('view-color').onclick = () => setView(false);
$('view-rokid').onclick = () => setView(true);
$('reset-view').onclick = () => (yaw = 0);
for (const s of states) $('animation').add(new Option(s, s));
const canvas = $('pet'),
  ctx = canvas.getContext('2d');
canvas.onpointerdown = (e) => {
  drag = e.clientX;
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove = (e) => {
  if (drag !== null) {
    yaw += (e.clientX - drag) * 0.015;
    drag = e.clientX;
  }
};
canvas.onpointerup = canvas.onpointercancel = () => (drag = null);
let last = 0;
function frame(t) {
  if (!document.hidden && t - last > 80) {
    last = t;
    const visitor =
      room?.status === 'active' ? room.participants.find((p) => p.petId !== pet.petId) : null;
    const scene = demo ? sceneFrame(demo.kind, (t - demo.start) / 1000) : null;
    if (scene?.done) {
      demo = null;
      $('scene-message').textContent = '';
      ctx.clearRect(0, 0, 640, 480);
      last = t;
      requestAnimationFrame(frame);
      return;
    }
    $('scene-message').textContent = scene
      ? [scene.arrow, scene.message].filter(Boolean).join(' ')
      : '';
    const displayPet =
      scene?.accessory && pet.appearance.studio
        ? {
            ...pet,
            appearance: {
              ...pet.appearance,
              studio: { ...pet.appearance.studio, acc: scene.accessory },
            },
          }
        : pet;
    drawPet(ctx, displayPet, {
      width: 640,
      height: 480,
      time: t / 1000,
      state: visitor ? 'encounter' : $('animation').value,
      yaw,
      level: Math.max(0, Math.sin(t / 140)) * 0.7,
      green,
      zoom: scene?.zoom || 1,
      shift: scene?.shift || 0,
      x: visitor ? 210 : 320,
      scale: visitor ? 100 : 125,
    });
    if (visitor)
      drawPet(ctx, visitor, {
        width: 640,
        height: 480,
        time: t / 1000,
        state: 'encounter',
        yaw: -0.3,
        x: 440,
        scale: 100,
        clear: false,
        green,
      });
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
setInterval(async () => {
  if (document.hidden || !room) return;
  try {
    room = await api('encounters', { action: 'get', code: room.code });
    if (step === 3 && !document.activeElement?.matches('input')) render();
  } catch {
    room = null;
    if (step === 3 && !document.activeElement?.matches('input')) render();
  }
}, 3000);
(async () => {
  try {
    const s = await api('status');
    $('mode').textContent = s.mode === 'LIVE' ? '● SERVER CONNECTED' : 'PREVIEW · NO VOICE';
    if (token) {
      try {
        pet = await api('pets');
      } catch (e) {
        if (!e.message.includes('reconnect')) throw e;
        token = null;
      }
    }
    if (!token) {
      const a = await api('users', {});
      token = a.token;
      pet = a.pet;
      usePreset(PRESETS[0]);
      localStorage.setItem('familiar-owner', token);
    }
    render();
  } catch (e) {
    notice(e.message);
  }
})();
render();
