import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Suspense, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useAppData } from '@/lib/data';
import { fonts, radius, shadowFor, space, useTheme } from '@/lib/theme';
import { categoryLabel, type WardrobeItem } from '@/lib/types';
import { Canvas3D } from '@/three/Canvas3D';
import { useDragControls } from '@/three/controls';
import { placeOf, railScrollRange, Wardrobe3D, WardrobeLights } from '@/three/Wardrobe3D';
import { ItemThumb } from './ItemThumb';
import { Text } from './Text';
import { Button } from './ui';

const STEP = 1.85; // rail scroll per arrow press (about three hangers)

/**
 * The Wardrobe tab's 3D closet: the user's (filtered) clothes inside a 3D armoire. Drag the top half to
 * slide the rail, the bottom half to turn the wardrobe; tap a piece to pull it out. Overlaid controls
 * open/close the doors and scroll the rail; the picked piece gets a panel with its actions.
 */
export function Wardrobe3DView({ items, height, sample }: { items: WardrobeItem[]; height: number; /** Sample clothes: no item pages to open. */ sample?: boolean }) {
  const { colors, reduceMotion } = useTheme();
  const { demoActive } = useAppData();
  const railCount = items.filter((i) => placeOf(i) === 'rail').length;
  const maxScroll = railScrollRange(railCount);
  const drag = useDragControls({
    minYaw: -0.6,
    maxYaw: 0.6,
    sensitivity: 0.005,
    scrollSensitivity: 0.012,
    maxScroll,
    modeFor: (y) => (y < 0.55 && maxScroll > 0 ? 'scroll' : 'rotate'),
  });
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = selectedId ? items.find((i) => i.id === selectedId) : undefined;

  // The doors swing open a moment after the wardrobe appears.
  useEffect(() => {
    const t = setTimeout(() => setOpen(true), reduceMotion ? 0 : 450);
    return () => clearTimeout(t);
  }, [reduceMotion]);

  const nudge = drag.scrollBy;

  return (
    <View style={[styles.wrap, { height, backgroundColor: colors.surfaceAlt }]}>
      <View style={StyleSheet.absoluteFill} {...drag.panHandlers} onLayout={drag.onLayout}>
        <Canvas3D style={StyleSheet.absoluteFill} camera={{ position: [0, 0.3, 9.2], fov: 38 }}>
          <WardrobeLights />
          <Suspense fallback={null}>
            <Wardrobe3D
              items={items}
              drag={drag.state}
              open={open}
              selectedId={selectedId}
              onSelect={setSelectedId}
              reduceMotion={reduceMotion}
            />
          </Suspense>
          {/* Soft floor shadow */}
          <mesh position={[0, -2.42, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[3.4, 48]} />
            <meshBasicMaterial color="#2A2238" transparent opacity={0.08} />
          </mesh>
        </Canvas3D>
      </View>

      {/* Top controls */}
      <View style={styles.topBar} pointerEvents="box-none">
        <Pill
          icon={open ? 'contract-outline' : 'expand-outline'}
          label={open ? 'Close doors' : 'Open doors'}
          onPress={() => {
            setSelectedId(null);
            setOpen(!open);
          }}
        />
        {maxScroll > 0 ? (
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Round icon="chevron-back" label="Slide the rail left" onPress={() => nudge(-STEP)} />
            <Round icon="chevron-forward" label="Slide the rail right" onPress={() => nudge(STEP)} />
          </View>
        ) : null}
      </View>

      {selected ? (
        <View style={[styles.panel, { backgroundColor: colors.surface }, shadowFor(colors, true)]}>
          <ItemThumb item={selected} size={56} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: colors.text, fontFamily: fonts.displaySemibold, fontSize: 17 }}>
              {selected.name}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>
              {categoryLabel(selected.category)}
              {selected.times_worn ? ` · worn ${selected.times_worn}×` : ''}
            </Text>
          </View>
          {sample ? (
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>Sample piece</Text>
          ) : (
          <>
          <Button
            variant="secondary"
            title="View"
            onPress={() => router.push({ pathname: '/item/[id]', params: { id: selected.id } })}
            style={{ minHeight: 40, paddingHorizontal: space.md }}
          />
          <Button
            variant="ink"
            icon="sparkles"
            title="Style it"
            onPress={() => router.push({ pathname: '/stylist', params: { anchor: selected.id } })}
            style={{ minHeight: 40, paddingHorizontal: space.md }}
          />
          </>
          )}
        </View>
      ) : (
        <View style={[styles.hint, { backgroundColor: colors.surface }]} pointerEvents="none">
          <Ionicons name="hand-left-outline" size={14} color={colors.textMuted} />
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>
            {maxScroll > 0 ? 'Swipe the rail · drag below to turn · tap a piece' : 'Drag to turn · tap a piece'}
            {demoActive || sample ? ' · sample clothes' : ''}
          </Text>
        </View>
      )}
    </View>
  );
}

function Pill({ icon, label, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.pill, { backgroundColor: colors.text, transform: [{ scale: pressed ? 0.96 : 1 }] }]}
    >
      <Ionicons name={icon} size={15} color={colors.background} />
      <Text style={{ color: colors.background, fontWeight: '600', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

function Round({ icon, label, onPress }: { icon: 'chevron-back' | 'chevron-forward'; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.round, { backgroundColor: colors.surface, transform: [{ scale: pressed ? 0.92 : 1 }] }, shadowFor(colors)]}
    >
      <Ionicons name={icon} size={20} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', borderRadius: radius.lg + 4, overflow: 'hidden' },
  topBar: { position: 'absolute', top: space.md, left: space.md, right: space.md, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.pill },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  panel: { position: 'absolute', left: space.md, right: space.md, bottom: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.sm, paddingRight: space.md, borderRadius: radius.lg },
  hint: { position: 'absolute', bottom: space.md, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, opacity: 0.92 },
});
