// Metro (the bundler) settings. https://docs.expo.dev/guides/customizing-metro/
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// three.js ships an ES module build and a CommonJS build. react-three-fiber loads one and the app's own
// code the other, so the bundle ended up with two copies of three, and textures made by one copy were
// drawn by the other (garments rendered as black silhouettes). Resolve every import of "three" to the
// same file so there is exactly one copy.
const THREE = path.resolve(__dirname, 'node_modules/three/build/three.module.js');
const defaultResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'three') return { type: 'sourceFile', filePath: THREE };
  return (defaultResolve ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
