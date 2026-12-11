#!/usr/bin/env node

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
// KORREKT: Da die Datei in bin/ liegt und stats.js in lib/, bleibt der Pfad so.
import { scanDirectory, formatBytes, renderTree } from '../lib/stats.js';

let picocolors;
try {
  picocolors = (await import('picocolors')).default;
} catch {
  picocolors = { bold: (v) => v, cyan: (v) => v, green: (v) => v, red: (v) => v, yellow: (v) => v, dim: (v) => v };
}

async function askMenuArguments() {
  const rl = readline.createInterface({ input, output });
  const abortController = new AbortController();
  const onSigint = () => abortController.abort();
  process.once('SIGINT', onSigint);

  try {
    console.log(picocolors.bold('\n--- dir-stats ---'));
    
    // 1. Verzeichnis
    const dirAnswer = (await rl.question(picocolors.cyan(`Verzeichnis (Enter für "${process.cwd()}"): `), { signal: abortController.signal })).trim();
    const args = [dirAnswer || '.'];

    // 2. Tiefe (Optional, da das Tool einen Default von 3 hat)
    const depthAnswer = (await rl.question(picocolors.cyan('Maximale Tiefe (Enter für 3): '), { signal: abortController.signal })).trim();
    if (depthAnswer) args.push('--depth', depthAnswer);

    // 3. Top-Anzahl (Optional, Default 10)
    const topAnswer = (await rl.question(picocolors.cyan('Top-Dateien/Ordner (Enter für 10): '), { signal: abortController.signal })).trim();
    if (topAnswer) args.push('--top', topAnswer);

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
    // FIX: Verhindert, dass der Node-Prozess nach dem Menü hängen bleibt
    if (process.stdin.isTTY) process.stdin.pause(); 
  }
}

function printHelp() {
  console.log(`dir-stats - visualize directory sizes

Usage:
  dir-stats [directory] [options]

Options:
  --depth <n>   Maximum tree depth (default: 3)
  --top <n>     Number of largest files and folders to list (default: 10)
  --json        Output structured JSON
  --dry-run     Explicitly mark the read-only report as a preview
  -h, --help    Show this help
`);
}

function parseArguments(args) {
  const options = { directory: '.', depth: 3, top: 10, json: false, dryRun: false };
  let hasDirectory = false;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--depth' || arg === '--top') {
      const rawValue = args[index + 1];
      if (rawValue === undefined || !/^\d+$/.test(rawValue)) {
        throw new Error(`${arg} requires a non-negative integer.`);
      }

      const value = Number(rawValue);
      if (!Number.isSafeInteger(value)) {
        throw new Error(`${arg} must be a safe integer.`);
      }

      options[arg === '--depth' ? 'depth' : 'top'] = value;
      index += 1;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (hasDirectory) {
      throw new Error('Only one directory can be scanned.');
    } else {
      options.directory = arg;
      hasDirectory = true;
    }
  }

  return options;
}

function color(text, code, enabled) {
  return enabled ? `\u001b[${code}m${text}\u001b[0m` : text;
}

function formatReport(report, options, colorEnabled) {
  const lines = [
    `Directory: ${report.root}`,
    `Files: ${report.summary.files}  Folders: ${report.summary.directories}  Total: ${formatBytes(report.summary.bytes)}`,
  ];

  if (options.dryRun) {
    lines.push(color('Dry run: read-only report; no files were changed.', '33', colorEnabled));
  }

  lines.push('', 'Tree:', renderTree(report.tree, options.depth, colorEnabled), '', 'Largest folders:');
  if (report.largestDirectories.length === 0) {
    lines.push('  (none)');
  } else {
    report.largestDirectories.slice(0, options.top).forEach((item, index) => {
      lines.push(`  ${index + 1}. ${item.path}  ${formatBytes(item.sizeBytes)}`);
    });
  }

  lines.push('', 'Largest files:');
  if (report.largestFiles.length === 0) {
    lines.push('  (none)');
  } else {
    report.largestFiles.slice(0, options.top).forEach((item, index) => {
      lines.push(`  ${index + 1}. ${item.path}  ${formatBytes(item.sizeBytes)}`);
    });
  }

  return lines.join('\n');
}

export async function main(args = process.argv.slice(2)) {
  let options;

  try {
    options = parseArguments(args);
  } catch (error) {
    console.error(`dir-stats: ${error.message}`);
    return 2;
  }

  if (options.help) {
    printHelp();
    return 0;
  }

  const root = path.resolve(options.directory);

  try {
    const report = await scanDirectory(root);
    report.dryRun = options.dryRun;

    if (options.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(formatReport(report, options, Boolean(process.stdout.isTTY && !process.env.NO_COLOR)));
    }

    return 0;
  } catch (error) {
    console.error(`dir-stats: ${error.message}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.length <= 2 ? await askMenuArguments() : process.argv.slice(2);
  if (args) process.exitCode = await main(args);
}