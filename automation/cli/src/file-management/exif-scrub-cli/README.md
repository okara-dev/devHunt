# exif-scrub

Remove embedded image metadata and standard PDF document metadata while keeping the original file unchanged. Scrubbed copies are created beside the source by default; existing output files are not overwritten.

## Usage

```powershell
node bin/index.js photo.jpg document.pdf
node bin/index.js photo.jpg --out .\cleaned
node bin/index.js photo.jpg --dry-run --json
```

Supported images: AVIF, GIF, JPEG, PNG, TIFF, and WebP. Images are decoded and re-encoded with their orientation applied, which strips metadata. PDF title, author, subject, keywords, producer, creator, timestamps, and catalog XMP metadata are cleared.

Options:

- `--out <directory>` writes copies to a selected directory.
- `--json` emits a structured per-file result.
- `--dry-run` validates the inputs and reports destinations without writing files.

Encrypted PDFs and unsupported or unreadable files return explicit errors. The CLI requires `sharp` and `pdf-lib`.

## Development

```powershell
npm test
```
