const fs = require('node:fs');

// app.json es la configuración base. Aquí solo se agrega:
//  - google-services.json (Firebase, para push en Android) si existe: en EAS llega como variable de tipo
//    archivo `GOOGLE_SERVICES_JSON`, y en la laptop se puede dejar como ./google-services.json (ignorado
//    por git). Sin él, el build compila pero no puede registrar push. Ver docs/SETUP.md.
//  - el permiso de http:// local, solo si E2E_CLEARTEXT=1 (E2E hermético en GitHub Actions; EAS no lo fija).
module.exports = ({ config }) => {
  let out = config;
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON ??
    (fs.existsSync('./google-services.json') ? './google-services.json' : undefined);
  if (googleServicesFile) out = { ...out, android: { ...out.android, googleServicesFile } };
  if (process.env.E2E_CLEARTEXT === '1') {
    out = { ...out, plugins: [...(out.plugins ?? []), './plugins/withE2ECleartext'] };
  }
  return out;
};
