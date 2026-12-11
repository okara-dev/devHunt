import { execFile as execFileCallback } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { parse } from 'acorn';

const execFile = promisify(execFileCallback);
const pythonParserPath = fileURLToPath(new URL('./python-extract.py', import.meta.url));
const supportedExtensions = new Set(['.py', '.js', '.mjs', '.cjs']);
const ignoredDirectories = new Set(['.git', 'node_modules', '.venv', 'venv', '__pycache__']);

function commentText(comments, source, start) {
  const comment = comments
    .filter((entry) => entry.end <= start && source.slice(entry.end, start).trim() === '')
    .at(-1);
  if (!comment || comment.type !== 'Block' || !comment.value.trimStart().startsWith('*')) {
    return '';
  }
  return comment.value.replace(/^\s*\*\s?/gm, '').trim();
}

export async function assertOutputIsSeparate(outputPath, sourcePath) {
  const resolvedOutput = path.resolve(outputPath);
  const sourceFiles = await collectSourceFiles(sourcePath);
  if (sourceFiles.some((file) => path.resolve(file) === resolvedOutput)) {
    throw new Error('Output path must not overwrite one of the source files.');
  }
}

function parameterText(node, source) {
  if (!node.params) {
    return '';
  }
  return source.slice(node.params[0]?.start ?? node.body.start, node.params.at(-1)?.end ?? node.body.start);
}

function extractJavaScriptSymbols(source) {
  const comments = [];
  const ast = parse(source, {
    ecmaVersion: 'latest',
    sourceType: 'module',
    allowHashBang: true,
    locations: true,
    onComment: comments,
  });
  const symbols = [];

  const addFunction = (node, name, docStart = node.start) => {
    const end = node.body?.start ?? node.end;
    symbols.push({
      kind: 'function',
      name,
      signature: source.slice(node.start, end).replace(/\s+/g, ' ').trim(),
      line: node.loc.start.line,
      documentation: commentText(comments, source, docStart),
    });
  };

  for (const statement of ast.body) {
    const node = statement.declaration ?? statement;
    if (!node) {
      continue;
    }
    if (node.type === 'FunctionDeclaration') {
      addFunction(node, node.id?.name ?? 'default', statement.start);
    } else if (node.type === 'ClassDeclaration') {
      symbols.push({
        kind: 'class',
        name: node.id?.name ?? 'default',
        signature: source.slice(node.start, node.body.start).replace(/\s+/g, ' ').trim(),
        line: node.loc.start.line,
        documentation: commentText(comments, source, statement.start),
      });
      for (const method of node.body.body) {
        if (method.type !== 'MethodDefinition') {
          continue;
        }
        const methodName = method.key.name ?? source.slice(method.key.start, method.key.end);
        const prefix = `${method.static ? 'static ' : ''}${method.kind === 'method' ? '' : `${method.kind} `}`;
        symbols.push({
          kind: 'method',
          name: `${node.id?.name ?? 'default'}.${methodName}`,
          signature: `${prefix}${methodName}(${parameterText(method.value, source)})`,
          line: method.loc.start.line,
          documentation: commentText(comments, source, method.start),
        });
      }
    } else if (node.type === 'VariableDeclaration') {
      for (const declaration of node.declarations) {
        const init = declaration.init;
        if (init && ['ArrowFunctionExpression', 'FunctionExpression'].includes(init.type)) {
          const signatureStart = node.start;
          symbols.push({
            kind: 'function',
            name: declaration.id.name,
            signature: source.slice(signatureStart, init.body.start).replace(/\s+/g, ' ').trim(),
            line: node.loc.start.line,
            documentation: commentText(comments, source, statement.start),
          });
        }
      }
    }
  }

  return symbols;
}

async function extractPythonSymbols(filePath) {
  const command = process.platform === 'win32' ? 'python' : 'python3';
  try {
    const { stdout } = await execFile(command, [pythonParserPath, filePath], {
      windowsHide: true,
      maxBuffer: 8 * 1024 * 1024,
    });
    return JSON.parse(stdout);
  } catch (error) {
    throw new Error(error.stderr?.trim() || error.message);
  }
}

export async function collectSourceFiles(sourcePath) {
  const root = path.resolve(sourcePath);
  const stats = await fs.stat(root);
  if (stats.isFile()) {
    if (!supportedExtensions.has(path.extname(root).toLowerCase())) {
      throw new Error(`Unsupported source extension: ${path.extname(root)}`);
    }
    return [root];
  }
  if (!stats.isDirectory()) {
    throw new Error(`Source path is not a file or directory: ${root}`);
  }

  const files = [];
  async function visit(directory) {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      const entryPath = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) {
        continue;
      }
      if (entry.isDirectory() && !ignoredDirectories.has(entry.name)) {
        await visit(entryPath);
      } else if (entry.isFile() && supportedExtensions.has(path.extname(entry.name).toLowerCase())) {
        files.push(entryPath);
      }
    }
  }

  await visit(root);
  return files.sort((left, right) => left.localeCompare(right));
}

export async function extractFileDocumentation(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  const source = await fs.readFile(filePath, 'utf8');
  const symbols = extension === '.py'
    ? await extractPythonSymbols(filePath)
    : extractJavaScriptSymbols(source);
  return {
    path: filePath,
    language: extension === '.py' ? 'python' : 'javascript',
    symbols,
  };
}

export async function generateDocumentation(sourcePath) {
  const files = await collectSourceFiles(sourcePath);
  if (files.length === 0) {
    throw new Error(`No Python or JavaScript source files found in ${path.resolve(sourcePath)}.`);
  }
  const docs = [];
  for (const file of files) {
    const documentation = await extractFileDocumentation(file);
    if (documentation.symbols.length > 0) {
      docs.push(documentation);
    }
  }
  if (docs.length === 0) {
    throw new Error('No documented functions or classes were found in the selected source files.');
  }
  return { generatedAt: new Date().toISOString(), files: docs };
}

export function renderMarkdown(result) {
  const sections = ['# API Documentation', '', `Generated: ${result.generatedAt}`];
  for (const file of result.files) {
    sections.push('', `## ${file.path}`, `Language: ${file.language}`);
    for (const symbol of file.symbols) {
      sections.push('', `### ${symbol.kind}: ${symbol.name}`, `Line: ${symbol.line}`, '', `\`${symbol.signature}\``, '');
      sections.push(symbol.documentation || '*No docstring or JSDoc comment provided.*');
    }
  }
  return `${sections.join('\n')}\n`;
}
