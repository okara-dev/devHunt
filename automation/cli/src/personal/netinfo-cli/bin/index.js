#!/usr/bin/env node

import readline from 'readline';
import { getLocalInfo } from '../lib/local.js';
import { getPublicInfo } from '../lib/public.js';
import { parsePortList, scanPorts } from '../lib/ports.js';
import { scanNetwork } from '../lib/network.js';
import { scanWifi } from '../lib/wifi.js';
import { speedtest } from '../lib/speedtest.js';
import {
  checkDnsLeak,
  checkFirewallExposure,
  compareSnapshots,
  createSnapshot,
  getInterfaces,
  getSnapshotPath,
  getTopConnections,
  listListeners,
  lookupHost,
  mtrHost,
  pingHost,
  renderHtmlReport,
  saveSnapshot,
  traceHost,
} from '../lib/diagnostics.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { writeJson } from '../../../core/output.js';
import { planOrExecute } from '../../../core/dry-run.js';
import { resolveUserPath } from '../../../core/paths.js';

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const c = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m',
  bold: '\x1b[1m',
  dim: '\x1b[2m'
};

function showBanner() {
  console.log(`
${c.bold}${c.cyan}╔═══════════════════════════════════════════════════════════════════╗
║              🌐 Network Info - Diagnose Your Network             ║
║             IPs, Ports, WLAN, Netzwerk-Scan, Speedtest            ║
╚═══════════════════════════════════════════════════════════════════╝${c.reset}
`);
}

function showHelp() {
  console.log(`
${c.bold}Commands:${c.reset}
  ${c.green}info${c.reset}                       - Show all network info (local + public)
  ${c.green}local${c.reset}                      - Show local network info
  ${c.green}public${c.reset}                     - Show public IP + location
  ${c.green}ports <host> <80,443,8080>${c.reset} - Scan ports on a host
  ${c.green}scan [192.168.1.0/24]${c.reset}      - Scan network for devices
  ${c.green}wifi${c.reset}                       - Scan WLAN networks
  ${c.green}speedtest${c.reset}                  - Test internet speed
  ${c.green}top${c.reset}                        - Top network connections by process
  ${c.green}watch --alert-new${c.reset}          - Alert when new listeners appear
  ${c.green}--interfaces${c.reset}               - Show IP, MAC, gateway, DHCP, WLAN
  ${c.green}--exposed${c.reset}                  - Inspect firewall profiles and listeners
  ${c.green}diff${c.reset}                       - Compare with the last saved snapshot
  ${c.green}help${c.reset}                       - Show this help
  ${c.green}exit${c.reset}                       - Exit

${c.dim}Examples:${c.reset}
  netinfo info
  netinfo ports google.com 80,443
  netinfo scan 192.168.0.0/24
  netinfo wifi
  netinfo speedtest
`);
}

function showDirectHelp() {
  console.log(`netinfo - Network diagnostics

Usage:
  netinfo top [--json]
  netinfo watch --alert-new [--json]
  netinfo --exposed [--json]
  netinfo --dns <host> | --dns-leak
  netinfo --ping <host> | --trace <host> | --mtr <host>
  netinfo --interfaces [--json]
  netinfo diff [--dry-run] [--json]
  netinfo info --report html [--output <file>] [--dry-run]
  netinfo speedtest [--json]

Options:
  --json                  Structured output
  --report html           Write an HTML report
  --output <path>         Report destination
  --dry-run               Preview file-writing operations
  --overwrite             Replace an existing report
`);
}

function parseDirectArguments(args) {
  const parsed = { positionals: [], json: false, dryRun: false, overwrite: false };
  const commandNames = new Set([
    'info', 'local', 'public', 'top', 'watch', 'exposed', 'dns', 'ping',
    'trace', 'mtr', 'interfaces', 'diff', 'speed', 'speedtest', 'ports',
    'scan', 'wifi',
  ]);
  const setAction = (action) => {
    if (parsed.action && parsed.action !== action) throw new Error('Choose one network operation at a time.');
    parsed.action = action;
  };
  const valueOptions = new Set(['--dns', '--ping', '--trace', '--mtr', '--report', '--output']);

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (commandNames.has(arg) && !parsed.action) {
      parsed.action = arg === 'speedtest' ? 'speed' : arg;
    } else if (arg === '--json') {
      parsed.json = true;
    } else if (arg === '--dry-run') {
      parsed.dryRun = true;
    } else if (arg === '--overwrite') {
      parsed.overwrite = true;
    } else if (arg === '--alert-new') {
      parsed.alertNew = true;
    } else if (arg === '--exposed') {
      setAction('exposed');
    } else if (arg === '--interfaces') {
      setAction('interfaces');
    } else if (arg === '--dns-leak') {
      setAction('dns-leak');
    } else if (arg === '--speed') {
      setAction('speed');
    } else if (valueOptions.has(arg)) {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`${arg} requires a value.`);
      if (arg === '--dns') {
        setAction('dns');
        parsed.host = value;
      } else if (arg === '--ping') {
        setAction('ping');
        parsed.host = value;
      } else if (arg === '--trace') {
        setAction('trace');
        parsed.host = value;
      } else if (arg === '--mtr') {
        setAction('mtr');
        parsed.host = value;
      } else if (arg === '--report') {
        parsed.report = value;
      } else if (arg === '--output') {
        parsed.output = value;
      }
      index += 1;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      parsed.positionals.push(arg);
    }
  }
  if (!parsed.action) parsed.action = 'info';
  if (parsed.report && parsed.report !== 'html') throw new Error('--report supports only html.');
  if (parsed.action === 'watch' && !parsed.alertNew) throw new Error('watch requires --alert-new.');
  if (['dns', 'ping', 'trace', 'mtr'].includes(parsed.action) && !parsed.host) {
    parsed.host = parsed.positionals.shift();
  }
  if (['dns', 'ping', 'trace', 'mtr'].includes(parsed.action) && !parsed.host) {
    throw new Error(`${parsed.action} requires a hostname or IP address.`);
  }
  if (['dns', 'ping', 'trace', 'mtr'].includes(parsed.action) && parsed.positionals.length > 0) {
    throw new Error(`${parsed.action} accepts only one hostname or IP address.`);
  }
  if (parsed.action === 'ports' && parsed.positionals.length !== 2) {
    throw new Error('ports requires <host> <port1,port2,...>.');
  }
  if (parsed.action === 'scan' && parsed.positionals.length > 1) {
    throw new Error('scan accepts at most one subnet.');
  }
  if (!['ports', 'scan', 'dns', 'ping', 'trace', 'mtr'].includes(parsed.action) && parsed.positionals.length > 0) {
    throw new Error(`${parsed.action} does not accept positional arguments.`);
  }
  return parsed;
}

function printStructured(result, json) {
  if (json) {
    writeJson(result);
    return;
  }
  if (Array.isArray(result)) {
    console.table(result);
  } else {
    console.log(JSON.stringify(result, null, 2));
  }
}

async function writeHtmlReport(options, title, data) {
  const output = resolveUserPath(options.output ?? 'netinfo-report.html');
  return planOrExecute(options, async () => ({ output, title }), async () => {
    if (!options.overwrite) {
      try {
        await fs.access(output);
        throw new Error(`Report already exists: ${output}. Use --overwrite to replace it.`);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    await fs.mkdir(path.dirname(output), { recursive: true });
    await fs.writeFile(output, renderHtmlReport(title, data), { flag: options.overwrite ? 'w' : 'wx' });
    return { status: 'done', output, title };
  });
}

async function runDirectCommand(args) {
  if (args.length === 0) return null;
  if (args[0] === '--help' || args[0] === '-h' || args[0] === 'help') {
    showDirectHelp();
    return 0;
  }
  let options;
  try {
    options = parseDirectArguments(args);
  } catch (error) {
    console.error(`netinfo: ${error.message}`);
    return 2;
  }
  rl.close();

  try {
    let result;
    switch (options.action) {
      case 'top':
        result = await getTopConnections();
        break;
      case 'watch': {
        let previous = new Set((await listListeners()).map((item) => `${item.protocol}/${item.address}:${item.port}`));
        console.log('Watching for new listening ports. Press Ctrl+C to stop.');
        return new Promise((resolve) => {
          const timer = setInterval(async () => {
            try {
              const currentListeners = await listListeners();
              const current = new Set(currentListeners.map((item) => `${item.protocol}/${item.address}:${item.port}`));
              const added = [...current].filter((item) => !previous.has(item));
              for (const listener of added) {
                if (options.json) console.log(JSON.stringify({ event: 'new-listener', listener }));
                else console.warn(`New listener detected: ${listener}`);
              }
              previous = current;
            } catch (error) {
              console.error(`netinfo watch: ${error.message}`);
              process.exitCode = 1;
            }
          }, 2000);
          process.once('SIGINT', () => {
            clearInterval(timer);
            process.exitCode = process.exitCode || 130;
            resolve(130);
          });
        });
      }
      case 'exposed':
        result = await checkFirewallExposure();
        break;
      case 'dns':
        result = await lookupHost(options.host);
        break;
      case 'dns-leak':
        result = await checkDnsLeak();
        break;
      case 'ping':
        result = await pingHost(options.host);
        break;
      case 'trace':
        result = await traceHost(options.host);
        break;
      case 'mtr':
        result = await mtrHost(options.host);
        break;
      case 'interfaces':
        result = await getInterfaces();
        break;
      case 'diff': {
        const current = await createSnapshot();
        const snapshotPath = getSnapshotPath();
        let previous;
        try {
          previous = JSON.parse(await fs.readFile(snapshotPath, 'utf8'));
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
        result = previous
          ? { status: options.dryRun ? 'planned' : 'done', changes: compareSnapshots(previous, current), current }
          : { status: options.dryRun ? 'planned' : 'no-baseline', changes: null, current };
        if (!options.dryRun) result.snapshot = await saveSnapshot(current, snapshotPath);
        break;
      }
      case 'speed':
        result = await speedtest();
        break;
      case 'ports': {
        const [host, ports] = options.positionals;
        if (!host || !ports) throw new Error('ports requires <host> <port1,port2,...>.');
        result = await scanPorts(host, parsePortList(ports));
        break;
      }
      case 'scan':
        result = await scanNetwork(options.positionals[0] ?? null);
        break;
      case 'wifi':
        result = await scanWifi();
        break;
      case 'public':
        result = await getPublicInfo();
        break;
      case 'local':
        result = await getLocalInfo();
        break;
      default:
        result = { local: await getLocalInfo(), public: await getPublicInfo() };
    }

    if (options.report === 'html') {
      result = await writeHtmlReport(options, `Network report (${options.action})`, result);
    }
    printStructured(result, options.json);
    return result.status === 'error' ? 1 : 0;
  } catch (error) {
    if (options.json) writeJson({ status: 'error', error: error.message });
    else console.error(`${c.red}netinfo: ${error.message}${c.reset}`);
    return 1;
  }
}

function showProgress(current, total, message = '') {
  const percentage = Math.round((current / total) * 100);
  const barLength = 30;
  const filled = Math.round((percentage / 100) * barLength);
  const bar = '█'.repeat(filled) + '░'.repeat(barLength - filled);
  process.stdout.write(`\r${c.dim}[${bar}] ${percentage}% ${message}${c.reset}`);
  if (percentage === 100) process.stdout.write('\n');
}

async function handleInfo() {
  try {
    const local = await getLocalInfo();
    
    console.log(`\n${c.bold}🌐 Network Information${c.reset}`);
    console.log('='.repeat(50));
    console.log(`  ${c.blue}Lokale IP:${c.reset}       ${local.ips.join(', ')}`);
    console.log(`  ${c.blue}MAC-Adresse:${c.reset}     ${local.mac || 'N/A'}`);
    console.log(`  ${c.blue}Gateway:${c.reset}         ${local.gateway || 'N/A'}`);
    console.log(`  ${c.blue}DNS-Server:${c.reset}      ${local.dns.join(', ') || 'N/A'}`);
    console.log(`  ${c.blue}Hostname:${c.reset}        ${local.hostname}`);
    console.log(`  ${c.blue}Plattform:${c.reset}       ${local.platform}`);

    console.log(`\n${c.dim}⏳ Lade öffentliche IP...${c.reset}`);
    const publicInfo = await getPublicInfo();
    
    console.log(`\n  ${c.blue}Öffentliche IP:${c.reset}  ${c.bold}${publicInfo.ip}${c.reset}`);
    console.log(`  ${c.blue}Standort:${c.reset}        ${publicInfo.city}, ${publicInfo.country}`);
    console.log(`  ${c.blue}ISP:${c.reset}             ${publicInfo.isp}`);
  } catch (error) {
    console.log(`${c.red}❌ Fehler: ${error.message}${c.reset}`);
  }
}

async function handlePorts(args) {
  if (args.length < 2) {
    console.log(`${c.yellow}Usage: ports <host> <port1,port2,...>${c.reset}`);
    console.log(`${c.dim}Beispiel: ports google.com 80,443,8080${c.reset}`);
    return;
  }

  const host = args[0];
  const ports = parsePortList(args[1]);

  console.log(`\n${c.bold}🔍 Port-Scan: ${host}${c.reset}`);
  console.log('='.repeat(50));

  const results = await scanPorts(host, ports, (progress) => {
    showProgress(progress.current, progress.total, `Prüfe Port ${progress.port}...`);
  });

  results.forEach(r => {
    const icon = r.open ? '✅' : '❌';
    const color = r.open ? c.green : c.red;
    const status = r.open ? 'offen' : 'geschlossen';
    const service = r.service ? ` (${r.service})` : '';
    console.log(`  Port ${r.port.toString().padEnd(6)} ${color}${icon} ${status}${c.reset}${service}`);
  });
}

async function handleScan(args) {
  const subnet = args[0] || null;

  console.log(`\n${c.bold}🔍 Netzwerk-Scan${c.reset}`);
  console.log('='.repeat(50));

  if (!subnet) {
    console.log(`${c.dim}💡 Dein Netzwerk wird automatisch erkannt...${c.reset}\n`);
  }

  const devices = await scanNetwork(subnet, (progress) => {
    showProgress(progress.current, progress.total, `Scanne ${progress.current}/${progress.total}`);
  });

  if (devices.length === 0) {
    console.log(`${c.yellow}Keine Geräte gefunden.${c.reset}`);
    return;
  }

  console.log(`\n${c.green}✅ ${devices.length} aktive Geräte gefunden:${c.reset}\n`);
  devices.forEach(d => {
    console.log(`  ${c.cyan}${d.ip.padEnd(16)}${c.reset} ${c.bold}${d.hostname || 'Unbekannt'}${c.reset}`);
  });
}

async function handleWifi() {
  console.log(`\n${c.bold}📡 WLAN-Scan${c.reset}`);
  console.log('='.repeat(50));

  try {
    const networks = await scanWifi();

    if (networks.length === 0) {
      console.log(`${c.yellow}Keine WLAN-Netzwerke gefunden.${c.reset}`);
      return;
    }

    networks.forEach(n => {
      const signalPercent = n.signal || 0;
      const signalBars = '📶'.repeat(Math.max(1, Math.ceil(signalPercent / 25)));
      const security = n.security || 'offen';
      const secColor = security.toLowerCase().includes('offen') ? c.red : c.green;
      console.log(`  ${c.cyan}${n.ssid.padEnd(28)}${c.reset} ${signalBars} ${signalPercent}%  ${secColor}${security}${c.reset}  Kanal ${n.channel || '?'}`);
    });
  } catch (error) {
    console.log(`${c.red}❌ Fehler: ${error.message}${c.reset}`);
  }
}

async function handleSpeedtest() {
  console.log(`\n${c.bold}⚡ Speedtest${c.reset}`);
  console.log('='.repeat(50));

  try {
    const result = await speedtest((step) => {
      process.stdout.write(`\r${c.dim}${step}${c.reset}                                `);
    });
    console.log('');

    console.log(`\n  ${c.blue}📥 Download:${c.reset}  ${c.green}${c.bold}${result.download} Mbit/s${c.reset}`);
    console.log(`  ${c.blue}📤 Upload:${c.reset}    ${c.green}${c.bold}${result.upload} Mbit/s${c.reset}`);
    console.log(`  ${c.blue}📡 Ping:${c.reset}      ${result.ping}ms`);
  } catch (error) {
    console.log(`${c.red}❌ Fehler: ${error.message}${c.reset}`);
  }
}

async function main() {
  const directResult = await runDirectCommand(process.argv.slice(2));
  if (directResult !== null) {
    process.exitCode = directResult;
    rl.close();
    return;
  }

  showBanner();
  showHelp();

  console.log(`\n${c.dim}💡 Tipp: 'info' für alle Netzwerk-Infos${c.reset}`);
  console.log('─'.repeat(50));

  rl.on('line', async (input) => {
    const parts = input.trim().split(/\s+/);
    const cmd = parts[0]?.toLowerCase();
    const args = parts.slice(1);

    try {
      switch (cmd) {
        case 'info':
        case 'i':
          await handleInfo();
          break;
        case 'local':
        case 'l': {
          const local = await getLocalInfo();
          console.log(`\n${c.bold}💻 Lokale Netzwerk-Infos${c.reset}`);
          console.log('='.repeat(50));
          console.log(`  ${c.blue}IPs:${c.reset}         ${local.ips.join(', ')}`);
          console.log(`  ${c.blue}MAC:${c.reset}         ${local.mac || 'N/A'}`);
          console.log(`  ${c.blue}Gateway:${c.reset}     ${local.gateway || 'N/A'}`);
          console.log(`  ${c.blue}DNS:${c.reset}         ${local.dns.join(', ') || 'N/A'}`);
          console.log(`  ${c.blue}Hostname:${c.reset}    ${local.hostname}`);
          console.log(`  ${c.blue}Plattform:${c.reset}   ${local.platform}`);
          break;
        }
        case 'public':
        case 'p': {
          console.log(`${c.dim}⏳ Lade öffentliche IP...${c.reset}`);
          const pub = await getPublicInfo();
          console.log(`\n${c.bold}🌍 Öffentliche IP${c.reset}`);
          console.log('='.repeat(50));
          console.log(`  ${c.blue}IP:${c.reset}          ${c.bold}${pub.ip}${c.reset}`);
          console.log(`  ${c.blue}Land:${c.reset}        ${pub.country}`);
          console.log(`  ${c.blue}Stadt:${c.reset}       ${pub.city}`);
          console.log(`  ${c.blue}ISP:${c.reset}         ${pub.isp}`);
          break;
        }
        case 'ports':
        case 'port':
          await handlePorts(args);
          break;
        case 'scan':
          await handleScan(args);
          break;
        case 'wifi':
          await handleWifi();
          break;
        case 'speedtest':
        case 'speed':
          await handleSpeedtest();
          break;
        case 'help':
        case 'h':
          showHelp();
          break;
        case 'exit':
        case 'quit':
        case 'q':
          console.log(`\n${c.bold}👋 Tschüss!${c.reset}`);
          process.exit(0);
          break;
        default:
          if (cmd) {
            console.log(`${c.red}❌ Unbekannter Befehl: ${cmd}${c.reset}`);
            console.log(`${c.yellow}💡 Tippe 'help' für Hilfe${c.reset}`);
          }
      }
    } catch (error) {
      console.log(`${c.red}❌ Fehler: ${error.message}${c.reset}`);
    }
  });

  process.stdout.write(`\n${c.cyan}netinfo${c.reset}> `);
}

process.on('uncaughtException', (error) => {
  console.error(`${c.red}❌ Unerwarteter Fehler: ${error.message}${c.reset}`);
  process.exitCode = 1;
  rl.close();
});

main();