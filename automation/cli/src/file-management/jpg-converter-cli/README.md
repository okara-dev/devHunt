# Image Converter CLI

## What It Is

Image Converter CLI converts supported image files to JPG or PNG from the terminal. It can process one file, multiple paths, glob patterns, or a folder.

## Features

- Convert one image, multiple images/globs, or all supported images in a folder.
- Select JPG or PNG output with `--to`.
- Set output quality with `--quality`.
- Choose an output file with `--output` or an output directory with `--out`.
- Inspect format, dimensions, size, channels, color space, DPI, and alpha support with `--info`.
- Protect existing files unless `--overwrite` is supplied.
- Resize with `--resize WxH`, `--fit cover|contain`, or `--max-width N`.
- Use `--lossless`, `--strip-metadata`, and the `web|print` profiles.
- Preview safely with `--dry-run`; report changes as a table or with `--json`.

## Usage

```bash
npm install
npm start -- --help
npm start -- photo.png
npm start -- photo.jpg --to png
npm start -- ./images --all --to png
npm start -- .\images\*.png --out .\converted --report
npm start -- photo.jpg --resize 1200x800 --fit contain --profile web
npm start -- photo.png --dry-run --json
npm start -- photo.png --info
```

After `npm link`, use `imgconvert`. Input formats include JPG, JPEG, PNG, WebP, TIFF, GIF, BMP, AVIF, HEIC, and HEIF; output is JPG or PNG. PNG transparency is lost when converting to JPG.

Options: `--quality 1..100`, `--resize WxH`, `--fit cover|contain`, `--max-width N`, `--lossless` (PNG only), `--strip-metadata`, `--report`, `--profile web|print`, `--dry-run`, and `--json`. The web profile defaults to quality 80 and a 1920-pixel maximum width; print defaults to quality 95. Metadata is stripped by default, matching the prior conversion behavior.

## Technology

- Node.js 18 or newer and ES modules
- `sharp` for image decoding and encoding

## Privacy and Safety

Images are processed locally and are not uploaded. The tool reads provided paths and writes selected output files. Review output paths before using `--overwrite`.

## Distribution

Image Converter CLI is distributed as a paid digital product through Gumroad. The product page may contain the current package, releases, and commercial terms.

## License

The source project declares the MIT License. See `package.json` for metadata. Gumroad purchase terms and the MIT License may apply to different parts of the distributed package.

## Status

Version 1.0.0. Supported codecs depend on the installed `sharp` build.