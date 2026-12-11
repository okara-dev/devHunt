#!/usr/bin/env node

import { spawn, spawnSync } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline/promises';
import pc from 'picocolors';

const rootDirectory = path.dirname(fileURLToPath(import.meta.url));
const sourceDirectory = path.join(rootDirectory, 'src');

// Mapping: Alias -> Ordnername unter src/
const CATEGORIES = {
  dev: 'developer-tools',
  file: 'file-management',
  personal: 'personal',
  security: 'security',
};

const ALIAS_BY_FOLDER = Object.fromEntries(
  Object.entries(CATEGORIES).map(([alias, folder]) => [folder, alias]),
);

async function findPackageDirectories(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const packageDirectories = [];

  if (entries.some((entry) => entry.isFile() && entry.name === 'package.json')) {
    packageDirectories.push(directory);
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || ['.git', 'node_modules'].includes(entry.name)) {
      continue;
    }
    packageDirectories.push(
      ...(await findPackageDirectories(path.join(directory, entry.name))),
    );
  }

  return packageDirectories;
}

async function loadCLIs() {
  let packageDirectories;

  try {
    packageDirectories = await findPackageDirectories(sourceDirectory);
  } catch (error) {
    throw new Error(`CLI-Quellordner konnte nicht gelesen werden: ${sourceDirectory}`, {
      cause: error,
    });
  }

  const clis = [];

  for (const packageDirectory of packageDirectories) {
    const manifestPath = path.join(packageDirectory, 'package.json');
    let manifest;

    try {
      manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    } catch (error) {
      throw new Error(`Ungültige package.json: ${manifestPath}`, { cause: error });
    }

    if (!manifest.bin) continue;

    const binaries =
      typeof manifest.bin === 'string'
        ? [[manifest.name?.split('/').pop() ?? path.basename(packageDirectory), manifest.bin]]
        : Object.entries(manifest.bin);

    for (const [command, relativeEntryPoint] of binaries) {
      if (typeof relativeEntryPoint !== 'string') {
        throw new Error(`Ungültiger CLI-Einstiegspunkt für "${command}" in ${manifestPath}`);
      }

      const entryPoint = path.resolve(packageDirectory, relativeEntryPoint);
      const relativePath = path.relative(packageDirectory, entryPoint);

      if (
        relativePath === '..' ||
        relativePath.startsWith(`..${path.sep}`) ||
        path.isAbsolute(relativePath)
      ) {
        throw new Error(`CLI-Einstiegspunkt liegt außerhalb des Pakets: ${manifestPath}`);
      }

      const relCategory = path.relative(sourceDirectory, packageDirectory);
      const folder = relCategory.split(path.sep)[0] || 'sonstige';
      const alias = ALIAS_BY_FOLDER[folder] ?? folder;

      clis.push({
        command,
        description: manifest.description ?? 'Keine Beschreibung vorhanden',
        entryPoint,
        manifestPath,
        packageDirectory,
        packageName: manifest.name ?? path.basename(packageDirectory),
        category: alias,
        folder,
      });
    }
  }

  return clis.sort(
    (left, right) =>
      left.category.localeCompare(right.category) ||
      left.command.localeCompare(right.command),
  );
}

function groupByCategory(clis) {
  const groups = new Map();
  for (const cli of clis) {
    if (!groups.has(cli.category)) groups.set(cli.category, []);
    groups.get(cli.category).push(cli);
  }
  return groups;
}

function printMainMenu(clis) {
  const groups = groupByCategory(clis);
  console.log(pc.bold(pc.cyan(`\n=== CLI-System ===\n`)));
  console.log(pc.dim('Wähle eine Kategorie:\n'));

  const orderedAliases = Object.keys(CATEGORIES).filter((alias) => groups.has(alias));
  const unknownAliases = [...groups.keys()].filter((alias) => !CATEGORIES[alias]);

  let index = 1;
  const entries = [];
  for (const alias of [...orderedAliases, ...unknownAliases]) {
    const tools = groups.get(alias);
    const label = pc.bold(pc.green(alias.padEnd(12)));
    const count = pc.dim(`(${tools.length} Tools)`);
    console.log(`  ${pc.dim(String(index).padStart(2, ' '))}. ${label} ${count}`);
    entries.push(alias);
    index += 1;
  }

  console.log(pc.dim(`\nAufruf: cli <kategorie>  oder  cli run <befehl>`));
  return entries;
}

function printCategoryOverview(clis, alias) {
  const tools = clis.filter((cli) => cli.category === alias);
  if (tools.length === 0) {
    console.log(pc.yellow(`\nKeine Tools in Kategorie "${alias}".`));
    return;
  }
  console.log(pc.bold(pc.cyan(`\n=== ${alias.toUpperCase()} (${tools.length} Tools) ===\n`)));
  tools.forEach((cli, i) => {
    const num = pc.dim(String(i + 1).padStart(2, ' '));
    const cmd = pc.bold(pc.green(cli.command.padEnd(20)));
    console.log(`  ${num}. ${cmd} ${pc.dim(cli.description)}`);
  });
  console.log(pc.dim(`\nAufruf: cli run <befehl>  oder  cli ${alias}  (Menü)`));
}

function printFullList(clis) {
  const groups = groupByCategory(clis);
  console.log(pc.bold(pc.cyan(`\n=== Alle ${clis.length} Tools ===\n`)));
  for (const [alias, tools] of groups) {
    console.log(pc.bold(pc.magenta(`\n${alias.toUpperCase()} (${tools.length})`)));
    for (const cli of tools) {
      console.log(`  ${pc.green(cli.command.padEnd(20))} ${pc.dim(cli.description)}`);
    }
  }
}

function printHelp() {
  console.log(`
${pc.bold(pc.cyan('CLI-System'))}

${pc.bold('Verwendung:')}
  cli                       Hauptmenü (Kategorien)
  cli <kategorie>           Tools einer Kategorie (dev|file|personal|security)
  cli list                  Alle Tools anzeigen
  cli install               Abhängigkeiten installieren
  cli run <befehl> [args]   Tool direkt starten
  cli help                  Diese Hilfe anzeigen`);
}

function installDependencies(clis) {
  const packageDirectories = [...new Set(clis.map((cli) => cli.packageDirectory))];
  const failedPackages = [];
  const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';

  console.log(pc.bold(`\nStarte Installation für ${packageDirectories.length} Pakete...\n`));

  for (const packageDirectory of packageDirectories) {
    const pkgName = path.basename(packageDirectory);
    console.log(pc.cyan(`\n📦 Installiere Abhängigkeiten: ${pc.bold(pkgName)}`));
    const result = spawnSync(
      npmCommand,
      ['install', '--omit=dev', '--no-audit', '--no-fund'],
      { cwd: packageDirectory, stdio: 'inherit', shell: process.platform === 'win32' },
    );

    if (result.error) {
      console.error(pc.red(`❌ npm konnte nicht gestartet werden: ${result.error.message}`));
      failedPackages.push(pkgName);
    } else if (result.status !== 0) {
      console.error(pc.red(`❌ Installation fehlgeschlagen (Exit-Code ${result.status ?? 'unbekannt'}).`));
      failedPackages.push(pkgName);
    } else {
      console.log(pc.green(`✅ Erfolgreich installiert.`));
    }
  }

  if (failedPackages.length > 0) {
    console.error(
      pc.bold(pc.red(`\n⚠️ ${failedPackages.length} Paket(e) konnten nicht installiert werden:`)) +
      `\n   ${failedPackages.join(', ')}`
    );
    process.exitCode = 1;
    return;
  }
  console.log(pc.bold(pc.green(`\n🎉 Alle Abhängigkeiten für ${packageDirectories.length} CLI-Pakete erfolgreich installiert.`)));
}

function runCLI(cli, args) {
  return new Promise((resolve, reject) => {
    const hasInteractiveTerminal = Boolean(process.stdin.isTTY);
    console.log(pc.dim(`\n--- Starte ${cli.command} ---\n`));

    const child = spawn(process.execPath, [cli.entryPoint, ...args], {
      cwd: process.cwd(),
      stdio: [hasInteractiveTerminal ? 'inherit' : 'pipe', 'inherit', 'inherit'],
    });

    if (!hasInteractiveTerminal) process.stdin.pipe(child.stdin);

    child.once('error', reject);
    child.once('close', (code, signal) => {
      if (!hasInteractiveTerminal) {
        process.stdin.unpipe(child.stdin);
        process.stdin.pause();
      }
      if (signal) {
        console.error(pc.red(`\n"${cli.command}" wurde durch Signal ${signal} beendet.`));
        process.exitCode = 1;
      } else {
        process.exitCode = code ?? 1;
      }
      resolve();
    });
  });
}

async function chooseCategory(clis) {
  const entries = printMainMenu(clis);
  if (entries.length === 0) return null;

  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await prompt.question(pc.bold(pc.yellow('\nKategorie (Nummer oder Alias, q zum Beenden): ')))).trim();
    if (!answer || answer.toLowerCase() === 'q') return null;

    if (/^\d+$/.test(answer)) {
      const idx = Number(answer) - 1;
      return entries[idx] ?? null;
    }
    return entries.includes(answer.toLowerCase()) ? answer.toLowerCase() : null;
  } finally {
    prompt.close();
    process.stdin.pause();
  }
}

async function chooseTool(clis, alias) {
  printCategoryOverview(clis, alias);
  const tools = clis.filter((cli) => cli.category === alias);
  if (tools.length === 0) return null;

  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await prompt.question(pc.bold(pc.yellow('\nNummer oder Befehl (q zum Zurück): ')))).trim();
    if (!answer || answer.toLowerCase() === 'q') return null;

    return /^\d+$/.test(answer)
      ? tools[Number(answer) - 1] ?? null
      : tools.find((t) => t.command.toLowerCase() === answer.toLowerCase()) ?? null;
  } finally {
    prompt.close();
    process.stdin.pause();
  }
}

async function runInteractive(clis) {
  const alias = await chooseCategory(clis);
  if (!alias) return;
  const tool = await chooseTool(clis, alias);
  if (!tool) return;
  await runCLI(tool, []);
}

async function main() {
  const [action, ...args] = process.argv.slice(2);
  const clis = await loadCLIs();

  if (!action) {
    await runInteractive(clis);
    return;
  }

  const lower = action.toLowerCase();

  if (CATEGORIES[lower] || clis.some((cli) => cli.category === lower)) {
    const tool = await chooseTool(clis, lower);
    if (tool) await runCLI(tool, []);
    return;
  }

  switch (lower) {
    case 'list':
      printFullList(clis);
      break;
    case 'install':
      installDependencies(clis);
      break;
    case 'run': {
      const [command, ...cliArgs] = args;
      if (!command) {
        console.error(pc.red('❌ Fehler: Kein CLI-Befehl angegeben.'));
        printHelp();
        process.exitCode = 1;
        return;
      }
      const selected = clis.find((cli) => cli.command.toLowerCase() === command.toLowerCase());
      if (!selected) {
        console.error(pc.red(`❌ CLI-Befehl nicht gefunden: "${command}"`));
        const needle = command.toLowerCase();
        const similar = clis.filter((c) => c.command.toLowerCase().includes(needle)).map((c) => c.command);
        if (similar.length > 0) {
          console.log(pc.yellow(`Meintest du vielleicht: ${similar.join(', ')}?`));
        } else {
          printHelp();
        }
        process.exitCode = 1;
        return;
      }
      await runCLI(selected, cliArgs);
      break;
    }
    case 'help':
    case '--help':
    case '-h':
      printHelp();
      break;
    default:
      console.error(pc.red(`❌ Unbekannte Option: ${action}`));
      printHelp();
      process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(pc.red(`❌ CLI-System-Fehler: ${error.message}`));
  if (error.cause) console.error(pc.dim(error.cause.message));
  process.exitCode = 1;
});