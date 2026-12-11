import fs from 'node:fs/promises';
import TOML from '@iarna/toml';

const DEFAULT_CONFIG = {
  endpoint: 'https://api.groq.com/openai/v1/chat/completions',
  model: 'llama-3.3-70b-versatile',
  keyName: 'groq',
};

export async function readPsyConfig(configPath) {
  let contents;
  try {
    contents = await fs.readFile(configPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return DEFAULT_CONFIG;
    }
    throw new Error(`Unable to read config ${configPath}: ${error.message}`);
  }

  let config;
  try {
    config = TOML.parse(contents);
  } catch (error) {
    throw new Error(`Invalid TOML in ${configPath}: ${error.message}`);
  }

  const llm = config.llm;
  if (!llm || typeof llm.endpoint !== 'string' || typeof llm.model !== 'string' || typeof llm.key_name !== 'string') {
    throw new Error(`Invalid config ${configPath}: define [llm] endpoint, model, and key_name.`);
  }
  const endpoint = new URL(llm.endpoint);
  const localHttp = endpoint.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
  if (endpoint.protocol !== 'https:' && !localHttp) {
    throw new Error('LLM endpoint must use HTTPS (HTTP is allowed only for localhost).');
  }
  if (!llm.model.trim() || !llm.key_name.trim()) {
    throw new Error('LLM model and vault key_name must not be empty.');
  }
  return { endpoint: endpoint.toString(), model: llm.model, keyName: llm.key_name };
}
