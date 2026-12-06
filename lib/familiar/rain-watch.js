// Foreground-only monitoring. A forecast is probabilistic, never a guaranteed rain alarm.
export function rainAlert(data, now) {
  const at = data?.rainExpectedAt;
  if (
    !Number.isFinite(at) ||
    at <= now ||
    at > now + 3600000 ||
    !Number.isFinite(data.observedAt) ||
    Math.abs(now - data.observedAt) > 3 * 3600000 ||
    !Number.isFinite(data.rainProbability) ||
    data.rainProbability < 60 ||
    !(data.expectedRain > 0)
  )
    return null;
  return {
    key: String(at),
    expectedAt: at,
    probability: data.rainProbability,
    message: `Rain likely within an hour (${data.rainProbability}%). Bring an umbrella!`,
  };
}
export function createRainWatch({
  geo,
  api,
  onAlert,
  onStatus = () => {},
  storage,
  now = Date.now,
  schedule = setTimeout,
  cancel = clearTimeout,
  interval = 600000,
}) {
  let active = false,
    epoch = 0,
    timer = null,
    controller = null,
    record = null;
  try {
    record = JSON.parse(storage?.getItem('familiar-rain-alert') || 'null');
  } catch {}
  const state = (message) => {
    if (active) onStatus(message);
  };
  function position() {
    return new Promise((resolve, reject) => {
      if (!geo) {
        reject(Error('Rain watch needs location access'));
        return;
      }
      geo.getCurrentPosition(
        (p) => {
          if (
            !Number.isFinite(p.coords.latitude) ||
            !Number.isFinite(p.coords.longitude) ||
            !Number.isFinite(p.timestamp) ||
            Math.abs(now() - p.timestamp) > 300000 ||
            p.coords.accuracy > 1000
          ) {
            reject(Error('Rain watch: waiting for a fresh location'));
            return;
          }
          resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude });
        },
        (e) =>
          reject(
            Error(
              e.code === 1
                ? 'Rain watch: allow location access'
                : 'Rain watch: location unavailable',
            ),
          ),
        { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 },
      );
    });
  }
  async function check(id) {
    controller = new AbortController();
    const current = controller;
    try {
      state('Rain watch: checking forecast');
      const location = await position();
      if (!active || id !== epoch) return;
      const data = await api('weather', location, current.signal);
      if (!active || id !== epoch) return;
      const alert = rainAlert(data, now());
      if (alert && (!record || (record.key !== alert.key && now() - record.sentAt >= 3600000))) {
        onAlert(alert);
        record = { key: alert.key, sentAt: now() };
        try {
          storage?.setItem('familiar-rain-alert', JSON.stringify(record));
        } catch {}
      }
      state(alert ? 'Rain watch on · umbrella recommended' : 'Rain watch on · no rain alert');
    } catch (e) {
      if (active && id === epoch && e.name !== 'AbortError')
        state(e.message || 'Rain watch: retrying later');
    } finally {
      if (controller === current) controller = null;
      if (active && id === epoch) timer = schedule(() => void check(id), interval);
    }
  }
  return {
    start() {
      if (active) return;
      active = true;
      const id = ++epoch;
      void check(id);
    },
    stop() {
      active = false;
      epoch++;
      if (timer !== null) cancel(timer);
      timer = null;
      controller?.abort();
      controller = null;
    },
  };
}
