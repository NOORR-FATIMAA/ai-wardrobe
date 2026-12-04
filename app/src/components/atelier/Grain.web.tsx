import { View } from 'react-native';

// Fractal noise drawn by the browser from a tiny SVG, tiled over the scene at low opacity.
const NOISE = encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>",
);

/** Film grain over the gallery (web). */
export function Grain() {
  return (
    <View
      pointerEvents="none"
      style={[
        { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.07 },
        { backgroundImage: `url("data:image/svg+xml,${NOISE}")`, mixBlendMode: 'overlay' } as object,
      ]}
    />
  );
}
