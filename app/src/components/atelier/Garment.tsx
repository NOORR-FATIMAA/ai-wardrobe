import Ionicons from '@expo/vector-icons/Ionicons';
import { Image, type ImageSource } from 'expo-image';
import { memo, useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Platform, Pressable, View } from 'react-native';
import Svg, { Defs, Ellipse, Path, RadialGradient, Stop } from 'react-native-svg';
import type { WardrobeItem } from '@/lib/types';
import { showRing, type PressState } from './focus';
import { SCENE } from './Backdrop';

const NATIVE = Platform.OS !== 'web';
/** Hanger drawing: the rail's centre sits HOOK_Y pixels below its top; garments start HANG_Y below. */
const HOOK_Y = 12;
const HANG_Y = 40;
export const GARMENT_TOP_OFFSET = HANG_Y - HOOK_Y; // from the rail line to the top of a garment

/** A thin wire hanger whose hook wraps over the rail. `ghost` draws a dashed outline (empty rail). */
export function Hanger({ width, ghost }: { width: number; ghost?: boolean }) {
  const cx = width / 2;
  const half = width / 2 - 3;
  const stroke = ghost ? 'rgba(255,255,255,0.35)' : '#CDD0D8';
  const dash = ghost ? '4 4' : undefined;
  // Hook: from the neck up the front of the rail, over its top and down behind it.
  const hook = `M ${cx} 24 L ${cx} 19 C ${cx} 15 ${cx - 7} 14 ${cx - 7} ${HOOK_Y - 1} C ${cx - 7} 4 ${cx + 7} 4 ${cx + 7} ${HOOK_Y} C ${cx + 7} 16 ${cx + 3} 17 ${cx + 2} 16`;
  const body = `M ${cx} 24 L ${cx - half} ${HANG_Y - 1} Q ${cx - half - 2} ${HANG_Y + 1} ${cx - half + 3} ${HANG_Y + 1} L ${cx + half - 3} ${HANG_Y + 1} Q ${cx + half + 2} ${HANG_Y + 1} ${cx + half} ${HANG_Y - 1} Z`;
  return (
    <Svg width={width} height={HANG_Y + 4} pointerEvents="none">
      {/* Shadow line, slightly offset, so the wire reads as metal */}
      {ghost ? null : <Path d={body} stroke="#000" strokeOpacity={0.35} strokeWidth={1.6} fill="none" transform="translate(0.8 1.2)" />}
      <Path d={hook} stroke={stroke} strokeWidth={1.8} fill="none" strokeLinecap="round" strokeDasharray={dash} />
      <Path d={body} stroke={stroke} strokeWidth={1.6} fill="none" strokeLinejoin="round" strokeDasharray={dash} />
    </Svg>
  );
}

export type GarmentMode = 'idle' | 'selected' | 'aside';

export interface GarmentProps {
  item: WardrobeItem;
  /** Centre of its place on the rail, in rail-content pixels. */
  x: number;
  width: number;
  height: number;
  floor: boolean;
  stageHeight: number;
  railY: number;
  floorY: number;
  index: number;
  source: ImageSource | number | null;
  /** The picture still has its background (no cut-out yet): shown as a small framed photo. */
  framed: boolean;
  busy: boolean;
  /** Within (or near) the visible part of the rail: load and show the picture. */
  visible: boolean;
  mode: GarmentMode;
  /** Extra horizontal move for the selected piece (to its spot) or the others (aside). */
  shift: number;
  scale: number;
  lift: number;
  inOutfit: boolean;
  reduceMotion: boolean;
  onPress: (item: WardrobeItem) => void;
  onAspect: (item: WardrobeItem, aspect: number) => void;
}

function GarmentView(props: GarmentProps) {
  const { item, x, width, height, floor, stageHeight, railY, floorY, index, source, framed, busy, visible, mode, shift, scale, lift, inOutfit, reduceMotion, onPress, onAspect } = props;
  const hangerWidth = Math.max(54, Math.min(width * 0.78, 120));
  const boxWidth = Math.max(width, hangerWidth) + 24;

  // Position on the rail (springs when filtering moves pieces), selection moves, and entrance.
  const [position] = useState(() => new Animated.Value(x));
  const [move] = useState(() => new Animated.Value(0));
  const [grow] = useState(() => new Animated.Value(1));
  const [rise] = useState(() => new Animated.Value(0));
  const [fade] = useState(() => new Animated.Value(1));
  const [appear] = useState(() => new Animated.Value(reduceMotion ? 1 : 0));
  // Pendulum: idle sway × amplitude (bigger on hover), plus a swing when picked.
  const [sway] = useState(() => new Animated.Value(0));
  const [amplitude] = useState(() => new Animated.Value(2.4));
  const [swing] = useState(() => new Animated.Value(0));
  const [hoverLift] = useState(() => new Animated.Value(0));
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    Animated.timing(appear, { toValue: 1, duration: reduceMotion ? 0 : 520, delay: reduceMotion ? 0 : Math.min(index, 10) * 45, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  }, [appear, index, reduceMotion]);

  useEffect(() => {
    Animated.spring(position, { toValue: x, useNativeDriver: NATIVE, damping: 22, stiffness: 170, mass: 1 }).start();
  }, [position, x]);

  useEffect(() => {
    if (reduceMotion || floor) {
      sway.setValue(0);
      return;
    }
    const period = 2600 + (index % 5) * 280;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(sway, { toValue: 1, duration: period / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
        Animated.timing(sway, { toValue: -1, duration: period / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
      ]),
    );
    const start = setTimeout(() => loop.start(), (index % 7) * 230);
    return () => {
      clearTimeout(start);
      loop.stop();
    };
  }, [sway, index, floor, reduceMotion]);

  useEffect(() => {
    const spring = (value: Animated.Value, toValue: number) =>
      reduceMotion
        ? Animated.timing(value, { toValue, duration: 0, useNativeDriver: NATIVE })
        : Animated.spring(value, { toValue, useNativeDriver: NATIVE, damping: 20, stiffness: 140, mass: 1 });
    Animated.parallel([spring(move, shift), spring(grow, scale), spring(rise, lift), spring(fade, mode === 'aside' ? 0.14 : 1)]).start();
    if (mode === 'selected' && !reduceMotion && !floor) {
      swing.setValue(-9);
      Animated.spring(swing, { toValue: 0, useNativeDriver: NATIVE, damping: 4, stiffness: 60, mass: 1 }).start();
    }
  }, [mode, shift, scale, lift, move, grow, rise, fade, swing, reduceMotion, floor]);

  useEffect(() => {
    if (reduceMotion) return;
    Animated.parallel([
      Animated.spring(amplitude, { toValue: hovered ? 4.5 : 2.4, useNativeDriver: NATIVE, damping: 14, stiffness: 120 }),
      Animated.spring(hoverLift, { toValue: hovered && mode === 'idle' ? -8 : 0, useNativeDriver: NATIVE, damping: 16, stiffness: 180 }),
    ]).start();
  }, [hovered, mode, amplitude, hoverLift, reduceMotion]);

  const rotate = Animated.add(Animated.multiply(sway, amplitude), swing).interpolate({ inputRange: [-20, 20], outputRange: ['-20deg', '20deg'] });
  const translateX = Animated.add(Animated.subtract(position, boxWidth / 2), move);
  const enterY = appear.interpolate({ inputRange: [0, 1], outputRange: [-26, 0] });

  const top = floor ? floorY + 12 - height : railY + GARMENT_TOP_OFFSET;
  const bottom = top + height;
  // Contact shadow: darker and tighter the closer the piece is to the floor.
  const distance = Math.max(0, floorY - bottom);
  const shadowOpacity = floor ? 0.6 : Math.max(0.12, 0.5 - distance / (stageHeight * 1.2));
  const shadowWidth = width * (floor ? 1.05 : 0.85) + distance * 0.25;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: boxWidth,
        height: stageHeight,
        opacity: Animated.multiply(fade, appear),
        transformOrigin: `50% ${railY}px`,
        transform: [{ translateX }, { translateY: Animated.add(Animated.add(rise, hoverLift), enterY) }, { scale: grow }],
      }}
    >
      {visible ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: (boxWidth - shadowWidth) / 2, top: floorY + (floor ? 2 : 8), width: shadowWidth, height: 22 }}>
          <Svg width={shadowWidth} height={22}>
            <Defs>
              <RadialGradient id="contact" cx="50%" cy="50%" rx="50%" ry="50%">
                <Stop offset="0" stopColor="#000" stopOpacity={shadowOpacity} />
                <Stop offset="1" stopColor="#000" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Ellipse cx={shadowWidth / 2} cy={11} rx={shadowWidth / 2} ry={10} fill="url(#contact)" />
          </Svg>
        </View>
      ) : null}

      <Animated.View
        pointerEvents="box-none"
        style={{ position: 'absolute', left: 0, top: 0, width: boxWidth, height: stageHeight, transformOrigin: `50% ${railY}px`, transform: [{ rotate }] }}
      >
        {floor ? null : (
          <View pointerEvents="none" style={{ position: 'absolute', top: railY - HOOK_Y, left: (boxWidth - hangerWidth) / 2 }}>
            <Hanger width={hangerWidth} />
          </View>
        )}
        <Pressable
          onPress={() => onPress(item)}
          onHoverIn={() => setHovered(true)}
          onHoverOut={() => setHovered(false)}
          accessibilityRole="button"
          accessibilityLabel={`${item.name}${inOutfit ? ', in your outfit' : ''}`}
          accessibilityState={{ selected: mode === 'selected' }}
          style={({ focused }: PressState) => [
            { position: 'absolute', top, left: (boxWidth - width) / 2, width, height, borderRadius: 14 },
            showRing(focused) ? ({ outlineColor: SCENE.accent, outlineWidth: 2, outlineStyle: 'solid', outlineOffset: 6 } as object) : null,
          ]}
        >
          {visible && source ? (
            <View
              style={[
                { flex: 1 },
                framed ? { borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: SCENE.line } : null,
                Platform.OS === 'web' ? ({ filter: 'drop-shadow(0px 14px 14px rgba(0,0,0,0.45)) drop-shadow(0px 2px 3px rgba(0,0,0,0.35))' } as object) : null,
              ]}
            >
              <Image
                source={source}
                style={{ flex: 1 }}
                contentFit={framed ? 'cover' : 'contain'}
                contentPosition="top"
                transition={200}
                recyclingKey={item.id}
                accessibilityLabel={item.name}
                onLoad={(e) => {
                  const { width: w, height: h } = e.source;
                  if (w && h) onAspect(item, w / h);
                }}
              />
            </View>
          ) : null}
          {busy ? (
            <View style={{ position: 'absolute', top: 6, right: 6, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.55)' }}>
              <ActivityIndicator size="small" color={SCENE.text} />
            </View>
          ) : null}
          {inOutfit ? (
            <View style={{ position: 'absolute', top: -6, left: -6, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: SCENE.accent }}>
              <Ionicons name="checkmark" size={15} color={SCENE.onAccent} />
            </View>
          ) : null}
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

export const Garment = memo(GarmentView);
