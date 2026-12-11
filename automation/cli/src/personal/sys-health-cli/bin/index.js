#!/usr/bin/env node

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { collectHealth, formatBytes } from '../lib/health.js';

let picocolors;
try {
  picocolors = (await import('picocolors')).default;
} catch {
  picocolors = { bold: (v) => v, cyan: (v) => v, green: (v) => v, red: (v) => v, yellow: (v) => v };
}

async function askMenuArguments() {
  const rl = readline.createInterface({ input, output });
  const abortController = new AbortController();
  const onSigint = () => abortController.abort();
  process.once('SIGINT', onSigint);

  try {
    console.log(picocolors.bold('\n--- sys-health ---'));
    
    // 1. Prozessanzahl abfragen
    const topAnswer = (await rl.question(picocolors.cyan('Anzahl Prozesse (Enter für 10): '), { signal: abortController.signal })).trim();
    const args = [];
    if (topAnswer) {
      if (/^\d+$/.test(topAnswer) && Number(topAnswer) >= 1) {
        args.push('--top', topAnswer);
      } else {
        console.log(picocolors.yellow('Ungültiger Wert; verwende 10.'));
      }
    }

    // 2. JSON-Ausgabe abfragen
    const jsonAnswer = (await rl.question(picocolors.cyan('Als JSON ausgeben? [j/N]: '), { signal: abortController.signal })).trim().toLowerCase();
    if (jsonAnswer === 'j' || jsonAnswer === 'y') {
      args.push('--json');
    }

    // 3. Dry-Run abfragen
    const dryRunAnswer = (await rl.question(picocolors.cyan('Nur simulieren (dry-run)? [j/N]: '), { signal: abortController.signal })).trim().toLowerCase();
    if (dryRunAnswer === 'j' || dryRunAnswer === 'y') {
      args.push('--dry-run');
    }

    return args;
  } catch (error) {
    if (error?.name === 'AbortError') {
      console.log(picocolors.yellow('\nAbgebrochen.'));
      return null;
    }
    throw error;
  } finally {
    process.removeListener('SIGINT', onSigint);
    rl.close();
    // FIX: Verhindert, dass der Node-Prozess hängen bleibt
    if (process.stdin.isTTY) process.stdin.pause();
  }
}

function printHelp() {
  console.log(`sys-health - system health dashboard

Usage:
  sys-health [options]

Options:
  --top <n>   Number of processes to show (default: 10)
  --json      Output structured JSON
  --dry-run   Mark this read-only report as a preview
  -h, --help  Show this help
`);
}

function parseArguments(args) {
  const options = { top: 10, json: false, dryRun: false };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--json') {
      options.json = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--top') {
      const value = args[index + 1];
      if (!value || !/^\d+$/.test(value) || Number(value) < 1) {
        throw new Error('--top requires a positive integer.');
      }
      options.top = Number(value);
      index += 1;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return options;
}

function renderTable(report, top, dryRun) {
  const lines = [
    `Memory: ${formatBytes(report.memory.usedBytes)} / ${formatBytes(report.memory.totalBytes)} (${report.memory.usedPercent.toFixed(1)}%)`,
    '',
    'Top processes by resident memory:',
    'PID       PROCESS                 RAM        CPU',
  ];

  for (const process of report.processes.slice(0, top)) {
    const pid = String(process.pid).padEnd(9);
    const name = process.name.slice(0, 23).padEnd(23);
    const memory = formatBytes(process.memoryBytes).padEnd(10);
    const cpu = process.cpuSeconds == null ? 'n/a' : `${process.cpuSeconds.toFixed(1)}s`;
    lines.push(`${pid}${name}${memory}${cpu}`);
  }

  lines.push('', 'Disks:');
  for (const disk of report.disks) {
    lines.push(`  ${disk.name}: ${formatBytes(disk.usedBytes)} / ${formatBytes(disk.totalBytes)} (${disk.usedPercent.toFixed(1)}% used)`);
  }

  lines.push('', 'Network interfaces:');
  for (const network of report.network) {
    lines.push(`  ${network.name}: ${network.addresses.join(', ') || 'no address'}`);
  }

  if (dryRun) {
    lines.push('', 'Dry run: read-only report; no system settings were changed.');
  }
  return lines.join('\n');
}

export async function main(args = process.argv.slice(2)) {
  let options;
  try {
    options = parseArguments(args);
  } catch (error) {
    console.error(`sys-health: ${error.message}`);
    return 2;
  }

  if (options.help) {
    printHelp();
    return 0;
  }

  try {
    const report = await collectHealth();
    report.dryRun = options.dryRun;
    if (options.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(renderTable(report, options.top, options.dryRun));
    }
    return 0;
  } catch (error) {
    console.error(`sys-health: ${error.message}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.length <= 2 ? await askMenuArguments() : process.argv.slice(2);
  if (args) process.exitCode = await main(args);
}