export const destination = {
  name: '서울 종합운동장역',
  latitude: 37.5113357,
  longitude: 127.0763422,
  address: '서울특별시 송파구 올림픽로 종합운동장역',
};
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
  if (type === 'arrive') return { arrow: '◎', text: '목적지 도착', kind: 'home' };
  if (mod.includes('uturn')) return { arrow: '↶', text: '뒤로 돌아가세요', kind: 'left' };
  if (mod.includes('left')) return { arrow: '←', text: '왼쪽으로 가세요', kind: 'left' };
  if (mod.includes('right')) return { arrow: '→', text: '오른쪽으로 가세요', kind: 'right' };
  return { arrow: '↑', text: '앞으로 가세요', kind: 'forward' };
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
      text: '종합운동장역에 도착했어요.',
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
    text: toTurn < 100 ? `${toTurn}m 뒤 ${cue.text}` : `${toTurn}m 직진하세요`,
    street: route.steps[index]?.name || '',
  };
}
export function weatherSummary(data, now = Date.now()) {
  const c = data.current,
    h = data.hourly;
  if (!c || !Number.isFinite(c.temperature_2m) || !Array.isArray(h?.time))
    throw Error('날씨 응답을 확인할 수 없어요');
  const future = h.time
    .map((time, i) => ({ time, probability: h.precipitation_probability[i], rain: h.rain[i] }))
    .filter((x) => x.time * 1000 >= now - 3600000 && x.time * 1000 <= now + 3 * 3600000);
  if (!future.length || !Number.isFinite(c.time) || Math.abs(c.time * 1000 - now) > 3 * 3600000)
    throw Error('최신 날씨가 아니에요');
  const wet = future.find(
    (x) => Number.isFinite(x.probability) && x.probability >= 60 && x.rain > 0,
  );
  const probability = Math.max(
    0,
    ...future.map((x) => (Number.isFinite(x.probability) ? x.probability : 0)),
  );
  const rainNow = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99].includes(
    c.weather_code,
  );
  const message = rainNow
    ? '현재 비 예보가 있어요. 우산 챙겨요.'
    : wet
      ? `3시간 내 비 확률 ${wet.probability}%. 우산 챙겨요.`
      : `${Math.round(c.temperature_2m)}° · 3시간 내 강수 확률 ${probability}%`;
  return {
    temperature: c.temperature_2m,
    probability,
    rainSoon: rainNow || !!wet,
    message,
    observedAt: c.time * 1000,
    fetchedAt: now,
    source: 'Open-Meteo',
  };
}
