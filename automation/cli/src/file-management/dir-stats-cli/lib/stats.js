import fs from 'node:fs/promises';
import path from 'node:path';

function createDirectoryNode(name, directoryPath) {
  return {
    name,
    path: directoryPath,
    type: 'directory',
    sizeBytes: 0,
    fileCount: 0,
    directoryCount: 0,
    children: [],
  };
}

async function scanNode(directoryPath, directories, files) {
  const name = path.basename(directoryPath) || directoryPath;
  const node = createDirectoryNode(name, directoryPath);
  const entries = await fs.readdir(directoryPath, { withFileTypes: true });

  for (const entry of entries) {
    const entryPath = path.join(directoryPath, entry.name);
    const stats = await fs.lstat(entryPath);

    if (entry.isSymbolicLink()) {
      node.children.push({
        name: entry.name,
        path: entryPath,
        type: 'symlink',
        sizeBytes: stats.size,
      });
    } else if (entry.isDirectory()) {
      const child = await scanNode(entryPath, directories, files);
      node.children.push(child);
      node.sizeBytes += child.sizeBytes;
      node.fileCount += child.fileCount;
      node.directoryCount += child.directoryCount + 1;
      directories.push({ path: entryPath, sizeBytes: child.sizeBytes });
    } else if (entry.isFile()) {
      const file = {
        name: entry.name,
        path: entryPath,
        type: 'file',
        sizeBytes: stats.size,
      };
      node.children.push(file);
      node.sizeBytes += stats.size;
      node.fileCount += 1;
      files.push({ path: entryPath, sizeBytes: stats.size });
    }
  }

  node.children.sort((left, right) => {
    if (left.type !== right.type) {
      return left.type === 'directory' ? -1 : 1;
    }
    return right.sizeBytes - left.sizeBytes || left.name.localeCompare(right.name);
  });

  return node;
}

export async function scanDirectory(root) {
  const stats = await fs.stat(root);
  if (!stats.isDirectory()) {
    throw new Error(`Not a directory: ${root}`);
  }

  const directories = [];
  const files = [];
  const tree = await scanNode(root, directories, files);

  return {
    root,
    summary: {
      files: tree.fileCount,
      directories: tree.directoryCount,
      bytes: tree.sizeBytes,
    },
    largestDirectories: directories.sort(
      (left, right) => right.sizeBytes - left.sizeBytes || left.path.localeCompare(right.path),
    ),
    largestFiles: files.sort(
      (left, right) => right.sizeBytes - left.sizeBytes || left.path.localeCompare(right.path),
    ),
    tree,
    dryRun: false,
  };
}

export function formatBytes(bytes) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  const units = ['KB', 'MB', 'GB', 'TB', 'PB'];
  let value = bytes;
  let unitIndex = -1;

  do {
    value /= 1024;
    unitIndex += 1;
  } while (value >= 1024 && unitIndex < units.length - 1);

  return `${value.toFixed(1)} ${units[unitIndex]}`;
}

export function renderTree(root, maxDepth, colorEnabled = false) {
  const lines = [`${root.name}/  ${formatBytes(root.sizeBytes)}`];

  function appendChildren(node, prefix, depth) {
    if (depth >= maxDepth) {
      if (node.children.length > 0) {
        lines.push(`${prefix}└── … (${node.children.length} entries)`);
      }
      return;
    }

    node.children.forEach((child, index) => {
      const last = index === node.children.length - 1;
      const branch = last ? '└── ' : '├── ';
      const suffix = child.type === 'directory' ? '/' : child.type === 'symlink' ? ' @' : '';
      const text = `${branch}${child.name}${suffix}  ${formatBytes(child.sizeBytes)}`;
      const colored = child.type === 'directory' ? `\u001b[36m${text}\u001b[0m` : text;
      lines.push(`${prefix}${colorEnabled ? colored : text}`);

      if (child.type === 'directory') {
        appendChildren(child, `${prefix}${last ? '    ' : '│   '}`, depth + 1);
      }
    });
  }

  function color(text, code) {
    return colorEnabled ? `\u001b[${code}m${text}\u001b[0m` : text;
  }

  lines[0] = color(lines[0], '1;36');
  appendChildren(root, '', 0);
  return lines.join('\n');
}
