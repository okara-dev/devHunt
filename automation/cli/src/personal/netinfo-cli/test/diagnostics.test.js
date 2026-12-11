import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  compareSnapshots,
  parseNetstatListeners,
  parseSsListeners,
  renderHtmlReport,
  validateHost,
} from '../lib/diagnostics.js';

test('parses Windows and ss listener tables', () => {
  assert.deepEqual(
    parseNetstatListeners(' TCP    0.0.0.0:443    0.0.0.0:0    LISTENING    456\n'),
    [{ protocol: 'TCP', address: '0.0.0.0', port: 443, pid: 456 }],
  );
  assert.deepEqual(
    parseSsListeners('LISTEN 0 128 127.0.0.1:8080 0.0.0.0:* users:(("node",pid=123,fd=9))'),
    [{ protocol: 'TCP', address: '127.0.0.1', port: 8080, pid: 123, process: 'node' }],
  );
});

test('validates lookup targets and compares listener snapshots', () => {
  assert.equal(validateHost('example.com'), 'example.com');
  assert.throws(() => validateHost('example.com;unsafe'), /valid hostname/);
  assert.deepEqual(compareSnapshots(
    { listeners: ['TCP/0.0.0.0:80'], interfaces: [] },
    { listeners: ['TCP/0.0.0.0:443'], interfaces: [] },
  ), {
    addedListeners: ['TCP/0.0.0.0:443'],
    removedListeners: ['TCP/0.0.0.0:80'],
    interfacesChanged: false,
  });
});

test('HTML report escapes untrusted labels and values', () => {
  const html = renderHtmlReport('<report>', { '<key>': '<script>alert(1)</script>' });
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
});

test('direct CLI help is available without network access', () => {
  const cliPath = fileURLToPath(new URL('../bin/index.js', import.meta.url));
  const result = spawnSync(process.execPath, [cliPath, '--help'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /--alert-new/);
});
