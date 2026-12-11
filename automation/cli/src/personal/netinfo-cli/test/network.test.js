import test from 'node:test';
import assert from 'node:assert/strict';
import { scanNetwork } from '../lib/network.js';
import { parsePortList } from '../lib/ports.js';

test('rejects invalid subnet input before scanning', async () => {
  for (const subnet of [
    '127.0.0.1;echo unsafe',
    '192.168.1.0/16',
    '192.168.999.0/24'
  ]) {
    await assert.rejects(scanNetwork(subnet), /gültige IPv4-Adresse/);
  }
});

test('validates port lists without accepting partial or out-of-range values', () => {
  assert.deepEqual(parsePortList('80, 443,65535'), [80, 443, 65535]);
  for (const value of ['80x,443', '0', '65536', '']) {
    assert.throws(() => parsePortList(value), /between 1 and 65535/);
  }
});
