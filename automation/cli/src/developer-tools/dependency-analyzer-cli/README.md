# Dependency Analyzer CLI

## What It Is

Dependency Analyzer CLI inspects a Node.js project's `package.json` and installed dependencies, then writes a dependency report. It highlights outdated packages, audit findings, possible unused packages, duplicate versions, and package size.

## Features

- Analyze `dependencies` and `devDependencies`.
- Compare declared versions with versions returned by the npm registry.
- Run `npm audit` for high and critical dependency vulnerabilities.
- Check for possible unused dependencies and duplicate top-level packages.
- Estimate installed package sizes when `node_modules` is available.
- Save JSON or escaped HTML reports and display JSON summaries or table-style output.
- Interactive mode for selecting the project path and checks.

## Usage

```bash
npm install
npm start
```

Non-interactive examples:

```bash
node bin/index.js --path ./my-project --format json --output ./dependency-report.json
node bin/index.js --path ./my-project --format table
node bin/index.js --interactive
```

After `npm link`, the executable is `dep-analyze`. Supported output values are `json`, `table`, and `html`. HTML reports default to `dependency-report.html`; JSON and table modes save `dependency-report.json` unless `--output` is specified.

## Technology

- Node.js CommonJS runtime
- `commander`, `inquirer`, `chalk`, `fs-extra`, `semver`, and `dependency-tree`
- npm CLI and npm registry lookups for version and audit data

## Privacy and Safety

The analyzer reads local project metadata and may contact the npm registry through `npm view` and `npm audit`. Reports can contain private package names, internal paths, or project structure; review and protect them before sharing.

The unused-dependency check is heuristic and the security check depends on npm audit data. Neither is a complete dependency security assessment.

## Distribution

Dependency Analyzer CLI is distributed as a paid digital product through Gumroad. The product page may contain the current package, releases, and commercial terms.

## License

The source project declares the MIT License. See `package.json` for metadata. Gumroad purchase terms and the MIT License may apply to different parts of the distributed package.

## Status

Version 1.0.0. Run the tool from a project with a readable `package.json` and, where relevant, installed dependencies.
