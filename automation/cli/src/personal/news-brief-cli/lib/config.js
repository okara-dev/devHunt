import fs from 'node:fs/promises';
import TOML from '@iarna/toml';

export const DEFAULT_SOURCES = [
  {
    name: 'BBC World',
    category: 'politics',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
  },
  {
    name: 'Ars Technica',
    category: 'tech',
    url: 'https://feeds.arstechnica.com/arstechnica/index',
  },
  {
    name: 'Hacker News',
    category: 'tech',
    url: 'https://hnrss.org/frontpage',
  },
];

export async function readConfig(configPath) {
  let contents;
  try {
    contents = await fs.readFile(configPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return { sources: DEFAULT_SOURCES, summary: undefined };
    }
    throw new Error(`Unable to read config ${configPath}: ${error.message}`);
  }

  let config;
  try {
    config = TOML.parse(contents);
  } catch (error) {
    throw new Error(`Invalid TOML in ${configPath}: ${error.message}`);
  }

  if (!Array.isArray(config.sources) || config.sources.length === 0) {
    throw new Error(`Invalid config ${configPath}: define at least one [[sources]] entry.`);
  }
  const sources = config.sources.map((source, index) => {
    if (
      typeof source.name !== 'string'
      || typeof source.category !== 'string'
      || typeof source.url !== 'string'
    ) {
      throw new Error(`Invalid source at index ${index} in ${configPath}.`);
    }
    if (!['politics', 'tech'].includes(source.category)) {
      throw new Error(`Unsupported category "${source.category}" in ${configPath}.`);
    }
    const url = new URL(source.url);
    if (!['http:', 'https:'].includes(url.protocol)) {
      throw new Error(`Source URL must use HTTP or HTTPS: ${source.url}`);
    }
    return { name: source.name, category: source.category, url: url.toString() };
  });

  const summary = config.summary;
  if (summary !== undefined) {
    for (const field of ['endpoint', 'model', 'key_name']) {
      if (typeof summary[field] !== 'string' || !summary[field].trim()) {
        throw new Error(`Invalid [summary] configuration: "${field}" is required.`);
      }
    }
    const endpoint = new URL(summary.endpoint);
    const isLocalHttp = endpoint.protocol === 'http:'
      && ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
    if (endpoint.protocol !== 'https:' && !isLocalHttp) {
      throw new Error('LLM endpoint must use HTTPS (HTTP is allowed only for localhost).');
    }
  }

  return {
    sources,
    summary: summary
      ? { endpoint: summary.endpoint, model: summary.model, keyName: summary.key_name }
      : undefined,
  };
}
