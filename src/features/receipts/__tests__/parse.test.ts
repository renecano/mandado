import { findDate, findTotal, parseReceipt, toAmount } from '../parse';
import { rows, WALMART } from '../__fixtures__/tickets';

const TODAY = '2026-12-15';

describe('toAmount', () => {
  it.each([
    ['27.50', 27.5],
    ['$27.50', 27.5],
    ['1,234.50', 1234.5],
    ['27,50', 27.5],
    ['-5.00', -5],
    ['$ 8.00', 8],
  ])('%s', (text, value) => expect(toAmount(text)).toBe(value));
});

describe('findDate', () => {
  it.each([
    ['FECHA 14/12/2026 18:32', '2026-12-14'],
    ['14-12-26', '2026-12-14'],
    ['2026-12-14 18:32:11', '2026-12-14'],
    ['14 DIC 2026', '2026-12-14'],
    ['14 de diciembre de 2026', '2026-12-14'],
    ['1O/12/2O26', '2026-12-10'], // O leída por 0
    ['12/14/2026', '2026-12-14'], // mes/día (formato de EE. UU.) se corrige si no hay otra lectura
  ])('%s → %s', (text, expected) => {
    expect(findDate(rows(text), TODAY)).toBe(expected);
  });

  it('descarta fechas del futuro y de hace años (caducidades, vigencias)', () => {
    expect(findDate(rows('CADUCA 31/12/2027', 'VIGENCIA 01/01/2030'), TODAY)).toBeNull();
    expect(findDate(rows('01/01/2015'), TODAY)).toBeNull();
  });

  it('descarta días y meses imposibles', () => {
    expect(findDate(rows('31/02/2026', '45/13/2026'), TODAY)).toBeNull();
  });

  it('toma la primera plausible', () => {
    expect(findDate(rows('CADUCA 31/12/2027', 'FECHA 14/12/2026'), TODAY)).toBe('2026-12-14');
  });

  it('1 día de tolerancia por zona horaria', () => {
    expect(findDate(rows('16/12/2026'), TODAY)).toBe('2026-12-16');
    expect(findDate(rows('17/12/2026'), TODAY)).toBeNull();
  });
});

describe('findTotal', () => {
  it('toma el TOTAL y no el SUBTOTAL ni el total de artículos', () => {
    expect(findTotal(rows('SUBTOTAL 100.00', 'TOTAL ARTICULOS 5', 'TOTAL 116.00'))).toBe(116);
  });
  it('acepta el importe en la fila siguiente', () => {
    expect(findTotal(rows('TOTAL', '$116.00'))).toBe(116);
  });
  it('sin total devuelve null', () => {
    expect(findTotal(rows('LECHE 27.50'))).toBeNull();
  });
  it('un producto que contiene "total" no cuenta', () => {
    expect(findTotal(rows('YOGURT TOTAL 0% 18.00'))).toBeNull();
  });
});

describe('parseReceipt', () => {
  const parsed = parseReceipt(WALMART, { today: TODAY });

  it('tienda, fecha y total', () => {
    expect(parsed.storeKey).toBe('walmart');
    expect(parsed.date).toBe('2026-12-14');
    expect(parsed.total).toBe(110.63);
  });

  it('renglones: limpia códigos de barras y marcas de impuesto, y no confunde totales con productos', () => {
    expect(parsed.lines.map((l) => [l.description, l.total])).toEqual([
      ['LECHE LALA ENTERA 1L', 27.5],
      ['HUEVO SAN JUAN 18 PZ', 52],
      ['PLATANO', 31.13],
    ]);
  });

  it('une la fila "cantidad x precio" con la descripción de arriba', () => {
    const banana = parsed.lines[2]!;
    expect(banana.quantity).toBe(1.25);
    expect(banana.unitPrice).toBe(24.9);
  });

  it('une una descripción con el importe que quedó en otra fila', () => {
    const p = parseReceipt(rows('ARROZ SOS 1KG', '21.00', 'FRIJOL NEGRO', '30.00'), {
      today: TODAY,
    });
    expect(p.lines.map((l) => [l.description, l.total])).toEqual([
      ['ARROZ SOS 1KG', 21],
      ['FRIJOL NEGRO', 30],
    ]);
  });

  it('cantidad al inicio: "2 COCA COLA" cobra el total, con precio unitario calculado', () => {
    const p = parseReceipt(rows('2 COCA COLA 600ML 36.00'), { today: TODAY });
    expect(p.lines[0]).toMatchObject({
      description: 'COCA COLA 600ML',
      quantity: 2,
      unitPrice: 18,
      total: 36,
    });
  });

  it('un 1 al inicio no cambia nada', () => {
    const p = parseReceipt(rows('1 COCA COLA 600ML 18.00'), { today: TODAY });
    expect(p.lines[0]).toMatchObject({ description: 'COCA COLA 600ML', quantity: 1, total: 18 });
  });

  it('descuentos, pagos y datos de tarjeta no son productos', () => {
    const p = parseReceipt(
      rows(
        'LECHE 27.50',
        'DESCUENTO -5.00',
        'VISA ****1234 22.50',
        'AHORRO 5.00',
        'TARJETA 22.50',
        'PUNTOS 10.00',
      ),
      { today: TODAY },
    );
    expect(p.lines.map((l) => l.description)).toEqual(['LECHE']);
  });

  it('coma decimal mal leída', () => {
    const p = parseReceipt(rows('LECHE LALA 27,50'), { today: TODAY });
    expect(p.lines[0]?.total).toBe(27.5);
  });

  it('un ticket sin nada reconocible devuelve vacío, no truena', () => {
    const p = parseReceipt(rows('~~~', '   ', '...'), { today: TODAY });
    expect(p).toMatchObject({ storeKey: null, date: null, total: null, lines: [] });
  });

  it('sin importe cero ni sin letras', () => {
    const p = parseReceipt(rows('BOLSA 0.00', '12 34 56.78', 'AGUA 10.00'), { today: TODAY });
    expect(p.lines.map((l) => l.description)).toEqual(['AGUA']);
  });
});
