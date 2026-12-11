import sharp from 'sharp';
import path from 'path';

/**
 * Konvertiert ein Bild in JPG oder PNG
 */
export async function convertImage(inputPath, outputPath, format, quality = 90, options = {}) {
  let image = sharp(inputPath).rotate();

  if (options.resize) {
    const width = options.maxWidth ? Math.min(options.resize.width, options.maxWidth) : options.resize.width;
    image = image.resize(width, options.resize.height, {
      fit: options.fit || 'cover',
      withoutEnlargement: true,
    });
  } else if (options.maxWidth) {
    image = image.resize({ width: options.maxWidth, withoutEnlargement: true });
  }

  if (format === 'jpg' || format === 'jpeg') {
    if (options.lossless) {
      throw new Error('--lossless is supported only when converting to PNG.');
    }
    // JPG: Alpha-Kanal entfernen (JPG unterstützt keine Transparenz)
    image = image
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .jpeg({ quality, mozjpeg: true });
  } else if (format === 'png') {
    // PNG: Transparenz erhalten
    const palette = !options.lossless && (options.qualityExplicit || options.profile === 'web');
    image = image.png({
      compressionLevel: 9,
      palette,
      ...(palette ? { quality } : {}),
    });
  } else {
    throw new Error(`Nicht unterstütztes Format: ${format}`);
  }

  await image.toFile(outputPath);
  return outputPath;
}

/**
 * Liest Bild-Informationen
 */
export async function getImageInfo(filePath) {
  const image = sharp(filePath);
  const metadata = await image.metadata();

  return {
    format: metadata.format || 'unknown',
    width: metadata.width || 0,
    height: metadata.height || 0,
    channels: metadata.channels || 0,
    space: metadata.space,
    density: metadata.density,
    hasAlpha: metadata.hasAlpha || false
  };
}