import { routeProgress, destination } from './travel.js';
export function createLiveHome({ api, geo, onUpdate, now = Date.now }) {
  let generation = 0,
    watch = null,
    controller = null,
    route = null,
    lastReroute = 0,
    mode = 'home';
  const emit = (p) => onUpdate(p);
  function stop() {
    generation++;
    controller?.abort();
    controller = null;
    if (watch !== null) {
      geo?.clearWatch(watch);
      watch = null;
      route = null;
    }
    route = null;
  }
  function location() {
    return new Promise((resolve, reject) => {
      if (!geo) {
        reject(Error('Location is unavailable on this device.'));
        return;
      }
      geo.getCurrentPosition(
        (p) => {
          if (p.coords.accuracy > 70) {
            reject(Error('Location accuracy is low. Try again outdoors.'));
            return;
          }
          resolve(p);
        },
        (e) =>
          reject(
            Error(
              e.code === 1
                ? 'Please allow location access.'
                : e.code === 3
                  ? 'Location request timed out.'
                  : 'Unable to determine your location.',
            ),
          ),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 },
      );
    });
  }
  const body = (p) => ({ latitude: p.coords.latitude, longitude: p.coords.longitude });
  const error = (e, id) => {
    if (id === generation && e.name !== 'AbortError')
      emit({ busy: false, message: e.message, error: true, scene: null, arrow: '' });
  };
  return {
    home() {
      stop();
      mode = 'home';
      emit({
        mode,
        busy: false,
        error: false,
        title: 'Where shall we go?',
        message: 'Nyangkku is here to help.',
        detail: 'Weather · Walk to Sports Complex Station',
        scene: null,
        arrow: '',
      });
    },
    async weather() {
      stop();
      mode = 'weather';
      const id = generation;
      controller = new AbortController();
      emit({
        mode,
        busy: true,
        error: false,
        title: 'Local weather',
        message: 'Finding your location…',
        detail: 'Open-Meteo forecast · current location',
        scene: null,
        arrow: '',
      });
      try {
        const p = await location();
        if (id !== generation) return;
        const data = await api('weather', body(p), controller.signal);
        if (id !== generation) return;
        emit({
          busy: false,
          title: `${Math.round(data.temperature)}° · Current location`,
          message: data.message,
          detail: 'Open-Meteo · Current forecast',
          scene: { kind: data.rainSoon ? 'rain' : 'sunny', start: now(), message: data.message },
        });
      } catch (e) {
        error(e, id);
      }
    },
    async navigate() {
      stop();
      mode = 'navigation';
      const id = generation;
      controller = new AbortController();
      emit({
        mode,
        busy: true,
        error: false,
        title: destination.name,
        message: 'Finding a walking route…',
        detail: 'OpenStreetMap · current location',
        scene: null,
        arrow: '',
      });
      try {
        const p = await location();
        if (id !== generation) return;
        route = await api('route', body(p), controller.signal);
        if (id !== generation) return;
        lastReroute = now();
        let lastIndex = -1;
        let routing = false;
        const update = async (pos) => {
          if (id !== generation || !route) return;
          if (now() - pos.timestamp > 30000) {
            emit({
              message: 'Location is out of date. Refresh your position.',
              arrow: '',
              scene: null,
            });
            return;
          }
          const progress = routeProgress(route, pos);
          if (progress.unreliable) {
            emit({
              message: 'Low location accuracy. Pause to check your position.',
              arrow: '',
              scene: null,
            });
            return;
          }
          if (progress.offRoute) {
            emit({
              busy: false,
              message: 'Off route. Move to the nearest walking path.',
              arrow: '',
              scene: null,
            });
            if (!routing && now() - lastReroute > 30000) {
              routing = true;
              lastReroute = now();
              try {
                const next = await api('route', body(pos), controller.signal);
                if (id === generation) {
                  route = next;
                  lastIndex = -1;
                  await update(pos);
                }
              } catch (e) {
                error(e, id);
              } finally {
                routing = false;
              }
            }
            return;
          }
          const changed = lastIndex !== progress.index;
          lastIndex = progress.index;
          emit({
            busy: false,
            error: false,
            message: progress.text,
            arrow: progress.arrow,
            detail: progress.arrived
              ? 'Arrived · OpenStreetMap'
              : `${progress.remaining}m remaining · ${Math.max(1, Math.round(progress.remaining / 1.25 / 60))} min · OSM`,
            ...(changed
              ? {
                  scene: {
                    kind: progress.arrived ? 'arrived' : progress.kind,
                    start: now(),
                    message: progress.text,
                  },
                }
              : {}),
          });
          if (progress.arrived) {
            if (watch !== null) geo.clearWatch(watch);
            watch = null;
            route = null;
          }
        };
        await update(p);
        if (id !== generation || !route) return;
        watch = geo.watchPosition(
          (pos) => void update(pos),
          (e) => {
            if (id === generation) {
              emit({
                message:
                  e.code === 1
                    ? 'Location permission was revoked.'
                    : 'Waiting for a location signal.',
                arrow: '',
                scene: null,
              });
            }
          },
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 3000 },
        );
      } catch (e) {
        error(e, id);
      }
    },
    stop,
    get mode() {
      return mode;
    },
  };
}
