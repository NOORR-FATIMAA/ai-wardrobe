// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // 3D scenes (react-three-fiber): JSX props such as position/rotation/args belong to three.js
    // objects, and per-frame animation deliberately mutates three objects and shared drag state inside
    // useFrame callbacks, which run outside rendering.
    files: ['src/three/**/*.{ts,tsx}', 'src/components/*3D*.tsx'],
    rules: {
      'react/no-unknown-property': 'off',
      'react-hooks/immutability': 'off',
    },
  },
]);
