import { Asset } from 'expo-asset';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { SRGBColorSpace, TextureLoader, type Texture } from 'three';
import { DEMO_IMAGES } from '@/demo/demoImages';
import { useAppData } from '@/lib/data';
import type { WardrobeItem } from '@/lib/types';

// One texture per picture, shared by every scene. On phones, importing @react-three/fiber/native (in
// Canvas3D.native.tsx) patches three's TextureLoader so it can read local files and remote URLs.
const cache = new Map<string, Promise<Texture>>();

function load(url: string): Promise<Texture> {
  let pending = cache.get(url);
  if (!pending) {
    pending = new Promise<Texture>((resolve, reject) => {
      new TextureLoader().load(
        url,
        (texture) => {
          texture.colorSpace = SRGBColorSpace;
          texture.anisotropy = 4;
          resolve(texture);
        },
        undefined,
        reject,
      );
    });
    pending.catch(() => cache.delete(url)); // allow a retry later
    cache.set(url, pending);
  }
  return pending;
}

/** A URL three can load for a bundled image module (resolved to a local file on phones). */
async function moduleUrl(mod: number): Promise<string | null> {
  const asset = Asset.fromModule(mod);
  if (Platform.OS === 'web') return asset.uri;
  await asset.downloadAsync();
  return asset.localUri ?? asset.uri;
}

/** The picture to show for a wardrobe item: its photo, else its demo illustration, else nothing. */
export function useItemPicture(item: WardrobeItem | undefined): { url?: string; module?: number } {
  const { imageUrls } = useAppData();
  if (!item) return {};
  const url = item.image_path ? imageUrls[item.image_path] : undefined;
  if (url) return { url };
  const module = DEMO_IMAGES[item.id];
  return module ? { module } : {};
}

/** Loads a picture as a texture; null while loading or when there is no picture (or it failed). */
export function useTexture(source: { url?: string; module?: number }): Texture | null {
  const key = source.url ?? (source.module !== undefined ? `module:${source.module}` : '');
  const [loaded, setLoaded] = useState<{ key: string; texture: Texture | null }>({ key: '', texture: null });
  useEffect(() => {
    if (!key) return;
    let current = true;
    (async () => {
      try {
        const url = source.url ?? (source.module !== undefined ? await moduleUrl(source.module) : null);
        const texture = url ? await load(url) : null;
        if (current) setLoaded({ key, texture });
      } catch {
        if (current) setLoaded({ key, texture: null });
      }
    })();
    return () => {
      current = false;
    };
    // `key` identifies the source; the object itself is recreated every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return loaded.key === key ? loaded.texture : null;
}

/** Width / height of a loaded texture's image (1 when unknown). */
export function aspectOf(texture: Texture | null) {
  const image = texture?.image as { width?: number; height?: number } | undefined;
  return image?.width && image?.height ? image.width / image.height : 1;
}
