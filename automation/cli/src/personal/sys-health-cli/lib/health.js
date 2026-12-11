import { execFile as execFileCallback } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';

const execFile = promisify(execFileCallback);

function asArray(value) {
  if (value == null) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}

export function parseWindowsSnapshot(json) {
  const snapshot = JSON.parse(json);
  const processes = asArray(snapshot.processes).map((entry) => ({
    pid: Number(entry.pid),
    name: String(entry.name),
    cpuSeconds: entry.cpuSeconds == null ? null : Number(entry.cpuSeconds),
    memoryBytes: Number(entry.memoryBytes),
  }));
  const disks = asArray(snapshot.disks).map((entry) => {
    const totalBytes = Number(entry.totalBytes);
    const freeBytes = Number(entry.freeBytes);
    return {
      name: String(entry.name),
      totalBytes,
      freeBytes,
      usedBytes: totalBytes - freeBytes,
      usedPercent: totalBytes === 0 ? 0 : ((totalBytes - freeBytes) / totalBytes) * 100,
    };
  });

  return { processes, disks };
}

export function parsePosixProcesses(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const columns = line.split(/\s+/);
      if (columns.length < 5) {
        return null;
      }
      return {
        pid: Number(columns[0]),
        name: columns.slice(1, -3).join(' '),
        cpuPercent: Number(columns[columns.length - 3]),
        memoryPercent: Number(columns[columns.length - 2]),
        memoryBytes: Number(columns[columns.length - 1]) * 1024,
        cpuSeconds: null,
      };
    })
    .filter((entry) => entry && Number.isFinite(entry.pid) && Number.isFinite(entry.memoryBytes));
}

export function parsePosixDisks(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.match(/^(\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+\d+%\s+(.+)$/))
    .filter(Boolean)
    .map((match) => {
      const totalBytes = Number(match[2]) * 1024;
      const usedBytes = Number(match[3]) * 1024;
      const freeBytes = Number(match[4]) * 1024;
      return {
        name: match[5],
        totalBytes,
        usedBytes,
        freeBytes,
        usedPercent: totalBytes === 0 ? 0 : (usedBytes / totalBytes) * 100,
      };
    });
}

async function collectWindows() {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$processes = Get-Process | Select-Object @{Name='pid';Expression={$_.Id}}, @{Name='name';Expression={$_.ProcessName}}, @{Name='cpuSeconds';Expression={$_.CPU}}, @{Name='memoryBytes';Expression={$_.WorkingSet64}}",
    "$disks = Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Select-Object @{Name='name';Expression={$_.DeviceID}}, @{Name='totalBytes';Expression={$_.Size}}, @{Name='freeBytes';Expression={$_.FreeSpace}}",
    "[PSCustomObject]@{processes=@($processes);disks=@($disks)} | ConvertTo-Json -Compress -Depth 4",
  ].join('; ');
  const { stdout } = await execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024,
  });
  return parseWindowsSnapshot(stdout);
}

async function collectPosix() {
  const [{ stdout: processOutput }, { stdout: diskOutput }] = await Promise.all([
    execFile('ps', ['-axo', 'pid=,comm=,%cpu=,%mem=,rss=']),
    execFile('df', ['-Pk']),
  ]);
  return {
    processes: parsePosixProcesses(processOutput),
    disks: parsePosixDisks(diskOutput),
  };
}

function collectNetworkInterfaces() {
  return Object.entries(os.networkInterfaces()).map(([name, addresses]) => ({
    name,
    addresses: (addresses ?? []).map(({ address, family, internal }) => ({
      address,
      family,
      internal,
    })),
  })).map((entry) => ({
    name: entry.name,
    addresses: entry.addresses
      .filter((address) => !address.internal)
      .map((address) => `${address.address} (${address.family})`),
  }));
}

export function formatBytes(bytes) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const units = ['KB', 'MB', 'GB', 'TB', 'PB'];
  let value = bytes;
  let unitIndex = -1;
  do {
    value /= 1024;
    unitIndex += 1;
  } while (value >= 1024 && unitIndex < units.length - 1);
  return `${value.toFixed(1)} ${units[unitIndex]}`;
}

export async function collectHealth() {
  const system = process.platform === 'win32' ? await collectWindows() : await collectPosix();
  const totalBytes = os.totalmem();
  const freeBytes = os.freemem();

  return {
    platform: process.platform,
    memory: {
      totalBytes,
      freeBytes,
      usedBytes: totalBytes - freeBytes,
      usedPercent: totalBytes === 0 ? 0 : ((totalBytes - freeBytes) / totalBytes) * 100,
    },
    processes: system.processes.sort((left, right) => right.memoryBytes - left.memoryBytes),
    disks: system.disks,
    network: collectNetworkInterfaces(),
    collectedAt: new Date().toISOString(),
    dryRun: false,
  };
}
