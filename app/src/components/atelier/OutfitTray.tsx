import Ionicons from '@expo/vector-icons/Ionicons';
import { Image, type ImageSource } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { saveOutfit } from '@/lib/outfits';
import { fonts, radius, space } from '@/lib/theme';
import type { WardrobeItem } from '@/lib/types';
import { Text } from '../Text';
import { showRing, type PressState } from './focus';
import { SCENE } from './Backdrop';

/**
 * "Build outfit": the pieces picked on the rail, laid out flat in a row (no mannequin), with Save.
 * Saved outfits land in Saved looks like the stylist's.
 */
export function OutfitTray({
  pieces,
  sourceFor,
  sample,
  onRemove,
  onDone,
}: {
  pieces: WardrobeItem[];
  sourceFor: (item: WardrobeItem) => ImageSource | number | null;
  sample?: boolean;
  onRemove: (item: WardrobeItem) => void;
  onDone: () => void;
}) {
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  async function save() {
    setState('saving');
    try {
      const names = pieces.map((p) => p.name);
      const title = names.length > 2 ? `${names[0]}, ${names[1]} and more` : names.join(' with ');
      await saveOutfit({
        title: title.slice(0, 80),
        occasion: 'Everyday',
        item_ids: pieces.map((p) => p.id),
        missing_items: [],
        explanation: 'Put together on your wardrobe rail.',
        styling_tips: [],
        weather_note: '',
      });
      setState('saved');
    } catch {
      setState('error');
    }
  }

  return (
    <View style={styles.tray}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>BUILD AN OUTFIT</Text>
          <Text style={{ color: SCENE.text, fontFamily: fonts.displaySemibold, fontSize: 17 }}>
            {pieces.length ? `${pieces.length} piece${pieces.length > 1 ? 's' : ''}` : 'Tap pieces on the rail to add them'}
          </Text>
        </View>
        <Pressable onPress={onDone} accessibilityRole="button" style={({ focused }: PressState) => [styles.ghost, showRing(focused) ? styles.focus : null]}>
          <Text style={{ color: SCENE.text, fontWeight: '600' }}>Done</Text>
        </Pressable>
        <Pressable
          onPress={save}
          disabled={!pieces.length || sample || state === 'saving' || state === 'saved'}
          accessibilityRole="button"
          accessibilityState={{ disabled: !pieces.length || sample }}
          style={({ focused }: PressState) => [styles.save, { opacity: !pieces.length || sample ? 0.45 : 1 }, showRing(focused) ? styles.focus : null]}
        >
          {state === 'saving' ? <ActivityIndicator size="small" color={SCENE.onAccent} /> : <Ionicons name={state === 'saved' ? 'checkmark' : 'heart-outline'} size={16} color={SCENE.onAccent} />}
          <Text style={{ color: SCENE.onAccent, fontWeight: '700' }}>{state === 'saved' ? 'Saved' : 'Save outfit'}</Text>
        </Pressable>
      </View>
      {pieces.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {pieces.map((p) => {
            const source = sourceFor(p);
            return (
              <View key={p.id} style={styles.tile}>
                {source ? <Image source={source} style={{ flex: 1 }} contentFit="contain" accessibilityLabel={p.name} /> : null}
                <Pressable
                  onPress={() => {
                    onRemove(p);
                    setState('idle');
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${p.name} from the outfit`}
                  hitSlop={6}
                  style={styles.remove}
                >
                  <Ionicons name="close" size={12} color={SCENE.text} />
                </Pressable>
              </View>
            );
          })}
        </ScrollView>
      ) : null}
      {sample ? <Text style={{ color: SCENE.muted, fontSize: 12 }}>Add your own clothes to save outfits.</Text> : null}
      {state === 'saved' ? <Text style={{ color: SCENE.muted, fontSize: 12 }}>Saved to your looks.</Text> : null}
      {state === 'error' ? <Text style={{ color: '#FFB4C0', fontSize: 12 }}>Could not save this outfit. Please try again.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tray: { gap: space.md, padding: space.md, borderRadius: radius.lg + 4, backgroundColor: '#1C1D26', borderWidth: 1, borderColor: SCENE.line },
  label: { color: SCENE.muted, fontSize: 11, fontWeight: '700', letterSpacing: 1.6 },
  row: { gap: space.sm, paddingVertical: 2 },
  tile: { width: 96, height: 112, padding: 8, borderRadius: radius.md, backgroundColor: '#272833' },
  remove: { position: 'absolute', top: 4, right: 4, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)' },
  ghost: { paddingHorizontal: 14, minHeight: 40, justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: SCENE.line },
  save: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, minHeight: 40, borderRadius: radius.pill, backgroundColor: SCENE.accent },
  focus: { outlineColor: SCENE.accent, outlineWidth: 2, outlineStyle: 'solid', outlineOffset: 2 } as object,
});
