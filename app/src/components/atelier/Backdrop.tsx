import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Defs, Ellipse, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Grain } from './Grain';

export const SCENE = {
  top: '#2A2C38',
  bottom: '#15161D',
  floorTop: '#24252F',
  floorBottom: '#121318',
  text: '#F4F2F8',
  muted: '#A6A3B3',
  line: 'rgba(255,255,255,0.14)',
  glass: 'rgba(255,255,255,0.08)',
  accent: '#A78BFA',
  onAccent: '#1B1726',
  panel: 'rgba(28,28,38,0.78)',
};

/**
 * The gallery behind the clothes: a charcoal-to-slate wall with a vignette, a soft floor band near the
 * bottom, a brushed-metal rail across the full width, and (on the web) a faint film grain. `parallax`
 * (−1…1, from the pointer) shifts the rail and floor a few pixels for depth.
 */
export function Backdrop({ width, height, railY, floorY, parallax }: { width: number; height: number; railY: number; floorY: number; parallax?: Animated.Value }) {
  const shift = (px: number) => (parallax ? [{ translateX: parallax.interpolate({ inputRange: [-1, 1], outputRange: [-px, px] }) }] : []);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={SCENE.top} />
            <Stop offset="1" stopColor={SCENE.bottom} />
          </LinearGradient>
          <RadialGradient id="vignette" cx="50%" cy="42%" rx="75%" ry="70%">
            <Stop offset="0.55" stopColor="#000" stopOpacity="0" />
            <Stop offset="1" stopColor="#000" stopOpacity="0.55" />
          </RadialGradient>
          <RadialGradient id="glow" cx="50%" cy="0%" rx="60%" ry="100%">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.07" />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect width={width} height={height} fill="url(#wall)" />
        <Ellipse cx={width / 2} cy={railY} rx={width * 0.6} ry={height * 0.45} fill="url(#glow)" />
      </Svg>

      {/* Floor band and horizon */}
      <Animated.View style={[{ position: 'absolute', left: -20, right: -20, top: floorY, bottom: 0 }, { transform: shift(4) }]}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={SCENE.floorTop} />
              <Stop offset="1" stopColor={SCENE.floorBottom} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#floor)" />
          <Rect width="100%" height="1" fill="#FFFFFF" fillOpacity="0.06" />
        </Svg>
      </Animated.View>

      {/* The rail: brushed metal with a thin highlight */}
      <Animated.View style={[{ position: 'absolute', left: -20, right: -20, top: railY - 3, height: 7 }, { transform: shift(6) }]}>
        <Svg width="100%" height="7">
          <Defs>
            <LinearGradient id="metal" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#E9EBF1" />
              <Stop offset="0.35" stopColor="#A9ACB7" />
              <Stop offset="0.7" stopColor="#6E717C" />
              <Stop offset="1" stopColor="#3B3D46" />
            </LinearGradient>
          </Defs>
          <Rect y="0.5" width="100%" height="5" rx="2.5" fill="url(#metal)" />
          <Rect y="1.2" width="100%" height="0.8" fill="#FFFFFF" fillOpacity="0.75" />
          <Rect y="6" width="100%" height="1" fill="#000" fillOpacity="0.35" />
        </Svg>
      </Animated.View>

      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Rect width={width} height={height} fill="url(#vignette)" />
      </Svg>
      <Grain />
    </View>
  );
}
