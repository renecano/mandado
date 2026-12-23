import type { DemoBridge, PhoneId } from '../../demo/server/protocol';

/**
 * La versión web de Mandado solo existe como demo: cada teléfono es un iframe y la página que lo
 * contiene tiene el servidor (demo/). Estos archivos solo los importan módulos `.web.ts`, así que
 * nada de esto llega al APK.
 */
export const phone: PhoneId =
  new URLSearchParams(window.location.search).get('phone') === 'luis' ? 'luis' : 'ana';

function find(): DemoBridge {
  const bridge = window.parent.mandadoDemo;
  if (!bridge) {
    // Abrieron el teléfono suelto: sin la página no hay servidor.
    window.location.replace('/');
    throw new Error('La demo se abre desde la página principal');
  }
  return bridge;
}

export const bridge = find();
