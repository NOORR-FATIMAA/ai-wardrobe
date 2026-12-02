// Web renderer for the app's 3D scenes (react-three-fiber on WebGL). Phones use Canvas3D.native.tsx,
// which renders through expo-gl. Both export the same `Canvas3D` component.
import { Canvas } from '@react-three/fiber';
import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { View } from 'react-native';

export interface Canvas3DProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Camera position and field of view. */
  camera?: { position: [number, number, number]; fov?: number };
  /** Lower pixel density on big or slow screens. */
  dpr?: number | [number, number];
}

export function Canvas3D({ children, style, camera = { position: [0, 0, 6], fov: 40 }, dpr = [1, 2] }: Canvas3DProps) {
  return (
    <View style={style}>
      <Canvas
        camera={camera}
        dpr={dpr}
        gl={{ antialias: true, alpha: true, preserveDrawingBuffer: false }}
        style={{ width: '100%', height: '100%', touchAction: 'none' }}
      >
        {children}
      </Canvas>
    </View>
  );
}
