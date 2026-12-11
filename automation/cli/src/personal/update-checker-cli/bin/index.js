#!/usr/bin/env node

import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import {
  isWingetAvailable,
  listWingetUpdates,
  upgradeAllWinget
} from '../lib/winget.js';
import {
  listWindowsUpdates,
  installWindowsUpdates
} from '../lib/windows-update.js';
import { ask, closePrompt } from '../lib/prompt.js';
import {
  collectUpdateSources,
  compareGithubReleases,
  filterUpdates,
  loadUpdateConfig,
  upgradeUpdates,
} from '../lib/multi-source.js';
import { scheduleDailyCheck, sendWindowsToast } from '../lib/windows-actions.js';
import { formatTable, writeJson } from '../../../core/output.js';
import { createLogger } from '../../../core/logging.js';

let picocolors;
try {
  picocolors = (await import('picocolors')).default;
} catch {
  picocolors = { bold: (v) => v, cyan: (v) => v, green: (v) => v, red: (v) => v, yellow: (v) => v, dim: (v) => v, magenta: (v) => v };
}

const logger = createLogger('updatecheck');

// ============================================================
// BANNER
// ============================================================

function showBanner() {
  console.log(`
${picocolors.bold(picocolors.cyan(`╔═══════════════════════════════════════════════════════════════╗
║              🔄 Update Checker - Windows Updates             ║
║         Prüft und installiert verfügbare Updates             ║
╚═══════════════════════════════════════════════════════════════╝`))}
`);
}

function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function printDirectHelp() {
  console.log(`updatecheck - Multi-source package and Windows update checker

Usage:
  updatecheck --check-all [--json] [--ignore <app>] [--security-only]
  updatecheck --check-all --upgrade [--dry-run] [--only <app>]
  updatecheck --check-all --notify
  updatecheck --schedule

Sources: Windows Update, winget, choco, scoop, npm -g, pip, cargo, and
installed Windows applications. Configure GitHub release lookups in
~/.config/updatecheck/config.toml using [github] application-name = "owner/repo".
--schedule creates a daily 09:00 Task Scheduler job that checks and notifies.
`);
}

function parseDirectOptions(args) {
  const options = { ignore: [] };
  const values = new Set(['--only', '--ignore', '--config']);
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--check-all') options.checkAll = true;
    else if (arg === '--upgrade') options.upgrade = true;
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--notify') options.notify = true;
    else if (arg === '--schedule') options.schedule = true;
    else if (arg === '--security-only') options.securityOnly = true;
    else if (arg === '--json') options.json = true;
    else if (values.has(arg)) {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`${arg} requires a value.`);
      if (arg === '--only') options.only = value;
      if (arg === '--ignore') options.ignore.push(value);
      if (arg === '--config') options.configPath = value;
      index += 1;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (options.upgrade && !options.checkAll) {
    throw new Error('--upgrade requires --check-all.');
  }
  if (options.dryRun && !options.upgrade) {
    throw new Error('--dry-run is used with --upgrade.');
  }
  if (options.schedule && (options.checkAll || options.upgrade)) {
    throw new Error('--schedule cannot be combined with --check-all or --upgrade.');
  }
  if (!options.schedule && !options.checkAll) {
    throw new Error('Specify --check-all or --schedule.');
  }
  return options;
}

function printUpdateTable(updates) {
  const headers = ['App', 'Installed', 'Available', 'Source', 'Update command'];
  const rows = updates.map((item) => [
    item.name, item.installed, item.available, item.source, item.updateCommand || 'N/A',
  ]);
  console.log(formatTable(headers, rows, { maximumWidth: 54 }));
}

async function runDirectCommand(args) {
  if (args.length === 0) return null;
  if (args[0] === '--help' || args[0] === '-h' || args[0] === 'help') {
    printDirectHelp();
    return 0;
  }

  let options;
  try {
    options = parseDirectOptions(args);
  } catch (error) {
    console.error(`updatecheck: ${error.message}`);
    return 2;
  }

  try {
    if (options.schedule) {
      const entryPoint = fileURLToPath(import.meta.url);
      const result = await scheduleDailyCheck(entryPoint);
      if (options.json) writeJson(result);
      else console.log(`Scheduled ${result.task} daily at ${result.time}.`);
      return 0;
    }

    const scan = await collectUpdateSources();
    const config = await loadUpdateConfig(options.configPath);
    const githubResults = await compareGithubReleases(scan.installedApps, config.github);
    const githubUpdates = githubResults
      .filter((app) => app.updateAvailable)
      .map((app) => ({
        name: app.name,
        installed: app.version,
        available: app.available,
        source: 'GitHub Releases',
        id: app.name,
        updateCommand: `Visit ${app.url}`,
        security: app.security,
        url: app.url,
      }));
    scan.sources.push({
      source: 'GitHub Releases',
      updates: githubUpdates,
      ...(githubResults.some((app) => app.error)
        ? { error: githubResults.filter((app) => app.error).map((app) => `${app.name}: ${app.error}`).join('; ') }
        : {}),
    });

    const updates = filterUpdates([...scan.updates, ...githubUpdates], options);
    const results = options.upgrade
      ? await upgradeUpdates(updates, {
        dryRun: options.dryRun,
        only: options.only,
        securityOnly: options.securityOnly,
      })
      : undefined;
    const output = {
      status: scan.sources.some((source) => source.error) ? 'partial' : 'done',
      updates,
      installedApps: scan.installedApps,
      registryComparisons: githubResults,
      sources: scan.sources.map((source) => ({
        source: source.source,
        count: source.updates.length,
        ...(source.error ? { error: source.error } : {}),
      })),
      ...(results ? { upgradeResults: results } : {}),
    };

    if (options.notify) {
      try {
        await sendWindowsToast('Updatecheck', `${updates.length} update(s) available.`);
        output.notification = 'sent';
      } catch (error) {
        output.notification = 'error';
        output.notificationError = error.message;
      }
    }

    if (options.json) writeJson(output);
    else {
      printUpdateTable(updates);
      if (scan.installedApps.length > 0) {
        console.log(`\nWindows registry inventory (${scan.installedApps.length} installed applications):`);
        console.log(formatTable(
          ['Application', 'Installed version', 'Publisher'],
          scan.installedApps.map((app) => [app.name, app.version, app.publisher]),
          { maximumWidth: 54 },
        ));
      }
      if (githubResults.length > 0) {
        console.log('\nConfigured GitHub release comparisons:');
        console.log(formatTable(
          ['Application', 'Installed', 'Latest', 'Update available', 'URL'],
          githubResults.map((app) => [
            app.name, app.version, app.available ?? 'error',
            app.updateAvailable === null || app.updateAvailable === undefined
              ? 'unknown'
              : app.updateAvailable ? 'yes' : 'no',
            app.url ?? app.error ?? '',
          ]),
          { maximumWidth: 54 },
        ));
      }
      for (const source of output.sources) {
        if (source.error) console.error(`${picocolors.yellow}⚠ ${source.source}: ${source.error}${picocolors.reset}`);
      }
      if (results) results.forEach((item) => {
        console.log(`${item.status.toUpperCase()}: ${item.update}${item.command ? ` -> ${item.command} ${item.args.join(' ')}` : ''}${item.error ? ` (${item.error})` : ''}`);
      });
      if (output.notificationError) console.error(`${picocolors.red}Toast notification failed: ${output.notificationError}${picocolors.reset}`);
    }
    return output.status === 'partial'
      || results?.some((item) => item.status === 'error')
      || output.notification === 'error'
      ? 1
      : 0;
  } catch (error) {
    if (options.json) writeJson({ status: 'error', error: error.message });
    else logger.error(error.message);
    return 1;
  }
}

// ============================================================
// INTERAKTIVES MENÜ (Nutzt jetzt die multi-source Logik!)
// ============================================================

async function askMenuArguments() {
  const rl = readline.createInterface({ input, output });
  const abortController = new AbortController();
  const onSigint = () => abortController.abort();
  process.once('SIGINT', onSigint);

  try {
    console.log(picocolors.bold('\n--- updatecheck ---'));
    
    const modeAnswer = (await rl.question(picocolors.cyan('Modus wählen: [1] Check & Upgrade (interaktiv), [2] Check All (multi-source), [3] Schedule Daily (Enter für 1): '), { signal: abortController.signal })).trim();
    
    if (modeAnswer === '2') {
      return ['--check-all'];
    } else if (modeAnswer === '3') {
      return ['--schedule'];
    }

    // Standard: Check & Upgrade
    return [];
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

// ============================================================
// LEGACY INTERAKTIV (winget + Windows Update only)
// ============================================================

async function handleWingetUpdates() {
  console.log(`\n${picocolors.bold}📦 Prüfe winget-Updates...${picocolors.reset}`);

  const available = await isWingetAvailable();
  if (!available) {
    console.log(`${picocolors.yellow}⚠️  winget ist nicht verfügbar (Windows 10 1809+ benötigt)${picocolors.reset}`);
    return { count: 0, updates: [] };
  }

  console.log(`${picocolors.dim}⏳ Lade Updates (kann dauern)...${picocolors.reset}`);
  const updates = await listWingetUpdates();

  if (updates.length === 0) {
    console.log(`${picocolors.green}✅ Keine winget-Updates verfügbar${picocolors.reset}`);
    return { count: 0, updates: [] };
  }

  console.log(`\n${picocolors.bold}📦 winget-Updates (${updates.length}):${picocolors.reset}`);
  console.log('─'.repeat(70));
  console.log(`${picocolors.dim}${'Name'.padEnd(35)} ${'Version'.padEnd(15)} ${'Verfügbar'.padEnd(15)}${picocolors.reset}`);
  console.log('─'.repeat(70));

  for (const update of updates) {
    const name = update.name.length > 33 ? update.name.substring(0, 33) + '…' : update.name;
    console.log(`  ${picocolors.cyan}${name.padEnd(35)}${picocolors.reset} ${update.version.padEnd(15)} ${picocolors.green}${update.available.padEnd(15)}${picocolors.reset}`);
  }
  console.log('─'.repeat(70));

  return { count: updates.length, updates };
}

async function handleWindowsUpdates() {
  console.log(`\n${picocolors.bold}🪟 Prüfe Windows-Updates...${picocolors.reset}`);

  console.log(`${picocolors.dim}⏳ Suche nach Updates (kann dauern)...${picocolors.reset}`);
  const result = await listWindowsUpdates();

  if (result.error) {
    console.log(`${picocolors.yellow}⚠️  Windows Update API: ${result.error.substring(0, 100)}${picocolors.reset}`);
    process.exitCode = 1;
    return { count: 0, updates: [] };
  }

  if (!result.updates || result.updates.length === 0) {
    console.log(`${picocolors.green}✅ Keine Windows-Updates verfügbar${picocolors.reset}`);
    return { count: 0, updates: [] };
  }

  console.log(`\n${picocolors.bold}🪟 Windows-Updates (${result.updates.length}):${picocolors.reset}`);
  console.log('─'.repeat(70));

  for (const update of result.updates) {
    console.log(`  ${picocolors.magenta}•${picocolors.reset} ${picocolors.bold}${update.title}${picocolors.reset}`);
    if (update.sizeMb && update.sizeMb !== '0.00') {
      console.log(`    ${picocolors.dim}Größe: ${update.sizeMb} MB${update.rebootRequired ? ' | Neustart erforderlich' : ''}${picocolors.reset}`);
    }
  }
  console.log('─'.repeat(70));

  return { count: result.updates.length, updates: result.updates };
}

// ============================================================
// MAIN
// ============================================================

async function main(args = process.argv.slice(2)) {
  // 1. Versuche Direkt-Modus (CLI-Argumente)
  const directResult = await runDirectCommand(args);
  if (directResult !== null) {
    process.exitCode = directResult;
    closePrompt();
    return;
  }

  // 2. Interaktiver Modus (Menü)
  showBanner();

  const wingetResult = await handleWingetUpdates();
  const windowsResult = await handleWindowsUpdates();

  const totalUpdates = wingetResult.count + windowsResult.count;

  console.log(`\n${'='.repeat(70)}`);
  console.log(`${picocolors.bold}📊 ZUSAMMENFASSUNG${picocolors.reset}`);
  console.log('='.repeat(70));

  if (totalUpdates === 0) {
    console.log(`\n${picocolors.green}${picocolors.bold}✅ Dein System ist auf dem neuesten Stand!${picocolors.reset}`);
    console.log(`${picocolors.dim}Keine Updates verfügbar.${picocolors.reset}\n`);
    closePrompt();
    return;
  }

  console.log(`\n${picocolors.yellow}${picocolors.bold}📦 ${totalUpdates} Update(s) verfügbar:${picocolors.reset}`);
  if (wingetResult.count > 0) {
    console.log(`   • ${wingetResult.count} winget-Update(s)`);
  }
  if (windowsResult.count > 0) {
    console.log(`   • ${windowsResult.count} Windows-Update(s)`);
  }

  console.log(`\n${picocolors.bold}${picocolors.yellow}❓ Updates durchführen? (j/n):${picocolors.reset} `);
  const answer = await ask('');

  if (answer.toLowerCase() !== 'j' && answer.toLowerCase() !== 'ja' && answer.toLowerCase() !== 'y') {
    console.log(`\n${picocolors.yellow}👋 Abgebrochen.${picocolors.reset}\n`);
    closePrompt();
    return;
  }

  console.log(`\n${'='.repeat(70)}`);
  console.log(`🚀 Starte Updates...`);
  console.log('='.repeat(70));

  let failed = false;

  if (wingetResult.count > 0) {
    console.log(`\n${picocolors.bold}📦 Führe winget-Updates durch...${picocolors.reset}`);
    const wingetResult2 = await upgradeAllWinget();

    if (wingetResult2.success) {
      console.log(`${picocolors.green}✅ winget-Updates abgeschlossen${picocolors.reset}`);
    } else {
      failed = true;
      console.log(`${picocolors.red}❌ winget-Updates fehlgeschlagen: ${wingetResult2.errors.substring(0, 200)}${picocolors.reset}`);
    }
  }

  if (windowsResult.count > 0) {
    console.log(`\n${picocolors.bold}🪟 Führe Windows-Updates durch...${picocolors.reset}`);
    console.log(`${picocolors.dim}⏳ Dies kann mehrere Minuten dauern...${picocolors.reset}`);
    const winResult = await installWindowsUpdates();

    if (winResult.success) {
      console.log(`${picocolors.green}✅ Windows-Updates abgeschlossen${picocolors.reset}`);
      if (winResult.rebootRequired) {
        console.log(`\n${picocolors.yellow}${picocolors.bold}⚠️  NEUSTART ERFORDERLICH!${picocolors.reset}`);
        console.log(`${picocolors.dim}Bitte starte deinen PC neu, um die Updates abzuschließen.${picocolors.reset}`);
      }
    } else {
      failed = true;
      console.log(`${picocolors.red}❌ Windows-Updates fehlgeschlagen: ${winResult.error.substring(0, 200)}${picocolors.reset}`);
    }
  }

  console.log(`\n${'='.repeat(70)}`);
  console.log(`🎉 FERTIG!`);
  console.log('='.repeat(70));
  console.log(failed
    ? `\n${picocolors.red}❌ Mindestens ein Update-Schritt ist fehlgeschlagen.${picocolors.reset}`
    : `\n${picocolors.green}✅ Alle Updates durchgeführt.${picocolors.reset}`);
  console.log(`${picocolors.dim}Einige Updates benötigen möglicherweise einen Neustart.${picocolors.reset}\n`);

  closePrompt();
  if (failed) process.exitCode = 1;
}

// ============================================================
// START
// ============================================================

process.on('SIGINT', () => {
  console.log(`\n\n👋 Bis bald!`);
  closePrompt();
  process.exitCode = 130;
});

// Nur starten, wenn direkt aufgerufen
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.length <= 2 ? await askMenuArguments() : process.argv.slice(2);
  if (args) {
    process.exitCode = await main(args);
  }
}

main().catch(error => {
  console.log(`${picocolors.red}❌ Fehler: ${error.message}${picocolors.reset}`);
  closePrompt();
  process.exit(1);
});