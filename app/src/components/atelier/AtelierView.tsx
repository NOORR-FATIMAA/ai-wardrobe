import Ionicons from '@expo/vector-icons/Ionicons';
import type { ImageSource } from 'expo-image';
import { useCallback, useEffect, type ComponentRef, useMemo, useRef, useState } from 'react';
import { Animated, Platform, Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { DEMO_IMAGES } from '@/demo/demoImages';
import { retryCutout, useCutouts } from '@/lib/cutouts';
import { useAppData } from '@/lib/data';
import { isCutout } from '@/lib/images';
import { fonts, radius, space, useTheme } from '@/lib/theme';
import type { WardrobeItem } from '@/lib/types';
import { Text } from '../Text';
import { showRing, type PressState } from './focus';
import { Backdrop, SCENE } from './Backdrop';
import { DetailsPanel, PANEL_WIDTH } from './DetailsPanel';
import { Garment, GARMENT_TOP_OFFSET, Hanger, type GarmentMode } from './Garment';
import { OutfitTray } from './OutfitTray';
import { defaultAspect, garmentSize, GROUPS, groupOf, standsOnFloor, type Group } from './sizing';
import { useRailPointer } from './useRailPointer';

const WIDE = 760; // from this stage width the details are a side panel, below it a bottom sheet

/**
 * "Your collection": the wardrobe as an atelier gallery. Clothes hang from wire hangers on a long rail
 * across a dark wall, shoes and bags stand on the floor below. Scroll the rail (wheel, drag, trackpad,
 * swipe or arrow keys), filter by category, tap a piece to bring it forward with its details, or build
 * an outfit from several pieces.
 */
export function AtelierView({
  items,
  height,
  sample,
  onAddFirst,
  onPreviewSample,
}: {
  items: WardrobeItem[];
  height: number;
  /** Sample clothes (bundled pictures, nothing to save). */
  sample?: boolean;
  onAddFirst?: () => void;
  onPreviewSample?: () => void;
}) {
  const { reduceMotion } = useTheme();
  const { session, imageUrls, demoActive } = useAppData();
  const userId = sample || demoActive ? undefined : session?.user.id;
  const cutoutOf = useCutouts(userId, items);

  const [width, setWidth] = useState(0);
  const [group, setGroup] = useState<Group>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [outfit, setOutfit] = useState<string[]>([]);
  const [building, setBuilding] = useState(false);
  const [aspects, setAspects] = useState<Record<string, number>>({});
  const [scrollX, setScrollX] = useState(0);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollAt = useRef(0);
  const [selectScroll, setSelectScroll] = useState(0);
  const [parallax] = useState(() => new Animated.Value(0));
  const wide = width >= WIDE;
  const pointer = useRailPointer(scrollRef, !selectedId);

  // Geometry: the rail a quarter of the way down, the floor near the bottom, and the longest garment
  // filling most of the space between them.
  const railY = Math.round(height * 0.25);
  const floorY = Math.round(height * 0.85);
  const unit = (floorY - railY - GARMENT_TOP_OFFSET) * 0.9;

  const groups = useMemo(() => GROUPS.filter((g) => g.key === 'all' || items.some((i) => groupOf(i) === g.key)), [items]);
  const shown = useMemo(() => {
    const list = group === 'all' ? items : items.filter((i) => groupOf(i) === group);
    // Hanging pieces first, then what stands on the floor.
    return [...list.filter((i) => !standsOnFloor(i)), ...list.filter(standsOnFloor)];
  }, [items, group]);

  // A piece shows as a clean cut-out, or (until its cut-out is ready, or if it failed) as its photo in a frame.
  const isFramed = useCallback(
    (item: WardrobeItem) => !(sample || demoActive || cutoutOf(item)?.status === 'ready' || isCutout(item.image_path) || !item.image_path),
    [sample, demoActive, cutoutOf],
  );

  // Places on the rail: neighbours overlap a little, like clothes on a real rack.
  const layout = useMemo(() => {
    const side = wide ? 72 : 40;
    let cursor = side;
    let previous: { width: number; floor: boolean } | null = null;
    const places = shown.map((item) => {
      const floor = standsOnFloor(item);
      const framed = isFramed(item);
      const full = garmentSize(item, unit, aspects[item.id] ?? defaultAspect(item));
      // A framed photo hangs like a small print: smaller than the cut-out it will become.
      const size = framed ? { width: full.width * 0.6, height: full.height * 0.6 } : full;
      if (!previous) cursor += size.width / 2;
      else if (floor !== previous.floor) cursor += (previous.width + size.width) / 2 + unit * 0.25;
      else cursor += floor ? (previous.width + size.width) / 2 + 22 : ((previous.width + size.width) / 2) * 0.8;
      previous = { width: size.width, floor };
      return { item, x: cursor, floor, framed, ...size };
    });
    const last = places[places.length - 1];
    return { places, contentWidth: Math.max(width, (last ? last.x + last.width / 2 : 0) + side) };
  }, [shown, unit, aspects, wide, width, isFramed]);

  const selected = selectedId ? layout.places.find((p) => p.item.id === selectedId) : undefined;

  const onAspect = useCallback((item: WardrobeItem, aspect: number) => {
    setAspects((current) => (Math.abs((current[item.id] ?? 0) - aspect) < 0.02 ? current : { ...current, [item.id]: aspect }));
  }, []);

  const select = useCallback((id: string | null) => {
    setSelectScroll(scrollAt.current);
    setSelectedId(id);
  }, []);

  const toggleOutfit = useCallback((item: WardrobeItem) => {
    setOutfit((current) => (current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id]));
    setBuilding(true);
  }, []);

  const onPress = useCallback(
    (item: WardrobeItem) => {
      if (pointer.wasDragged()) return;
      if (building) toggleOutfit(item);
      else select(selectedId === item.id ? null : item.id);
    },
    [pointer, building, toggleOutfit, select, selectedId],
  );

  // Keyboard (web): ← → move between pieces, Esc closes the details.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.key === 'Escape' && selectedId) {
        e.preventDefault();
        select(null);
      } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && layout.places.length) {
        e.preventDefault();
        const step = e.key === 'ArrowRight' ? 1 : -1;
        const index = layout.places.findIndex((p) => p.item.id === selectedId);
        let next: number;
        if (index >= 0) next = Math.min(layout.places.length - 1, Math.max(0, index + step));
        else {
          // Nothing picked yet: start from the piece nearest the middle of the view.
          const middle = scrollAt.current + width / 2;
          next = layout.places.reduce((best, p, i) => (Math.abs(p.x - middle) < Math.abs(layout.places[best].x - middle) ? i : best), 0);
        }
        select(layout.places[next].item.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, layout, select, width]);

  // Where each piece goes when one is picked: the picked one to the centre-left (centre on phones),
  // the others slide aside and fade back.
  const focusX = wide ? (width - PANEL_WIDTH - space.md) / 2 : width / 2;
  const transformFor = (place: (typeof layout.places)[number]): { mode: GarmentMode; shift: number; scale: number; lift: number } => {
    if (!selected) return { mode: 'idle', shift: 0, scale: 1, lift: 0 };
    if (place.item.id === selected.item.id) {
      const shift = selectScroll + focusX - place.x;
      if (place.floor) return { mode: 'selected', shift, scale: wide ? 2.2 : 1.8, lift: -(floorY - railY) * 0.42 };
      return { mode: 'selected', shift, scale: wide ? 1.15 : 0.82, lift: wide ? 4 : -height * 0.06 };
    }
    return { mode: 'aside', shift: Math.sign(place.x - selected.x) * width * 0.32, scale: 0.96, lift: 0 };
  };

  const sourceFor = useCallback(
    (item: WardrobeItem): ImageSource | number | null => {
      if (sample || demoActive) return DEMO_IMAGES[item.id] ?? null;
      const cut = cutoutOf(item);
      if (cut?.status === 'ready' && cut.url) return { uri: cut.url };
      const url = item.image_path ? imageUrls[item.image_path] : undefined;
      return url ? { uri: url } : DEMO_IMAGES[item.id] ?? null;
    },
    [sample, demoActive, cutoutOf, imageUrls],
  );

  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const visibleFrom = scrollX - width * 0.6;
  const visibleTo = scrollX + width * 1.6;
  const outfitPieces = outfit.map((id) => items.find((i) => i.id === id)).filter((i): i is WardrobeItem => Boolean(i));

  // Parallax (web, wide): the rail, floor and clothes shift a few pixels with the pointer.
  const onPointerMove =
    Platform.OS === 'web' && wide && !reduceMotion
      ? (e: { currentTarget: unknown; nativeEvent: { clientX?: number } }) => {
          const node = e.currentTarget as HTMLElement | null;
          const rect = node?.getBoundingClientRect?.();
          if (!rect || e.nativeEvent.clientX === undefined) return;
          parallax.setValue(((e.nativeEvent.clientX - rect.left) / rect.width) * 2 - 1);
        }
      : undefined;

  const empty = items.length === 0;

  return (
    <View style={{ gap: space.md }}>
      <View onLayout={onLayout} style={[styles.stage, { height }]} {...(onPointerMove ? { onPointerMove } : {})}>
        {width > 0 ? <Backdrop width={width} height={height} railY={railY} floorY={floorY} parallax={parallax} /> : null}

        {empty ? (
          <EmptyRail railY={railY} onAddFirst={onAddFirst} onPreviewSample={onPreviewSample} />
        ) : (
          <Animated.View
            style={[StyleSheet.absoluteFill, { transform: [{ translateX: parallax.interpolate({ inputRange: [-1, 1], outputRange: [-10, 10] }) }] }]}
          >
            <ScrollView
              ref={scrollRef}
              horizontal
              scrollEnabled={!selected}
              showsHorizontalScrollIndicator={false}
              scrollEventThrottle={32}
              decelerationRate="fast"
              snapToOffsets={Platform.OS === 'web' ? undefined : layout.places.map((p) => Math.max(0, p.x - width / 2))}
              onScroll={(e) => {
                scrollAt.current = e.nativeEvent.contentOffset.x;
                // Re-render only when the visible window has moved noticeably (lazy pictures).
                if (Math.abs(scrollAt.current - scrollX) > width * 0.3) setScrollX(scrollAt.current);
              }}
              onMomentumScrollEnd={(e) => setScrollX(e.nativeEvent.contentOffset.x)}
              contentContainerStyle={{ width: layout.contentWidth, height }}
              style={StyleSheet.absoluteFill}
            >
              {layout.places.map((place, index) => {
                const cut = cutoutOf(place.item);
                const source = sourceFor(place.item);
                const t = transformFor(place);
                return (
                  <Garment
                    key={place.item.id}
                    item={place.item}
                    x={place.x}
                    width={place.width}
                    height={place.height}
                    floor={place.floor}
                    stageHeight={height}
                    railY={railY}
                    floorY={floorY}
                    index={index}
                    source={source}
                    framed={place.framed}
                    busy={cut?.status === 'working'}
                    visible={place.x > visibleFrom && place.x < visibleTo}
                    mode={t.mode}
                    shift={t.shift}
                    scale={t.scale}
                    lift={t.lift}
                    inOutfit={outfit.includes(place.item.id)}
                    reduceMotion={reduceMotion}
                    onPress={onPress}
                    onAspect={onAspect}
                  />
                );
              })}
            </ScrollView>
          </Animated.View>
        )}

        {/* Header: count and filters on the left, "Build outfit" on the right */}
        <View style={[styles.header, { right: wide && selected ? PANEL_WIDTH + space.lg : space.md }]} pointerEvents="box-none">
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.md }} pointerEvents="box-none">
            <View style={{ flex: 1 }} pointerEvents="none">
              <Text style={styles.eyebrow}>{sample ? 'SAMPLE COLLECTION' : 'YOUR COLLECTION'}</Text>
              <Text style={styles.count}>
                {shown.length} piece{shown.length === 1 ? '' : 's'}
              </Text>
            </View>
            {empty ? null : (
              <Pressable
                onPress={() => {
                  setBuilding(!building);
                  select(null);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: building }}
                style={({ focused, hovered }: PressState) => [styles.pill, building ? styles.pillOn : hovered ? { backgroundColor: 'rgba(255,255,255,0.12)' } : null, showRing(focused) ? styles.focus : null]}
              >
                <Ionicons name="layers-outline" size={14} color={building ? SCENE.onAccent : SCENE.text} />
                <Text style={{ color: building ? SCENE.onAccent : SCENE.text, fontSize: 13, fontWeight: '600' }}>{building ? 'Building outfit' : 'Build outfit'}</Text>
              </Pressable>
            )}
          </View>
          {empty || groups.length < 3 ? null : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 2 }}>
              {groups.map((g) => {
                const on = g.key === group;
                return (
                  <Pressable
                    key={g.key}
                    onPress={() => {
                      setGroup(g.key);
                      select(null);
                      scrollRef.current?.scrollTo({ x: 0, animated: !reduceMotion });
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    style={({ focused, hovered }: PressState) => [styles.pill, on ? styles.pillOn : hovered ? { backgroundColor: 'rgba(255,255,255,0.12)' } : null, showRing(focused) ? styles.focus : null]}
                  >
                    <Text style={{ color: on ? SCENE.onAccent : SCENE.text, fontSize: 13, fontWeight: on ? '700' : '500' }}>{g.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>

        {selected ? (
          <DetailsPanel
            item={selected.item}
            wide={wide}
            sample={sample || demoActive}
            cutout={cutoutOf(selected.item)}
            inOutfit={outfit.includes(selected.item.id)}
            reduceMotion={reduceMotion}
            onClose={() => select(null)}
            onRetryCutout={() => userId && retryCutout(userId, selected.item)}
            onToggleOutfit={() => toggleOutfit(selected.item)}
          />
        ) : empty ? null : (
          <View style={styles.hint} pointerEvents="none">
            <Ionicons name={building ? 'add-circle-outline' : 'hand-left-outline'} size={13} color={SCENE.muted} />
            <Text style={{ color: SCENE.muted, fontSize: 12 }}>
              {building ? 'Tap pieces to add them to your outfit' : wide ? 'Scroll or drag the rail · click a piece · ← → keys' : 'Swipe the rail · tap a piece'}
            </Text>
          </View>
        )}
      </View>

      {building || outfit.length ? (
        <OutfitTray
          pieces={outfitPieces}
          sourceFor={sourceFor}
          sample={sample || demoActive}
          onRemove={(item) => setOutfit((current) => current.filter((id) => id !== item.id))}
          onDone={() => {
            setBuilding(false);
            setOutfit([]);
          }}
        />
      ) : null}
    </View>
  );
}

/** An empty rail: one ghost hanger and an invitation to add the first piece. */
function EmptyRail({ railY, onAddFirst, onPreviewSample }: { railY: number; onAddFirst?: () => void; onPreviewSample?: () => void }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <View style={{ position: 'absolute', top: railY - 12, alignSelf: 'center' }} pointerEvents="none">
        <Hanger width={110} ghost />
      </View>
      <View style={[styles.emptyText, { top: railY + 72 }]} pointerEvents="box-none">
        <Text style={{ color: SCENE.text, fontFamily: fonts.display, fontSize: 24, textAlign: 'center' }}>Your rail is empty</Text>
        <Text style={{ color: SCENE.muted, fontSize: 14, textAlign: 'center', maxWidth: 320 }}>
          Add a photo of a piece. The background is cut away and it hangs here, ready to style.
        </Text>
        {onAddFirst ? (
          <Pressable onPress={onAddFirst} accessibilityRole="button" style={({ focused, pressed }: PressState) => [styles.cta, { opacity: pressed ? 0.85 : 1 }, showRing(focused) ? styles.focus : null]}>
            <Ionicons name="camera-outline" size={17} color={SCENE.onAccent} />
            <Text style={{ color: SCENE.onAccent, fontWeight: '700', fontSize: 15 }}>Add your first piece</Text>
          </Pressable>
        ) : null}
        {onPreviewSample ? (
          <Pressable onPress={onPreviewSample} accessibilityRole="button" hitSlop={8} style={({ focused }: PressState) => (showRing(focused) ? styles.focus : null)}>
            <Text style={{ color: SCENE.accent, fontSize: 14, fontWeight: '600' }}>Preview with sample clothes</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { width: '100%', borderRadius: radius.lg + 6, overflow: 'hidden', backgroundColor: SCENE.bottom },
  header: { position: 'absolute', top: space.md, left: space.lg, gap: space.sm },
  eyebrow: { color: SCENE.muted, fontSize: 11, fontWeight: '700', letterSpacing: 1.8 },
  count: { color: SCENE.text, fontFamily: fonts.display, fontSize: 22, letterSpacing: -0.3 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: SCENE.glass, borderWidth: 1, borderColor: SCENE.line },
  pillOn: { backgroundColor: SCENE.accent, borderColor: SCENE.accent },
  hint: { position: 'absolute', bottom: space.md, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: 'rgba(0,0,0,0.35)' },
  emptyText: { position: 'absolute', left: space.lg, right: space.lg, alignItems: 'center', gap: space.sm },
  cta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: space.sm, paddingHorizontal: space.lg, minHeight: 48, borderRadius: radius.pill, backgroundColor: SCENE.accent },
  focus: { outlineColor: SCENE.accent, outlineWidth: 2, outlineStyle: 'solid', outlineOffset: 2 } as object,
});
