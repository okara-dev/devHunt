import assert from 'node:assert/strict';
import test from 'node:test';
import { compareForecasts, getForecasts, resolveLocation } from '../lib/weather.js';

test('resolves and validates coordinate input without geocoding', async () => {
  const location = await resolveLocation('52.52, 13.405');
  assert.equal(location.latitude, 52.52);
  assert.equal(location.longitude, 13.405);
  await assert.rejects(resolveLocation('92, 0'), /valid latitude\/longitude/);
});

test('fetches separate models with hourly and three-day query parameters', async () => {
  const requests = [];
  const result = await getForecasts(
    { latitude: 52.5, longitude: 13.4 },
    ['ecmwf_ifs025', 'gfs_seamless'],
    'metric',
    async (url) => {
      requests.push(new URL(url));
      return {
        ok: true,
        json: async () => ({
          timezone: 'Europe/Berlin',
          hourly: {
            time: ['2026-12-10T00:00', '2026-12-10T01:00'],
            temperature_2m: [1, 2],
            precipitation_probability: [10, 20],
            precipitation: [0, 1],
            wind_speed_10m: [5, 6],
            weather_code: [1, 2],
          },
        }),
      };
    },
  );

  assert.equal(result.forecasts.length, 2);
  assert.equal(requests[0].searchParams.get('forecast_days'), '3');
  assert.equal(requests[0].searchParams.get('models'), 'ecmwf_ifs025');
  assert.equal(requests[0].searchParams.get('hourly'), 'temperature_2m,precipitation_probability,precipitation,wind_speed_10m,weather_code');
});

test('compares multiple hourly models and aggregates daily outlooks', () => {
  const compared = compareForecasts([
    {
      name: 'model-a',
      hourly: [
        { time: '2026-12-10T00:00', temperature: 2, precipitationProbability: 20, precipitation: 0.5, windSpeed: 10 },
        { time: '2026-12-10T01:00', temperature: 4, precipitationProbability: 40, precipitation: 1, windSpeed: 15 },
      ],
    },
    {
      name: 'model-b',
      hourly: [
        { time: '2026-12-10T00:00', temperature: 4, precipitationProbability: 50, precipitation: 0.5, windSpeed: 12 },
      ],
    },
  ]);

  assert.equal(compared.hourly[0].temperatureRange, '2.0–4.0°');
  assert.equal(compared.hourly[0].precipitationProbabilityMax, 50);
  assert.equal(compared.daily[0].models[0].precipitationTotal, 1.5);
  assert.equal(compared.daily[0].models.length, 2);
});
