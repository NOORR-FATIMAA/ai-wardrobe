// Phone renderer for the app's 3D scenes: react-three-fiber through expo-gl (works in Expo Go and in
// app-store builds). The web uses Canvas3D.tsx. Both export the same `Canvas3D` component.
import { Canvas } from '@react-three/fiber/native';
import { View } from 'react-native';
import type { Canvas3DProps } from './Canvas3D';

export type { Canvas3DProps } from './Canvas3D';

export function Canvas3D({ children, style, camera = { position: [0, 0, 6], fov: 40 } }: Canvas3DProps) {
  return (
    <View style={style}>
      <Canvas camera={camera} gl={{ antialias: true }} style={{ flex: 1 }}>
        {children}
      </Canvas>
    </View>
  );
}
