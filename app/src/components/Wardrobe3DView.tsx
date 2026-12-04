import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Suspense, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { fonts, radius, space, useTheme } from '@/lib/theme';
import { categoryLabel, type WardrobeItem } from '@/lib/types';
import { Canvas3D } from '@/three/Canvas3D';
import { useDragControls } from '@/three/controls';
import { CameraRig, placeOf, railScrollRange, Wardrobe3D, WardrobeLights } from '@/three/Wardrobe3D';
import { isStudioPhoto } from './StudioPhotoCard';
import { Text } from './Text';

const STEP = 2.04; // rail slide per arrow press (three hangers)
const PANEL_W = 340; // side panel width on wide screens
const FOV = 38;
const TAN = Math.tan(((FOV / 2) * Math.PI) / 180);

// The display is a dark gallery in both themes, so its overlays use fixed light-on-dark colours.
const INK = { text: '#F4F2F8', muted: '#A9A5B6', glass: 'rgba(255,255,255,0.10)', line: 'rgba(255,255,255,0.14)', panel: '#1E1C25' };

/**
 * The Wardrobe tab's 3D display: the user's (filtered) clothes on a long rail along a dark wall, like an
 * atelier's collection page. Drag to slide the rail; tap a piece to lift it off and open its details
 * (a side panel on wide screens, a sheet at the bottom on phones).
 */
export function Wardrobe3DView({ items, height, sample }: { items: WardrobeItem[]; height: number; /** Sample clothes: no item pages to open. */ sample?: boolean }) {
  const { colors, reduceMotion } = useTheme();
  const railCount = items.filter((i) => placeOf(i) === 'rail').length;
  const range = railScrollRange(railCount);
  const drag = useDragControls({
    sensitivity: 0.004,
    scrollSensitivity: 0.011,
    minScroll: -range,
    maxScroll: range,
    modeFor: () => 'scroll',
  });
  const [size, setSize] = useState({ width: 0, height });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = selectedId ? items.find((i) => i.id === selectedId) : undefined;
  const wide = size.width >= 760;
  // Wide, short views: move the camera in so the clothes fill the height instead of floating small.
  const cameraZ = size.width / Math.max(1, size.height) > 1.3 ? 6.9 : 8.6;
  // On wide screens the picked piece moves left, into the space beside the panel (it is shown at z ≈ 1.6).
  const focusX = wide && selected ? -(PANEL_W * TAN * (cameraZ - 1.6)) / Math.max(1, size.height) : 0;

  return (
    <View
      style={[styles.wrap, { height, backgroundColor: '#2E2C36' }]}
      onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
    >
      <View
        style={StyleSheet.absoluteFill}
        {...drag.panHandlers}
        onLayout={(e) => drag.onLayout(e)}
      >
        <Canvas3D style={StyleSheet.absoluteFill} camera={{ position: [0, 0.35, 12], fov: FOV }}>
          <CameraRig z={cameraZ} reduceMotion={reduceMotion} />
          <WardrobeLights />
          <Suspense fallback={null}>
            <Wardrobe3D items={items} drag={drag.state} selectedId={selectedId} onSelect={setSelectedId} focusX={focusX} reduceMotion={reduceMotion} />
          </Suspense>
        </Canvas3D>
      </View>

      {/* Header, like a collection page: title on the left, rail arrows on the right */}
      <View style={styles.topBar} pointerEvents="box-none">
        <View pointerEvents="none">
          <Text style={{ color: INK.muted, fontSize: 11, fontWeight: '700', letterSpacing: 1.6 }}>{sample ? 'SAMPLE COLLECTION' : 'YOUR COLLECTION'}</Text>
          <Text style={{ color: INK.text, fontFamily: fonts.display, fontSize: 20 }}>
            {items.length} piece{items.length === 1 ? '' : 's'}
          </Text>
        </View>
        {range > 0 && !selected ? (
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Round icon="chevron-back" label="Slide the rail left" onPress={() => drag.scrollBy(-STEP)} />
            <Round icon="chevron-forward" label="Slide the rail right" onPress={() => drag.scrollBy(STEP)} />
          </View>
        ) : null}
      </View>

      {selected ? (
        <Details item={selected} sample={sample} wide={wide} onClose={() => setSelectedId(null)} accent={colors.primary} />
      ) : (
        <View style={[styles.hint, { backgroundColor: INK.glass }]} pointerEvents="none">
          <Ionicons name="hand-left-outline" size={14} color={INK.muted} />
          <Text style={{ color: INK.muted, fontSize: 12 }}>Drag to slide the rail · tap a piece{sample ? ' · sample clothes' : ''}</Text>
        </View>
      )}
    </View>
  );
}

/** The picked piece's details: a panel on the right (wide) or a sheet along the bottom (phones). */
function Details({ item, sample, wide, onClose, accent }: { item: WardrobeItem; sample?: boolean; wide: boolean; onClose: () => void; accent: string }) {
  const facts = [item.material, item.subcategory, item.times_worn ? `Worn ${item.times_worn}×` : 'Not worn yet'].filter(Boolean) as string[];
  return (
    <View style={[wide ? styles.side : styles.sheet, { backgroundColor: INK.panel, borderColor: INK.line }]}>
      <ScrollView contentContainerStyle={{ gap: space.sm }} showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.sm }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: INK.muted, fontSize: 11, fontWeight: '700', letterSpacing: 1.4 }}>{categoryLabel(item.category).toUpperCase()}</Text>
            <Text numberOfLines={2} style={{ color: INK.text, fontFamily: fonts.display, fontSize: wide ? 26 : 20, lineHeight: wide ? 30 : 24 }}>
              {item.name}
            </Text>
          </View>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Put it back on the rail" hitSlop={10} style={[styles.close, { backgroundColor: INK.glass }]}>
            <Ionicons name="close" size={18} color={INK.text} />
          </Pressable>
        </View>
        {item.description && wide ? <Text style={{ color: INK.muted, fontSize: 14, lineHeight: 20 }}>{item.description}</Text> : null}
        <View style={styles.chips}>
          {[...item.colors, ...facts].slice(0, wide ? 8 : 4).map((f) => (
            <View key={f} style={[styles.chip, { borderColor: INK.line }]}>
              <Text style={{ color: INK.text, fontSize: 12 }}>{f}</Text>
            </View>
          ))}
        </View>
        {!sample && item.image_path && !isStudioPhoto(item) ? (
          <Pressable
            onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.id } })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.studio, { borderColor: INK.line, opacity: pressed ? 0.7 : 1 }]}
          >
            <Ionicons name="sparkles-outline" size={15} color={accent} />
            <Text style={{ color: INK.text, fontSize: 13, flex: 1 }}>Make it look real: create an AI studio photo</Text>
            <Ionicons name="chevron-forward" size={15} color={INK.muted} />
          </Pressable>
        ) : null}
        {sample ? (
          <Text style={{ color: INK.muted, fontSize: 13 }}>A sample piece. Add your own clothes and they hang here instead.</Text>
        ) : (
          <View style={{ flexDirection: wide ? 'column' : 'row', gap: space.sm, marginTop: 2 }}>
            <Pressable
              onPress={() => router.push({ pathname: '/stylist', params: { anchor: item.id } })}
              accessibilityRole="button"
              style={({ pressed }) => [styles.cta, { backgroundColor: accent, opacity: pressed ? 0.85 : 1, flex: wide ? undefined : 1 }]}
            >
              <Ionicons name="sparkles" size={15} color="#1B1726" />
              <Text style={{ color: '#1B1726', fontWeight: '700' }}>Style it</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.id } })}
              accessibilityRole="button"
              style={({ pressed }) => [styles.cta, { borderWidth: 1, borderColor: INK.line, opacity: pressed ? 0.7 : 1, flex: wide ? undefined : 1 }]}
            >
              <Text style={{ color: INK.text, fontWeight: '600' }}>View details</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function Round({ icon, label, onPress }: { icon: 'chevron-back' | 'chevron-forward'; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.round, { backgroundColor: INK.glass, borderColor: INK.line, transform: [{ scale: pressed ? 0.92 : 1 }] }]}
    >
      <Ionicons name={icon} size={20} color={INK.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', borderRadius: radius.lg + 4, overflow: 'hidden' },
  topBar: { position: 'absolute', top: space.md, left: space.lg, right: space.md, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  hint: { position: 'absolute', bottom: space.md, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill },
  side: { position: 'absolute', top: space.md, right: space.md, bottom: space.md, width: PANEL_W - space.md, padding: space.lg, borderRadius: radius.lg, borderWidth: 1 },
  sheet: { position: 'absolute', left: space.sm, right: space.sm, bottom: space.sm, maxHeight: '46%', padding: space.md, borderRadius: radius.lg, borderWidth: 1 },
  close: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  studio: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1 },
  cta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, paddingHorizontal: space.md, borderRadius: radius.pill },
});
