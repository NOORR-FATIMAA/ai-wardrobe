import { File, Paths } from 'expo-file-system';
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { isSubjectLiftingAvailable, liftSubject } from '../../modules/subject-lifter';
import { isCutout, signedUrls, uploadPhotoTo } from './images';
import { supabase } from './supabase';
import type { WardrobeItem } from './types';

// Cut-outs: a transparent PNG of just the garment, stored next to its original photo as
// "<user>/<name>-cut.png" (the data model is unchanged: image_path stays the original photo). Items
// whose photo is already a transparent PNG (on-device cut-outs, AI studio photos) need none.
//
// The store below finds the cut-outs that exist, and makes missing ones one at a time in the
// background (on the web with in-browser background removal, on phones with the on-device lifter):
// that covers new uploads and, once, every photo added before cut-outs existed.

export type CutoutStatus = 'ready' | 'queued' | 'working' | 'failed' | 'unavailable';
export interface CutoutState {
  status: CutoutStatus;
  /** Signed URL of the transparent picture to show (the cut-out, or the photo itself when it is one). */
  url?: string;
}

/** Where an original photo's cut-out is stored. */
export const cutoutPathFor = (imagePath: string) => imagePath.replace(/\.(jpe?g|png|webp)$/i, '-cut.png');

const states = new Map<string, CutoutState>(); // by image_path
const listeners = new Set<() => void>();
let version = 0;
let owner: string | null = null;
let known: Set<string> | null = null; // object names in the user's folder
let listing: Promise<void> | null = null;
const queue: string[] = [];
let running = false;
let available: boolean | null = null;

function emit() {
  version++;
  listeners.forEach((l) => l());
}

function set(path: string, state: CutoutState) {
  states.set(path, state);
  emit();
}

async function listFolder(userId: string) {
  const names = new Set<string>();
  for (let offset = 0; offset < 5000; offset += 1000) {
    const { data, error } = await supabase.storage.from('wardrobe').list(userId, { limit: 1000, offset });
    if (error) break;
    data?.forEach((f) => names.add(f.name));
    if (!data || data.length < 1000) break;
  }
  known = names;
}

/** Brings the store up to date for these items: signs ready cut-outs, queues missing ones. */
async function sync(userId: string, items: WardrobeItem[]) {
  if (owner !== userId) {
    owner = userId;
    states.clear();
    known = null;
    queue.length = 0;
  }
  if (!known) {
    listing ??= listFolder(userId).finally(() => (listing = null));
    await listing;
  }
  available ??= await isSubjectLiftingAvailable();

  const toSign: string[] = [];
  for (const item of items) {
    const path = item.image_path;
    if (!path || !path.startsWith(`${userId}/`)) continue;
    const current = states.get(path);
    if (current?.url || current?.status === 'working' || current?.status === 'queued' || current?.status === 'failed') continue;
    if (isCutout(path)) toSign.push(path);
    else if (known?.has(cutoutPathFor(path).split('/')[1])) toSign.push(cutoutPathFor(path));
    else if (available) {
      set(path, { status: 'queued' });
      queue.push(path);
    } else set(path, { status: 'unavailable' });
  }
  if (toSign.length) {
    const urls = await signedUrls(userId, toSign);
    for (const item of items) {
      const path = item.image_path;
      if (!path) continue;
      const url = urls[isCutout(path) ? path : cutoutPathFor(path)];
      if (url) set(path, { status: 'ready', url });
    }
  }
  void drain(userId);
}

/** Makes queued cut-outs, one at a time. */
async function drain(userId: string) {
  if (running) return;
  running = true;
  try {
    while (queue.length && owner === userId) {
      const path = queue.shift()!;
      set(path, { status: 'working' });
      try {
        const url = await makeCutout(userId, path);
        if (owner === userId) set(path, url ? { status: 'ready', url } : { status: 'failed' });
      } catch (error) {
        console.warn('Cut-out failed', error);
        if (owner === userId) set(path, { status: 'failed' });
      }
    }
  } finally {
    running = false;
  }
}

async function makeCutout(userId: string, path: string): Promise<string | null> {
  const original = (await signedUrls(userId, [path]))[path];
  if (!original) return null;
  // The lifter reads a local file on phones; the browser version can read the URL directly.
  const local = Platform.OS === 'web' ? original : (await File.downloadFileAsync(original, Paths.cache, { idempotent: true })).uri;
  const cut = await liftSubject(local);
  if (!cut) return null;
  const target = cutoutPathFor(path);
  await uploadPhotoTo(cut, target, true);
  known?.add(target.split('/')[1]);
  if (Platform.OS === 'web' && cut.startsWith('blob:')) URL.revokeObjectURL(cut);
  return (await signedUrls(userId, [target]))[target] ?? null;
}

/** Tries a failed cut-out again. */
export function retryCutout(userId: string, item: WardrobeItem) {
  if (!item.image_path) return;
  set(item.image_path, { status: 'queued' });
  queue.push(item.image_path);
  void drain(userId);
}

/** Records a cut-out made elsewhere (the add screen) so it shows without another listing. */
export function noteCutout(imagePath: string) {
  known?.add(cutoutPathFor(imagePath).split('/')[1]);
}

/** Forgets everything (sign-out or account change). */
export function clearCutouts() {
  owner = null;
  known = null;
  states.clear();
  queue.length = 0;
  emit();
}

function useStoreVersion() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => version,
  );
}

/** The ready cut-out URL for one item, if the store already has it (does not start any work). */
export function useCutoutUrl(item: WardrobeItem): string | undefined {
  useStoreVersion();
  const state = item.image_path ? states.get(item.image_path) : undefined;
  return state?.status === 'ready' ? state.url : undefined;
}

/**
 * Cut-out state for each item (by image_path), kept up to date: existing cut-outs are found and missing
 * ones are made in the background while this hook is in use.
 */
export function useCutouts(userId: string | undefined, items: WardrobeItem[]) {
  useStoreVersion();
  useEffect(() => {
    if (userId) void sync(userId, items);
  }, [userId, items]);
  return (item: WardrobeItem): CutoutState | undefined => (item.image_path ? states.get(item.image_path) : undefined);
}
