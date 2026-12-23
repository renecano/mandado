import { Alert, type AlertButton, Share } from 'react-native';

/**
 * react-native-web no implementa `Alert` y `Share` falla dentro de un iframe. Aquí se dibujan con
 * un `<dialog>` del navegador, que ya maneja el foco y la tecla Escape.
 */
type Choice = { text: string; style?: 'default' | 'cancel' | 'destructive' };

const CSS = `
/* Un input del navegador no baja de su ancho por defecto dentro de una fila; en Android sí. */
input, textarea { min-width: 0; }
dialog.demo { border: 0; border-radius: 16px; padding: 20px; width: min(300px, 84vw);
  font: 16px/1.45 system-ui, sans-serif; color: #1c1917; background: #fff; }
dialog.demo::backdrop { background: rgb(0 0 0 / .5); }
dialog.demo h2 { font-size: 17px; margin: 0 0 6px; }
dialog.demo p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; color: #57534e; }
dialog.demo pre { margin: 12px 0 0; padding: 14px 10px; background: #f5f5f0; font-size: 11.5px;
  line-height: 1.55; overflow-x: auto; border-radius: 6px; }
dialog.demo footer { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 18px; }
dialog.demo button { font: 600 15px system-ui, sans-serif; min-height: 44px; padding: 0 16px;
  border-radius: 10px; border: 1px solid #78716c; background: none; color: inherit; cursor: pointer; }
dialog.demo button.default { background: #0f766e; border-color: #0f766e; color: #fff; }
dialog.demo button.destructive { background: #b91c1c; border-color: #b91c1c; color: #fff; }
@media (prefers-color-scheme: dark) {
  dialog.demo { background: #1c1b19; color: #f5f5f4; }
  dialog.demo p { color: #a8a29e; }
  dialog.demo pre { background: #2a2825; }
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
    const dialog = element('dialog', '', 'demo');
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
  await navigator.clipboard?.writeText(message).catch(() => undefined);
  await ask('Compartir', { message, choices: [{ text: 'Listo' }] });
  return { action: 'sharedAction', activityType: undefined };
};
