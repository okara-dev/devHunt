#!/usr/bin/env node

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { scanRepositories } from '../lib/scan.js';
import { printReport, formatJson } from '../lib/report.js';

let picocolors;
try {
  picocolors = (await import('picocolors')).default;
} catch {
  picocolors = { bold: (v) => v, cyan: (v) => v, green: (v) => v, red: (v) => v, yellow: (v) => v, dim: (v) => v, magenta: (v) => v };
}

async function askMenuArguments() {
  const rl = readline.createInterface({ input, output });
  const abortController = new AbortController();
  const onSigint = () => abortController.abort();
  process.once('SIGINT', onSigint);

  try {
    console.log(picocolors.bold('\n--- repo-scan ---'));
    const rootAnswer = (await rl.question(picocolors.cyan(`Wurzelverzeichnis (Enter für "${process.cwd()}"): `), { signal: abortController.signal })).trim();
    const root = rootAnswer || process.cwd();

    const outdatedAnswer = (await rl.question(picocolors.cyan('Veraltete Abhängigkeiten prüfen (npm only, langsam)? [j/N]: '), { signal: abortController.signal })).trim().toLowerCase();
    const checkOutdated = outdatedAnswer === 'j' || outdatedAnswer === 'y';

    const jsonAnswer = (await rl.question(picocolors.cyan('Als JSON ausgeben? [j/N]: '), { signal: abortController.signal })).trim().toLowerCase();
    const json = jsonAnswer === 'j' || jsonAnswer === 'y';

    const args = [root];
    if (checkOutdated) args.push('--check-outdated');
    if (json) args.push('--json');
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
    if (process.stdin.isTTY) process.stdin.pause();
  }
}

function printHelp() {
  console.log(`repo-scan - scan folders for project manifests

Usage:
  repo-scan [root] [options]

Options:
  --check-outdated   Run "npm outdated" for Node.js projects (slow)
  --json             Output structured JSON
  --depth <n>        Maximum recursion depth (default: unlimited)
  -h, --help         Show this help
`);
}

function parseArguments(args) {
  const options = { root: process.cwd(), checkOutdated: false, json: false, depth: Infinity };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--check-outdated') options.checkOutdated = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--depth') {
      const value = args[index + 1];
      if (!value || !/^\d+$/.test(value)) throw new Error('--depth requires a non-negative integer.');
      options.depth = Number(value);
      index += 1;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      options.root = arg;
    }
  }
  return options;
}

export async function main(args = process.argv.slice(2)) {
  let options;
  try {
    options = parseArguments(args);
  } catch (error) {
    console.error(`repo-scan: ${error.message}`);
    return 2;
  }

  if (options.help) {
    printHelp();
    return 0;
  }

  try {
    const root = path.resolve(options.root);
    console.log(picocolors.dim(`\nScanne ${root} ...`));
    const result = await scanRepositories(root, { depth: options.depth, checkOutdated: options.checkOutdated });

    if (options.json) {
      console.log(formatJson(result));
    } else {
      printReport(result);
    }
    return 0;
  } catch (error) {
    console.error(`repo-scan: ${error.message}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.length <= 2 ? await askMenuArguments() : process.argv.slice(2);
  if (args) process.exitCode = await main(args);
}