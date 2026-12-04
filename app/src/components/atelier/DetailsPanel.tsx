import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { api } from '@/lib/api';
import type { CutoutState } from '@/lib/cutouts';
import { useAppData } from '@/lib/data';
import { deleteWardrobePhoto } from '@/lib/images';
import { supabase } from '@/lib/supabase';
import { fonts, radius, space } from '@/lib/theme';
import { categoryLabel, type WardrobeItem } from '@/lib/types';
import { isStudioPhoto } from '../StudioPhotoCard';
import { Text } from '../Text';
import { showRing, type PressState } from './focus';
import { SCENE } from './Backdrop';

const NATIVE = Platform.OS !== 'web';
export const PANEL_WIDTH = 360;

/**
 * The picked piece's details, as dark frosted glass: a panel sliding in from the right on wide screens,
 * a sheet rising from the bottom on phones.
 */
export function DetailsPanel({
  item,
  wide,
  sample,
  cutout,
  inOutfit,
  reduceMotion,
  onClose,
  onRetryCutout,
  onToggleOutfit,
}: {
  item: WardrobeItem;
  wide: boolean;
  sample?: boolean;
  cutout?: CutoutState;
  inOutfit: boolean;
  reduceMotion: boolean;
  onClose: () => void;
  onRetryCutout: () => void;
  onToggleOutfit: () => void;
}) {
  const [enter] = useState(() => new Animated.Value(reduceMotion ? 1 : 0));
  useEffect(() => {
    enter.setValue(reduceMotion ? 1 : 0);
    Animated.spring(enter, { toValue: 1, useNativeDriver: NATIVE, damping: 22, stiffness: 160 }).start();
  }, [enter, item.id, reduceMotion]);

  const chips = [...item.colors, item.material, item.pattern && item.pattern !== 'solid' ? item.pattern : null, ...item.seasons].filter(Boolean) as string[];
  const slide = wide
    ? { translateX: enter.interpolate({ inputRange: [0, 1], outputRange: [PANEL_WIDTH + 40, 0] }) }
    : { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [360, 0] }) };

  return (
    <Animated.View
      accessibilityViewIsModal={false}
      style={[
        wide ? styles.side : styles.sheet,
        { opacity: enter, transform: [slide] },
        Platform.OS === 'web' ? ({ backdropFilter: 'blur(18px) saturate(140%)' } as object) : null,
      ]}
    >
      {wide ? null : <View style={styles.grabber} />}
      <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.sm }} showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.sm }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.label}>{categoryLabel(item.category).toUpperCase()}</Text>
            <Text accessibilityRole="header" style={[styles.name, { fontSize: wide ? 28 : 22, lineHeight: wide ? 32 : 26 }]}>
              {item.name}
            </Text>
          </View>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close details (Esc)" hitSlop={10} style={({ focused }: PressState) => [styles.close, showRing(focused) ? styles.focus : null]}>
            <Ionicons name="close" size={18} color={SCENE.text} />
          </Pressable>
        </View>

        {item.description && wide ? <Text style={{ color: SCENE.muted, fontSize: 14, lineHeight: 21 }}>{item.description}</Text> : null}

        {chips.length ? (
          <View style={styles.chips}>
            {chips.slice(0, 8).map((c) => (
              <View key={c} style={styles.chip}>
                <Text style={{ color: SCENE.text, fontSize: 12, textTransform: 'capitalize' }}>{c}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {sample ? (
          <Text style={{ color: SCENE.muted, fontSize: 13, lineHeight: 19 }}>A sample piece. Add your own clothes and they hang here instead.</Text>
        ) : (
          <>
            <CutoutStatus state={cutout} onRetry={onRetryCutout} />
            <Notes key={`notes-${item.id}`} item={item} />
            <StudioPhoto key={`studio-${item.id}`} item={item} />
          </>
        )}

        <View style={{ flexDirection: wide ? 'column' : 'row', gap: space.sm }}>
          <Pressable
            onPress={onToggleOutfit}
            accessibilityRole="button"
            style={({ pressed, focused }: PressState) => [styles.primary, { opacity: pressed ? 0.85 : 1, flex: wide ? undefined : 1 }, showRing(focused) ? styles.focus : null]}
          >
            <Ionicons name={inOutfit ? 'checkmark' : 'add'} size={17} color={SCENE.onAccent} />
            <Text style={{ color: SCENE.onAccent, fontWeight: '700', fontSize: 15 }}>{inOutfit ? 'In your outfit' : 'Add to outfit'}</Text>
          </Pressable>
          {sample ? null : (
            <Pressable
              onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.id } })}
              accessibilityRole="button"
              style={({ pressed, focused }: PressState) => [styles.secondary, { opacity: pressed ? 0.7 : 1, flex: wide ? undefined : 1 }, showRing(focused) ? styles.focus : null]}
            >
              <Ionicons name="create-outline" size={16} color={SCENE.text} />
              <Text style={{ color: SCENE.text, fontWeight: '600', fontSize: 15 }}>Edit / Remove</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </Animated.View>
  );
}

function CutoutStatus({ state, onRetry }: { state?: CutoutState; onRetry: () => void }) {
  if (state?.status === 'working' || state?.status === 'queued') {
    return (
      <View style={styles.status}>
        <ActivityIndicator size="small" color={SCENE.muted} />
        <Text style={{ color: SCENE.muted, fontSize: 13 }}>{state.status === 'working' ? 'Cutting the background away…' : 'Waiting to cut the background away…'}</Text>
      </View>
    );
  }
  if (state?.status === 'failed') {
    return (
      <View style={styles.status}>
        <Ionicons name="alert-circle-outline" size={16} color="#FFB4C0" />
        <Text style={{ color: SCENE.muted, fontSize: 13, flex: 1 }}>The background could not be removed.</Text>
        <Pressable onPress={onRetry} accessibilityRole="button" style={({ focused }: PressState) => [styles.smallButton, showRing(focused) ? styles.focus : null]}>
          <Text style={{ color: SCENE.text, fontSize: 13, fontWeight: '600' }}>Retry cutout</Text>
        </Pressable>
      </View>
    );
  }
  return null;
}

/** Free-text notes, saved when the field loses focus. */
function Notes({ item }: { item: WardrobeItem }) {
  const { refreshItems } = useAppData();
  const [value, setValue] = useState(item.notes ?? '');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  async function save() {
    const next = value.trim() || null;
    if (next === (item.notes ?? null)) return;
    setState('saving');
    const { error } = await supabase.from('wardrobe_items').update({ notes: next }).eq('id', item.id);
    setState(error ? 'error' : 'saved');
    if (!error) await refreshItems();
  }

  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={styles.label}>NOTES</Text>
        <Text style={{ color: SCENE.muted, fontSize: 11 }}>{state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : state === 'error' ? 'Could not save' : ''}</Text>
      </View>
      <TextInput
        value={value}
        onChangeText={setValue}
        onBlur={save}
        placeholder="Fit, care, what it goes with…"
        placeholderTextColor="rgba(255,255,255,0.35)"
        multiline
        maxLength={1000}
        accessibilityLabel="Notes"
        style={[styles.notes, { fontFamily: fonts.regular }, Platform.OS === 'web' ? ({ outlineColor: SCENE.accent } as object) : null]}
      />
    </View>
  );
}

/** "Make it look like a photo": the AI studio photo, previewed here, kept or thrown away. */
function StudioPhoto({ item }: { item: WardrobeItem }) {
  const { refreshItems } = useAppData();
  const [state, setState] = useState<'idle' | 'working' | 'saving'>('idle');
  const [result, setResult] = useState<{ path: string; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!item.image_path) return null;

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
    if (updateError) setError('Could not save the studio photo.');
    else {
      await refreshItems();
      setResult(null);
    }
    setState('idle');
  }
  async function discard() {
    if (result) await deleteWardrobePhoto(result.path).catch(() => undefined);
    setResult(null);
  }

  if (result) {
    return (
      <View style={[styles.status, { flexDirection: 'column', alignItems: 'stretch' }]}>
        <View style={{ height: 160, borderRadius: radius.md, overflow: 'hidden' }}>
          <Image source={{ uri: result.url }} style={{ flex: 1 }} contentFit="contain" accessibilityLabel="AI studio photo" />
        </View>
        <Text style={{ color: SCENE.muted, fontSize: 12 }}>AI-made: check it matches your piece. Your photo is kept.</Text>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Pressable onPress={discard} accessibilityRole="button" style={[styles.smallButton, { flex: 1 }]}>
            <Text style={{ color: SCENE.text, fontWeight: '600', textAlign: 'center' }}>Discard</Text>
          </Pressable>
          <Pressable onPress={keep} accessibilityRole="button" style={[styles.smallButton, { flex: 1, backgroundColor: SCENE.accent, borderColor: SCENE.accent }]}>
            <Text style={{ color: SCENE.onAccent, fontWeight: '700', textAlign: 'center' }}>{state === 'saving' ? 'Saving…' : 'Use it'}</Text>
          </Pressable>
        </View>
      </View>
    );
  }
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        onPress={create}
        disabled={state === 'working'}
        accessibilityRole="button"
        style={({ pressed, focused }: PressState) => [styles.ai, { opacity: pressed ? 0.75 : 1 }, showRing(focused) ? styles.focus : null]}
      >
        {state === 'working' ? <ActivityIndicator size="small" color={SCENE.accent} /> : <Ionicons name="sparkles" size={16} color={SCENE.accent} />}
        <View style={{ flex: 1 }}>
          <Text style={{ color: SCENE.text, fontWeight: '600', fontSize: 14 }}>{state === 'working' ? 'Making a studio photo…' : 'Make it look like a photo'}</Text>
          <Text style={{ color: SCENE.muted, fontSize: 12 }}>{isStudioPhoto(item) ? 'Already a studio photo: make a fresh one' : 'AI cleanup: a clean, realistic product shot'}</Text>
        </View>
      </Pressable>
      {error ? <Text style={{ color: '#FFB4C0', fontSize: 12 }}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  side: {
    position: 'absolute',
    top: space.md,
    right: space.md,
    bottom: space.md,
    width: PANEL_WIDTH,
    padding: space.lg,
    borderRadius: radius.lg + 4,
    backgroundColor: SCENE.panel,
    borderWidth: 1,
    borderColor: SCENE.line,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '58%',
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.md,
    borderTopLeftRadius: radius.lg + 8,
    borderTopRightRadius: radius.lg + 8,
    backgroundColor: SCENE.panel,
    borderWidth: 1,
    borderColor: SCENE.line,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)', marginBottom: space.sm },
  label: { color: SCENE.muted, fontSize: 11, fontWeight: '700', letterSpacing: 1.6 },
  name: { color: SCENE.text, fontFamily: fonts.display, letterSpacing: -0.4 },
  close: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: SCENE.glass },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1, borderColor: SCENE.line },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.sm, borderRadius: radius.md, backgroundColor: SCENE.glass },
  notes: { minHeight: 64, maxHeight: 120, color: SCENE.text, fontSize: 14, padding: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: SCENE.line, backgroundColor: 'rgba(0,0,0,0.18)', textAlignVertical: 'top' },
  ai: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.sm + 2, borderRadius: radius.md, borderWidth: 1, borderColor: 'rgba(167,139,250,0.45)', borderStyle: 'dashed' },
  primary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 46, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: SCENE.accent },
  secondary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 46, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)' },
  smallButton: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: SCENE.line },
  focus: { outlineColor: SCENE.accent, outlineWidth: 2, outlineStyle: 'solid', outlineOffset: 2 } as object,
});
