#!/usr/bin/env node

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { buildPlan, applyPlan } from '../lib/rename.js';
import { printPlan } from '../lib/planner.js';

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
    console.log(picocolors.bold('\n--- rename-batch ---'));

    const directory = (await rl.question(picocolors.cyan('Verzeichnis (Enter für aktuelles): '), { signal: abortController.signal })).trim() || '.';

    console.log(picocolors.dim('\nVerfügbare Modi:'));
    console.log('  1) Regex ersetzen');
    console.log('  2) Präfix hinzufügen');
    console.log('  3) Suffix hinzufügen');
    console.log('  4) Nummerieren (name-01.ext)');
    console.log('  5) Groß-/Kleinschreibung ändern');

    const modeAnswer = (await rl.question(picocolors.cyan('\nModus (1-5): '), { signal: abortController.signal })).trim();
    const mode = Number(modeAnswer);
    if (![1, 2, 3, 4, 5].includes(mode)) {
      console.log(picocolors.red('Ungültiger Modus.'));
      return null;
    }

    const args = ['--dir', directory, '--mode', String(mode)];

    if (mode === 1) {
      const pattern = (await rl.question(picocolors.cyan('Regex-Pattern (z.B. ^IMG_): '), { signal: abortController.signal })).trim();
      const replacement = (await rl.question(picocolors.cyan('Ersatz (z.B. urlaub-): '), { signal: abortController.signal })).trim();
      if (!pattern) { console.log(picocolors.yellow('Kein Pattern.')); return null; }
      args.push('--pattern', pattern, '--replace', replacement);
    } else if (mode === 2) {
      const prefix = (await rl.question(picocolors.cyan('Präfix: '), { signal: abortController.signal })).trim();
      if (!prefix) return null;
      args.push('--prefix', prefix);
    } else if (mode === 3) {
      const suffix = (await rl.question(picocolors.cyan('Suffix (vor Endung): '), { signal: abortController.signal })).trim();
      if (!suffix) return null;
      args.push('--suffix', suffix);
    } else if (mode === 4) {
      const base = (await rl.question(picocolors.cyan('Basisname (z.B. foto): '), { signal: abortController.signal })).trim();
      if (!base) return null;
      args.push('--name', base);
    } else if (mode === 5) {
      console.log('  1) lowercase\n  2) UPPERCASE\n  3) kebab-case\n  4) snake_case');
      const caseAnswer = (await rl.question(picocolors.cyan('Stil (1-4): '), { signal: abortController.signal })).trim();
      const styles = { '1': 'lower', '2': 'upper', '3': 'kebab', '4': 'snake' };
      const style = styles[caseAnswer];
      if (!style) return null;
      args.push('--case', style);
    }

    const includeFolders = (await rl.question(picocolors.cyan('Auch Ordner umbenennen? [j/N]: '), { signal: abortController.signal })).trim().toLowerCase();
    if (includeFolders === 'j' || includeFolders === 'y') args.push('--include-folders');

    const dryRunAnswer = (await rl.question(picocolors.cyan('Nur simulieren (dry-run)? [J/n]: '), { signal: abortController.signal })).trim().toLowerCase();
    if (dryRunAnswer !== 'n') args.push('--dry-run');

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
  console.log(`rename-batch - batch rename files with regex, prefix, suffix, numbering or case

Usage:
  rename-batch --dir <path> --mode <1-5> [options] [--dry-run]

Options:
  --dir <path>             Directory to process
  --mode <n>               1=regex, 2=prefix, 3=suffix, 4=numbering, 5=case
  --pattern <regex>        Regex pattern (mode 1)
  --replace <text>         Replacement string (mode 1)
  --prefix <text>          Prefix to add (mode 2)
  --suffix <text>          Suffix to add before extension (mode 3)
  --name <text>            Base name for numbering (mode 4)
  --case <style>           lower|upper|kebab|snake (mode 5)
  --include-folders        Also rename directories
  --dry-run                Show plan without renaming
  --undo                   Revert the last operation (reads .rename-undo.json)
  -h, --help               Show this help
`);
}

function parseArguments(args) {
  const options = {
    directory: '.',
    mode: undefined,
    pattern: undefined,
    replace: '',
    prefix: undefined,
    suffix: undefined,
    baseName: undefined,
    caseStyle: undefined,
    includeFolders: false,
    dryRun: false,
    undo: false,
  };
  const valueOptions = new Set(['--dir', '--mode', '--pattern', '--replace', '--prefix', '--suffix', '--name', '--case']);

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--include-folders') options.includeFolders = true;
    else if (arg === '--undo') options.undo = true;
    else if (valueOptions.has(arg)) {
      const value = args[index + 1];
      if (value === undefined) throw new Error(`${arg} requires a value.`);
      if (arg === '--dir') options.directory = value;
      else if (arg === '--mode') options.mode = Number(value);
      else if (arg === '--pattern') options.pattern = value;
      else if (arg === '--replace') options.replace = value;
      else if (arg === '--prefix') options.prefix = value;
      else if (arg === '--suffix') options.suffix = value;
      else if (arg === '--name') options.baseName = value;
      else if (arg === '--case') options.caseStyle = value;
      index += 1;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  if (options.help) return options;
  if (!options.mode && !options.undo) throw new Error('--mode is required (or --undo).');
  if (options.mode && ![1, 2, 3, 4, 5].includes(options.mode)) throw new Error('--mode must be 1-5.');
  return options;
}

export async function main(args = process.argv.slice(2)) {
  let options;
  try {
    options = parseArguments(args);
  } catch (error) {
    console.error(`rename-batch: ${error.message}`);
    return 2;
  }

  if (options.help) {
    printHelp();
    return 0;
  }

  try {
    const directory = path.resolve(options.directory);

    if (options.undo) {
      const { undoLast } = await import('../lib/rename.js');
      const result = await undoLast(directory);
      console.log(picocolors.green(`✅ ${result.restored} Datei(en) zurückbenannt.`));
      return 0;
    }

    const plan = await buildPlan(directory, options);
    printPlan(plan, picocolors);

    if (plan.renames.length === 0) {
      console.log(picocolors.yellow('\nKeine Dateien zu benennen.'));
      return 0;
    }

    if (plan.conflicts.length > 0) {
      console.error(picocolors.red(`\n❌ ${plan.conflicts.length} Konflikt(e) gefunden. Abbruch.`));
      for (const conflict of plan.conflicts) {
        console.error(`   ${conflict.reason}: ${conflict.path}`);
      }
      return 1;
    }

    if (options.dryRun) {
      console.log(picocolors.dim('\n(Dry-Run: keine Datei wurde geändert.)'));
      return 0;
    }

    const result = await applyPlan(plan);
    console.log(picocolors.green(`\n✅ ${result.renamed} Datei(en) umbenannt.`));
    if (result.undoFile) {
      console.log(picocolors.dim(`Undo-Datei: ${result.undoFile}`));
    }
    return 0;
  } catch (error) {
    console.error(`rename-batch: ${error.message}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.length <= 2 ? await askMenuArguments() : process.argv.slice(2);
  if (args) process.exitCode = await main(args);
}