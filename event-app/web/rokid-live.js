import { defaultPet } from '/shared/pet.js';
import { drawPet } from '/shared/renderer.js';
import { sceneFrame, idleFrame, sceneDuration } from '/shared/scenes.js';
import { createRainWatch } from '/shared/rain-watch.js';
import { createLiveHome } from '/shared/live-home.js';
const $ = (id) => document.getElementById(id),
  ctx = $('scene').getContext('2d');
let token = localStorage.getItem('familiar-owner'),
  scene = null,
  last = 0,
  mode = 'home';
async function api(path, body, signal) {
  if (!token) {
    const r = await fetch('/api/users', {
      method: 'POST',
      body: '{}',
      headers: { 'Content-Type': 'application/json' },
      signal,
    });
    const a = await r.json();
    if (!r.ok) throw Error(a.error);
    token = a.token;
    localStorage.setItem('familiar-owner', token);
  }
  const r = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
    signal,
  });
  const d = await r.json();
  if (!r.ok) throw Error(d.error || 'Server connection failed');
  return d;
}
const live = createLiveHome({
  api,
  geo: navigator.geolocation,
  onUpdate: (p) => {
    if (p.mode) mode = p.mode;
    if ('scene' in p) scene = p.scene;
    if (p.title) $('headline').textContent = p.title;
    if (p.message) $('description').textContent = p.message;
    if (p.detail) $('scene-description').textContent = p.detail;
    $('clock').hidden = mode !== 'home';
    $('route').hidden = true;
    $('scene-title').textContent =
      mode === 'navigation'
        ? 'Sports Complex Station · live walking navigation'
        : mode === 'weather'
          ? 'Current location · live weather'
          : 'Home with Nyangkku';
  },
});
for (const b of document.querySelectorAll('[data-scene]'))
  b.onclick = () => {
    document
      .querySelectorAll('[data-scene]')
      .forEach((el) => el.classList.toggle('active', el === b));
    const kind = b.dataset.scene;
    if (kind === 'home') live.home();
    else if (kind === 'rain') void live.weather();
    else if (kind === 'right') void live.navigate();
    else {
      live.stop();
      $('description').textContent = 'Start a live conversation with Talk on your glasses.';
    }
  };
let rainScene = null,
  rainNoticeTimer = null;
const rainWatch = createRainWatch({
  api,
  geo: navigator.geolocation,
  storage: localStorage,
  onStatus: (message) => {
    $('rain-status').textContent = message;
  },
  onAlert: (alert) => {
    rainScene = { kind: 'rain', start: Date.now() };
    $('bubble').textContent = alert.message;
    clearTimeout(rainNoticeTimer);
    rainNoticeTimer = setTimeout(
      () => {
        rainScene = null;
        $('bubble').textContent = '';
      },
      sceneDuration('rain') * 1000,
    );
  },
});
let paused = false;
document.addEventListener('visibilitychange', () => {
  paused = document.hidden;
  if (paused) {
    live.stop();
    rainWatch.stop();
    clearTimeout(rainNoticeTimer);
    rainScene = null;
    $('bubble').textContent = '';
  } else {
    live.home();
    rainWatch.start();
  }
});
window.addEventListener('pagehide', () => {
  live.stop();
  rainWatch.stop();
  clearTimeout(rainNoticeTimer);
});
function frame(t) {
  if (!paused && t - last > 90) {
    last = t;
    const currentScene = rainScene || scene;
    const event = currentScene
        ? sceneFrame(currentScene.kind, (Date.now() - currentScene.start) / 1000)
        : null,
      active = event && !event.done;
    $('clock').textContent = new Intl.DateTimeFormat('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
    const p =
      active && event.accessory
        ? {
            ...defaultPet,
            appearance: {
              ...defaultPet.appearance,
              studio: { ...defaultPet.appearance.studio, acc: event.accessory },
            },
          }
        : defaultPet;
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
live.home();
if (!document.hidden) rainWatch.start();
requestAnimationFrame(frame);
