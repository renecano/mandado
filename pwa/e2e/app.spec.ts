import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import sharp from 'sharp';

const PASSWORD = 'una frase larga';
const visible = (page: Page, text: string | RegExp) =>
  page.getByText(text).filter({ visible: true }).first();
const item = (page: Page, name: RegExp) => page.getByRole('checkbox', { name });

async function add(page: Page, name: string) {
  const box = page.getByPlaceholder(/Agregar artículo/);
  await box.fill(name);
  await box.press('Enter');
  await expect(item(page, new RegExp(name))).toBeVisible();
}

/** Ticket inventado, dibujado como imagen para que lo lea el OCR de verdad. */
function ticket() {
  const lines = [
    'BODEGA AURRERA',
    'SUC TOLUCA CENTRO',
    'FECHA 26/12/2026 18:32',
    'LECHE ENTERA 1L            27.50',
    'PAN INTEGRAL               48.00',
    'TOTAL                      75.50',
  ];
  const text = lines
    .map((l, i) => `<text x="40" y="${90 + i * 52}" xml:space="preserve">${l}</text>`)
    .join('');
  return sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="820" height="430"><rect width="100%" height="100%" fill="#fbfaf6"/>
       <g font-family="DejaVu Sans Mono, monospace" font-size="34" fill="#222">${text}</g></svg>`,
    ),
  )
    .jpeg()
    .toBuffer();
}

test('dos teléfonos: cuenta, invitación, lista compartida, sin señal y ticket', async ({
  browser,
}) => {
  const errors: string[] = [];
  const open = async (context: BrowserContext) => {
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => {
      if (!/^(http:\/\/localhost:4174|data:|blob:)/.test(r.url())) errors.push(`red: ${r.url()}`);
    });
    return page;
  };
  const one = await browser.newContext();
  const two = await browser.newContext();
  const rene = await open(one);
  const ana = await open(two);

  // Primera cuenta: sin invitación.
  await rene.goto('/');
  await rene.getByRole('button', { name: 'No tengo cuenta' }).click();
  await rene.getByLabel('Correo electrónico').fill('rene@example.test');
  await rene.getByLabel(/^Contraseña/).fill(PASSWORD);
  await rene.getByRole('button', { name: 'Crear cuenta' }).click();
  await rene.getByRole('button', { name: 'Crear hogar' }).click();
  await rene.getByLabel('Nombre del hogar').fill('Los Pérez');
  await rene.getByLabel('Primera lista').fill('Súper');
  await rene.getByRole('button', { name: 'Guardar' }).click();
  await expect(visible(rene, 'Conectado · al día')).toBeVisible();
  await rene.getByRole('button', { name: 'Crear invitación' }).click();
  const code = (await rene.getByText(/^[A-HJ-NP-Z2-9]{6}$/).textContent())!;

  // Segunda cuenta: por el enlace que se comparte. Sin código no se puede.
  await ana.goto('/');
  await ana.getByRole('button', { name: 'No tengo cuenta' }).click();
  await ana.getByLabel('Correo electrónico').fill('ana@example.test');
  await ana.getByLabel(/^Contraseña/).fill(PASSWORD);
  await ana.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(visible(ana, 'Escribe el código de invitación')).toBeVisible();
  await ana.goto(`/invite/${code}`);
  await expect(ana.getByLabel('Código de invitación')).toHaveValue(code);
  await ana.getByLabel('Correo electrónico').fill('ana@example.test');
  await ana.getByLabel(/^Contraseña/).fill(PASSWORD);
  await ana.getByRole('button', { name: 'Crear cuenta' }).click();
  await ana.getByRole('button', { name: 'Los Pérez' }).click();

  for (const page of [rene, ana]) {
    await page
      .getByRole('button', { name: 'Súper', exact: true })
      .filter({ visible: true })
      .first()
      .click();
  }
  await add(rene, 'Leche');
  await expect(item(ana, /Leche/)).toBeVisible();
  await item(ana, /Leche/).click();
  await expect(item(rene, /Leche/)).toBeChecked();
  await item(rene, /Leche/).click();
  await expect(item(ana, /Leche/)).not.toBeChecked();

  // Sin señal: recargar abre la app con la lista, y lo nuevo se junta al volver.
  await ana.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await two.setOffline(true);
  await ana.reload();
  await expect(item(ana, /Leche/)).toBeVisible();
  await expect(visible(ana, /Sin conexión/)).toBeVisible();
  await add(ana, 'Pan integral');
  await add(rene, 'Huevo');
  await expect(item(rene, /Pan integral/)).toHaveCount(0);
  await two.setOffline(false);
  await expect(item(rene, /Pan integral/)).toBeVisible();
  await expect(item(ana, /Huevo/)).toBeVisible();
  await rene.screenshot({ path: 'test-results/lista.png' });

  // El ticket se lee dentro del navegador y palomea lo comprado.
  await rene.getByRole('button', { name: 'Escanear ticket' }).click();
  const picker = rene.waitForEvent('filechooser');
  await rene.getByRole('button', { name: 'Elegir foto de la galería' }).click();
  await (
    await picker
  ).setFiles({
    name: 'ticket.jpg',
    mimeType: 'image/jpeg',
    buffer: await ticket(),
  });
  await expect(rene.getByRole('button', { name: /^Guardar/ })).toBeVisible({ timeout: 60_000 });
  await rene.screenshot({ path: 'test-results/ticket.png', fullPage: true });
  await rene.getByRole('button', { name: /^Guardar/ }).click();
  await expect(item(ana, /Leche/)).toBeChecked();
  await expect(item(ana, /Pan integral/)).toBeChecked();
  await expect(item(ana, /Huevo/)).not.toBeChecked();

  // Cerrar sesión y volver a entrar.
  await ana.goto('/profile');
  await ana.getByRole('button', { name: 'Cerrar sesión' }).click();
  await ana.getByLabel('Correo electrónico').fill('ana@example.test');
  await ana.getByLabel('Contraseña').fill('equivocada');
  await ana.getByRole('button', { name: 'Entrar' }).click();
  await expect(visible(ana, 'Correo o contraseña incorrectos.')).toBeVisible();
  await ana.getByLabel('Contraseña').fill(PASSWORD);
  await ana.getByRole('button', { name: 'Entrar' }).click();
  await expect(ana.getByRole('button', { name: 'Los Pérez' })).toBeVisible();
  expect(errors).toEqual([]);
});
