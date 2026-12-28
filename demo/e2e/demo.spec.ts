import { expect, type FrameLocator, type Page, test } from '@playwright/test';

const phone = (page: Page, id: 'ana' | 'luis'): FrameLocator =>
  page.frameLocator(`[data-phone="${id}"] iframe`);

async function open(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('request', (r) => {
    if (!/^(http:\/\/localhost:4173|data:|blob:)/.test(r.url())) problems.push(`red: ${r.url()}`);
  });
  await page.goto('/');
  await expect(page.locator('.phone.ready')).toHaveCount(2, { timeout: 45_000 });
  return { ana: phone(page, 'ana'), luis: phone(page, 'luis'), problems };
}

async function add(on: FrameLocator, name: string) {
  await on.getByPlaceholder(/Agregar artículo/).fill(name);
  await on.getByPlaceholder(/Agregar artículo/).press('Enter');
  await expect(on.getByRole('checkbox', { name: new RegExp(name) })).toBeVisible();
}

test('lo que hace Ana le llega a Luis, sin tocar la red', async ({ page }) => {
  const { ana, luis, problems } = await open(page);
  await ana.getByRole('checkbox', { name: /Jitomate/ }).click();
  await expect(luis.getByRole('checkbox', { name: /Jitomate/ })).toBeChecked();
  expect(problems).toEqual([]);
});

// El inicio, oculto detrás, también nombra lo que falta: por eso los nombres se buscan exactos.
test('en modo avión se sigue trabajando y al volver se junta todo', async ({ page }) => {
  const { ana, luis } = await open(page);
  const plane = page.locator('[data-phone="luis"] .plane');
  await plane.click();
  await expect(
    luis
      .getByText(/Sin conexión/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await add(luis, 'Velas');
  await add(ana, 'Servilletas moradas');
  await expect(
    luis.getByText('Sin conexión · 1 cambio pendiente').filter({ visible: true }),
  ).toBeVisible();
  await expect(luis.getByText('Servilletas moradas', { exact: true })).toHaveCount(0);
  await expect(ana.getByText('Velas', { exact: true })).toHaveCount(0);

  await plane.click();
  await expect(luis.getByText('Servilletas moradas', { exact: true })).toBeVisible();
  await expect(ana.getByText('Velas', { exact: true })).toBeVisible();
  await expect(luis.getByText('Conectado · al día').filter({ visible: true })).toBeVisible();
});

test('«voy a una tienda» avisa al otro teléfono y el aviso abre la tienda', async ({ page }) => {
  const { ana, luis } = await open(page);
  await ana.getByRole('button', { name: 'Voy a una tienda' }).click();
  await ana.getByRole('button', { name: /Costco/ }).click();
  await ana.getByRole('button', { name: /Avisar/ }).click();
  const push = luis.getByRole('button', { name: /Ana va a Costco/ });
  await expect(push).toBeVisible();
  await push.click();
  await expect(luis.getByText('Total estimado')).toBeVisible();
});

test('el ticket de ejemplo pasa por el lector real y palomea lo comprado', async ({ page }) => {
  const { ana, luis } = await open(page);
  await ana.getByRole('button', { name: 'Escanear ticket' }).click();
  await ana
    .getByRole('button', { name: /^Escanear/ })
    .last()
    .click();
  await ana.getByRole('button', { name: 'Leer ticket' }).click();
  await ana.getByRole('button', { name: /^Guardar/ }).click();
  await expect(luis.getByRole('checkbox', { name: /Queso Oaxaca/ })).toBeChecked();
});
