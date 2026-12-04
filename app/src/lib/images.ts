import { decode } from 'base64-arraybuffer';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { liftSubject } from '../../modules/subject-lifter';
import { createSignedUrlCache } from './signedUrlCache';
import { supabase } from './supabase';

/** Opens the camera or photo library; returns the local URI or null if cancelled/denied. */
export async function pickImage(source: 'camera' | 'library'): Promise<string | null> {
  const permission =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error(`Permission to use the ${source === 'camera' ? 'camera' : 'photo library'} was denied.`);
  }

  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, quality: 1 };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  return result.canceled ? null : result.assets[0].uri;
}

export interface PreparedPhoto {
  /** Downscaled JPEG, local file. */
  original: string;
  /** Transparent PNG of just the item, when on-device background removal succeeded. */
  cutout: string | null;
}

/**
 * Downscales to 1024px and re-encodes (keeps storage and AI costs low, and re-encoding drops EXIF
 * metadata such as GPS location), then tries on-device background removal. Photos become JPEG; a PNG
 * stays PNG, so an image whose background is already transparent doesn't turn black.
 */
export async function preparePhoto(uri: string): Promise<PreparedPhoto> {
  const png = await isPng(uri);
  const context = ImageManipulator.manipulate(uri);
  // Width only: the height follows the photo's proportions. (Passing `height: null` breaks the web
  // implementation, which treats it as a height of zero.)
  context.resize({ width: 1024 });
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync(png ? { format: SaveFormat.PNG } : { format: SaveFormat.JPEG, compress: 0.75 });
  return { original: saved.uri, cutout: await liftSubject(saved.uri) };
}

/**
 * Whether a local image is a PNG: by its file name or data URL, or, for the web's `blob:` URLs (from
 * the picker and the image manipulator), by the blob's own type.
 */
async function isPng(uri: string): Promise<boolean> {
  if (isPngUri(uri)) return true;
  if (!uri.startsWith('blob:')) return false;
  try {
    return (await (await fetch(uri)).blob()).type === 'image/png';
  } catch {
    return false;
  }
}

const isPngUri = (uri: string) => /^data:image\/png[;,]|\.png($|\?)/i.test(uri);

/** Uploads a prepared local image (JPEG original or PNG cutout) to the user's private folder. */
export async function uploadWardrobePhoto(localUri: string, userId: string): Promise<string> {
  const png = await isPng(localUri);
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${png ? 'png' : 'jpg'}`;
  await uploadPhotoTo(localUri, path, png);
  return path;
}

/** Re-encodes a local image (dropping metadata) and uploads it to `path` in the private bucket. */
export async function uploadPhotoTo(localUri: string, path: string, png: boolean) {
  const rendered = await ImageManipulator.manipulate(localUri).renderAsync();
  const saved = await rendered.saveAsync(
    png ? { format: SaveFormat.PNG, base64: true } : { format: SaveFormat.JPEG, compress: 0.75, base64: true },
  );
  if (!saved.base64) throw new Error('Could not process the image.');
  const { error } = await supabase.storage
    .from('wardrobe')
    .upload(path, decode(saved.base64), { contentType: png ? 'image/png' : 'image/jpeg', upsert: true });
  if (error) throw new Error('Upload failed. Please try again.');
}

/** Cut-out photos (transparent PNG) look best shown whole rather than cropped. */
export const isCutout = (path: string | null) => Boolean(path?.endsWith('.png'));

/** Deletes a photo and its cut-out, if it has one (see lib/cutouts.ts). */
export async function deleteWardrobePhoto(path: string) {
  const cutout = path.replace(/\.(jpe?g|png|webp)$/i, '-cut.png');
  await supabase.storage.from('wardrobe').remove(cutout === path ? [path] : [path, cutout]);
}

// Private bucket: images are shown through short-lived signed URLs, cached per signed-in user until
// near expiry.
const SIGNED_URL_TTL = 60 * 60;
const urlCache = createSignedUrlCache(
  async (paths, ttl) => (await supabase.storage.from('wardrobe').createSignedUrls(paths, ttl)).data ?? [],
  SIGNED_URL_TTL,
);

export const signedUrls = (userId: string, paths: string[]) => urlCache.get(userId, paths);

/** Forgets every cached URL; called whenever the signed-in user changes or signs out. */
export const clearSignedUrlCache = () => urlCache.clear();
