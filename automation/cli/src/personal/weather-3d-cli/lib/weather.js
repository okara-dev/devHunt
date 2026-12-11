const HOURLY_FIELDS = [
  'temperature_2m',
  'precipitation_probability',
  'precipitation',
  'wind_speed_10m',
  'weather_code',
];

export async function resolveLocation(input, fetchImpl = fetch) {
  const coordinates = input.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (coordinates) {
    const latitude = Number(coordinates[1]);
    const longitude = Number(coordinates[2]);
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      throw new Error('Coordinates are outside the valid latitude/longitude range.');
    }
    return { name: `${latitude}, ${longitude}`, latitude, longitude };
  }

  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.searchParams.set('name', input);
  url.searchParams.set('count', '1');
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) {
    throw new Error(`Location lookup failed (HTTP ${response.status}).`);
  }
  const data = await response.json();
  const result = data.results?.[0];
  if (!result) {
    throw new Error(`No location found for "${input}".`);
  }
  return {
    name: [result.name, result.admin1, result.country].filter(Boolean).join(', '),
    latitude: result.latitude,
    longitude: result.longitude,
  };
}

function finiteNumber(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeForecast(data, model) {
  const hourly = data.hourly;
  if (!Array.isArray(hourly?.time) || hourly.time.length === 0) {
    throw new Error('Forecast response did not contain hourly data.');
  }

  return {
    name: model,
    timezone: data.timezone ?? 'UTC',
    hourly: hourly.time.map((time, index) => ({
      time,
      temperature: finiteNumber(hourly.temperature_2m?.[index]),
      precipitationProbability: finiteNumber(hourly.precipitation_probability?.[index]),
      precipitation: finiteNumber(hourly.precipitation?.[index]),
      windSpeed: finiteNumber(hourly.wind_speed_10m?.[index]),
      weatherCode: finiteNumber(hourly.weather_code?.[index]),
    })),
  };
}

export async function getForecasts(location, models, units = 'metric', fetchImpl = fetch) {
  const unitsQuery = units === 'imperial'
    ? { temperature_unit: 'fahrenheit', wind_speed_unit: 'mph', precipitation_unit: 'inch' }
    : { temperature_unit: 'celsius', wind_speed_unit: 'kmh', precipitation_unit: 'mm' };

  const settled = await Promise.all(models.map(async (model) => {
    try {
      const url = new URL('https://api.open-meteo.com/v1/forecast');
      url.searchParams.set('latitude', String(location.latitude));
      url.searchParams.set('longitude', String(location.longitude));
      url.searchParams.set('hourly', HOURLY_FIELDS.join(','));
      url.searchParams.set('forecast_days', '3');
      url.searchParams.set('timezone', 'auto');
      url.searchParams.set('models', model);
      for (const [key, value] of Object.entries(unitsQuery)) {
        url.searchParams.set(key, value);
      }

      const response = await fetchImpl(url, { signal: AbortSignal.timeout(20000) });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return { forecast: normalizeForecast(await response.json(), model) };
    } catch (error) {
      return { error: { model, error: error.message } };
    }
  }));

  return {
    forecasts: settled.flatMap((result) => result.forecast ? [result.forecast] : []),
    errors: settled.flatMap((result) => result.error ? [result.error] : []),
  };
}

function average(values) {
  return values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function range(values) {
  const valid = values.filter((value) => value !== null);
  if (valid.length === 0) {
    return 'n/a';
  }
  return `${Math.min(...valid).toFixed(1)}–${Math.max(...valid).toFixed(1)}°`;
}

export function compareForecasts(forecasts) {
  const byTime = new Map();
  for (const forecast of forecasts) {
    for (const hour of forecast.hourly) {
      if (!byTime.has(hour.time)) {
        byTime.set(hour.time, []);
      }
      byTime.get(hour.time).push({ model: forecast.name, ...hour });
    }
  }

  const hourly = [...byTime.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([time, values]) => {
    const temperatures = values.map((value) => value.temperature).filter((value) => value !== null);
    const probabilities = values.map((value) => value.precipitationProbability).filter((value) => value !== null);
    const winds = values.map((value) => value.windSpeed).filter((value) => value !== null);
    return {
      time,
      temperatureAverage: average(temperatures),
      temperatureRange: range(temperatures),
      precipitationProbabilityMax: probabilities.length ? Math.max(...probabilities) : null,
      windSpeedMax: winds.length ? Math.max(...winds) : null,
      modelsAvailable: values.length,
    };
  });

  const dailyMap = new Map();
  for (const forecast of forecasts) {
    for (const hour of forecast.hourly) {
      const date = hour.time.slice(0, 10);
      const key = `${date}\u0000${forecast.name}`;
      if (!dailyMap.has(key)) {
        dailyMap.set(key, {
          date,
          name: forecast.name,
          temperatures: [],
          precipitationTotal: 0,
          maxWind: null,
        });
      }
      const day = dailyMap.get(key);
      if (hour.temperature !== null) {
        day.temperatures.push(hour.temperature);
      }
      if (hour.precipitation !== null) {
        day.precipitationTotal += hour.precipitation;
      }
      if (hour.windSpeed !== null && (day.maxWind === null || hour.windSpeed > day.maxWind)) {
        day.maxWind = hour.windSpeed;
      }
    }
  }

  const daily = new Map();
  for (const day of dailyMap.values()) {
    if (!daily.has(day.date)) {
      daily.set(day.date, { date: day.date, models: [] });
    }
    daily.get(day.date).models.push({
      name: day.name,
      minTemperature: day.temperatures.length ? Math.min(...day.temperatures).toFixed(1) : 'n/a',
      maxTemperature: day.temperatures.length ? Math.max(...day.temperatures).toFixed(1) : 'n/a',
      precipitationTotal: Number(day.precipitationTotal.toFixed(1)),
      maxWind: day.maxWind === null ? 'n/a' : Number(day.maxWind.toFixed(1)),
    });
  }

  return {
    hourly,
    daily: [...daily.values()].sort((left, right) => left.date.localeCompare(right.date)),
  };
}
