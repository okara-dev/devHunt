import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DEFAULT_SOURCES, readConfig } from '../lib/config.js';

test('missing configuration provides configurable default feed sources', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'news-config-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const config = await readConfig(path.join(root, 'missing.toml'));

  assert.equal(config.sources.length, DEFAULT_SOURCES.length);
  assert.equal(config.sources.some((source) => source.category === 'politics'), true);
  assert.equal(config.sources.some((source) => source.category === 'tech'), true);
});

test('reads TOML sources and refuses insecure remote LLM endpoints', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'news-config-invalid-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const configFile = path.join(root, 'config.toml');

  await fs.writeFile(configFile, `[[sources]]
name = "Example"
category = "tech"
url = "https://example.test/feed"

[summary]
endpoint = "https://llm.example.test/v1/chat/completions"
model = "test"
key_name = "llm"
`);
  const config = await readConfig(configFile);
  assert.equal(config.summary.keyName, 'llm');

  await fs.writeFile(configFile, `[[sources]]
name = "Example"
category = "tech"
url = "https://example.test/feed"

[summary]
endpoint = "http://llm.example.test/v1/chat/completions"
model = "test"
key_name = "llm"
`);
  await assert.rejects(readConfig(configFile), /HTTPS/);
});
