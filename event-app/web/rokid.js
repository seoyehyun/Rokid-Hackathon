import { defaultPet } from '/shared/pet.js';
import { PRESETS } from '/shared/studio-engine.js';
import { drawPet } from '/shared/renderer.js';
import { sceneFrame, idleFrame } from '/shared/scenes.js';
const { name, ...studio } = PRESETS.find((p) => p.id === 'nyangkku').cfg;
const cat = {
  ...defaultPet,
  name,
  appearance: { ...defaultPet.appearance, preset: 'nyangkku', studio },
};
const $ = (id) => document.getElementById(id),
  ctx = $('scene').getContext('2d');
let kind = 'home',
  start = 0,
  last = 0;
const text = {
  home: ['Home with Nyangkku', 'Choose Weather or Navigate to see your companion in motion.'],
  rain: [
    'Nyangkku brings the forecast',
    'Approaches with an umbrella, then steps away. · Example alert',
  ],
  right: ['Nyangkku leads the way', 'Follows the arrow and runs ahead. · Example route'],
  chat: ['Here for a chat', 'Visual preview before a live voice connection.'],
};
for (const b of document.querySelectorAll('[data-scene]'))
  b.onclick = () => {
    kind = b.dataset.scene;
    start = performance.now();
    document
      .querySelectorAll('[data-scene]')
      .forEach((el) => el.classList.toggle('active', el === b));
    $('scene-title').textContent = text[kind]?.[0] || 'Nyangkku motion preview';
    $('scene-description').textContent =
      text[kind]?.[1] || 'Depth and gesture preview · not a live alert';
  };
function frame(t) {
  if (!document.hidden && t - last > 90) {
    last = t;
    const elapsed = (t - start) / 1000;
    const event = !['home', 'chat'].includes(kind) ? sceneFrame(kind, elapsed) : null;
    const active = event && !event.done;
    $('home-copy').hidden = kind === 'chat';
    $('route').hidden = !(kind === 'right' && active);
    $('bubble').textContent =
      kind === 'chat'
        ? 'What shall we talk about? · Preview'
        : active && event.accessory
          ? event.message
          : '';
    $('clock').textContent = new Intl.DateTimeFormat('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
    const p =
      active && event.accessory
        ? { ...cat, appearance: { ...cat.appearance, studio: { ...studio, acc: 'umbrella' } } }
        : cat;
    $('scene').classList.toggle('foreground', !!(active && event.foreground));
    if (active && event.visible === false) {
      ctx.clearRect(0, 0, 640, 400);
    } else
      drawPet(ctx, p, {
        width: 640,
        height: 400,
        time: t / 1000,
        green: true,
        ...(active ? event : idleFrame(t / 1000)),
      });
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
