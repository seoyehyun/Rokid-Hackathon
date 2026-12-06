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
        reject(Error('이 기기는 위치 기능을 제공하지 않아요.'));
        return;
      }
      geo.getCurrentPosition(
        (p) => {
          if (p.coords.accuracy > 70) {
            reject(Error('위치 오차가 커요. 실외에서 다시 시도해 주세요.'));
            return;
          }
          resolve(p);
        },
        (e) =>
          reject(
            Error(
              e.code === 1
                ? '위치 권한을 허용해 주세요.'
                : e.code === 3
                  ? '위치 확인 시간이 초과됐어요.'
                  : '현재 위치를 확인할 수 없어요.',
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
        title: '어디로 가볼까요?',
        message: '필요할 때, 냥꾸가 알려줄게요.',
        detail: '날씨 · 종합운동장역 도보 길안내',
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
        title: '현재 위치 날씨',
        message: '위치를 확인하고 있어요…',
        detail: '예보: Open-Meteo · 현재 위치 사용',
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
          title: `${Math.round(data.temperature)}° · 현재 위치`,
          message: data.message,
          detail: `Open-Meteo · ${new Date(data.observedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} 예보`,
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
        message: '도보 경로를 찾고 있어요…',
        detail: 'OpenStreetMap · 현재 위치 사용',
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
              message: '위치 정보가 오래됐어요. 다시 위치를 확인해 주세요.',
              arrow: '',
              scene: null,
            });
            return;
          }
          const progress = routeProgress(route, pos);
          if (progress.unreliable) {
            emit({
              message: '위치 정확도가 낮아요. 잠시 멈춰 위치를 확인해 주세요.',
              arrow: '',
              scene: null,
            });
            return;
          }
          if (progress.offRoute) {
            emit({ message: '경로를 벗어났어요. 다시 확인 중…', arrow: '', scene: null });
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
              ? '도착 · OpenStreetMap'
              : `${progress.remaining}m 남음 · ${Math.max(1, Math.round(progress.remaining / 1.25 / 60))}분 · OSM`,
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
                message: e.code === 1 ? '위치 권한이 해제됐어요.' : '위치 신호를 기다리고 있어요.',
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
