import { Alert, type AlertButton, Share } from 'react-native';

/**
 * react-native-web no implementa `Alert`, y `Share` falla dentro de un iframe o sin menú de compartir.
 * Aquí se dibujan con un `<dialog>` del navegador, que ya maneja el foco y la tecla Escape.
 */
type Choice = { text: string; style?: 'default' | 'cancel' | 'destructive' };

const CSS = `
/* Un input del navegador no baja de su ancho por defecto dentro de una fila; en Android sí. */
input, textarea { min-width: 0; }
input:focus, textarea:focus { outline: 2px solid #1c5b3d; outline-offset: -1px; }
[role]:focus-visible { outline: 2px solid #1c5b3d; outline-offset: 2px; }
@media (prefers-color-scheme: dark) {
  input:focus, textarea:focus, [role]:focus-visible { outline-color: #8ad3a5; }
}
dialog.mandado { border: 0; border-radius: 20px; padding: 22px; width: min(320px, 86vw);
  font: 16px/1.45 Asap-Regular, system-ui, sans-serif; color: #17231c; background: #fff; }
dialog.mandado::backdrop { background: rgb(10 20 14 / .55); }
dialog.mandado h2 { font: 20px/1.3 Sansita-Bold, system-ui, sans-serif; margin: 0 0 6px; }
dialog.mandado p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; color: #55625a; }
dialog.mandado pre { margin: 12px 0 0; padding: 14px 10px; background: #f1f4f0; font-size: 11.5px;
  line-height: 1.55; overflow-x: auto; border-radius: 10px; }
dialog.mandado footer { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; margin-top: 18px; }
dialog.mandado button { font: 16px Asap-SemiBold, system-ui, sans-serif; min-height: 44px; padding: 0 16px;
  border-radius: 12px; border: 0; background: none; color: #1c5b3d; cursor: pointer; }
dialog.mandado button.default { background: #1c5b3d; color: #fff; }
dialog.mandado button.destructive { background: #b3261e; color: #fff; }
@media (prefers-color-scheme: dark) {
  dialog.mandado { background: #1a211c; color: #eef3ee; }
  dialog.mandado p { color: #a3afa6; }
  dialog.mandado pre { background: #101512; }
  dialog.mandado button { color: #8ad3a5; }
  dialog.mandado button.default { background: #8ad3a5; color: #0b2a19; }
  dialog.mandado button.destructive { background: #ff8a7a; color: #0b2a19; }
}`;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

document.documentElement.lang = 'es-MX';
document.head.append(element('style', CSS));

/** Devuelve el índice elegido, o null si se cerró sin elegir. */
export function ask(
  title: string,
  options: { message?: string; ticket?: string; choices: Choice[] },
): Promise<number | null> {
  return new Promise((resolve) => {
    const dialog = element('dialog', '', 'mandado');
    dialog.setAttribute('aria-label', title);
    dialog.append(element('h2', title));
    if (options.message) dialog.append(element('p', options.message));
    if (options.ticket) dialog.append(element('pre', options.ticket));
    const footer = element('footer');
    options.choices.forEach((choice, i) => {
      const button = element('button', choice.text, choice.style ?? 'default');
      button.type = 'button';
      button.onclick = () => dialog.close(String(i));
      footer.append(button);
    });
    dialog.append(footer);
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === '' ? null : Number(dialog.returnValue));
    };
    document.body.append(dialog);
    dialog.showModal();
  });
}

Alert.alert = (title: string, message?: string, buttons?: AlertButton[]) => {
  const list: AlertButton[] = buttons?.length ? buttons : [{ text: 'Aceptar' }];
  const choices = list.map((b) => ({ text: b.text ?? 'Aceptar', style: b.style }));
  void ask(title, { message, choices }).then((i) => {
    if (i !== null) list[i]?.onPress?.();
  });
};

Share.share = async (content) => {
  const message = 'message' in content ? (content.message ?? '') : '';
  if (window.parent === window && navigator.share) {
    try {
      await navigator.share({ text: message });
      return { action: 'sharedAction', activityType: undefined };
    } catch (e) {
      if ((e as Error).name === 'AbortError')
        return { action: 'dismissedAction', activityType: undefined };
    }
  }
  await navigator.clipboard?.writeText(message).catch(() => undefined);
  await ask('Copiado, listo para pegar', { message, choices: [{ text: 'Listo' }] });
  return { action: 'sharedAction', activityType: undefined };
};
