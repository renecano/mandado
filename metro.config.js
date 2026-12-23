const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const resolve = config.resolver.resolveRequest;

// Solo afecta a la demo web (ADR 0012); en Android la resolución es la de siempre.
config.resolver.resolveRequest = (context, name, platform) => {
  const next = resolve ?? context.resolveRequest;
  if (platform === 'web') {
    // El SDK web trae un paquete para Metro bajo esta condición.
    if (name === '@powersync/web') {
      const conditions = ['react-native-web', ...context.unstable_conditionNames];
      return next({ ...context, unstable_conditionNames: conditions }, name, platform);
    }
    // SQLite corre en el worker precompilado: sus módulos WASM no van en el paquete de la app.
    if (name.startsWith('@journeyapps/wa-sqlite/dist/')) return { type: 'empty' };
  }
  return next(context, name, platform);
};

module.exports = config;
