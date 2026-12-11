import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePosixDisks, parsePosixProcesses, parseWindowsSnapshot } from '../lib/health.js';

test('parseWindowsSnapshot normalizes single and multiple process and disk records', () => {
  const result = parseWindowsSnapshot(JSON.stringify({
    processes: { pid: 7, name: 'worker', cpuSeconds: 2.5, memoryBytes: 1024 },
    disks: [
      { name: 'C:', totalBytes: 1000, freeBytes: 250 },
      { name: 'D:', totalBytes: 2000, freeBytes: 1000 },
    ],
  }));

  assert.equal(result.processes[0].pid, 7);
  assert.equal(result.processes[0].memoryBytes, 1024);
  assert.equal(result.disks[0].usedBytes, 750);
  assert.equal(result.disks[1].usedPercent, 50);
});

test('parsePosixProcesses handles process names containing spaces', () => {
  const processes = parsePosixProcesses('101 Worker Service 12.5 4.0 2048');

  assert.equal(processes.length, 1);
  assert.equal(processes[0].name, 'Worker Service');
  assert.equal(processes[0].memoryBytes, 2048 * 1024);
});

test('parsePosixDisks converts df kilobytes and preserves mount paths', () => {
  const disks = parsePosixDisks(
    'Filesystem 1024-blocks Used Available Capacity Mounted on\n/dev/disk1 1000 250 750 25% /volume with spaces',
  );

  assert.equal(disks.length, 1);
  assert.equal(disks[0].name, '/volume with spaces');
  assert.equal(disks[0].usedBytes, 250 * 1024);
});
