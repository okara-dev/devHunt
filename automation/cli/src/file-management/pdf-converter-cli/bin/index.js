#!/usr/bin/env node

import readline from 'readline';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { PDFConverter } from '../lib/converter.js';
import { promptSecret } from '../../../core/secret.js';
import {
  compressPdf,
  convertOfficeToPdf,
  imagesToPdf,
  mergePdfs,
  pdfToImages,
  protectPdf,
  runOcr,
  splitPdf,
  updatePdfMetadata,
} from '../lib/advanced.js';
import { writeJson } from '../../../core/output.js';

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  bgGreen: '\x1b[42m',
  bgRed: '\x1b[41m'
};

let converter = new PDFConverter();

function showBanner() {
  console.log(`
${colors.bold}${colors.cyan}╔═══════════════════════════════════════════════════════════════════╗
║              📄 PDF Converter - Convert Anything to PDF!            ║
║       Convert text, markdown, HTML, images and more to PDF          ║
╚═══════════════════════════════════════════════════════════════════╝${colors.reset}
`);
}

function showHelp() {
  console.log(`
${colors.bold}Commands:${colors.reset}
  ${colors.green}convert${colors.reset} <file> [options]    - Convert file to PDF
  ${colors.green}text${colors.reset} <text>              - Convert text to PDF
  ${colors.green}create${colors.reset} <title>            - Create a new PDF from scratch
  ${colors.green}merge${colors.reset} <files...>         - Merge multiple PDFs
  ${colors.green}info${colors.reset} <file>              - Show PDF information
  ${colors.green}preview${colors.reset} <file>           - Preview PDF content
  ${colors.green}batch${colors.reset} <directory>        - Convert all files in directory
  ${colors.green}config${colors.reset}                   - Show current configuration
  ${colors.green}help${colors.reset}                     - Show this help
  ${colors.green}exit${colors.reset}                     - Exit

${colors.dim}Options for convert:${colors.reset}
  --output <path>          - Output file path
  --type <type>            - Force file type (text, markdown, html)
  --page-size <size>       - Page size (A4, A3, Letter, etc.)
  --landscape              - Landscape orientation
  --title <title>          - Set PDF title
  --author <author>        - Set PDF author

${colors.dim}Examples:${colors.reset}
  pdf-converter convert document.txt --output output.pdf
  pdf-converter text "Hello World" --title "My Document"
  pdf-converter create "My Report"
  pdf-converter merge file1.pdf file2.pdf --output merged.pdf
  pdf-converter batch ./documents
`);
}

function showSupportedFormats() {
  console.log(`\n${colors.bold}📋 Supported Formats:${colors.reset}`);
  console.log('='.repeat(50));
  console.log(`${colors.green}Text Files${colors.reset}: .txt, .log, .md`);
  console.log(`${colors.green}Markdown${colors.reset}: .md, .markdown`);
  console.log(`${colors.green}HTML${colors.reset}: .html, .htm`);
  console.log(`${colors.green}Images${colors.reset}: .jpg, .jpeg, .png, .gif, .bmp, .svg`);
  console.log(`${colors.green}PDF${colors.reset}: .pdf (merge)`);
  console.log(`${colors.green}JSON${colors.reset}: .json (structured data)`);
  console.log(`${colors.green}CSV${colors.reset}: .csv (tables)`);
}

function showProgress(current, total, message = '') {
  const percentage = Math.round((current / total) * 100);
  const barLength = 30;
  const filled = Math.round((percentage / 100) * barLength);
  const empty = barLength - filled;
  const bar = '█'.repeat(filled) + '░'.repeat(empty);
  
  process.stdout.write(`\r${colors.dim}[${bar}] ${percentage}% ${message}${colors.reset}`);
  if (percentage === 100) {
    process.stdout.write('\n');
  }
}

function formatFileSize(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

async function handleConvert(args) {
  try {
    if (args.length === 0) {
      console.log(`${colors.red}❌ Please specify a file to convert.${colors.reset}`);
      console.log(`${colors.yellow}💡 Usage: convert <file> [options]${colors.reset}`);
      return;
    }

    const filePath = args[0];
    const options = {};
    
    // Parse options
    for (let i = 1; i < args.length; i++) {
      if (args[i] === '--output' && args[i+1]) {
        options.output = args[i+1];
        i++;
      } else if (args[i] === '--type' && args[i+1]) {
        options.type = args[i+1];
        i++;
      } else if (args[i] === '--page-size' && args[i+1]) {
        options.pageSize = args[i+1];
        i++;
      } else if (args[i] === '--landscape') {
        options.landscape = true;
      } else if (args[i] === '--title' && args[i+1]) {
        options.title = args[i+1];
        i++;
      } else if (args[i] === '--author' && args[i+1]) {
        options.author = args[i+1];
        i++;
      }
    }

    if (!fs.existsSync(filePath)) {
      console.log(`${colors.red}❌ File not found: ${filePath}${colors.reset}`);
      return;
    }

    const stats = fs.statSync(filePath);
    if (stats.isDirectory()) {
      console.log(`${colors.yellow}📁 ${filePath} is a directory. Use 'batch' command instead.${colors.reset}`);
      return;
    }

    // Get file extension
    const ext = path.extname(filePath).toLowerCase();
    const filename = path.basename(filePath);

    // Determine output path
    if (!options.output) {
      const outputDir = path.dirname(filePath);
      const outputName = path.basename(filePath, ext);
      options.output = path.join(outputDir, `${outputName}.pdf`);
    }

    console.log(`\n${colors.bold}${colors.cyan}📄 Converting: ${filename}${colors.reset}`);
    console.log('='.repeat(50));
    console.log(`  ${colors.dim}Input:${colors.reset} ${filePath}`);
    console.log(`  ${colors.dim}Size:${colors.reset} ${formatFileSize(stats.size)}`);
    console.log(`  ${colors.dim}Type:${colors.reset} ${ext || 'unknown'}`);
    console.log(`  ${colors.dim}Output:${colors.reset} ${options.output}`);

    // Check if output file exists
    if (fs.existsSync(options.output)) {
      console.log(`\n${colors.yellow}⚠️ Output file already exists: ${options.output}${colors.reset}`);
      rl.question(`${colors.yellow}Overwrite? (yes/no): ${colors.reset}`, async (answer) => {
        if (answer.toLowerCase() === 'yes' || answer.toLowerCase() === 'y') {
          await performConversion(filePath, options);
        } else {
          console.log(`${colors.yellow}❌ Conversion cancelled.${colors.reset}`);
        }
      });
      return;
    }

    await performConversion(filePath, options);

  } catch (error) {
    console.log(`${colors.red}❌ Error: ${error.message}${colors.reset}`);
  }
}

async function performConversion(filePath, options) {
  try {
    console.log(`\n${colors.dim}⏳ Converting...${colors.reset}`);
    
    const result = await converter.convert(filePath, options, (progress) => {
      showProgress(progress.current, progress.total, progress.message);
    });

    if (result.success) {
      console.log(`\n${colors.bold}${colors.bgGreen}${colors.green}✅ Conversion Complete!${colors.reset}`);
      console.log('='.repeat(50));
      console.log(`  ${colors.green}Output:${colors.reset} ${result.outputPath}`);
      console.log(`  ${colors.green}Size:${colors.reset} ${formatFileSize(result.fileSize || 0)}`);
      console.log(`  ${colors.green}Pages:${colors.reset} ${result.pages || 'N/A'}`);
      console.log(`  ${colors.green}Type:${colors.reset} ${result.type || 'PDF'}`);
      
      if (result.stats) {
        console.log(`\n${colors.dim}📊 Conversion Stats:${colors.reset}`);
        console.log(`  ${colors.dim}Words:${colors.reset} ${result.stats.words || 'N/A'}`);
        console.log(`  ${colors.dim}Characters:${colors.reset} ${result.stats.characters || 'N/A'}`);
        console.log(`  ${colors.dim}Lines:${colors.reset} ${result.stats.lines || 'N/A'}`);
      }

      // Ask if user wants to open the PDF
      console.log(`\n${colors.yellow}❓ Open the PDF? (yes/no): ${colors.reset}`);
      rl.question('', async (answer) => {
        if (answer.toLowerCase() === 'yes' || answer.toLowerCase() === 'y') {
          await openPDF(result.outputPath);
        }
      });
    } else {
      console.log(`\n${colors.bold}${colors.red}❌ Conversion Failed:${colors.reset}`);
      console.log(`  ${colors.red}${result.error}${colors.reset}`);
      
      if (result.suggestion) {
        console.log(`\n${colors.yellow}💡 Suggestion: ${result.suggestion}${colors.reset}`);
      }
    }

  } catch (error) {
    console.log(`${colors.red}❌ Conversion error: ${error.message}${colors.reset}`);
  }
}

async function handleText(args) {
  try {
    if (args.length === 0) {
      console.log(`${colors.red}❌ Please provide text to convert.${colors.reset}`);
      return;
    }

    const text = args.join(' ');
    const options = {};
    
    // Parse options
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--title' && args[i+1]) {
        options.title = args[i+1];
        i++;
      } else if (args[i] === '--author' && args[i+1]) {
        options.author = args[i+1];
        i++;
      } else if (args[i] === '--output' && args[i+1]) {
        options.output = args[i+1];
        i++;
      }
    }

    if (!options.output) {
      const date = new Date().toISOString().replace(/[:.]/g, '-');
      options.output = `document_${date}.pdf`;
    }

    console.log(`\n${colors.bold}${colors.cyan}📝 Creating PDF from text${colors.reset}`);
    console.log('='.repeat(50));
    console.log(`  ${colors.dim}Text length:${colors.reset} ${text.length} characters`);
    console.log(`  ${colors.dim}Words:${colors.reset} ${text.split(/\s+/).length}`);
    console.log(`  ${colors.dim}Output:${colors.reset} ${options.output}`);

    console.log(`\n${colors.dim}⏳ Creating PDF...${colors.reset}`);
    
    const result = await converter.createFromText(text, options);
    
    if (result.success) {
      console.log(`\n${colors.bold}${colors.bgGreen}${colors.green}✅ PDF Created!${colors.reset}`);
      console.log('='.repeat(50));
      console.log(`  ${colors.green}Output:${colors.reset} ${result.outputPath}`);
      console.log(`  ${colors.green}Size:${colors.reset} ${formatFileSize(result.fileSize || 0)}`);
    } else {
      console.log(`\n${colors.red}❌ Failed to create PDF: ${result.error}${colors.reset}`);
    }

  } catch (error) {
    console.log(`${colors.red}❌ Error: ${error.message}${colors.reset}`);
  }
}

async function handleCreate(args) {
  try {
    const title = args[0] || 'Untitled Document';
    const options = {};
    
    // Parse options
    for (let i = 1; i < args.length; i++) {
      if (args[i] === '--output' && args[i+1]) {
        options.output = args[i+1];
        i++;
      } else if (args[i] === '--author' && args[i+1]) {
        options.author = args[i+1];
        i++;
      } else if (args[i] === '--page-size' && args[i+1]) {
        options.pageSize = args[i+1];
        i++;
      } else if (args[i] === '--landscape') {
        options.landscape = true;
      }
    }

    if (!options.output) {
      const name = title.toLowerCase().replace(/\s+/g, '-');
      options.output = `${name}.pdf`;
    }

    console.log(`\n${colors.bold}${colors.cyan}📝 Creating new PDF: ${title}${colors.reset}`);
    console.log('='.repeat(50));
    console.log(`  ${colors.dim}Title:${colors.reset} ${title}`);
    console.log(`  ${colors.dim}Output:${colors.reset} ${options.output}`);

    console.log(`\n${colors.dim}⏳ Creating PDF...${colors.reset}`);
    
    const result = await converter.createBlankPDF(title, options);
    
    if (result.success) {
      console.log(`\n${colors.bold}${colors.bgGreen}${colors.green}✅ PDF Created!${colors.reset}`);
      console.log('='.repeat(50));
      console.log(`  ${colors.green}Output:${colors.reset} ${result.outputPath}`);
      console.log(`  ${colors.green}Size:${colors.reset} ${formatFileSize(result.fileSize || 0)}`);
      
      console.log(`\n${colors.yellow}❓ Add content to the PDF? (yes/no): ${colors.reset}`);
      rl.question('', async (answer) => {
        if (answer.toLowerCase() === 'yes' || answer.toLowerCase() === 'y') {
          console.log(`\n${colors.cyan}📝 Enter content (type 'END' on a new line to finish):${colors.reset}`);
          let lines = [];
          rl.on('line', async (input) => {
            if (input.trim() === 'END') {
              const content = lines.join('\n');
              const result2 = await converter.addContent(result.outputPath, content);
              if (result2.success) {
                console.log(`\n${colors.green}✅ Content added to PDF!${colors.reset}`);
              }
              rl.removeAllListeners('line');
            } else {
              lines.push(input);
            }
          });
        }
      });
    } else {
      console.log(`\n${colors.red}❌ Failed to create PDF: ${result.error}${colors.reset}`);
    }

  } catch (error) {
    console.log(`${colors.red}❌ Error: ${error.message}${colors.reset}`);
  }
}

async function handleMerge(args) {
  try {
    if (args.length === 0) {
      console.log(`${colors.red}❌ Please specify PDF files to merge.${colors.reset}`);
      return;
    }

    const files = [];
    let outputPath = 'merged.pdf';
    
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--output' && args[i+1]) {
        outputPath = args[i+1];
        i++;
      } else if (!args[i].startsWith('--')) {
        files.push(args[i]);
      }
    }

    if (files.length < 2) {
      console.log(`${colors.red}❌ Need at least 2 PDF files to merge.${colors.reset}`);
      return;
    }

    // Check if files exist
    const validFiles = [];
    for (const file of files) {
      if (!fs.existsSync(file)) {
        console.log(`${colors.red}❌ File not found: ${file}${colors.reset}`);
        return;
      }
      const ext = path.extname(file).toLowerCase();
      if (ext !== '.pdf') {
        console.log(`${colors.yellow}⚠️ ${file} is not a PDF. Converting first...${colors.reset}`);
        // Convert file first
        const result = await converter.convert(file);
        if (result.success) {
          validFiles.push(result.outputPath);
        }
      } else {
        validFiles.push(file);
      }
    }

    console.log(`\n${colors.bold}${colors.cyan}📚 Merging ${validFiles.length} PDFs${colors.reset}`);
    console.log('='.repeat(50));
    validFiles.forEach((f, i) => {
      console.log(`  ${i+1}. ${path.basename(f)}`);
    });
    console.log(`  ${colors.dim}Output:${colors.reset} ${outputPath}`);

    console.log(`\n${colors.dim}⏳ Merging PDFs...${colors.reset}`);
    
    const result = await mergePdfs(validFiles, outputPath);
    
    if (result.status === 'done') {
      const fileSize = fs.statSync(result.output).size;
      console.log(`\n${colors.bold}${colors.bgGreen}${colors.green}✅ PDFs Merged!${colors.reset}`);
      console.log('='.repeat(50));
      console.log(`  ${colors.green}Output:${colors.reset} ${result.output}`);
      console.log(`  ${colors.green}Size:${colors.reset} ${formatFileSize(fileSize)}`);
      console.log(`  ${colors.green}Pages:${colors.reset} ${result.pages || 'N/A'}`);
    } else {
      console.log(`\n${colors.red}❌ Failed to merge.${colors.reset}`);
    }

  } catch (error) {
    console.log(`${colors.red}❌ Error: ${error.message}${colors.reset}`);
  }
}

async function handleInfo(args) {
  try {
    if (args.length === 0) {
      console.log(`${colors.red}❌ Please specify a PDF file.${colors.reset}`);
      return;
    }

    const filePath = args[0];
    if (!fs.existsSync(filePath)) {
      console.log(`${colors.red}❌ File not found: ${filePath}${colors.reset}`);
      return;
    }

    const info = await converter.getPDFInfo(filePath);
    
    console.log(`\n${colors.bold}📋 PDF Information:${colors.reset}`);
    console.log('='.repeat(50));
    console.log(`  ${colors.blue}File:${colors.reset} ${path.basename(filePath)}`);
    console.log(`  ${colors.blue}Path:${colors.reset} ${filePath}`);
    console.log(`  ${colors.blue}Size:${colors.reset} ${formatFileSize(info.fileSize)}`);
    
    if (info.metadata) {
      console.log(`\n  ${colors.bold}Metadata:${colors.reset}`);
      Object.entries(info.metadata).forEach(([key, value]) => {
        if (value) {
          console.log(`    ${key}: ${value}`);
        }
      });
    }
    
    console.log(`\n  ${colors.bold}Pages:${colors.reset} ${info.pages || 'N/A'}`);
    console.log(`  ${colors.bold}Created:${colors.reset} ${info.created || 'N/A'}`);
    console.log(`  ${colors.bold}Modified:${colors.reset} ${info.modified || 'N/A'}`);
    console.log(`  ${colors.bold}Version:${colors.reset} ${info.version || 'N/A'}`);

  } catch (error) {
    console.log(`${colors.red}❌ Error: ${error.message}${colors.reset}`);
  }
}

async function handleBatch(args) {
  try {
    if (args.length === 0) {
      console.log(`${colors.red}❌ Please specify a directory.${colors.reset}`);
      return;
    }

    const directory = args[0];
    if (!fs.existsSync(directory)) {
      console.log(`${colors.red}❌ Directory not found: ${directory}${colors.reset}`);
      return;
    }

    if (!fs.statSync(directory).isDirectory()) {
      console.log(`${colors.red}❌ Not a directory: ${directory}${colors.reset}`);
      return;
    }

    const options = {};
    // Parse options
    for (let i = 1; i < args.length; i++) {
      if (args[i] === '--output' && args[i+1]) {
        options.output = args[i+1];
        i++;
      } else if (args[i] === '--type' && args[i+1]) {
        options.type = args[i+1];
        i++;
      }
    }

    const files = fs.readdirSync(directory);
    const supportedExts = ['.txt', '.md', '.html', '.htm', '.json', '.csv', '.jpg', '.jpeg', '.png', '.gif', '.bmp'];
    
    const toConvert = files.filter(f => {
      const ext = path.extname(f).toLowerCase();
      return supportedExts.includes(ext);
    });

    if (toConvert.length === 0) {
      console.log(`${colors.yellow}📭 No supported files found in directory.${colors.reset}`);
      showSupportedFormats();
      return;
    }

    console.log(`\n${colors.bold}${colors.cyan}📚 Batch Converting ${toConvert.length} files${colors.reset}`);
    console.log('='.repeat(50));
    toConvert.forEach((f, i) => {
      console.log(`  ${i+1}. ${f}`);
    });

    console.log(`\n${colors.yellow}❓ Continue with batch conversion? (yes/no): ${colors.reset}`);
    rl.question('', async (answer) => {
      if (answer.toLowerCase() !== 'yes' && answer.toLowerCase() !== 'y') {
        console.log(`${colors.yellow}❌ Batch conversion cancelled.${colors.reset}`);
        return;
      }

      console.log(`\n${colors.dim}⏳ Converting files...${colors.reset}`);
      
      const results = [];
      let success = 0;
      let failed = 0;

      for (let i = 0; i < toConvert.length; i++) {
        const file = toConvert[i];
        const filePath = path.join(directory, file);
        const outputPath = options.output ? 
          path.join(options.output, path.basename(file, path.extname(file)) + '.pdf') :
          path.join(directory, path.basename(file, path.extname(file)) + '.pdf');

        showProgress(i + 1, toConvert.length, `Converting ${file}...`);
        
        try {
          const result = await converter.convert(filePath, { ...options, output: outputPath });
          if (result.success) {
            success++;
            results.push({ file, status: 'success', output: result.outputPath });
          } else {
            failed++;
            results.push({ file, status: 'failed', error: result.error });
          }
        } catch (error) {
          failed++;
          results.push({ file, status: 'failed', error: error.message });
        }
      }

      console.log(`\n${colors.bold}${colors.bgGreen}${colors.green}✅ Batch Conversion Complete!${colors.reset}`);
      console.log('='.repeat(50));
      console.log(`  ${colors.green}Success:${colors.reset} ${success} files`);
      console.log(`  ${colors.red}Failed:${colors.reset} ${failed} files`);

      if (failed > 0) {
        console.log(`\n${colors.red}Failed files:${colors.reset}`);
        results.filter(r => r.status === 'failed').forEach(r => {
          console.log(`  ${colors.red}✗ ${r.file}: ${r.error}${colors.reset}`);
        });
      }

      if (success > 0) {
        console.log(`\n${colors.green}Converted files:${colors.reset}`);
        results.filter(r => r.status === 'success').forEach(r => {
          console.log(`  ${colors.green}✓ ${r.file} → ${path.basename(r.output)}${colors.reset}`);
        });
      }
    });

  } catch (error) {
    console.log(`${colors.red}❌ Error: ${error.message}${colors.reset}`);
  }
}

async function openPDF(filePath) {
  try {
    const platform = process.platform;
    const command = platform === 'win32'
      ? 'powershell.exe'
      : platform === 'darwin' ? 'open' : 'xdg-open';
    const args = platform === 'win32'
      ? ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process -LiteralPath $env:PDF_CONVERTER_PATH']
      : [filePath];
    const env = platform === 'win32'
      ? { ...process.env, PDF_CONVERTER_PATH: filePath }
      : process.env;

    await new Promise((resolve, reject) => {
      const child = spawn(command, args, {
        env,
        stdio: 'ignore',
        windowsHide: true
      });
      child.once('error', reject);
      child.once('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`Open command exited with code ${code}`));
      });
    });
    console.log(`${colors.green}📖 Opening PDF...${colors.reset}`);
  } catch (error) {
    console.log(`${colors.yellow}⚠️ Could not open PDF automatically.${colors.reset}`);
  }
}

function printCommandHelp() {
  console.log(`pdf-converter - PDF and document operations

Usage:
  pdf-converter convert <file> [--type <type>] [--output <pdf>] [--dry-run]
  pdf-converter text <text...> [--output <pdf>] [--dry-run]
  pdf-converter create <title...> [--output <pdf>] [--dry-run]
  pdf-converter info <pdf> [--json]
  pdf-converter merge <pdf...> --output <pdf> [--dry-run] [--json]
  pdf-converter split <pdf> --pages 1-5,8 --output <pdf>
  pdf-converter img2pdf <image...> --dpi 300 --output <pdf>
  pdf-converter pdf2img <pdf> --dpi 300 --output <directory>
  pdf-converter batch <directory> [--output <directory>] [--dry-run]
  pdf-converter <pdf> [--ocr <lang> | --compress strong|normal | --encrypt | --decrypt | --remove-password]
  pdf-converter <pdf> [--set-title <title>] [--strip-meta]

Common options:
  --output <path>  Output file or directory
  --dpi <n>        Image resolution (36-1200, default 150)
  --pages <list>   Page selection, e.g. 1-5,8
  --dry-run        Preview without writing files or invoking external tools
  --json           Structured output
  --overwrite      Replace existing output
  -h, --help       Show this help

OCR requires Tesseract; compression and PDF rendering require Ghostscript;
Office conversion requires LibreOffice; PDF password operations require qpdf.
`);
}

function parseCommandOptions(args) {
  const options = { positionals: [], dryRun: false, json: false, overwrite: false };
  const valueOptions = new Set([
    '--output', '--out', '--dpi', '--pages', '--ocr', '--compress',
    '--set-title', '--title', '--author', '--type', '--page-size',
  ]);

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '--overwrite') {
      options.overwrite = true;
    } else if (arg === '--encrypt') {
      options.encrypt = true;
    } else if (arg === '--decrypt') {
      options.decrypt = true;
    } else if (arg === '--remove-password') {
      options.removePassword = true;
    } else if (arg === '--strip-meta') {
      options.stripMetadata = true;
    } else if (arg === '--landscape') {
      options.landscape = true;
    } else if (valueOptions.has(arg)) {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`${arg} requires a value.`);
      }
      if (arg === '--output' || arg === '--out') {
        options.output = value;
      } else if (arg === '--dpi') {
        options.dpi = Number(value);
        if (!/^\d+$/.test(value) || !Number.isInteger(options.dpi) || options.dpi < 36 || options.dpi > 1200) {
          throw new Error('--dpi must be an integer between 36 and 1200.');
        }
      } else if (arg === '--pages') {
        options.pages = value;
      } else if (arg === '--ocr') {
        options.ocrLanguage = value;
      } else if (arg === '--compress') {
        if (!['strong', 'normal'].includes(value)) {
          throw new Error('--compress must be strong or normal.');
        }
        options.compression = value;
      } else if (arg === '--set-title' || arg === '--title') {
        options.title = value;
      } else if (arg === '--author') {
        options.author = value;
      } else if (arg === '--type') {
        options.type = value;
      } else if (arg === '--page-size') {
        options.pageSize = value;
      }
      index += 1;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      options.positionals.push(arg);
    }
  }
  return options;
}

function throwUsage(message) {
  const error = new Error(message);
  error.exitCode = 2;
  throw error;
}

function defaultPdfOutput(input, suffix) {
  const parsed = path.parse(input);
  return path.join(parsed.dir, `${parsed.name}.${suffix}.pdf`);
}

async function assertOutputAvailable(output, overwrite) {
  if (overwrite) return;
  try {
    await fs.promises.access(output);
    throw new Error(`Output already exists: ${output}. Use --overwrite to replace it.`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function collectBatchFiles(directory) {
  const supported = new Set([
    '.txt', '.log', '.md', '.markdown', '.html', '.htm', '.json', '.csv',
    '.jpg', '.jpeg', '.png', '.gif', '.bmp', '.svg', '.doc', '.docx',
    '.odt', '.ppt', '.pptx', '.odp', '.xls', '.xlsx', '.ods',
  ]);
  const files = [];
  async function visit(current) {
    const entries = await fs.promises.readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) await visit(fullPath);
      else if (entry.isFile() && supported.has(path.extname(entry.name).toLowerCase())) files.push(fullPath);
    }
  }
  await visit(directory);
  return files;
}

function printCommandResult(result, json) {
  if (json) {
    writeJson(result);
    return;
  }
  if (Array.isArray(result.results)) {
    for (const item of result.results) {
      console.log(`${item.status.toUpperCase()}: ${item.input ?? item.file} -> ${item.output ?? ''}${item.error ? ` (${item.error})` : ''}`);
    }
  } else {
    console.log(`${result.status.toUpperCase()}: ${JSON.stringify(result)}`);
  }
}

async function runDirectCommand(args) {
  if (args.length === 0) return null;
  if (args[0] === '--help' || args[0] === '-h' || args[0] === 'help') {
    printCommandHelp();
    return 0;
  }
  rl.close();

  const [command, ...rest] = args;
  let options;
  try {
    options = parseCommandOptions(rest);
  } catch (error) {
    console.error(`pdf-converter: ${error.message}`);
    return 2;
  }
  const positionals = [...options.positionals];

  try {
    let result;
    if (command === 'text' || command === 'create') {
      if (positionals.length === 0) throwUsage(`${command} requires text or a title.`);
      const content = positionals.join(' ');
      const filename = command === 'text'
        ? 'document.pdf'
        : `${content.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'document'}.pdf`;
      const output = path.resolve(options.output ?? filename);
      await assertOutputAvailable(output, options.overwrite);
      if (options.dryRun) {
        result = { status: 'planned', command, output };
      } else {
        await fs.promises.mkdir(path.dirname(output), { recursive: true });
        const conversion = command === 'text'
          ? await converter.createFromText(content, {
            ...options,
            output,
            title: options.title,
            author: options.author,
          })
          : await converter.createBlankPDF(content, { ...options, output, author: options.author });
        result = conversion.success
          ? { status: 'done', command, output: conversion.outputPath, pages: conversion.pages ?? 1, fileSize: conversion.fileSize }
          : { status: 'error', command, error: conversion.error };
      }
    } else if (command === 'info') {
      if (positionals.length !== 1) throwUsage('info requires one PDF path.');
      result = await converter.getPDFInfo(path.resolve(positionals[0]));
      result = { status: 'done', ...result };
    } else if (command === 'merge') {
      if (positionals.length < 2) throwUsage('merge requires at least two PDF inputs.');
      const output = path.resolve(options.output ?? 'merged.pdf');
      result = await mergePdfs(positionals.map((file) => path.resolve(file)), output, options);
    } else if (command === 'split') {
      if (positionals.length !== 1 || !options.pages) throwUsage('split requires one input PDF and --pages.');
      const input = path.resolve(positionals[0]);
      const output = path.resolve(options.output ?? defaultPdfOutput(input, 'selected'));
      result = await splitPdf(input, output, options.pages, options);
    } else if (command === 'img2pdf') {
      if (positionals.length === 0) throwUsage('img2pdf requires at least one image.');
      const inputs = positionals.map((file) => path.resolve(file));
      const output = path.resolve(options.output ?? 'images.pdf');
      result = await imagesToPdf(inputs, output, options.dpi ?? 150, options);
    } else if (command === 'pdf2img') {
      if (positionals.length !== 1) throwUsage('pdf2img requires one input PDF.');
      const input = path.resolve(positionals[0]);
      const outputDirectory = path.resolve(options.output ?? `${path.parse(input).name}-images`);
      result = await pdfToImages(input, outputDirectory, options.dpi ?? 150, options);
    } else if (command === 'batch') {
      if (positionals.length !== 1) throwUsage('batch requires one directory.');
      const directory = path.resolve(positionals[0]);
      if (!(await fs.promises.stat(directory)).isDirectory()) throw new Error(`Not a directory: ${directory}`);
      const files = await collectBatchFiles(directory);
      const results = [];
      for (const file of files) {
        const ext = path.extname(file).toLowerCase();
        const outputDirectory = path.resolve(options.output ?? path.dirname(file));
        const output = path.join(outputDirectory, `${path.basename(file, ext)}.pdf`);
        if (options.dryRun) {
          try {
            await assertOutputAvailable(output, options.overwrite);
            results.push({ input: file, output, status: 'planned' });
          } catch (error) {
            results.push({ input: file, output, status: 'error', error: error.message });
          }
        } else {
          try {
            await assertOutputAvailable(output, options.overwrite);
            const office = ['.doc', '.docx', '.odt', '.ppt', '.pptx', '.odp', '.xls', '.xlsx', '.ods'].includes(ext);
            const conversion = office
              ? await convertOfficeToPdf(file, output, options)
              : await converter.convert(file, { output });
            results.push(conversion.success === false
              ? { input: file, output, status: 'error', error: conversion.error }
              : { input: file, output: conversion.outputPath ?? conversion.output, status: 'done' });
          } catch (error) {
            results.push({ input: file, output, status: 'error', error: error.message });
          }
        }
      }
      result = { status: options.dryRun ? 'planned' : 'done', results };
    } else if (command === 'ocr') {
      if (positionals.length !== 1 || !options.ocrLanguage) throwUsage('ocr requires one PDF and --ocr <lang>.');
      const input = path.resolve(positionals[0]);
      result = await runOcr(input, path.resolve(options.output ?? defaultPdfOutput(input, 'ocr')), options.ocrLanguage, options);
    } else if (command === 'compress') {
      if (positionals.length !== 1 || !options.compression) throwUsage('compress requires one PDF and --compress strong|normal.');
      const input = path.resolve(positionals[0]);
      result = await compressPdf(input, path.resolve(options.output ?? defaultPdfOutput(input, 'compressed')), options.compression, options);
    } else {
      const inputArgument = command === 'convert' ? positionals.shift() : command;
      const additionalInputs = command === 'convert' ? positionals : [];
      if (!inputArgument || additionalInputs.length > 0) throwUsage('Provide exactly one input file.');
      const input = path.resolve(inputArgument);
      const operations = [
        options.encrypt && 'encrypt',
        options.decrypt && 'decrypt',
        options.removePassword && 'remove-password',
        options.compression && 'compress',
        options.ocrLanguage && 'ocr',
        options.pages && 'split',
      ].filter(Boolean);
      if (operations.length > 1) throwUsage('Choose only one PDF transformation per invocation.');

      if (operations[0] === 'encrypt' || operations[0] === 'decrypt' || operations[0] === 'remove-password') {
        const action = operations[0];
        const output = path.resolve(options.output ?? defaultPdfOutput(input, action === 'encrypt' ? 'encrypted' : 'unlocked'));
        const password = options.dryRun
          ? undefined
          : await promptSecret(action === 'encrypt' ? 'New PDF password (input hidden): ' : 'Current PDF password (input hidden): ');
        result = await protectPdf(input, output, action, password, options);
      } else if (operations[0] === 'compress') {
        result = await compressPdf(input, path.resolve(options.output ?? defaultPdfOutput(input, 'compressed')), options.compression, options);
      } else if (operations[0] === 'ocr') {
        result = await runOcr(input, path.resolve(options.output ?? defaultPdfOutput(input, 'ocr')), options.ocrLanguage, options);
      } else if (operations[0] === 'split') {
        result = await splitPdf(input, path.resolve(options.output ?? defaultPdfOutput(input, 'selected')), options.pages, options);
      } else if (
        (options.title !== undefined || options.stripMetadata)
        && (command !== 'convert' || path.extname(input).toLowerCase() === '.pdf')
      ) {
        result = await updatePdfMetadata(
          input,
          path.resolve(options.output ?? defaultPdfOutput(input, 'metadata')),
          { ...options, stripMetadata: options.stripMetadata },
        );
      } else if (command === 'convert') {
        const extension = path.extname(input).toLowerCase();
        const office = ['.doc', '.docx', '.odt', '.ppt', '.pptx', '.odp', '.xls', '.xlsx', '.ods'].includes(extension);
        if (extension === '.pdf') throwUsage('Input is already a PDF; choose a PDF transformation instead.');
        if (options.stripMetadata) throwUsage('--strip-meta requires a PDF input.');
        const output = path.resolve(options.output ?? path.join(
          path.dirname(input),
          `${path.basename(input, extension)}.pdf`,
        ));
        if (options.dryRun) {
          const stats = await fs.promises.stat(input);
          if (!stats.isFile()) throw new Error(`Not a regular file: ${input}`);
          await assertOutputAvailable(output, options.overwrite);
          result = { status: 'planned', input, output };
        } else {
          await assertOutputAvailable(output, options.overwrite);
          const conversion = office
            ? await convertOfficeToPdf(input, output, options)
            : await converter.convert(input, {
              ...options,
              output,
              pageSize: options.pageSize,
            });
          result = conversion.success === false
            ? { status: 'error', input, error: conversion.error }
            : { status: 'done', input, output: conversion.outputPath ?? conversion.output, pages: conversion.pages, fileSize: conversion.fileSize };
        }
      } else {
        throwUsage('Choose an operation or provide --set-title/--strip-meta.');
      }
    }

    printCommandResult(result, options.json);
    return result.status === 'error'
      || (Array.isArray(result.results) && result.results.some((item) => item.status === 'error'))
      ? 1
      : 0;
  } catch (error) {
    if (options.json) {
      console.log(JSON.stringify({ status: 'error', error: error.message }, null, 2));
    } else {
      console.error(`pdf-converter: ${error.message}`);
    }
    return error.exitCode ?? 1;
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
  showSupportedFormats();

  console.log(`\n${colors.bold}${colors.cyan}💡 Quick Start:${colors.reset}`);
  console.log(`  ${colors.dim}1. Convert a file: convert document.txt${colors.reset}`);
  console.log(`  ${colors.dim}2. Create from text: text "Hello World"${colors.reset}`);
  console.log(`  ${colors.dim}3. Create new PDF: create "My Document"${colors.reset}`);
  console.log(`  ${colors.dim}4. Batch convert: batch ./documents${colors.reset}`);

  console.log('\n' + '─'.repeat(50));

  rl.on('line', async (input) => {
    const parts = input.trim().split(/\s+/);
    const cmd = parts[0]?.toLowerCase();
    const args = parts.slice(1);

    try {
      switch (cmd) {
        case 'convert':
        case 'c':
          await handleConvert(args);
          break;

        case 'text':
        case 't':
          await handleText(args);
          break;

        case 'create':
        case 'cr':
          await handleCreate(args);
          break;

        case 'merge':
        case 'm':
          await handleMerge(args);
          break;

        case 'info':
        case 'i':
          await handleInfo(args);
          break;

        case 'batch':
        case 'b':
          await handleBatch(args);
          break;

        case 'config':
        case 'cfg': {
          console.log(`\n${colors.bold}⚙️ Configuration:${colors.reset}`);
          console.log('='.repeat(50));
          console.log(`  ${colors.dim}Default page size:${colors.reset} ${converter.defaultPageSize || 'A4'}`);
          console.log(`  ${colors.dim}Default orientation:${colors.reset} ${converter.defaultOrientation || 'portrait'}`);
          console.log(`  ${colors.dim}Supported formats:${colors.reset}`);
          const formats = await converter.getSupportedFormats();
          formats.forEach(f => console.log(`    • ${f}`));
          break;
        }

        case 'help':
        case 'h':
          showHelp();
          break;

        case 'exit':
        case 'quit':
        case 'q':
          console.log(`\n${colors.bold}👋 Goodbye!${colors.reset}`);
          process.exit(0);
          break;

        default:
          if (cmd) {
            console.log(`${colors.red}❌ Unknown command: ${cmd}${colors.reset}`);
            console.log(`${colors.yellow}💡 Type 'help' for available commands${colors.reset}`);
          }
      }
    } catch (error) {
      console.log(`${colors.red}❌ Error: ${error.message}${colors.reset}`);
    }
  });

  process.stdout.write(`\n${colors.cyan}pdf-converter${colors.reset}> `);
}

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  console.error(`${colors.red}❌ Unexpected error: ${error.message}${colors.reset}`);
  process.exitCode = 1;
  rl.close();
});

main();