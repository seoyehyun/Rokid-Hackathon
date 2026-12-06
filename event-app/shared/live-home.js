import { routeProgress, destination as defaultDestination, findDestination } from './travel.js';
export function createLiveHome({ api, geo, maps, onUpdate, now = Date.now }) {
  let generation = 0,
    watch = null,
    controller = null,
    route = null,
    lastReroute = 0,
    mode = 'home',
    sys = null,
    dest = defaultDestination;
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
    detachSystem();
  }
  // Leaving the screen only stops listening: the system keeps guiding (page changes do not end it).
  function detachSystem() {
    if (sys) sys.off();
    sys = null;
  }
  const FINISH = {
    arrived: { message: () => `You have arrived at ${dest.short}.`, scene: 'arrived' },
    user: { message: 'Navigation ended.' },
    requested: { message: 'Navigation ended.' },
    interrupted: { message: 'Navigation was interrupted.', error: true },
    error: { message: 'Navigation stopped because of an error.', error: true },
  };
  function watchSystem(session, id) {
    const finish = (r) => {
      if (id !== generation || sys?.session !== session) return;
      const f = FINISH[r?.reason] || { message: 'Navigation ended.' };
      detachSystem();
      emit({
        busy: false,
        error: !!f.error,
        message: typeof f.message === 'function' ? f.message() : f.message,
        arrow: f.scene ? '◎' : '',
        guide: f.scene ? { kind: 'arrived', toTurn: 0, remaining: 0 } : null,
        detail: 'System navigation',
        scene: f.scene ? { kind: f.scene, start: now(), message: f.message } : null,
      });
    };
    const change = () => {
      if (id !== generation) return;
      emit({ busy: false, error: false, message: 'Following the system walking route.', detail: `System navigation · ${session.state ?? 'active'}`, arrow: '↑', guide: null });
    };
    session.addEventListener?.('statechange', change);
    session.finished?.then(finish, (e) => finish({ reason: 'error', error: e }));
    sys = {
      session,
      off: () => session.removeEventListener?.('statechange', change),
    };
    change();
  }
  async function systemNavigate(id) {
    // Only one navigation session can exist; a second press ends the active one.
    const current = maps.currentSession;
    if (current && sys?.session === current) {
      await current.end();
      return true;
    }
    const caps = await maps.getCapabilities();
    if (!caps?.supported || !(caps.travelModes || []).includes('walking')) return false;
    if (id !== generation) return true;
    const session =
      current ||
      (await maps.navigate({
        destination: { type: 'address', address: dest.address },
        travelMode: 'walking',
      }));
    if (id !== generation) return true;
    watchSystem(session, id);
    return true;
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
  const body = (p) => ({
    latitude: p.coords.latitude,
    longitude: p.coords.longitude,
    ...(dest.id === 'custom'
      ? { destination: { name: dest.name, latitude: dest.latitude, longitude: dest.longitude, address: dest.address } }
      : { destinationId: dest.id }),
  });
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
        guide: null,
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
        guide: null,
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
    // `target`: a preset id, a free-form { name, latitude, longitude, address } or nothing (default).
    async navigate(target) {
      const next = findDestination(target);
      if (!next) return emit({ busy: false, error: true, message: 'Unknown destination.', scene: null, arrow: '', guide: null });
      dest = next;
      if (maps) {
        const ending = sys && maps.currentSession === sys.session;
        if (!ending) stop();
        mode = 'navigation';
        const id = generation;
        emit({
          mode,
          busy: true,
          error: false,
          title: dest.name,
          message: ending ? 'Ending navigation…' : 'Starting system navigation…',
          detail: 'System navigation',
          scene: null,
          arrow: '',
          guide: null,
        });
        try {
          if (await systemNavigate(id)) return;
        } catch (e) {
          // Unsupported region or rejected destination: fall back to the app's own walking route.
          if (id !== generation) return;
        }
        if (id !== generation) return;
      }
      return this.osmNavigate();
    },
    get destination() {
      return dest;
    },
    async osmNavigate() {
      stop();
      mode = 'navigation';
      const id = generation;
      controller = new AbortController();
      emit({
        mode,
        busy: true,
        error: false,
        title: dest.name,
        message: 'Finding a walking route…',
        detail: 'OpenStreetMap · current location',
        scene: null,
        arrow: '',
        guide: null,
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
              guide: null,
              scene: null,
            });
            return;
          }
          const progress = routeProgress(route, pos);
          if (progress.unreliable) {
            emit({
              message: 'Low location accuracy. Pause to check your position.',
              arrow: '',
              guide: null,
              scene: null,
            });
            return;
          }
          if (progress.offRoute) {
            emit({
              busy: false,
              message: 'Off route. Move to the nearest walking path.',
              arrow: '',
              guide: null,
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
            // Structured guidance for the 3D arrow: the kind is left/right/forward/uturn/arrived.
            guide: {
              kind: progress.arrived ? 'arrived' : progress.kind,
              toTurn: progress.toTurn ?? 0,
              remaining: progress.remaining,
              minutes: Math.max(1, Math.round(progress.remaining / 1.25 / 60)),
            },
            detail: progress.arrived
              ? 'Arrived · OpenStreetMap'
              : `${progress.remaining}m remaining · ${Math.max(1, Math.round(progress.remaining / 1.25 / 60))} min · OSM`,
            ...(changed
              ? {
                  scene: {
                    kind: progress.arrived ? 'arrived' : progress.kind === 'uturn' ? 'left' : progress.kind,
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
                guide: null,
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
