import { fireEvent, render, screen } from '@testing-library/react-native';

import type { ItemRow } from '@/data/itemsRepo';

import { AddItemBar } from '../components/AddItemBar';
import { ItemRowView } from '../components/ItemRowView';

describe('AddItemBar', () => {
  it('sugiere del catálogo y agregar una sugerencia usa su categoría y unidad', async () => {
    const onSubmit = jest.fn();
    await render(<AddItemBar onSubmit={onSubmit} />);
    await fireEvent.changeText(screen.getByLabelText('Agregar artículo (ej. leche)'), 'aguac');
    await fireEvent.press(screen.getByRole('button', { name: 'Agregar Aguacate' }));
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Aguacate',
      unit: 'kg',
      category: 'frutas_verduras',
    });
  });

  it('un nombre libre se agrega como "otros" en piezas y limpia el campo', async () => {
    const onSubmit = jest.fn();
    await render(<AddItemBar onSubmit={onSubmit} />);
    const input = screen.getByLabelText('Agregar artículo (ej. leche)');
    await fireEvent.changeText(input, '  Tamales de la esquina ');
    await fireEvent(input, 'submitEditing');
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Tamales de la esquina',
      unit: 'pieza',
      category: 'otros',
    });
    expect(input.props.value).toBe('');
  });

  it('el nombre exacto del catálogo toma sus valores por defecto', async () => {
    const onSubmit = jest.fn();
    await render(<AddItemBar onSubmit={onSubmit} />);
    const input = screen.getByLabelText('Agregar artículo (ej. leche)');
    await fireEvent.changeText(input, 'aguacate');
    await fireEvent(input, 'submitEditing');
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Aguacate',
      unit: 'kg',
      category: 'frutas_verduras',
    });
  });

  it('no agrega texto vacío', async () => {
    const onSubmit = jest.fn();
    await render(<AddItemBar onSubmit={onSubmit} />);
    await fireEvent(screen.getByLabelText('Agregar artículo (ej. leche)'), 'submitEditing');
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

const row = (over: Partial<ItemRow>): ItemRow => ({
  id: 'i1',
  list_id: 'l',
  household_id: 'h',
  name: 'Leche',
  quantity: 2,
  unit: 'l',
  category: 'lacteos_huevo',
  note: null,
  status: 'pending',
  added_by: 'u',
  bought_by: null,
  bought_at: null,
  created_at: '',
  updated_at: '',
  deleted_at: null,
  added_by_name: 'Ana',
  bought_by_name: null,
  comment_count: 0,
  ...over,
});

describe('ItemRowView', () => {
  it('muestra cantidad y quién lo agregó; palomear y editar llaman a sus callbacks', async () => {
    const onToggle = jest.fn();
    const onEdit = jest.fn();
    const item = row({});
    await render(<ItemRowView item={item} onToggle={onToggle} onEdit={onEdit} />);
    expect(screen.getByText('2 l')).toBeTruthy();
    expect(screen.getByText(/Agregó Ana/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Marcar Leche como comprado' }));
    expect(onToggle).toHaveBeenCalledWith(item);
    await fireEvent.press(screen.getByRole('button', { name: /Leche, 2 l/ }));
    expect(onEdit).toHaveBeenCalledWith(item);
  });

  it('un artículo comprado se ve palomeado y dice quién lo compró', async () => {
    await render(
      <ItemRowView
        item={row({ status: 'bought', bought_by_name: 'Beto' })}
        onToggle={jest.fn()}
        onEdit={jest.fn()}
      />,
    );
    expect(
      screen.getByRole('checkbox', { name: 'Marcar Leche como pendiente', checked: true }),
    ).toBeTruthy();
    expect(screen.getByText(/Compró Beto/)).toBeTruthy();
  });
});

describe('ItemRowView · comentarios', () => {
  it('sin onComments no muestra el botón', async () => {
    await render(<ItemRowView item={row({})} onToggle={jest.fn()} onEdit={jest.fn()} />);
    expect(screen.queryByRole('button', { name: /comentarios/i })).toBeNull();
  });

  it('muestra cuántos comentarios hay y abre el hilo', async () => {
    const onComments = jest.fn();
    await render(
      <ItemRowView
        item={row({ comment_count: 3 })}
        onToggle={jest.fn()}
        onEdit={jest.fn()}
        onComments={onComments}
      />,
    );
    expect(screen.getByText('3')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Leche: 3 comentarios' }));
    expect(onComments).toHaveBeenCalledWith(expect.objectContaining({ id: 'i1' }));
  });

  it('sin comentarios el botón invita a comentar y no muestra número', async () => {
    await render(
      <ItemRowView item={row({})} onToggle={jest.fn()} onEdit={jest.fn()} onComments={jest.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Comentar en Leche' })).toBeTruthy();
    expect(screen.queryByText('0')).toBeNull();
  });
});
