import { execFile as execFileCallback } from 'node:child_process';
import dns from 'node:dns/promises';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import net from 'node:net';
import { getToolConfigPath } from '../../../core/paths.js';
import { getLocalInfo } from './local.js';

const execFile = promisify(execFileCallback);

function splitEndpoint(value) {
  const endpoint = value.trim().replace(/^\[|\]$/g, '');
  const separator = endpoint.lastIndexOf(':');
  if (separator < 0) return { address: endpoint, port: null };
  const port = Number(endpoint.slice(separator + 1));
  return {
    address: endpoint.slice(0, separator).replace(/^\[|\]$/g, ''),
    port: Number.isInteger(port) ? port : null,
  };
}

export function validateHost(host) {
  if (typeof host !== 'string' || host.length === 0 || host.length > 253 || /[\s/\\]/.test(host)) {
    throw new Error('Provide a valid hostname or IP address.');
  }
  if (net.isIP(host)) return host;
  const labels = host.replace(/\.$/, '').split('.');
  if (labels.some((label) => !/^(?!-)[A-Za-z0-9-]{1,63}(?<!-)$/.test(label))) {
    throw new Error('Provide a valid hostname or IP address.');
  }
  return host;
}

export function parseNetstatListeners(output) {
  return output.split(/\r?\n/).flatMap((line) => {
    const match = line.trim().match(/^(TCP|TCP6)\s+(\S+)\s+\S+\s+LISTENING\s+(\d+)$/i);
    if (!match) return [];
    const endpoint = splitEndpoint(match[2]);
    if (endpoint.port === null) return [];
    return [{
      protocol: match[1].toUpperCase(),
      address: endpoint.address,
      port: endpoint.port,
      pid: Number(match[3]),
    }];
  });
}

export function parseSsListeners(output) {
  return output.split(/\r?\n/).flatMap((line) => {
    const columns = line.trim().split(/\s+/);
    if (columns.length < 4 || columns[0] !== 'LISTEN') return [];
    const endpoint = splitEndpoint(columns[3]);
    if (endpoint.port === null) return [];
    const pidMatch = line.match(/pid=(\d+)/);
    const processMatch = line.match(/users:\(\("([^"]+)"/);
    return [{
      protocol: 'TCP',
      address: endpoint.address,
      port: endpoint.port,
      ...(pidMatch ? { pid: Number(pidMatch[1]) } : {}),
      ...(processMatch ? { process: processMatch[1] } : {}),
    }];
  });
}

async function command(commandName, args, timeout = 30000) {
  return execFile(commandName, args, {
    timeout,
    maxBuffer: 8 * 1024 * 1024,
    windowsHide: true,
  });
}

export async function listListeners() {
  if (process.platform === 'win32') {
    const { stdout } = await command('netstat.exe', ['-ano', '-p', 'tcp']);
    return parseNetstatListeners(stdout);
  }
  const { stdout } = await command('ss', ['-ltnp']);
  return parseSsListeners(stdout);
}

export async function getTopConnections() {
  if (process.platform === 'win32') {
    const script = [
      "$ErrorActionPreference='Stop'",
      "Get-NetTCPConnection -ErrorAction Stop | ForEach-Object {$p=Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue; [PSCustomObject]@{pid=$_.OwningProcess;process=$(if($p){$p.ProcessName}else{'unknown'});state=$_.State;local=($_.LocalAddress+':'+$_.LocalPort);remote=($_.RemoteAddress+':'+$_.RemotePort)}} | ConvertTo-Json -Compress",
    ].join(';');
    const { stdout } = await command('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script]);
    const parsed = stdout.trim() ? JSON.parse(stdout.trim()) : [];
    const entries = Array.isArray(parsed) ? parsed : [parsed];
    const grouped = new Map();
    for (const entry of entries) {
      const key = `${entry.process} (${entry.pid})`;
      const current = grouped.get(key) ?? { process: entry.process, pid: entry.pid, connections: 0, states: {} };
      current.connections += 1;
      current.states[entry.state] = (current.states[entry.state] ?? 0) + 1;
      grouped.set(key, current);
    }
    return [...grouped.values()].sort((a, b) => b.connections - a.connections);
  }
  if (process.platform === 'darwin') {
    const { stdout } = await command('lsof', ['-nP', '-iTCP', '-iUDP']);
    const grouped = new Map();
    for (const line of stdout.split(/\r?\n/).slice(1)) {
      const match = line.trim().match(/^(\S+)\s+(\d+)\s+/);
      if (!match) continue;
      const key = `${match[1]} (${match[2]})`;
      const current = grouped.get(key) ?? { process: match[1], pid: Number(match[2]), connections: 0 };
      current.connections += 1;
      grouped.set(key, current);
    }
    return [...grouped.values()].sort((a, b) => b.connections - a.connections);
  }
  const { stdout } = await command('ss', ['-tunap']);
  const grouped = new Map();
  for (const line of stdout.split(/\r?\n/).slice(1)) {
    const processMatch = line.match(/users:\(\("([^"]+)",pid=(\d+)/);
    if (!processMatch) continue;
    const key = `${processMatch[1]} (${processMatch[2]})`;
    const current = grouped.get(key) ?? { process: processMatch[1], pid: Number(processMatch[2]), connections: 0 };
    current.connections += 1;
    grouped.set(key, current);
  }
  return [...grouped.values()].sort((a, b) => b.connections - a.connections);
}

export async function getInterfaces() {
  const interfaces = Object.entries(os.networkInterfaces()).map(([name, addresses]) => ({
    name,
    addresses: (addresses ?? []).map((address) => ({
      address: address.address,
      family: address.family,
      mac: address.mac,
      internal: address.internal,
      ...(address.cidr ? { cidr: address.cidr } : {}),
    })),
  }));
  const local = await getLocalInfo();
  const result = { interfaces, gateway: local.gateway, dns: local.dns };

  if (process.platform === 'win32') {
    const { stdout } = await command('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      "Get-NetIPInterface | Select-Object InterfaceAlias,Dhcp | ConvertTo-Json -Compress",
    ]);
    const parsed = stdout.trim() ? JSON.parse(stdout.trim()) : [];
    result.dhcp = Array.isArray(parsed) ? parsed : [parsed];
    try {
      const wifi = await command('netsh.exe', ['wlan', 'show', 'interfaces']);
      const match = wifi.stdout.match(/^\s*Signal\s*:\s*(\d+)%/im);
      result.wifiSignalPercent = match ? Number(match[1]) : null;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      result.wifiSignalPercent = null;
    }
  }
  return result;
}

export async function checkFirewallExposure() {
  const listeners = await listListeners();
  if (process.platform === 'win32') {
    const script = "Get-NetFirewallProfile | Select-Object Name,Enabled,DefaultInboundAction | ConvertTo-Json -Compress";
    const { stdout } = await command('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script]);
    const parsed = stdout.trim() ? JSON.parse(stdout.trim()) : [];
    const profiles = Array.isArray(parsed) ? parsed : [parsed];
    return {
      profiles,
      firewallEnabled: profiles.length > 0 && profiles.every((profile) => profile.Enabled === true),
      listeners,
      potentiallyExposed: listeners.filter((item) => ['0.0.0.0', '::', '::0'].includes(item.address)),
      note: 'Listener binding and firewall status do not prove reachability from the internet.',
    };
  }

  try {
    const { stdout } = await command('ufw', ['status']);
    const enabled = /^Status:\s*active/im.test(stdout);
    return {
      firewallEnabled: enabled,
      firewall: 'ufw',
      firewallOutput: stdout.trim(),
      listeners,
      potentiallyExposed: enabled ? [] : listeners.filter((item) => ['0.0.0.0', '::', '*'].includes(item.address)),
      note: 'Listener binding and firewall status do not prove reachability from the internet.',
    };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    try {
      const { stdout } = await command('firewall-cmd', ['--state']);
      const enabled = stdout.trim().toLowerCase() === 'running';
      return {
        firewallEnabled: enabled,
        firewall: 'firewalld',
        firewallOutput: stdout.trim(),
        listeners,
        potentiallyExposed: enabled ? [] : listeners.filter((item) => ['0.0.0.0', '::', '*'].includes(item.address)),
        note: 'Listener binding and firewall status do not prove reachability from the internet.',
      };
    } catch (firewallError) {
      if (firewallError.code !== 'ENOENT') throw firewallError;
      return {
        firewallEnabled: null,
        firewall: 'unknown',
        firewallError: 'Neither ufw nor firewalld is available; firewall rules were not evaluated.',
        listeners,
        potentiallyExposed: [],
      };
    }
  }
}

export async function lookupHost(host) {
  const validHost = validateHost(host);
  const addresses = await dns.lookup(validHost, { all: true, verbatim: true });
  return { host: validHost, addresses };
}

export async function checkDnsLeak() {
  const local = await getLocalInfo();
  const hints = await dns.resolveTxt('whoami.akamai.net');
  return {
    configuredResolvers: local.dns,
    resolverHints: hints.flat(),
    note: 'Resolver hints depend on the DNS provider and may not identify every upstream resolver.',
  };
}

export async function pingHost(host, count = 4) {
  const validHost = validateHost(host);
  const args = process.platform === 'win32'
    ? ['-n', String(count), '-w', '2000', validHost]
    : ['-c', String(count), '-W', '2', validHost];
  try {
    const result = await command('ping', args, count * 3000 + 5000);
    return { host: validHost, alive: true, output: result.stdout.trim() };
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error(`Ping executable unavailable: ${error.message}`, { cause: error });
    return { host: validHost, alive: false, output: `${error.stdout ?? ''}${error.stderr ?? ''}`.trim() };
  }
}

export async function traceHost(host, maxHops = 20) {
  const validHost = validateHost(host);
  const result = process.platform === 'win32'
    ? await command('tracert.exe', ['-d', '-h', String(maxHops), '-w', '1000', validHost], maxHops * 1500)
    : await command('traceroute', ['-n', '-m', String(maxHops), '-w', '1', validHost], maxHops * 1500);
  return { host: validHost, output: result.stdout.trim() };
}

export async function mtrHost(host) {
  const validHost = validateHost(host);
  if (process.platform === 'win32') {
    const result = await command('pathping.exe', ['-n', '-q', '1', '-p', '500', validHost], 180000);
    return { host: validHost, tool: 'pathping', output: result.stdout.trim() };
  }
  const result = await command('mtr', ['--report', '--report-cycles', '5', '--numeric', validHost], 60000);
  return { host: validHost, tool: 'mtr', output: result.stdout.trim() };
}

export function getSnapshotPath() {
  return getToolConfigPath('netinfo', 'last-snapshot.json');
}

export async function createSnapshot() {
  const [interfaces, listeners] = await Promise.all([getInterfaces(), listListeners()]);
  return {
    createdAt: new Date().toISOString(),
    interfaces,
    listeners: listeners.map((item) => `${item.protocol}/${item.address}:${item.port}`),
  };
}

export function compareSnapshots(previous, current) {
  const previousSet = new Set(previous?.listeners ?? []);
  const currentSet = new Set(current.listeners);
  return {
    addedListeners: [...currentSet].filter((item) => !previousSet.has(item)).sort(),
    removedListeners: [...previousSet].filter((item) => !currentSet.has(item)).sort(),
    interfacesChanged: JSON.stringify(previous?.interfaces ?? null) !== JSON.stringify(current.interfaces),
  };
}

export async function saveSnapshot(snapshot, filePath = getSnapshotPath()) {
  const resolved = path.resolve(filePath);
  await fs.mkdir(path.dirname(resolved), { recursive: true });
  const temporary = `${resolved}.${process.pid}.tmp`;
  await fs.writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`);
  await fs.rename(temporary, resolved);
  return resolved;
}

export function renderHtmlReport(title, data) {
  const escape = (value) => String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
  const rows = Object.entries(data).map(([key, value]) =>
    `<tr><th>${escape(key)}</th><td><pre>${escape(JSON.stringify(value, null, 2))}</pre></td></tr>`,
  ).join('\n');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${escape(title)}</title><style>body{font:15px system-ui;max-width:1000px;margin:2rem auto;padding:0 1rem}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:.6rem;text-align:left;vertical-align:top}pre{white-space:pre-wrap;margin:0}</style><h1>${escape(title)}</h1><table>${rows}</table></html>\n`;
}
