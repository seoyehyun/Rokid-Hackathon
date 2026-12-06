// Screen-space depth choreography, shared by AIUI and the explicitly labelled demo.
const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => {
  x = clamp(x);
  return x * x * (3 - 2 * x);
};
const mix = (a, b, t) => a + (b - a) * ease(t);
export const sceneKinds = [
  'greeting',
  'rain',
  'sunny',
  'left',
  'right',
  'forward',
  'arrived',
  'peek',
  'jump',
  'sleep',
  'wave',
];
export function sceneFrame(kind, elapsed) {
  const t = Math.max(0, Number.isFinite(elapsed) ? elapsed : 0);
  const base = {
    visible: true,
    done: false,
    zoom: 0.48,
    shift: 0.27,
    lift: 0,
    yaw: 0,
    state: 'idle',
    foreground: false,
    message: '',
    arrow: '',
  };
  if (t >= 9) return { ...base, visible: false, done: true };
  const near = ease((t - 0.4) / 2),
    leave = ease((t - 5.2) / 3.3);
  if (['left', 'right', 'forward'].includes(kind)) {
    const dir = kind === 'left' ? -1 : kind === 'right' ? 1 : 0;
    return {
      ...base,
      zoom: t < 2 ? mix(0.45, 1.35, t / 2) : mix(1.35, 0.06, (t - 3) / 5),
      shift: t < 2 ? mix(0.27, -0.08, t / 2) : mix(-0.08, dir * 0.48, (t - 3) / 5),
      lift: t > 3 ? -0.22 * leave : 0,
      yaw: t < 3 ? dir * 0.4 : mix(dir * 0.4, Math.PI + dir * 0.4, (t - 3) / 1.5),
      state: t < 2 ? 'running' : t < 3 ? 'wave' : 'running',
      foreground: t < 4,
      arrow: dir < 0 ? '←' : dir > 0 ? '→' : '↑',
      message: t < 3 ? 'Follow me!' : '',
    };
  }
  if (kind === 'rain' || kind === 'sunny' || kind === 'greeting')
    return {
      ...base,
      zoom: mix(0.14, 1.65, near) * (1 - 0.92 * leave),
      shift: mix(0.35, -0.16, near) + 0.5 * leave,
      lift: -0.12 * leave,
      yaw: leave * Math.PI,
      state: t < 2.5 || t > 5.2 ? 'running' : kind === 'greeting' ? 'wave' : 'listening',
      foreground: t > 1.3 && t < 6,
      accessory: kind === 'rain' ? 'umbrella' : undefined,
      message:
        t > 2.5 && t < 5.2
          ? kind === 'rain'
            ? 'Bring an umbrella!'
            : kind === 'sunny'
              ? 'Here is your weather.'
              : 'Hi! Let us go.'
          : '',
    };
  if (kind === 'peek')
    return {
      ...base,
      zoom: 0.9,
      shift: mix(0.7, 0.22, t / 2) + 0.48 * leave,
      yaw: -0.5,
      state: 'peek',
      foreground: true,
    };
  if (kind === 'sleep') return { ...base, state: 'sleeping', zoom: 0.4, yaw: -0.3 };
  if (kind === 'jump' || kind === 'arrived')
    return {
      ...base,
      zoom: mix(0.45, 0.95, t / 1.5),
      shift: mix(0.27, 0, t / 1.5),
      state: t < 5 ? 'jump' : 'wave',
      foreground: true,
      message: kind === 'arrived' ? 'We have arrived!' : '',
    };
  return { ...base, zoom: 0.65, shift: 0.12, state: 'wave', foreground: true };
}
export function idleFrame(time) {
  const phase = ((time % 36) + 36) % 36;
  return {
    zoom: 0.45,
    shift: 0.27,
    lift: 0,
    yaw: phase < 8 ? Math.sin(time * 0.6) * 0.4 : 0,
    state:
      phase < 8
        ? 'looking'
        : phase < 12
          ? 'grooming'
          : phase < 17
            ? 'wave'
            : phase < 22
              ? 'stretch'
              : phase < 29
                ? 'sleeping'
                : 'idle',
    foreground: false,
  };
}
