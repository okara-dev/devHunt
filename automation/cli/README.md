# devHunt CLI Collection

This directory contains a launcher and a collection of independent command-line tools. The launcher discovers each tool from the `bin` field in its `package.json`, groups tools by the first directory under `src/`, and lets you list, select, install, or run them from one place.

## Requirements

- Node.js 18 or newer
- npm

Some tools may have additional platform or API requirements. Check the README in the tool's directory before using it.

## Getting started

From this directory, install dependencies for every discovered CLI:

```sh
npm install
```

The package's `postinstall` script runs `node ./cli-system.mjs install` automatically. To install or refresh tool dependencies later, run:

```sh
node ./cli-system.mjs install
```

The launcher can also be used directly without installing the root package:

```sh
node ./cli-system.mjs list
node ./cli-system.mjs run <command> [arguments...]
node ./cli-system.mjs help
```

Running the launcher without a command opens an interactive menu:

```sh
node ./cli-system.mjs
```

The launcher starts the selected tool as a child Node.js process, passes through its arguments, runs it from the directory where the launcher was invoked, and returns its exit status. This keeps relative input and output paths anchored to the user's working directory.

## Available tools

Commands and descriptions below are read from each tool's `package.json`. Use the tool-specific README for detailed usage, examples, and limitations.

### Developer tools

| Command | Purpose |
| --- | --- |
| `apitest` | Check API endpoint reachability, authentication requirements, and basic information. |
| `code-analyzer` | Analyze code quality. |
| `dep-analyze` | Analyze and report on project dependencies. |
| `doc-gen` | Generate Markdown API documentation for Python and JavaScript functions and classes. |
| `json-formatter` | Format and beautify JSON. |

### File management

| Command | Purpose |
| --- | --- |
| `dir-stats` | Visualize directory trees and report the largest files and folders. |
| `exif-scrub` | Remove image and PDF metadata without modifying source files. |
| `folder` | Create folder structures from text input. |
| `folder-organizer` | Organize files into categorized folders. |
| `imgconvert` | Convert and resize image batches with profiles and size reports. |
| `pdf-converter` | Convert, merge, split, compress, render, protect, and clean PDFs. |

### Personal tools

| Command | Purpose |
| --- | --- |
| `cleaner` | Clean selected Windows locations, including screenshots, Downloads, Recycle Bin, and temporary files. |
| `docanalyze` | Analyze and summarize documents using Groq AI. |
| `ebook` | Generate AI-assisted e-books and save them as HTML. |
| `netinfo` | Display network information and run local network diagnostics. |
| `news-brief` | Collect configured politics and technology news feeds and summarize them. |
| `psy-writer` | Write evidence-based psychology articles using scholarly references and an LLM. |
| `sys-health` | Read-only system health dashboard for memory, processes, disks, and network interfaces. |
| `todo` | Manage personal tasks in a TOML file. |
| `updatecheck` | Check for package-manager, registry, and Windows updates. |
| `weather-3d` | Three-day hourly weather analysis across multiple forecast models. |

### Security

| Command | Purpose |
| --- | --- |
| `file-crypt` | Encrypt and decrypt files or directory contents using AES-256-GCM. |
| `vault` | Store, view, and reuse API keys. |
| `passvault` | Store and reuse passwords. |
| `vulnscan` | Scan projects for security vulnerabilities. |

The launcher currently discovers 25 commands dynamically. The displayed count
is derived from each package's `bin` entry and updates as tools are added.

## Advanced operations added

The tool-specific READMEs document all options. Highlights:

- `imgconvert`: batch/glob input, output paths, resize/fit controls, web/print
  profiles, metadata stripping, JSON/report output, and dry-run preview.
- `pdf-converter`: merge/split, images-to-PDF/PDF-to-images, OCR, Ghostscript
  compression, Office conversion, metadata editing, password operations, batch
  mode, JSON output, and dry-run preview.
- `folder-organizer`: ordered TOML rules, content/OCR classification, age-based
  moves, duplicate detection, conflict policies, undo journal, watch mode, and
  dry-run plans.
- `updatecheck`: Windows Update, winget, Chocolatey, Scoop, npm, pip, Cargo,
  registry inventory, configured GitHub release checks, JSON output, safe
  dry-run upgrades, notifications, and Task Scheduler integration.
- `netinfo`: per-process connection summaries, listener alerts, firewall
  assessment, DNS/ping/trace/MTR, interface details, HTML reports, JSON output,
  and snapshot diffs.

## How discovery and installation work

- The launcher recursively searches `src/` for `package.json` files, while skipping `.git` and `node_modules`.
- A package is included when its manifest has a `bin` entry. The command name comes from that entry; the launcher does not rely on a hard-coded tool registry.
- `cli-system install` runs `npm install --omit=dev --no-audit --no-fund` in each discovered package directory. Installation failures are reported and produce a non-zero exit status.
- `cli-system run <command>` launches the matching tool and forwards all remaining arguments.
- Shared helpers under `src/core/` provide TOML configuration loading, paths,
  logging, dry-run planning, structured output, and local secret/vault access.

## Safety notes

Some tools can modify files, remove data, access network information, install system updates, or handle sensitive credentials. Review the tool-specific documentation and requested actions before running them. Only use tools against systems and files you are authorized to access.

Keep API keys and passwords out of command history and source files. Follow each tool's instructions for configuring secrets and protecting local data.