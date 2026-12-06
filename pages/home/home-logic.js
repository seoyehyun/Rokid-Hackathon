// Pure helpers for the home screen (testable in Node).
export const W = 480;
export const H = 352;
export const SRC_W = 448; // character canvas source size (64 cols * 7px)
export const SRC_H = 216; // 18 rows * 12px
const FOCAL = 3; // perspective: scale = FOCAL / (FOCAL + z)

export const TILES = [
  { id: 'route', label: '길안내', icon: '/assets/nav.svg', url: '' },
  { id: 'weather', label: '날씨', icon: '/assets/weather.svg', url: '' },
  { id: 'agenda', label: '일정', icon: '/assets/calendar.svg', url: '' },
  { id: 'chat', label: '대화', icon: '/assets/chat.svg', url: '/pages/call/index' },
];

export function clockText(d) {
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

// Perspective scale for depth z (0 = near, larger = farther), clamped for legibility.
export function depthScale(z) {
  return Math.max(0.3, Math.min(0.85, FOCAL / (FOCAL + z) * 0.85));
}

// Next wander target inside the screen; deeper (smaller) targets sit higher, like a floor plane.
export function pickTarget(rand = Math.random) {
  const z = rand() * 2.2;
  const s = depthScale(z);
  const w = SRC_W * s;
  const h = SRC_H * s;
  const x = rand() * (W - w);
  const floorY = 150 + (1 - s) * -40; // far things sit higher
  const y = Math.max(30, Math.min(H - h, floorY + rand() * 60 - 30));
  return { x, y, z };
}

