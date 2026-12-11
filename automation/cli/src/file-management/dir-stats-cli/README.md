# dir-stats

`dir-stats` prints a size-aware directory tree and lists the largest descendant folders and files. It does not modify the scanned directory.

## Usage

```powershell
node bin/index.js [directory] [--depth 3] [--top 10]
node bin/index.js . --json
node bin/index.js . --dry-run
```

Options:

- `--depth <n>` limits how many directory levels the tree displays.
- `--top <n>` controls the number of largest folders and files shown.
- `--json` emits a structured report with sizes in bytes.
- `--dry-run` explicitly marks the read-only report as a preview.

Symbolic links are listed but not followed. Unreadable paths and invalid input produce a non-zero exit status.

## Development

```powershell
npm test
```
