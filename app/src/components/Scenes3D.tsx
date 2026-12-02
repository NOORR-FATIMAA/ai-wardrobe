import Ionicons from '@expo/vector-icons/Ionicons';
import { Suspense } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius, space, useTheme } from '@/lib/theme';
import type { WardrobeItem } from '@/lib/types';
import { Canvas3D } from '@/three/Canvas3D';
import { useDragControls } from '@/three/controls';
import { Bars3D, StudioLights, StyleRing, Turntable } from '@/three/Garment3D';
import { Text } from './Text';

/** A rounded stage holding one small 3D scene, with an optional hint pill at the bottom. */
function Stage({
  height,
  hint,
  style,
  children,
  handlers,
}: {
  /** Fixed height; leave out to fill the style's size. */
  height?: number;
  hint?: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  handlers: ReturnType<typeof useDragControls>;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.stage, height !== undefined ? { height } : null, { backgroundColor: colors.surfaceAlt }, style]}>
      <View style={StyleSheet.absoluteFill} {...handlers.panHandlers} onLayout={handlers.onLayout}>
        {children}
      </View>
      {hint ? (
        <View style={[styles.hint, { backgroundColor: colors.surface }]} pointerEvents="none">
          <Ionicons name="hand-left-outline" size={13} color={colors.textMuted} />
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>{hint}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Home: the wardrobe as a turning ring of pieces. Tap one to open it. */
export function Ring3DView({ items, height = 300, onPress }: { items: WardrobeItem[]; height?: number; onPress?: (item: WardrobeItem) => void }) {
  const { reduceMotion } = useTheme();
  const drag = useDragControls({ sensitivity: 0.006, minYaw: -1e6, maxYaw: 1e6 });
  return (
    <Stage height={height} handlers={drag} hint={onPress ? 'Drag to spin · tap a piece' : 'Drag to spin'}>
      <Canvas3D style={StyleSheet.absoluteFill} camera={{ position: [0, 0.9, 6.6], fov: 40 }}>
        <StudioLights />
        <Suspense fallback={null}>
          <group position={[0, 0.1, 0]} rotation={[0.08, 0, 0]}>
            <StyleRing items={items} drag={drag.state} onPress={onPress} reduceMotion={reduceMotion} />
          </group>
        </Suspense>
      </Canvas3D>
    </Stage>
  );
}

/** Item page: the piece on a turning podium. Give it a size through `style` (it fills it). */
export function Turntable3DView({ item, style }: { item: WardrobeItem; style?: StyleProp<ViewStyle> }) {
  const { reduceMotion } = useTheme();
  const drag = useDragControls({ sensitivity: 0.01, minYaw: -1e6, maxYaw: 1e6 });
  return (
    <Stage style={style} handlers={drag} hint="Drag to turn">
      <Canvas3D style={StyleSheet.absoluteFill} camera={{ position: [0, 0.4, 5.6], fov: 40 }}>
        <StudioLights />
        <Suspense fallback={null}>
          <Turntable item={item} drag={drag.state} reduceMotion={reduceMotion} />
        </Suspense>
      </Canvas3D>
    </Stage>
  );
}

/** Insights: worn share per category as 3D bars. */
export function Bars3DView({ data, height = 240 }: { data: { label: string; share: number; color: string }[]; height?: number }) {
  const { reduceMotion } = useTheme();
  const drag = useDragControls({ sensitivity: 0.006, minYaw: -0.8, maxYaw: 0.8 });
  return (
    <Stage height={height} handlers={drag} style={{ borderRadius: radius.md }}>
      <Canvas3D style={StyleSheet.absoluteFill} camera={{ position: [0, 1.2, 6.2], fov: 42 }}>
        <StudioLights />
        <Bars3D data={data} drag={drag.state} reduceMotion={reduceMotion} />
      </Canvas3D>
    </Stage>
  );
}

const styles = StyleSheet.create({
  stage: { width: '100%', borderRadius: radius.lg + 4, overflow: 'hidden' },
  hint: {
    position: 'absolute',
    bottom: space.sm,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
    opacity: 0.92,
  },
});
