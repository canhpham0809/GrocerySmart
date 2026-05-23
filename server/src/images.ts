import sharp from 'sharp';

export async function prepareScanImage(image: Buffer) {
  return sharp(image)
    .rotate()
    .resize({ fit: 'inside', height: 820, width: 820, withoutEnlargement: true })
    .jpeg({ mozjpeg: true, quality: 64 })
    .toBuffer();
}

export async function cropImage(image: Buffer, box: [number, number, number, number]) {
  const metadata = await sharp(image).metadata();
  if (!metadata.width || !metadata.height) {
    throw new Error('Image dimensions are unavailable.');
  }

  const [yMin, xMin, yMax, xMax] = box;
  const left = Math.max(0, Math.floor((Math.min(xMin, xMax) / 1000) * metadata.width));
  const top = Math.max(0, Math.floor((Math.min(yMin, yMax) / 1000) * metadata.height));
  const right = Math.min(metadata.width, Math.ceil((Math.max(xMin, xMax) / 1000) * metadata.width));
  const bottom = Math.min(metadata.height, Math.ceil((Math.max(yMin, yMax) / 1000) * metadata.height));
  const width = Math.max(1, right - left);
  const height = Math.max(1, bottom - top);

  return sharp(image)
    .extract({ height, left, top, width })
    .resize({ fit: 'inside', height: 820, width: 820, withoutEnlargement: true })
    .jpeg({ mozjpeg: true, quality: 78 })
    .toBuffer();
}

export async function cropCenteredProduct(image: Buffer) {
  const metadata = await sharp(image).metadata();
  if (!metadata.width || !metadata.height) {
    throw new Error('Image dimensions are unavailable.');
  }

  const width = Math.floor(metadata.width * 0.9);
  const height = Math.floor(metadata.height * 0.9);
  const left = Math.floor((metadata.width - width) / 2);
  const top = Math.floor((metadata.height - height) / 2);

  return sharp(image)
    .extract({ height, left, top, width })
    .resize({ fit: 'inside', height: 720, width: 720, withoutEnlargement: true })
    .jpeg({ mozjpeg: true, quality: 78 })
    .toBuffer();
}

async function placeItemOnWhiteCanvas(item: Buffer) {
  return sharp(item)
    .resize({
      background: { alpha: 0, b: 255, g: 255, r: 255 },
      fit: 'contain',
      height: 640,
      width: 640,
      withoutEnlargement: false,
    })
    .extend({
      background: { alpha: 1, b: 255, g: 255, r: 255 },
      bottom: 40,
      left: 40,
      right: 40,
      top: 40,
    })
    .flatten({ background: { b: 255, g: 255, r: 255 } })
    .jpeg({ mozjpeg: true, quality: 82 })
    .toBuffer();
}

export async function createItemPreview(crop: Buffer) {
  return placeItemOnWhiteCanvas(crop);
}
