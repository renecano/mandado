// Solo para el build del E2E hermético (GitHub Actions): permite http:// hacia 127.0.0.1, donde el
// emulador ve el Supabase y el PowerSync locales vía `adb reverse`. Los builds de EAS no lo activan
// (se enciende con E2E_CLEARTEXT=1 al generar el proyecto nativo, ver app.config.js).
const { withAndroidManifest } = require('expo/config-plugins');

module.exports = function withE2ECleartext(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    if (app) app.$['android:usesCleartextTraffic'] = 'true';
    return cfg;
  });
};
