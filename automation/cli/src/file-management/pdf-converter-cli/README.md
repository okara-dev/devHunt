# PDF Converter CLI

## What It Is

PDF Converter CLI is an interactive Node.js utility for creating PDFs from text and documents, merging PDFs, previewing content, and running batch conversions.

## Features

- Convert text, Markdown, HTML, images, JSON, CSV, and other supported inputs to PDF.
- Create a blank PDF with title and optional metadata.
- Add content to a generated PDF and merge multiple PDFs.
- Convert all supported files in a directory with `batch`.
- Choose page size, landscape orientation, title, author, and output path.
- Display PDF information and preview extracted content.

## Usage

```bash
npm install
npm start
```

The CLI also supports non-interactive operations:

```bash
pdf-converter merge first.pdf second.pdf --output merged.pdf --dry-run --json
pdf-converter split source.pdf --pages 1-5,8 --output selected.pdf
pdf-converter img2pdf photo.webp scan.png --dpi 300 --output images.pdf
pdf-converter pdf2img source.pdf --dpi 200 --output rendered-pages
pdf-converter document.pdf --compress strong --output smaller.pdf
pdf-converter document.pdf --set-title "Updated title" --strip-meta
pdf-converter document.pdf --ocr eng
pdf-converter batch ./documents --dry-run --json
pdf-converter convert document.md --type markdown --page-size A4 --output document.pdf
```

Password operations are available with `--encrypt`, `--decrypt`, and
`--remove-password`. Passwords are entered without echo and passed to qpdf via
standard input, not command-line arguments. Dry-run previews do not request a
password. These operations require qpdf.

The direct CLI options are `--output`/`--out`, `--pages`, `--dpi`, `--ocr`,
`--compress`, `--encrypt`, `--decrypt`, `--remove-password`, `--set-title`,
`--strip-meta`, `--dry-run`, `--json`, and `--overwrite`. The legacy
`convert` command also accepts `--type`, `--page-size`, `--landscape`,
`--title`, and `--author`.

Inside the prompt:

```text
convert document.md --output document.pdf
text "Hello World" --title "Greeting"
create "My Report"
merge first.pdf second.pdf --output merged.pdf
batch ./documents
info document.pdf
preview document.pdf
```

Use `help` for all options. After `npm link`, the global command is `pdf-converter`. Existing output files require confirmation before replacement.

## Technology

- Node.js 18 or newer and ES modules
- `pdfkit` for PDF generation
- `html-pdf` and `markdown-pdf` for supported source formats
- `pdf-lib` for merge, split, and metadata operations
- `sharp` for image input normalization
- Ghostscript for PDF rendering and compression, Tesseract for OCR, and LibreOffice for Office conversion

## Privacy and Safety

Conversion is local and files are not uploaded. The tool reads source files and writes PDFs to selected paths. Review generated PDFs because content and metadata may be sensitive.

## Distribution

PDF Converter CLI is distributed as a paid digital product through Gumroad. The product page may contain the current package, releases, and commercial terms.

## License

The source project declares the MIT License. See `package.json` for metadata. Gumroad purchase terms and the MIT License may apply to different parts of the distributed package.

## Status

Version 1.0.0. Rendering fidelity depends on the input format and conversion libraries.