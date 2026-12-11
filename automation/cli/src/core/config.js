import fs from 'node:fs/promises';
import { getToolConfigPath } from './paths.js';

export function parseToml(source, parser) {
  if (typeof parser !== 'function') throw new Error('A TOML parser function is required.');
  try {
    const config = parser(source);
    if (config === null || typeof config !== 'object' || Array.isArray(config)) {
      throw new Error('TOML document must contain a table.');
    }
    return config;
  } catch (error) {
    throw new Error(`Invalid TOML configuration: ${error.message}`, { cause: error });
  }
}

export async function loadTomlConfig(toolName, parser, options = {}) {
  const configPath = options.path ?? getToolConfigPath(toolName);
  try {
    const source = await fs.readFile(configPath, 'utf8');
    return { path: configPath, config: parseToml(source, parser) };
  } catch (error) {
    if (error.code === 'ENOENT' && options.optional) {
      return { path: configPath, config: options.defaultValue ?? {} };
    }
    if (error.message.startsWith('Invalid TOML configuration:')) throw error;
    throw new Error(`Cannot load config "${configPath}": ${error.message}`, { cause: error });
  }
}
