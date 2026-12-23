import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

import { DemoServer } from '../server/DemoServer';
import type { PhoneId } from '../server/protocol';
import { EN, FAILED_ES } from './texts';

const PHONES: readonly PhoneId[] = ['ana', 'luis'];
const phoneElement = (phone: PhoneId) =>
  document.querySelector<HTMLElement>(`[data-phone="${phone}"]`)!;

// ---------------------------------------------------------------- idioma de la página
const translatable = [...document.querySelectorAll<HTMLElement>('[data-t]')];
const spanish = new Map(translatable.map((node) => [node, node.textContent ?? '']));
const stage = document.getElementById('stage')!;
const language = document.getElementById('language')!;
let english = false;

function setLanguage(toEnglish: boolean): void {
  english = toEnglish;
  document.documentElement.lang = english ? 'en' : 'es-MX';
  for (const node of translatable) {
    node.textContent = english ? (EN[node.dataset.t!] ?? '') : spanish.get(node)!;
  }
  const group = document.querySelector('[data-t-label]')!;
  group.setAttribute('aria-label', english ? EN.switchLabel! : 'Teléfono visible');
  language.textContent = english ? 'Español' : 'English';
  language.lang = english ? 'es' : 'en';
}
language.addEventListener('click', () => setLanguage(!english));
if (!navigator.language.toLowerCase().startsWith('es')) setLanguage(true);

// ---------------------------------------------------------------- servidor y teléfonos
function fail(error: unknown): void {
  console.error(error);
  for (const node of document.querySelectorAll('.loading')) {
    node.textContent = english ? EN.failed! : FAILED_ES;
  }
}

async function start(): Promise<void> {
  const [db, migrations] = await Promise.all([
    PGlite.create({ extensions: { pgcrypto } }),
    fetch('/demo/migrations.json').then((r) => r.json() as Promise<string[]>),
  ]);
  const server = new DemoServer(db, migrations);
  server.onReady = (phone) => phoneElement(phone).classList.add('ready');
  window.mandadoDemo = server;

  for (const phone of PHONES) {
    const element = phoneElement(phone);
    const frame = document.createElement('iframe');
    frame.title = phone === 'ana' ? 'Ana' : 'Luis';
    frame.src = `/app/?phone=${phone}`;
    frame.allow = 'clipboard-write';
    element.querySelector('.screen')!.append(frame);

    const plane = element.querySelector<HTMLButtonElement>('.plane')!;
    plane.addEventListener('click', () => {
      const offline = server.isOnline(phone);
      server.setOnline(phone, !offline);
      plane.setAttribute('aria-pressed', String(offline));
    });
  }
  await server.session('ana');
  server.startPushLoop();
}

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-show]')) {
  button.addEventListener('click', () => {
    stage.dataset.active = button.dataset.show;
    for (const other of document.querySelectorAll('[data-show]')) {
      other.setAttribute('aria-pressed', String(other === button));
    }
  });
}

start().catch(fail);
