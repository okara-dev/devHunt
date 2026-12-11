#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import fastGlob from 'fast-glob';
import { convertImage, getImageInfo } from '../lib/converter.js';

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

// ============================================================
// BANNER
// ============================================================

function showBanner() {
  console.log(`
${c.bold}${c.cyan}╔═══════════════════════════════════════════════════════════════╗
║              🖼️  Image Converter - JPG ↔ PNG                  ║
║              Einfach Bilder umwandeln!                        ║
╚═══════════════════════════════════════════════════════════════╝${c.reset}
`);
}

function showHelp() {
  console.log(`
${c.bold}Usage:${c.reset}
  ${c.green}imgconvert${c.reset} <datei...|glob...> [optionen]
  ${c.green}imgconvert${c.reset} <ordner> --all [optionen]

${c.bold}Optionen:${c.reset}
  ${c.cyan}--to${c.reset} <jpg|png>       Ziel-Format (Standard: jpg)
  ${c.cyan}--quality${c.reset} <1-100>    Qualität für JPG (Standard: 90)
  ${c.cyan}--output, --out${c.reset} <pfad> Ziel-Datei oder Ziel-Ordner
  ${c.cyan}--all${c.reset}                Alle Bilder im Ordner konvertieren
  ${c.cyan}--info${c.reset}               Nur Bild-Info anzeigen (kein Konvertieren)
  ${c.cyan}--overwrite${c.reset}         Überschreiben ohne Nachfrage
  ${c.cyan}--resize${c.reset} WxH          Zielgröße (mit --fit cover|contain)
  ${c.cyan}--max-width${c.reset} N         Maximale Breite, Seitenverhältnis bleibt erhalten
  ${c.cyan}--lossless${c.reset}            Verlustfreie PNG-Kompression
  ${c.cyan}--strip-metadata${c.reset}      Metadaten entfernen (Standardverhalten)
  ${c.cyan}--profile${c.reset} web|print   Profilvorgabe
  ${c.cyan}--report${c.reset}              Ergebnistabelle
  ${c.cyan}--dry-run${c.reset}             Nur geplante Änderungen anzeigen
  ${c.cyan}--json${c.reset}                Strukturierte Ausgabe

${c.bold}Beispiele:${c.reset}
  imgconvert photo.png                     → photo.jpg
  imgconvert *.png --out ./converted --report
  imgconvert photo.jpg --to png            → photo.png
  imgconvert bild.png --quality 100        → bild.jpg (100%)
  imgconvert foto.jpg --resize 1200x800 --fit contain --profile web
  imgconvert ./bilder --all --to png       → alle → PNG
  imgconvert foto.png --info               → nur Infos anzeigen
  imgconvert bild.png --output fertig.jpg  → eigener Name

${c.bold}Unterstützte Formate:${c.reset}
  ${c.dim}Input:${c.reset}   .jpg .jpeg .png .webp .tiff .gif .bmp .avif .heic
  ${c.dim}Output:${c.reset}  .jpg .jpeg .png
`);
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// ============================================================
// ARGUMENT PARSER
// ============================================================

function parseArgs(args) {
  const opts = {
    input: null,
    inputs: [],
    to: 'jpg',
    quality: 90,
    qualityExplicit: false,
    output: null,
    outputIsDirectory: false,
    all: false,
    info: false,
    overwrite: false,
    resize: null,
    fit: undefined,
    maxWidth: undefined,
    lossless: false,
    stripMetadata: false,
    report: false,
    profile: undefined,
    dryRun: false,
    json: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === '--to') {
      const val = args[i + 1]?.toLowerCase();
      if (val === 'jpg' || val === 'jpeg') opts.to = 'jpg';
      else if (val === 'png') opts.to = 'png';
      else {
        throw new Error(`Ungültiges Format: ${val || '(fehlt)'}. Erlaubt: jpg, png.`);
      }
      i++;
    } else if (arg === '--quality') {
      const rawValue = args[i + 1];
      const val = Number(rawValue);
      if (!/^\d+$/.test(rawValue || '') || val < 1 || val > 100) {
        throw new Error(`Ungültige Quality: ${args[i + 1]} (1-100).`);
      }
      opts.quality = val;
      opts.qualityExplicit = true;
      i++;
    } else if (arg === '--output' || arg === '--out') {
      if (!args[i + 1] || args[i + 1].startsWith('--')) {
        throw new Error(`${arg} benötigt einen Pfad.`);
      }
      opts.output = args[i + 1];
      opts.outputIsDirectory = arg === '--out';
      i++;
    } else if (arg === '--resize') {
      const match = args[i + 1]?.match(/^(\d+)x(\d+)$/i);
      if (!match || Number(match[1]) < 1 || Number(match[2]) < 1) {
        throw new Error('--resize erwartet WxH mit positiven Pixelwerten.');
      }
      opts.resize = { width: Number(match[1]), height: Number(match[2]) };
      if (!Number.isSafeInteger(opts.resize.width) || !Number.isSafeInteger(opts.resize.height)) {
        throw new Error('--resize-Werte müssen sichere Ganzzahlen sein.');
      }
      i++;
    } else if (arg === '--fit') {
      const fit = args[i + 1]?.toLowerCase();
      if (!['cover', 'contain'].includes(fit)) {
        throw new Error('--fit muss cover oder contain sein.');
      }
      opts.fit = fit;
      i++;
    } else if (arg === '--max-width') {
      const value = Number(args[i + 1]);
      if (!/^\d+$/.test(args[i + 1] || '') || !Number.isSafeInteger(value) || value < 1) {
        throw new Error('--max-width benötigt eine positive Pixelzahl.');
      }
      opts.maxWidth = value;
      i++;
    } else if (arg === '--lossless') {
      opts.lossless = true;
    } else if (arg === '--strip-metadata') {
      opts.stripMetadata = true;
    } else if (arg === '--report') {
      opts.report = true;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--profile') {
      const profile = args[i + 1]?.toLowerCase();
      if (!['web', 'print'].includes(profile)) {
        throw new Error('--profile muss web oder print sein.');
      }
      opts.profile = profile;
      i++;
    } else if (arg === '--all') {
      opts.all = true;
    } else if (arg === '--info') {
      opts.info = true;
    } else if (arg === '--overwrite') {
      opts.overwrite = true;
    } else if (!arg.startsWith('--')) {
      opts.inputs.push(arg);
      if (!opts.input) opts.input = arg;
    } else {
      throw new Error(`Unbekannte Option: ${arg}`);
    }
  }

  if (opts.resize && !opts.fit) {
    opts.fit = 'cover';
  }
  if (opts.fit && !opts.resize) {
    throw new Error('--fit erfordert zusätzlich --resize.');
  }
  if (opts.lossless && opts.to !== 'png') {
    throw new Error('--lossless ist nur mit --to png verfügbar.');
  }

  if (opts.profile === 'web') {
    if (!args.includes('--quality')) opts.quality = 80;
    if (!args.includes('--quality')) opts.qualityExplicit = true;
    if (!opts.maxWidth) opts.maxWidth = 1920;
  } else if (opts.profile === 'print' && !args.includes('--quality')) {
    opts.quality = 95;
  }

  return opts;
}

// ============================================================
// BILD INFO ANZEIGEN
// ============================================================

async function showInfo(filePath) {
  try {
    const info = await getImageInfo(filePath);
    const stats = fs.statSync(filePath);

    console.log(`\n${c.bold}📷 Bild-Info: ${path.basename(filePath)}${c.reset}`);
    console.log('='.repeat(50));
    console.log(`  ${c.blue}Format:${c.reset}       ${info.format.toUpperCase()}`);
    console.log(`  ${c.blue}Größe:${c.reset}        ${info.width} × ${info.height} px`);
    console.log(`  ${c.blue}Datei-Größe:${c.reset}  ${formatBytes(stats.size)}`);
    console.log(`  ${c.blue}Kanäle:${c.reset}       ${info.channels}`);
    console.log(`  ${c.blue}Farbraum:${c.reset}     ${info.space || 'N/A'}`);
    console.log(`  ${c.blue}DPI:${c.reset}          ${info.density || 'N/A'}`);
    console.log(`  ${c.blue}Hat Alpha:${c.reset}    ${info.hasAlpha ? '✅ ja' : '❌ nein'}`);
    console.log(`  ${c.blue}Pfad:${c.reset}         ${path.resolve(filePath)}`);

    // Empfehlung für Konvertierung
    if (info.hasAlpha && info.format === 'png') {
      console.log(`\n  ${c.yellow}💡 Hinweis:${c.reset} PNG mit Transparenz → JPG verliert Alpha-Kanal!`);
    }
    return true;
  } catch (error) {
    console.log(`${c.red}❌ Fehler: ${error.message}${c.reset}`);
    return false;
  }
}

// ============================================================
// EINZELNES BILD KONVERTIEREN
// ============================================================

async function convertSingle(inputPath, opts) {
  // Output-Pfad bestimmen
  let outputPath = opts.output;
  if (!outputPath) {
    const dir = path.dirname(inputPath);
    const base = path.basename(inputPath, path.extname(inputPath));
    outputPath = path.join(dir, `${base}.${opts.to}`);
  }

  // Prüfen ob Input = Output (gleiche Datei)
  if (path.resolve(inputPath) === path.resolve(outputPath)) {
    console.log(`${c.red}❌ Input und Output sind die gleiche Datei!${c.reset}`);
    return { success: false };
  }

  // Prüfen ob Output bereits existiert
  if (fs.existsSync(outputPath) && !opts.overwrite) {
    console.log(`${c.yellow}⚠️  Datei existiert bereits: ${path.basename(outputPath)}${c.reset}`);
    console.log(`${c.dim}Überschreiben mit --overwrite${c.reset}`);
    return { success: false };
  }

  try {
    const beforeStats = fs.statSync(inputPath);
    const beforeInfo = await getImageInfo(inputPath);

    console.log(`\n${c.bold}🔄 Konvertiere:${c.reset} ${path.basename(inputPath)}`);
    console.log('='.repeat(50));
    console.log(`  ${c.dim}${beforeInfo.format.toUpperCase()} → ${opts.to.toUpperCase()}${c.reset}`);
    console.log(`  ${c.dim}${beforeInfo.width}×${beforeInfo.height} px${c.reset}`);

    const result = await convertImage(inputPath, outputPath, opts.to, opts.quality);

    const afterStats = fs.statSync(outputPath);
    const diff = afterStats.size - beforeStats.size;
    const diffPercent = ((diff / beforeStats.size) * 100).toFixed(1);
    const diffSign = diff > 0 ? '+' : '';

    console.log(`\n  ${c.green}✅ Fertig!${c.reset}`);
    console.log(`  ${c.blue}Output:${c.reset}       ${path.basename(outputPath)}`);
    console.log(`  ${c.blue}Datei-Größe:${c.reset}  ${formatBytes(beforeStats.size)} → ${formatBytes(afterStats.size)} ${c.dim}(${diffSign}${diffPercent}%)${c.reset}`);
    console.log(`  ${c.blue}Pfad:${c.reset}         ${path.resolve(outputPath)}`);

    return { success: true, output: outputPath };
  } catch (error) {
    console.log(`${c.red}❌ Fehler: ${error.message}${c.reset}`);
    return { success: false };
  }
}

// ============================================================
// ORDNER KONVERTIEREN
// ============================================================

const IMAGE_EXTENSIONS = [
  '.jpg', '.jpeg', '.png', '.webp', '.tiff', '.tif',
  '.gif', '.bmp', '.avif', '.heic', '.heif'
];

function isGlobPattern(value) {
  return /[*?[\]{}()!]/.test(value);
}

async function resolveInputFiles(inputs, opts) {
  const files = [];
  for (const input of inputs) {
    if (isGlobPattern(input)) {
      const pattern = input.split(path.sep).join('/');
      const matches = await fastGlob(pattern, {
        absolute: true,
        onlyFiles: true,
        followSymbolicLinks: false,
        unique: true,
      });
      if (matches.length === 0) {
        throw new Error(`Kein Treffer für Glob: ${input}`);
      }
      files.push(...matches);
      continue;
    }

    const resolved = path.resolve(input);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Pfad nicht gefunden: ${resolved}`);
    }
    const stats = fs.statSync(resolved);
    if (stats.isDirectory()) {
      if (!opts.all) {
        throw new Error(`"${input}" ist ein Ordner. Verwende --all.`);
      }
      const matches = await fastGlob('**/*', {
        cwd: resolved,
        absolute: true,
        onlyFiles: true,
        followSymbolicLinks: false,
        ignore: ['**/node_modules/**', '**/.git/**'],
      });
      files.push(...matches);
    } else if (stats.isFile()) {
      files.push(resolved);
    } else {
      throw new Error(`Kein regulärer Dateipfad: ${resolved}`);
    }
  }

  const uniqueFiles = [...new Set(files.map((file) => path.resolve(file)))];
  const unsupported = uniqueFiles.filter((file) => !IMAGE_EXTENSIONS.includes(path.extname(file).toLowerCase()));
  if (unsupported.length > 0) {
    throw new Error(`Nicht unterstütztes Bildformat: ${unsupported[0]}`);
  }
  return uniqueFiles.sort((left, right) => left.localeCompare(right));
}

function getOutputPath(inputPath, opts, count) {
  const extension = `.${opts.to}`;
  const baseName = `${path.basename(inputPath, path.extname(inputPath))}${extension}`;
  if (!opts.output) {
    return path.join(path.dirname(inputPath), baseName);
  }

  const output = path.resolve(opts.output);
  const isDirectory = opts.outputIsDirectory || count > 1 || (fs.existsSync(output) && fs.statSync(output).isDirectory());
  return isDirectory ? path.join(output, baseName) : output;
}

function reportTable(results) {
  const headers = ['Datei', 'Alt → Neu', 'Größe', 'Ersparnis'];
  const rows = results.map((item) => [
    path.basename(item.input),
    item.status === 'planned' ? `${item.inputFormat ?? '?'} → ${item.outputFormat}` : `${item.inputFormat} → ${item.outputFormat}`,
    item.afterBytes == null ? `${formatBytes(item.beforeBytes)} → geplant` : `${formatBytes(item.beforeBytes)} → ${formatBytes(item.afterBytes)}`,
    item.savingsPercent == null ? '—' : `${item.savingsPercent.toFixed(1)}%`,
  ]);
  const widths = headers.map((header, index) => Math.max(header.length, ...rows.map((row) => row[index].length)));
  const line = (row) => `| ${row.map((value, index) => value.padEnd(widths[index])).join(' | ')} |`;
  console.log(line(headers));
  console.log(`|-${widths.map((width) => '-'.repeat(width)).join('-|-')}-|`);
  rows.forEach((row) => console.log(line(row)));
}

async function convertFiles(files, opts) {
  const results = [];
  for (const input of files) {
    const output = getOutputPath(input, opts, files.length);
    try {
      if (path.resolve(input).toLowerCase() === path.resolve(output).toLowerCase()) {
        throw new Error('Input und Output sind dieselbe Datei.');
      }
      const before = await fs.promises.stat(input);
      const info = await getImageInfo(input);
      const result = {
        input,
        output,
        inputFormat: info.format.toUpperCase(),
        outputFormat: opts.to.toUpperCase(),
        beforeBytes: before.size,
        afterBytes: null,
        savingsPercent: null,
        status: opts.dryRun ? 'planned' : 'converted',
      };

      if (!opts.dryRun) {
        if (fs.existsSync(output) && !opts.overwrite) {
          throw new Error(`Zieldatei existiert bereits: ${output}`);
        }
        await fs.promises.mkdir(path.dirname(output), { recursive: true });
        await convertImage(input, output, opts.to, opts.quality, {
          resize: opts.resize,
          fit: opts.fit,
          maxWidth: opts.maxWidth,
          lossless: opts.lossless,
          qualityExplicit: opts.qualityExplicit,
          stripMetadata: opts.stripMetadata,
          profile: opts.profile,
        });
        const after = await fs.promises.stat(output);
        result.afterBytes = after.size;
        result.savingsPercent = before.size === 0 ? 0 : ((before.size - after.size) / before.size) * 100;
      } else if (fs.existsSync(output) && !opts.overwrite) {
        throw new Error(`Zieldatei existiert bereits: ${output}`);
      }
      results.push(result);
    } catch (error) {
      results.push({
        input,
        output,
        inputFormat: path.extname(input).slice(1).toUpperCase(),
        outputFormat: opts.to.toUpperCase(),
        beforeBytes: fs.existsSync(input) ? fs.statSync(input).size : 0,
        afterBytes: null,
        savingsPercent: null,
        status: 'error',
        error: error.message,
      });
    }
  }
  return results;
}

function renderResults(results, opts) {
  if (opts.json) {
    console.log(JSON.stringify({ dryRun: opts.dryRun, results }, null, 2));
    return;
  }
  if (opts.report) {
    reportTable(results);
    return;
  }
  for (const result of results) {
    const label = result.status === 'error' ? 'ERROR' : result.status === 'planned' ? 'DRY-RUN' : 'OK';
    console.log(`${label}: ${result.input} -> ${result.output}${result.error ? ` (${result.error})` : ''}`);
  }
}

async function convertFolder(folderPath, opts) {
  // Alle Bilddateien finden
  const files = fs.readdirSync(folderPath).filter(f => {
    const ext = path.extname(f).toLowerCase();
    return IMAGE_EXTENSIONS.includes(ext);
  });

  // Bereits Ziel-Format rausfiltern
  const targetExt = `.${opts.to}`;
  const toConvert = files.filter(f => {
    const ext = path.extname(f).toLowerCase();
    return ext !== targetExt && !(opts.to === 'jpg' && ext === '.jpeg');
  });

  if (toConvert.length === 0) {
    console.log(`${c.yellow}📭 Keine Bilder zum Konvertieren gefunden.${c.reset}`);
    console.log(`${c.dim}(${files.length} Bild(er) gefunden, aber alle bereits im Ziel-Format)${c.reset}`);
    return { failed: 0 };
  }

  console.log(`\n${c.bold}📁 Ordner: ${folderPath}${c.reset}`);
  console.log('='.repeat(50));
  console.log(`  ${c.blue}Gefunden:${c.reset}     ${files.length} Bild(er)`);
  console.log(`  ${c.blue}Zu konvertieren:${c.reset} ${toConvert.length}`);
  console.log(`  ${c.blue}Ziel-Format:${c.reset}  ${opts.to.toUpperCase()}`);
  console.log('');

  let success = 0;
  let failed = 0;

  for (let i = 0; i < toConvert.length; i++) {
    const file = toConvert[i];
    const inputPath = path.join(folderPath, file);
    const base = path.basename(file, path.extname(file));
    const outputPath = opts.output
      ? path.join(opts.output, `${base}.${opts.to}`)
      : path.join(folderPath, `${base}.${opts.to}`);

    // Progress
    const percent = Math.round(((i + 1) / toConvert.length) * 100);
    const barLength = 25;
    const filled = Math.round((percent / 100) * barLength);
    const bar = '█'.repeat(filled) + '░'.repeat(barLength - filled);
    process.stdout.write(`\r${c.dim}[${bar}] ${percent}% ${file.padEnd(30).substring(0, 30)}${c.reset}`);

    try {
      if (fs.existsSync(outputPath) && !opts.overwrite) {
        failed++;
        continue;
      }
      await convertImage(inputPath, outputPath, opts.to, opts.quality);
      success++;
    } catch (error) {
      failed++;
      console.error(`\n${c.red}❌ ${file}: ${error.message}${c.reset}`);
    }
  }

  process.stdout.write('\n');
  console.log('');
  console.log(`${c.bold}📊 Ergebnis:${c.reset}`);
  console.log(`  ${c.green}✅ Erfolgreich:${c.reset} ${success}`);
  if (failed > 0) {
    console.log(`  ${c.red}❌ Fehlgeschlagen:${c.reset} ${failed}`);
  }
  console.log(`  ${c.blue}📁 Ziel:${c.reset} ${opts.output || folderPath}`);
  return { failed };
}

// ============================================================
// MAIN
// ============================================================

async function main() {
  const args = process.argv.slice(2);

  // Kein Input → Hilfe
  if (args.length === 0) {
    showBanner();
    showHelp();
    process.exit(0);
  }

  // --help
  if (args.includes('--help') || args.includes('-h')) {
    showBanner();
    showHelp();
    process.exit(0);
  }

  let opts;
  try {
    opts = parseArgs(args);
  } catch (error) {
    console.error(`${c.red}❌ ${error.message}${c.reset}`);
    return 2;
  }

  if (!opts.input) {
    console.error(`${c.red}❌ Kein Input angegeben!${c.reset}`);
    return 2;
  }

  try {
    if (opts.info) {
      if (opts.inputs.length !== 1 || isGlobPattern(opts.input)) {
        throw new Error('--info benötigt genau eine Bilddatei.');
      }
      const info = await getImageInfo(path.resolve(opts.input));
      const stats = await fs.promises.stat(path.resolve(opts.input));
      if (opts.json) {
        console.log(JSON.stringify({ input: path.resolve(opts.input), info, sizeBytes: stats.size }, null, 2));
      } else {
        showBanner();
        await showInfo(path.resolve(opts.input));
      }
      return 0;
    }
    const files = await resolveInputFiles(opts.inputs, opts);
    if (files.length === 0) {
      throw new Error('Keine unterstützten Bilddateien gefunden.');
    }
    const results = await convertFiles(files, opts);
    renderResults(results, opts);
    return results.some((result) => result.status === 'error') ? 1 : 0;
  } catch (error) {
    console.error(`${c.red}❌ ${error.message}${c.reset}`);
    return 1;
  }
}

main().then((code) => {
  process.exitCode = code;
}).catch(error => {
  console.error(`${c.red}❌ Unerwarteter Fehler: ${error.message}${c.reset}`);
  process.exitCode = 1;
});