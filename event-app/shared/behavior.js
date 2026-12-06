// AI chooses bounded intentions; this controller owns continuous screen-space motion.
const actions = ['approach', 'retreat', 'open_umbrella', 'close_umbrella', 'wait', 'picnic'];
const numeric = [
  'zoom',
  'shift',
  'lift',
  'yaw',
  'umbrellaOpen',
  'umbrellaRaise',
  'matOpen',
  'restAmount',
];
const smooth = (t) => {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
};
export function createBehavior({ now = Date.now } = {}) {
  let transition = null,
    revision = 0;
  function frame(at = now()) {
    if (!transition) return null;
    const { from, to, start, duration, action } = transition;
    const progress = Math.min(1, Math.max(0, (at - start) / duration));
    const f = { ...to, visible: true, done: false, foreground: true };
    for (const k of numeric) f[k] = from[k] + (to[k] - from[k]) * smooth(progress);
    f.state = progress < 1 && ['approach', 'retreat'].includes(action) ? 'walking' : 'idle';
    f.phase = progress < 1 ? action : action === 'wait' ? 'Waiting here' : 'Ready';
    return f;
  }
  return {
    frame,
    get active() {
      return !!transition;
    },
    reset() {
      transition = null;
      revision++;
    },
    command(action, fallback = {}) {
      if (!actions.includes(action)) throw Error('Unsupported companion action');
      const at = now();
      const current = frame(at) || fallback;
      const from = {
        zoom: 0.45,
        shift: 0.27,
        lift: 0,
        yaw: 0,
        umbrellaOpen: 0,
        umbrellaRaise: 0,
        matOpen: 0,
        restAmount: 0,
        ...current,
      };
      for (const k of numeric) if (!Number.isFinite(from[k])) from[k] = 0;
      const to = { ...from };
      let duration = 450;
      if (action === 'approach') {
        to.zoom = 0.92;
        to.shift = 0.06;
        to.yaw = 0;
        duration = 4800;
      }
      if (action === 'retreat') {
        to.zoom = 0.3;
        to.shift = 0.3;
        to.yaw = 0;
        duration = 5600;
      }
      if (action === 'open_umbrella' || action === 'close_umbrella') {
        to.accessory = 'umbrella';
        to.umbrellaOpen = action === 'open_umbrella' ? 1 : 0;
        to.umbrellaRaise = to.umbrellaOpen;
        duration = 2400;
      }
      if (action === 'picnic') {
        to.accessory = 'none';
        to.umbrellaOpen = 0;
        to.umbrellaRaise = 0;
        to.matOpen = 1;
        to.restAmount = 1;
        duration = 4200;
      }
      if (['approach', 'retreat', 'open_umbrella'].includes(action)) {
        to.matOpen = 0;
        to.restAmount = 0;
      }
      // Wait freezes position and also cancels an in-progress umbrella transition.
      transition = { from, to, start: at, duration, action };
      return {
        accepted: true,
        action,
        revision: ++revision,
        status: 'started',
        position: { zoom: from.zoom, shift: from.shift },
        instruction:
          'Acknowledge briefly in English. Do not claim completion yet. Stay here until another command.',
      };
    },
  };
}
export function createBehaviorTool({ controller, currentFrame, onAction = () => {} }) {
  return {
    name: 'controlCompanion',
    description:
      'Control Nyangkku physical behavior on screen. Use for natural Korean or English movement, umbrella and stop/wait requests: 가까이 와=approach, 멀리 가=retreat, 우산 펴=open_umbrella, 우산 접어=close_umbrella, 거기서 기다려/멈춰=wait. picnic unrolls a picnic mat and settles down to rest. For weather-based outing suggestions FIRST call getCurrentWeather; use picnic only if the live result supports an outdoor break. Never invent a forecast. Explicit picnic requests can use this action directly. Each call interrupts the previous action from its current pose. Wait holds current position indefinitely. Umbrella commands preserve position. Do not call weather just to open an umbrella. Call this tool before claiming to act.',
    parameters: {
      type: 'object',
      properties: { action: { type: 'string', enum: actions } },
      required: ['action'],
      additionalProperties: false,
    },
    async execute({ action }, { signal } = {}) {
      if (signal?.aborted) throw Error('Cancelled');
      const result = controller.command(action, currentFrame());
      onAction(result);
      return result;
    },
  };
}
