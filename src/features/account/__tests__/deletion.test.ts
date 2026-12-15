import { isConfirmed, planDeletion } from '../deletion';

describe('planDeletion', () => {
  it('separa los hogares de una sola persona de los compartidos', () => {
    expect(
      planDeletion([
        { id: 'a', name: 'Casa', members: 2 },
        { id: 'b', name: 'Solo yo', members: 1 },
        { id: 'c', name: 'Depa', members: 3 },
      ]),
    ).toEqual({ erased: ['Solo yo'], kept: ['Casa', 'Depa'] });
  });

  it('acepta el conteo como texto (SQLite devuelve números, pero no se asume)', () => {
    expect(
      planDeletion([{ id: 'a', name: 'X', members: '1' as unknown as number }]).erased,
    ).toEqual(['X']);
  });

  it('sin hogares no hay nada que listar', () => {
    expect(planDeletion([])).toEqual({ erased: [], kept: [] });
  });
});

describe('isConfirmed', () => {
  it.each(['BORRAR', 'borrar', '  Borrar  '])('acepta %j', (typed) => {
    expect(isConfirmed(typed)).toBe(true);
  });
  it.each(['', 'borra', 'BORRAR TODO', 'si'])('rechaza %j', (typed) => {
    expect(isConfirmed(typed)).toBe(false);
  });
});
