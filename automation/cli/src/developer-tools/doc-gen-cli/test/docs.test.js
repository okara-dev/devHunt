import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { collectSourceFiles, extractFileDocumentation, renderMarkdown } from '../lib/docs.js';

test('extracts JavaScript function, class, methods, signatures, and JSDoc', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'doc-gen-js-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const source = path.join(root, 'sample.js');
  await fs.writeFile(source, `/** Calculates a value. */
export function calculate(value) {
  return value + 1;
}

/** Provides utilities. */
export class Utility {
  /** Resets state. */
  reset(force = false) {}
}
`);

  const docs = await extractFileDocumentation(source);

  assert.equal(docs.symbols.length, 3);
  assert.equal(docs.symbols[0].documentation, 'Calculates a value.');
  assert.match(docs.symbols[2].signature, /reset\(force = false\)/);
  assert.equal(docs.symbols[2].documentation, 'Resets state.');
});

test('extracts Python functions and classes using the standard-library AST parser', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'doc-gen-py-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const source = path.join(root, 'sample.py');
  await fs.writeFile(source, `class Service:
    """Runs a service."""

    async def start(self, port: int = 8000) -> bool:
        """Starts the listener."""
        return True
`);

  const docs = await extractFileDocumentation(source);

  assert.equal(docs.symbols.length, 2);
  assert.equal(docs.symbols.find((symbol) => symbol.kind === 'class').documentation, 'Runs a service.');
  assert.match(docs.symbols.find((symbol) => symbol.name === 'Service.start').signature, /async def start/);
});

test('collectSourceFiles excludes dependency directories and renders Markdown', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'doc-gen-tree-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'node_modules'), { recursive: true });
  await fs.writeFile(path.join(root, 'index.js'), 'export function run() {}');
  await fs.writeFile(path.join(root, 'node_modules', 'ignored.js'), 'export function ignored() {}');

  const files = await collectSourceFiles(root);
  assert.deepEqual(files, [path.join(root, 'index.js')]);
  const markdown = renderMarkdown({
    generatedAt: '2026-01-01T00:00:00.000Z',
    files: [{
      path: 'index.js',
      language: 'javascript',
      symbols: [{
        kind: 'function',
        name: 'run',
        signature: 'function run()',
        line: 1,
        documentation: '',
      }],
    }],
  });
  assert.match(markdown, /### function: run/);
  assert.match(markdown, /No docstring or JSDoc/);
});
