// Web version of the subject lifter: background removal in the browser with @imgly/background-removal
// (AGPL-3.0; see the note in README). The photo never leaves the device; only the library and its model
// files are downloaded, from public CDNs, the first time a cut-out is made (then cached by the browser).
//
// The library is loaded at run time instead of bundled: it ships WebAssembly and worker files that the
// app's bundler does not handle, and most visitors never need it.

import { cleanMask } from './cleanMask';

const LIBRARY_URL = 'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm';
const MAX_SIDE = 1024;

type RemoveBackground = (image: Blob, config?: { model?: string; output?: { format?: string; quality?: number } }) => Promise<Blob>;

let library: Promise<RemoveBackground> | null = null;

function loadLibrary(): Promise<RemoveBackground> {
  // `new Function` keeps the bundler from trying to resolve (and bundle) the URL import.
  const importUrl = new Function('url', 'return import(url)') as (url: string) => Promise<{ removeBackground: RemoveBackground }>;
  library ??= importUrl(LIBRARY_URL)
    .then((module) => module.removeBackground)
    .catch((error) => {
      library = null; // allow a retry later
      throw error;
    });
  return library;
}

export async function isSubjectLiftingAvailable(): Promise<boolean> {
  return typeof WebAssembly === 'object' && typeof document !== 'undefined';
}

/**
 * Cuts the garment out of a photo in the browser. Resolves to a blob: URL of a transparent PNG cropped
 * to the garment (at most 1024 px), or null when it failed or found nothing.
 */
export async function liftSubject(uri: string): Promise<string | null> {
  try {
    const removeBackground = await loadLibrary();
    const source = await (await fetch(uri)).blob();
    const cut = await removeBackground(source, { model: 'isnet_fp16', output: { format: 'image/png' } });
    const trimmed = await trimToSubject(source, cut);
    return trimmed ? URL.createObjectURL(trimmed) : null;
  } catch (error) {
    console.warn('Background removal failed', error);
    return null;
  }
}

/**
 * Combines the photo's colours with the (tidied) mask of the cut-out, crops to the garment with a small
 * margin and scales it down. The library blanks the colour of pixels it thought were background, so the
 * colours come from the original photo: that way gaps filled back in by cleanMask look right.
 */
async function trimToSubject(photo: Blob, png: Blob): Promise<Blob | null> {
  const [original, bitmap] = await Promise.all([createImageBitmap(photo), createImageBitmap(png)]);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(bitmap, 0, 0);
  const mask = context.getImageData(0, 0, canvas.width, canvas.height);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(original, 0, 0, canvas.width, canvas.height);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data, width, height } = image;
  // The model's mask can have stray specks and, for a light garment on a light wall, holes: tidy it.
  cleanMask(mask.data, width, height);
  for (let i = 3; i < data.length; i += 4) data[i] = mask.data[i];
  context.putImageData(image, 0, 0);
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  // Nothing found, or a "subject" that is almost the whole picture (removal did not work).
  if (maxX < 0) return null;
  const subjectShare = ((maxX - minX + 1) * (maxY - minY + 1)) / (width * height);
  if (subjectShare < 0.01) return null;
  const margin = Math.round(Math.max(maxX - minX, maxY - minY) * 0.02);
  minX = Math.max(0, minX - margin);
  minY = Math.max(0, minY - margin);
  maxX = Math.min(width - 1, maxX + margin);
  maxY = Math.min(height - 1, maxY + margin);
  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const scale = Math.min(1, MAX_SIDE / Math.max(cropW, cropH));
  const out = document.createElement('canvas');
  out.width = Math.round(cropW * scale);
  out.height = Math.round(cropH * scale);
  out.getContext('2d')?.drawImage(canvas, minX, minY, cropW, cropH, 0, 0, out.width, out.height);
  return await new Promise((resolve) => out.toBlob((blob) => resolve(blob), 'image/png'));
}
