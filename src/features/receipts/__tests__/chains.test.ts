import { detectStore, guessStoreName } from '../chains';
import { rows } from '../__fixtures__/tickets';

describe('detectStore', () => {
  it.each([
    [['COSTCO WHOLESALE', 'SUC TOLUCA'], 'costco'],
    [['COSTC0 DE MEXICO'], 'costco'], // cero por o
    [['COSTCO WHOLESAL'], 'costco'],
    [['TIENDAS SORIANA SA DE CV'], 'soriana'],
    [['S0RIANA HIPER'], 'soriana'],
    [['TIENDAS CHEDRAUI'], 'chedraui'],
    [['CHEDRAUl SELECTO'], 'chedraui'],
    [['LA COMER SUR'], 'la-comer'],
    [['CITY MARKET'], 'la-comer'],
    [['CADENA COMERCIAL OXXO'], 'oxxo'],
    [['OXX0 TOLUCA'], 'oxxo'],
    [['GARIS TOLUCA'], 'garis'],
  ])('%j → %s', (lines, expected) => {
    expect(detectStore(rows(...lines))).toBe(expected);
  });

  it("Sam's Club y Bodega Aurrerá ganan sobre la razón social de Walmart que también imprimen", () => {
    expect(detectStore(rows("SAM'S CLUB", 'NUEVA WAL MART DE MEXICO S DE RL'))).toBe('sams-club');
    expect(detectStore(rows('BODEGA AURRERA', 'NUEVA WAL MART DE MEXICO'))).toBe('bodega-aurrera');
    expect(detectStore(rows('WAL MART SUPERCENTER', 'NUEVA WAL MART DE MEXICO'))).toBe('walmart');
  });

  it('nombres cortos no se confunden dentro de otras palabras', () => {
    expect(detectStore(rows('MARGARISA 20.00', 'TOXXOLOGICO'))).toBeNull();
  });

  it('el encabezado manda sobre una mención más abajo', () => {
    const r = rows('SORIANA', 'LECHE', 'PROMOCION COSTCO');
    expect(detectStore(r, [], 1)).toBe('soriana');
  });

  it('tiendas propias del hogar se detectan antes que el catálogo', () => {
    const r = rows('ABARROTES DOÑA MARY', 'COCA COLA 18.00');
    expect(detectStore(r, [{ key: 'custom-1', aliases: ['abarrotes doña mary'] }])).toBe(
      'custom-1',
    );
  });

  it('sin tienda conocida devuelve null', () => {
    expect(detectStore(rows('TIENDITA LA ESQUINA', 'COCA 18.00'))).toBeNull();
  });
});

describe('guessStoreName', () => {
  it('toma el primer renglón de encabezado que parece un nombre', () => {
    expect(guessStoreName(rows('15/12/2026', 'ABARROTES  DOÑA MARY', 'COCA 18.00'))).toBe(
      'ABARROTES DOÑA MARY',
    );
  });
  it('null si el encabezado son puros números', () => {
    expect(guessStoreName(rows('123456', '15/12/2026'))).toBeNull();
  });
});
