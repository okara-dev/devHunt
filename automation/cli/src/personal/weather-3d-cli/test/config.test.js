import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DEFAULT_MODELS, readWeatherConfig } from '../lib/config.js';

test('uses default models when the TOML config is absent', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'weather-config-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const config = await readWeatherConfig(path.join(root, 'missing.toml'));

  assert.deepEqual(config.models, DEFAULT_MODELS);
  assert.deepEqual(config.allowedModels, DEFAULT_MODELS);
});

test('validates configured model allowlists and selections', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'weather-config-models-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const configFile = path.join(root, 'config.toml');

  await fs.writeFile(configFile, 'allowed_models = ["local_model"]\n');
  assert.deepEqual(await readWeatherConfig(configFile), {
    models: ['local_model'],
    allowedModels: ['local_model'],
  });

  await fs.writeFile(configFile, 'allowed_models = ["local_model"]\nmodels = ["unknown"]\n');
  await assert.rejects(readWeatherConfig(configFile), /not listed in allowed_models/);
});
