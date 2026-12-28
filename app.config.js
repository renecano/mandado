const fs = require('node:fs');

// app.json es la configuración base. Aquí solo se agrega:
//  - google-services.json (Firebase, para push en Android) si existe: en EAS llega como variable de tipo
//    archivo `GOOGLE_SERVICES_JSON`, y en la laptop se puede dejar como ./google-services.json (ignorado
//    por git). Sin él, el build compila pero no puede registrar push. Ver docs/SETUP.md.
//  - el build de medición (perfil EAS `measure`, EXPO_PUBLIC_MEASURE=1) usa otro applicationId, nombre y
//    esquema para convivir en el mismo celular con el APK normal (`preview`) sin pisarlo.
//  - el permiso de http:// local, solo si E2E_CLEARTEXT=1 (E2E hermético en GitHub Actions; EAS no lo fija).
//  - la demo web, solo si DEMO_WEB=1 (npm run demo:build): se sirve bajo /app (ADR 0012).
//  - la app web, solo si PWA=1 (npm run pwa:build): se sirve en la raíz (ADR 0013).
module.exports = ({ config }) => {
  let out = config;
  if (process.env.EXPO_PUBLIC_MEASURE === '1') {
    out = {
      ...out,
      name: 'Mandado (medición)',
      scheme: 'mandado-medicion',
      android: { ...out.android, package: `${out.android.package}.measure` },
    };
  }
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON ??
    (fs.existsSync('./google-services.json') ? './google-services.json' : undefined);
  if (googleServicesFile) out = { ...out, android: { ...out.android, googleServicesFile } };
  if (process.env.E2E_CLEARTEXT === '1') {
    out = { ...out, plugins: [...(out.plugins ?? []), './plugins/withE2ECleartext'] };
  }
  if (process.env.DEMO_WEB === '1') {
    out = {
      ...out,
      web: { output: 'single', bundler: 'metro' },
      experiments: { ...out.experiments, baseUrl: '/app' },
    };
  }
  if (process.env.PWA === '1') {
    out = { ...out, web: { output: 'single', bundler: 'metro' } };
  }
  return out;
};
