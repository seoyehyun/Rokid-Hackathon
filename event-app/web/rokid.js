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
  home: ['냥꾸가 함께 있는 홈', '날씨·길안내를 눌러 펫의 움직임을 확인해 보세요.'],
  rain: ['비 소식을 전하는 냥꾸', '우산을 들고 다가와 알려준 뒤, 다시 물러납니다. · 예시 알림'],
  right: ['앞장서는 냥꾸', '화살표 방향으로 먼저 움직여 길을 안내합니다. · 예시 경로'],
  chat: ['대화할 때도 곁에', '실제 음성 연결 전의 화면 컨셉입니다.'],
};
for (const b of document.querySelectorAll('[data-scene]'))
  b.onclick = () => {
    kind = b.dataset.scene;
    start = performance.now();
    document
      .querySelectorAll('[data-scene]')
      .forEach((el) => el.classList.toggle('active', el === b));
    $('scene-title').textContent = text[kind]?.[0] || '냥꾸 동작 미리보기';
    $('scene-description').textContent = text[kind]?.[1] || '원근감·몸짓 예시 · 실제 알림 아님';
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
        ? '무슨 이야기를 해볼까요? · 미리보기'
        : active && event.accessory
          ? event.message
          : '';
    $('clock').textContent = new Intl.DateTimeFormat('ko-KR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
    const p =
      active && event.accessory
        ? { ...cat, appearance: { ...cat.appearance, studio: { ...studio, acc: 'umbrella' } } }
        : cat;
    $('scene').classList.toggle('foreground', !!(active && event.foreground));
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
