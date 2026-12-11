import fs from 'node:fs/promises';
import TOML from '@iarna/toml';

export const DEFAULT_MODELS = ['ecmwf_ifs025', 'icon_seamless', 'gfs_seamless'];

export async function readWeatherConfig(configPath) {
  let contents;
  try {
    contents = await fs.readFile(configPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return { models: DEFAULT_MODELS, allowedModels: DEFAULT_MODELS };
    }
    throw new Error(`Unable to read config ${configPath}: ${error.message}`);
  }

  let config;
  try {
    config = TOML.parse(contents);
  } catch (error) {
    throw new Error(`Invalid TOML in ${configPath}: ${error.message}`);
  }

  if (config.allowed_models !== undefined && (!Array.isArray(config.allowed_models) || config.allowed_models.length === 0)) {
    throw new Error(`Invalid allowed_models list in ${configPath}.`);
  }
  if (config.models !== undefined && (!Array.isArray(config.models) || config.models.length === 0)) {
    throw new Error(`Invalid models list in ${configPath}.`);
  }
  const allowedModels = config.allowed_models ?? DEFAULT_MODELS;
  const models = config.models ?? allowedModels;
  for (const model of [...allowedModels, ...models]) {
    if (typeof model !== 'string' || !/^[a-z0-9_]+$/.test(model)) {
      throw new Error(`Invalid forecast model name in ${configPath}.`);
    }
  }
  for (const model of models) {
    if (!allowedModels.includes(model)) {
      throw new Error(`Configured model "${model}" is not listed in allowed_models.`);
    }
  }
  return { models, allowedModels };
}
