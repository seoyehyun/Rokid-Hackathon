// Preset walking destinations. The server only accepts these ids (never client-supplied coordinates).
export const destinations = [
  {
    id: 'sports-complex',
    name: 'Sports Complex Station (Seoul)',
    short: 'Sports Complex Station',
    latitude: 37.5113357,
    longitude: 127.0763422,
    address: 'Sports Complex Station, Olympic-ro, Songpa-gu, Seoul',
  },
  {
    id: 'seoul-station',
    name: 'Seoul Station',
    short: 'Seoul Station',
    latitude: 37.5546788,
    longitude: 126.9706069,
    address: 'Seoul Station, 405 Hangang-daero, Jung-gu, Seoul',
  },
];
export const destination = destinations[0];
// Free-form destination (e.g. found by voice search): validated, never trusted blindly.
export function customDestination(input) {
  if (!input || typeof input !== 'object') return null;
  const { latitude, longitude } = input;
  const clean = (v, max) =>
    typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
  const name = clean(input.name, 60);
  if (
    !name ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < 33 ||
    latitude > 39 ||
    longitude < 124 ||
    longitude > 132
  )
    return null;
  return { id: 'custom', name, short: name, latitude, longitude, address: clean(input.address, 120) || name };
}
// A preset id (string), a free-form destination object, or nothing (the default preset).
export const findDestination = (arg) =>
  arg == null
    ? destination
    : typeof arg === 'object'
      ? customDestination(arg)
      : destinations.find((d) => d.id === arg) || null;
export function distance(a, b) {
  const r = Math.PI / 180,
    p = a.latitude * r,
    q = b.latitude * r,
    d = (b.latitude - a.latitude) * r,
    l = (b.longitude - a.longitude) * r;
  return (
    12742000 *
    Math.asin(
      Math.min(
        1,
        Math.sqrt(Math.sin(d / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin(l / 2) ** 2),
      ),
    )
  );
}
export function direction(step) {
  const type = step?.type,
    mod = step?.modifier || '';
  if (type === 'arrive') return { arrow: '◎', text: 'You have arrived', kind: 'home' };
  if (mod.includes('uturn')) return { arrow: '↶', text: 'Turn around', kind: 'uturn' };
  if (mod.includes('left')) return { arrow: '←', text: 'Turn left', kind: 'left' };
  if (mod.includes('right')) return { arrow: '→', text: 'Turn right', kind: 'right' };
  return { arrow: '↑', text: 'Continue straight', kind: 'forward' };
}
export function routeProgress(route, position) {
  const point = position.coords || position;
  if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude))
    return { unreliable: true };
  const accuracy = point.accuracy ?? 0;
  if (!Number.isFinite(accuracy) || accuracy > 70) return { unreliable: true };
  const points = route.geometry;
  let best = Infinity,
    along = 0,
    total = 0;
  const k = 111195,
    cos = Math.cos((point.latitude * Math.PI) / 180);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const ax = (a[0] - point.longitude) * k * cos,
      ay = (a[1] - point.latitude) * k,
      bx = (b[0] - point.longitude) * k * cos,
      by = (b[1] - point.latitude) * k;
    const dx = bx - ax,
      dy = by - ay,
      len = Math.hypot(dx, dy);
    const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (len * len))) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < best) {
      best = d;
      along = total + len * t;
    }
    total += len;
  }
  const end = points[points.length - 1];
  const arrival = distance(point, { latitude: end[1], longitude: end[0] }) < 18 && accuracy <= 30;
  if (arrival)
    return {
      arrived: true,
      remaining: 0,
      arrow: '◎',
      text: `You have arrived at ${route.destination?.short ?? destination.short}.`,
      kind: 'home',
    };
  let sum = 0,
    index = 0;
  for (let i = 0; i < route.steps.length; i++) {
    sum += route.steps[i].distance;
    if (sum > along + 5) {
      index = i;
      break;
    }
  }
  const next = route.steps[Math.min(index + 1, route.steps.length - 1)];
  const toTurn = Math.max(0, Math.round(sum - along));
  const cue = direction(toTurn < 100 ? next : { modifier: 'straight' });
  return {
    ...cue,
    index,
    remaining: Math.max(0, Math.round(total - along)),
    toTurn,
    offRoute: best > Math.max(35, accuracy * 2),
    text: toTurn < 100 ? `In ${toTurn} m, ${cue.text}` : `Continue straight for ${toTurn} m`,
    street: route.steps[index]?.name || '',
  };
}
export function weatherSummary(data, now = Date.now()) {
  const c = data.current,
    h = data.hourly;
  if (!c || !Number.isFinite(c.temperature_2m) || !Array.isArray(h?.time))
    throw Error('Invalid weather response');
  const future = h.time
    .map((time, i) => ({ time, probability: h.precipitation_probability[i], rain: h.rain[i] }))
    .filter((x) => x.time * 1000 >= now - 3600000 && x.time * 1000 <= now + 3 * 3600000);
  if (!future.length || !Number.isFinite(c.time) || Math.abs(c.time * 1000 - now) > 3 * 3600000)
    throw Error('Weather data is out of date');
  const wet = future.find(
    (x) => Number.isFinite(x.probability) && x.probability >= 60 && x.rain > 0,
  );
  const upcoming = future.find(
    (x) =>
      x.time * 1000 > now && Number.isFinite(x.probability) && x.probability >= 60 && x.rain > 0,
  );
  const probability = Math.max(
    0,
    ...future.map((x) => (Number.isFinite(x.probability) ? x.probability : 0)),
  );
  const rainNow = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99].includes(
    c.weather_code,
  );
  const message = rainNow
    ? 'Rain is forecast now. Bring an umbrella.'
    : wet
      ? `${wet.probability}% chance of rain in 3 hours. Bring an umbrella.`
      : `${Math.round(c.temperature_2m)}° · ${probability}% rain chance in 3 hours`;
  return {
    rainExpectedAt: upcoming ? upcoming.time * 1000 : null,
    rainProbability: upcoming?.probability ?? 0,
    expectedRain: upcoming?.rain ?? 0,
    temperature: c.temperature_2m,
    probability,
    rainSoon: rainNow || !!wet,
    message,
    observedAt: c.time * 1000,
    fetchedAt: now,
    source: 'Open-Meteo',
  };
}
