#!/usr/bin/env node

import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { readWeatherConfig } from '../lib/config.js';
import { compareForecasts, getForecasts, resolveLocation } from '../lib/weather.js';

let picocolors;
try {
  picocolors = (await import('picocolors')).default;
} catch {
  picocolors = { bold: (v) => v, cyan: (v) => v, green: (v) => v, red: (v) => v, yellow: (v) => v };
}

async function askMenuArguments() {
  const rl = readline.createInterface({ input, output });
  const abortController = new AbortController();
  const onSigint = () => abortController.abort();
  process.once('SIGINT', onSigint);

  try {
    console.log(picocolors.bold('\n--- weather-3d ---'));
    
    // 1. Ort abfragen
    const location = (await rl.question(picocolors.cyan('Ort oder Koordinaten (z. B. Berlin oder 52.52,13.40): '), { signal: abortController.signal })).trim();
    if (!location) {
      console.log(picocolors.yellow('\nAbgebrochen: Kein Ort angegeben.'));
      return null;
    }

    // 2. Einheiten abfragen
    const unitsAnswer = (await rl.question(picocolors.cyan('Einheiten (Enter für metric, oder imperial): '), { signal: abortController.signal })).trim().toLowerCase();
    let units = 'metric';
    if (unitsAnswer === 'imperial') {
      units = 'imperial';
    } else if (unitsAnswer && unitsAnswer !== 'metric') {
      console.log(picocolors.yellow('Unbekannte Einheit; verwende metric.'));
    }

    // 3. Modelle abfragen (optional)
    const modelsAnswer = (await rl.question(picocolors.cyan('Modelle (optional, Komma-getrennt, Enter für Standard): '), { signal: abortController.signal })).trim();
    let models;
    if (modelsAnswer) {
      models = modelsAnswer.split(',').map((m) => m.trim()).filter(Boolean);
      if (models.length === 0) {
        console.log(picocolors.yellow('Keine gültigen Modelle; verwende Standard.'));
        models = undefined;
      }
    }

    // 4. JSON abfragen
    const jsonAnswer = (await rl.question(picocolors.cyan('Als JSON ausgeben? [j/N]: '), { signal: abortController.signal })).trim().toLowerCase();
    const json = jsonAnswer === 'j' || jsonAnswer === 'y';

    // 5. Dry-Run abfragen
    const dryRunAnswer = (await rl.question(picocolors.cyan('Nur simulieren (dry-run)? [j/N]: '), { signal: abortController.signal })).trim().toLowerCase();
    const dryRun = dryRunAnswer === 'j' || dryRunAnswer === 'y';

    // Argumente zusammenbauen
    const args = [location, '--units', units];
    if (models) args.push('--models', models.join(','));
    if (json) args.push('--json');
    if (dryRun) args.push('--dry-run');

    return args;
  } catch (error) {
    if (error?.name === 'AbortError') {
      console.log(picocolors.yellow('\nAbgebrochen.'));
      return null;
    }
    throw error;
  } finally {
    process.removeListener('SIGINT', onSigint);
    rl.close();
    // FIX: Verhindert, dass der Node-Prozess hängen bleibt
    if (process.stdin.isTTY) process.stdin.pause();
  }
}

function printHelp() {
  console.log(`weather-3d - compare hourly three-day forecasts

Usage:
  weather-3d <location|latitude,longitude> [options]

Options:
  --models <a,b,c>    Forecast models from config or supported model names
  --units metric|imperial
  --config <path>     TOML config file
  --json              Output structured hourly and daily data
  --dry-run           Show the request plan without network calls
  -h, --help          Show this help

Default config: ~/.config/weather-3d/config.toml
`);
}

function parseArguments(args) {
  const options = {
    location: undefined,
    models: undefined,
    units: 'metric',
    json: false,
    dryRun: false,
    configPath: path.join(os.homedir(), '.config', 'weather-3d', 'config.toml'),
  };
  const valueOptions = new Set(['--models', '--units', '--config']);

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (valueOptions.has(arg)) {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`${arg} requires a value.`);
      }
      if (arg === '--models') {
        options.models = value.split(',').map((model) => model.trim()).filter(Boolean);
      } else if (arg === '--units') {
        options.units = value;
      } else {
        options.configPath = path.resolve(value);
      }
      index += 1;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (!options.location) {
      options.location = arg;
    } else {
      throw new Error('Provide one location or latitude,longitude pair.');
    }
  }

  if (!options.help && !options.location) {
    throw new Error('Provide a location or latitude,longitude pair.');
  }
  if (!['metric', 'imperial'].includes(options.units)) {
    throw new Error('--units must be metric or imperial.');
  }
  if (options.models && options.models.length === 0) {
    throw new Error('--models must contain at least one model name.');
  }
  return options;
}

function printReport(report) {
  const temperatureUnit = report.units === 'imperial' ? '°F' : '°C';
  const precipitationUnit = report.units === 'imperial' ? 'in' : 'mm';
  const windUnit = report.units === 'imperial' ? 'mph' : 'km/h';
  console.log(`3-day forecast: ${report.location.name} (${report.location.latitude}, ${report.location.longitude})`);
  console.log(`Models: ${report.models.map((model) => model.name).join(', ')}`);
  console.log(`Units: ${report.units}`);
  if (report.errors.length > 0) {
    for (const error of report.errors) {
      console.error(`Model error (${error.model}): ${error.error}`);
    }
  }

  console.log('\nDaily model outlook:');
  for (const day of report.daily) {
    const details = day.models.map((model) => (
      `${model.name}: ${model.minTemperature}–${model.maxTemperature}${temperatureUnit}, ${model.precipitationTotal} ${precipitationUnit} precip, max wind ${model.maxWind} ${windUnit}`
    ));
    console.log(`\n${day.date}\n  ${details.join('\n  ')}`);
  }

  console.log('\nHourly model comparison:');
  console.log('TIME                 TEMP RANGE       PRECIP MAX    WIND MAX');
  for (const hour of report.hourlyComparison) {
    console.log(
      `${hour.time.padEnd(21)}${hour.temperatureRange.padEnd(17)}${String(hour.precipitationProbabilityMax).padEnd(14)}${hour.windSpeedMax}`,
    );
  }
}

export async function main(args = process.argv.slice(2)) {
  let options;
  try {
    options = parseArguments(args);
  } catch (error) {
    console.error(`weather-3d: ${error.message}`);
    return 2;
  }

  if (options.help) {
    printHelp();
    return 0;
  }

  try {
    const config = await readWeatherConfig(options.configPath);
    const models = options.models ?? config.models;
    for (const model of models) {
      if (!config.allowedModels.includes(model)) {
        throw new Error(`Unsupported model "${model}". Allowed models: ${config.allowedModels.join(', ')}`);
      }
    }

    if (options.dryRun) {
      const plan = {
        dryRun: true,
        location: options.location,
        models,
        units: options.units,
        forecastDays: 3,
        resolution: 'hourly',
      };
      console.log(JSON.stringify(plan, null, 2));
      return 0;
    }

    const location = await resolveLocation(options.location);
    const { forecasts, errors } = await getForecasts(location, models, options.units);
    if (forecasts.length === 0) {
      throw new Error(`No forecast models returned data.${errors.length ? ` ${errors.map((error) => error.error).join('; ')}` : ''}`);
    }

    const comparison = compareForecasts(forecasts);
    const report = {
      generatedAt: new Date().toISOString(),
      location,
      units: options.units,
      models: forecasts.map(({ name }) => ({ name })),
      errors,
      daily: comparison.daily,
      hourlyComparison: comparison.hourly,
      forecasts,
    };

    if (options.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      printReport(report);
    }
    return errors.length > 0 ? 1 : 0;
  } catch (error) {
    console.error(`weather-3d: ${error.message}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.length <= 2 ? await askMenuArguments() : process.argv.slice(2);
  if (args) process.exitCode = await main(args);
}