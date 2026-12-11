import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const cliPath = fileURLToPath(new URL('../bin/index.js', import.meta.url));

test('returns failure when an image cannot be read or converted', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'imgconvert-cli-'));
  const invalidImage = path.join(directory, 'invalid.png');
  fs.writeFileSync(invalidImage, 'not an image');

  try {
    const info = spawnSync(process.execPath, [cliPath, invalidImage, '--info'], {
      encoding: 'utf8'
    });
    const convert = spawnSync(process.execPath, [cliPath, invalidImage, '--to', 'jpg'], {
      encoding: 'utf8'
    });
    const invalidQuality = spawnSync(
      process.execPath,
      [cliPath, invalidImage, '--quality', '90abc'],
      { encoding: 'utf8' }
    );
    const missingOutput = spawnSync(process.execPath, [cliPath, invalidImage, '--output'], {
      encoding: 'utf8'
    });

    assert.equal(info.status, 1, info.stderr || info.stdout);
    assert.equal(convert.status, 1, convert.stderr || convert.stdout);
    assert.equal(invalidQuality.status, 2, invalidQuality.stderr || invalidQuality.stdout);
    assert.equal(missingOutput.status, 2, missingOutput.stderr || missingOutput.stdout);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
