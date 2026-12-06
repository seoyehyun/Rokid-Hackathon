import { request } from 'node:https';
import { destination as defaultDestination, distance, findDestination, weatherSummary } from '../../shared/travel.js';
const fail = (status, message) => {
  throw Object.assign(Error(message), { status });
};
export function coordinates(body) {
  const { latitude, longitude } = body;
  if (
    !Number.isFinite(latitude) ||
    Math.abs(latitude) > 90 ||
    !Number.isFinite(longitude) ||
    Math.abs(longitude) > 180
  )
    fail(400, 'A valid current location is required.');
  return { latitude, longitude };
}
// The venue network has no usable IPv6 route. Scope IPv4 selection to these provider calls.
function providerFetch(url, options) {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      { family: 4, headers: options.headers, signal: options.signal },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
          if (body.length > 2_000_000) req.destroy(Error('Response too large'));
        });
        res.on('error', reject);
        res.on('end', () =>
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 300,
            json: async () => JSON.parse(body),
          }),
        );
      },
    );
    req.on('error', reject);
    req.end();
  });
}
export function createTravelService({ fetcher = providerFetch, now = Date.now } = {}) {
  const cache = new Map();
  let nextRoute = 0;
  async function get(url) {
    try {
      const r = await fetcher(url, {
        headers: {
          'User-Agent': 'FAMILIAR-Hackathon/0.1 (https://github.com/seoyehyun/Rokid-Hachathon)',
        },
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) throw Error();
      return await r.json();
    } catch {
      fail(502, 'Cannot reach the provider. Please try again shortly.');
    }
  }
  return {
    async weather(body) {
      const p = coordinates(body),
        key = `w:${p.latitude.toFixed(2)},${p.longitude.toFixed(2)}`;
      if (cache.get(key)?.until > now()) return cache.get(key).data;
      const url = new URL('https://api.open-meteo.com/v1/forecast');
      url.search = new URLSearchParams({
        ...p,
        current: 'temperature_2m,weather_code,precipitation',
        hourly: 'precipitation_probability,rain',
        forecast_hours: '4',
        timezone: 'Asia/Seoul',
        timeformat: 'unixtime',
      });
      let data;
      try {
        data = weatherSummary(await get(url), now());
      } catch (e) {
        if (e.status) throw e;
        fail(502, e.message);
      }
      if (cache.size > 200) cache.clear();
      cache.set(key, { data, until: now() + 600000 });
      return data;
    },
    async route(body) {
      const p = coordinates(body);
      const destination = findDestination(body.destinationId ?? defaultDestination.id);
      if (!destination) fail(400, 'Unknown destination.');
      if (distance(p, destination) > 30000)
        fail(400, `Start walking navigation within 30 km of ${destination.short}.`);
      const key = `r:${destination.id}:${p.latitude.toFixed(4)},${p.longitude.toFixed(4)}`;
      if (cache.get(key)?.until > now()) return cache.get(key).data;
      if (now() < nextRoute) fail(429, 'Checking the route. Please try again shortly.');
      nextRoute = now() + 1100;
      const url = `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${p.longitude},${p.latitude};${destination.longitude},${destination.latitude}?steps=true&overview=full&geometries=geojson`;
      const response = await get(url),
        route = response.routes?.[0];
      if (response.code !== 'Ok' || !route?.geometry?.coordinates?.length)
        fail(502, 'No walking route was found.');
      if (response.waypoints?.[0]?.distance > 150 || response.waypoints?.[1]?.distance > 150)
        fail(502, 'This location cannot be connected to a walking path.');
      const data = {
        destination,
        geometry: route.geometry.coordinates,
        distance: route.distance,
        duration: route.duration,
        steps: route.legs.flatMap((l) =>
          l.steps.map((s) => ({
            distance: s.distance,
            name: s.name || '',
            type: s.maneuver.type,
            modifier: s.maneuver.modifier || '',
            location: s.maneuver.location,
          })),
        ),
        source: 'OpenStreetMap · FOSSGIS / OSRM',
        fetchedAt: now(),
      };
      cache.set(key, { data, until: now() + 180000 });
      return data;
    },
  };
}
