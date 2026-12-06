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
export const sceneDuration = (kind) =>
  kind === 'rain' ? 28 : ['left', 'right', 'forward'].includes(kind) ? 20 : 9;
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
  if (t >= sceneDuration(kind)) return { ...base, visible: false, done: true };
  if (kind === 'rain') {
    return {
      ...base,
      visible: t < 25,
      accessory: 'umbrella',
      umbrellaOpen: ease((t - 7) / 2.4),
      umbrellaRaise: ease((t - 6) / 2.5),
      zoom: t < 19 ? mix(0.22, 0.92, (t - 1) / 6) : mix(0.92, 0.025, (t - 19) / 6),
      shift: t < 19 ? mix(0.28, 0.08, (t - 1) / 6) : mix(0.08, 0.4, (t - 19) / 6),
      lift: 0,
      yaw: t < 17 ? Math.sin(t * 0.45) * 0.025 : mix(0, Math.PI, (t - 17) / 2),
      state: (t >= 1 && t < 7) || (t >= 19 && t < 25) ? 'walking' : 'listening',
      foreground: t >= 5 && t < 21,
      message: t >= 9.4 && t < 17 ? 'It might rain soon. Take an umbrella.' : '',
      phase:
        t < 1
          ? 'Noticing you'
          : t < 7
            ? 'Carrying a folded umbrella'
            : t < 9.4
              ? 'Opening the umbrella'
              : t < 17
                ? 'It might rain soon'
                : t < 19
                  ? 'Turning to leave'
                  : t < 25
                    ? 'Walking away'
                    : 'See you soon',
    };
  }

  const near = ease((t - 0.4) / 2),
    leave = ease((t - 5.2) / 3.3);
  if (['left', 'right', 'forward'].includes(kind)) {
    const dir = kind === 'left' ? -1 : kind === 'right' ? 1 : 0;
    return {
      ...base,
      visible: t < 18,
      zoom: t < 6 ? mix(0.45, 1.0, t / 4) : mix(1.0, 0.035, (t - 8) / 10),
      shift: t < 6 ? mix(0.27, -0.04, t / 4) : mix(-0.04, dir * 0.48, (t - 8) / 10),
      lift: -0.18 * ease((t - 8) / 10),
      yaw: t < 6 ? dir * 0.3 : mix(dir * 0.3, Math.PI + dir * 0.3, (t - 6) / 2),
      state: t < 4 || t >= 8 ? 'walking' : 'listening',
      foreground: t < 10,
      arrow: dir < 0 ? '←' : dir > 0 ? '→' : '↑',
      message: t >= 4 && t < 8 ? 'This way. I am with you.' : '',
    };
  }
  if (kind === 'rain' || kind === 'sunny' || kind === 'greeting')
    return {
      ...base,
      zoom: mix(0.22, 0.92, near) * (1 - 0.92 * leave),
      shift: mix(0.35, -0.16, near) + 0.5 * leave,
      lift: -0.12 * leave,
      yaw: leave * Math.PI,
      state: t < 2.5 || t > 5.2 ? 'walking' : kind === 'greeting' ? 'wave' : 'listening',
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
  const phase = ((time % 48) + 48) % 48;
  return {
    zoom: 0.45,
    shift: 0.27,
    lift: 0,
    yaw:
      Math.sin(time * 0.23) * 0.1 +
      (phase > 19 && phase < 25 ? Math.sin(((phase - 19) / 6) * Math.PI) * 0.18 : 0),
    state: phase > 32 && phase < 36 ? 'grooming' : 'idle',
    foreground: false,
  };
}
