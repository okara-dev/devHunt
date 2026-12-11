# doc-gen

Generate Markdown API documentation for Python and JavaScript functions, classes, and JavaScript class methods. JavaScript is parsed with Acorn; Python definitions and docstrings are extracted using Python's standard-library AST.

## Usage

```powershell
node bin/index.js . --out API.md
node bin/index.js . --json --dry-run
node bin/index.js .\src\module.py --out module-api.md
```

Options:

- `--out <path>` selects the output file (default `API.md` in the current directory).
- `--json` emits structured documentation rather than Markdown.
- `--dry-run` analyzes source files and previews the destination without writing.
- `--overwrite` explicitly allows replacing an existing output file.

The scanner excludes `.git`, `node_modules`, virtual environments, and Python cache directories. JavaScript output includes JSDoc comments; Python output includes AST docstrings. Python files require Python 3.9 or newer on `PATH`.

## Development

```powershell
npm test
```
