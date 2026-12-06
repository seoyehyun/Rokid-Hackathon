// Shared by the glasses and the browser simulator. No invented or fallback weather.
export function createWeatherTool({ geo, api, onWeather, now = Date.now }) {
  return {
    name: 'getCurrentWeather',
    description:
      'Look up current weather and rain forecast at the user location. Always call this for weather questions, including 날씨 알려줘. Speak the returned temperature and rain guidance briefly. Never invent a forecast if unavailable.',
    parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
    async execute(_, { signal }) {
      const controller = new AbortController();
      const abort = () => controller.abort();
      signal?.addEventListener('abort', abort, { once: true });
      const timer = setTimeout(abort, 4200);
      try {
        if (signal?.aborted) throw Error('Request cancelled.');
        const position = await new Promise((resolve, reject) => {
          const cancel = () => reject(Error('Weather lookup timed out. Please try again.'));
          controller.signal.addEventListener('abort', cancel, { once: true });
          const finish = (f, value) => {
            controller.signal.removeEventListener('abort', cancel);
            f(value);
          };
          if (!geo) {
            finish(reject, Error('Location is unavailable.'));
            return;
          }
          geo.getCurrentPosition(
            (p) => finish(resolve, p),
            (e) =>
              finish(
                reject,
                Error(
                  e.code === 1
                    ? 'Please allow location access.'
                    : 'Location unavailable. Please try again.',
                ),
              ),
            { enableHighAccuracy: false, maximumAge: 60000, timeout: 1800 },
          );
        });
        if (controller.signal.aborted) throw Error('Request cancelled.');
        const { latitude, longitude, accuracy } = position.coords;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || accuracy > 2000)
          throw Error('A more accurate location is needed.');
        const weather = await api('weather', { latitude, longitude }, controller.signal);
        if (controller.signal.aborted) throw Error('Request cancelled.');
        if (
          !Number.isFinite(weather.temperature) ||
          !Number.isFinite(weather.observedAt) ||
          now() - weather.observedAt > 3 * 3600000
        )
          throw Error('Fresh weather is unavailable.');
        onWeather(weather);
        return {
          available: true,
          temperatureC: Math.round(weather.temperature),
          rainProbability: weather.probability,
          rainSoon: weather.rainSoon,
          summary: weather.message,
          source: weather.source || 'Open-Meteo',
          observedAt: weather.observedAt,
        };
      } catch (e) {
        return {
          available: false,
          message: e.message,
          instruction: 'Explain that live weather could not be checked. Do not guess.',
        };
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
      }
    },
  };
}
