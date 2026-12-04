import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { useAppData } from '@/lib/data';
import { deleteWardrobePhoto } from '@/lib/images';
import { supabase } from '@/lib/supabase';
import { fonts, radius, space, useTheme } from '@/lib/theme';
import type { WardrobeItem } from '@/lib/types';
import { ItemThumb } from './ItemThumb';
import { Text } from './Text';
import { Button, ErrorText } from './ui';

/** True when the piece's picture was made by the AI studio (see supabase/functions/studio-photo). */
export const isStudioPhoto = (item: WardrobeItem) => Boolean(item.image_path?.split('/')[1]?.startsWith('studio-'));

/**
 * "AI studio photo" on the item page: the AI turns the user's snapshot into a clean, photorealistic
 * product shot with the background removed, so the piece looks real (and 3D) on the wardrobe rail.
 * The user compares before and after, then keeps it or throws it away; the original photo is kept.
 */
export function StudioPhotoCard({ item }: { item: WardrobeItem }) {
  const { colors } = useTheme();
  const { refreshItems } = useAppData();
  const [state, setState] = useState<'idle' | 'working' | 'saving'>('idle');
  const [result, setResult] = useState<{ path: string; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!item.image_path) return null;
  const studio = isStudioPhoto(item);

  async function create() {
    setError(null);
    setState('working');
    try {
      setResult(await api.studioPhoto(item.id));
    } catch (e) {
      setError((e as Error).message);
    }
    setState('idle');
  }

  async function keep() {
    if (!result) return;
    setState('saving');
    const { error: updateError } = await supabase.from('wardrobe_items').update({ image_path: result.path }).eq('id', item.id);
    if (updateError) {
      setError('Could not save the studio photo. Please try again.');
      setState('idle');
      return;
    }
    await refreshItems();
    setResult(null);
    setState('idle');
  }

  async function discard() {
    if (result) await deleteWardrobePhoto(result.path).catch(() => undefined);
    setResult(null);
  }

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View style={[styles.badge, { backgroundColor: colors.primary }]}>
          <Ionicons name="sparkles" size={16} color={colors.onPrimary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontFamily: fonts.displaySemibold, fontSize: 17 }}>AI studio photo</Text>
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>
            {studio ? 'This piece already has a studio photo. You can make a fresh one.' : 'Turn your snapshot into a clean product shot that hangs in your 3D wardrobe.'}
          </Text>
        </View>
      </View>

      {result ? (
        <>
          <View style={styles.compare}>
            <View style={styles.side}>
              <View style={[styles.frame, { backgroundColor: colors.photoTile }]}>
                <ItemThumb item={item} fill fit="contain" bare />
              </View>
              <Text style={[styles.caption, { color: colors.textMuted }]}>Before</Text>
            </View>
            <Ionicons name="arrow-forward" size={18} color={colors.textMuted} />
            <View style={styles.side}>
              <View style={[styles.frame, { backgroundColor: colors.photoTile }]}>
                <Image source={{ uri: result.url }} style={StyleSheet.absoluteFill} resizeMode="contain" accessibilityLabel="AI studio photo" />
              </View>
              <Text style={[styles.caption, { color: colors.textMuted }]}>AI studio photo</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button variant="secondary" title="Discard" onPress={discard} style={{ flex: 1 }} disabled={state === 'saving'} />
            <Button title="Use it" icon="checkmark" onPress={keep} loading={state === 'saving'} style={{ flex: 1 }} />
          </View>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>AI-made picture: check it matches your piece. Your original photo is kept.</Text>
        </>
      ) : state === 'working' ? (
        <View style={styles.working}>
          <ActivityIndicator color={colors.accent} />
          <Text style={{ color: colors.textMuted }}>Photographing your piece in the studio… (about 15 seconds)</Text>
        </View>
      ) : (
        <Button variant={studio ? 'secondary' : 'primary'} icon="sparkles" title={studio ? 'Make a new studio photo' : 'Create studio photo'} onPress={create} />
      )}
      <ErrorText message={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, borderWidth: 1, padding: space.md, gap: space.md },
  badge: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  compare: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  side: { flex: 1, gap: 4, alignItems: 'center' },
  frame: { width: '100%', aspectRatio: 3 / 4, borderRadius: radius.md, overflow: 'hidden' },
  caption: { fontSize: 12, fontWeight: '600' },
  working: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
});
