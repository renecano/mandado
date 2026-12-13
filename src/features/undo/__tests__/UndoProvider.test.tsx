import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import { UNDO_MS, UndoProvider, type UndoRequest, useUndo } from '../UndoProvider';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

function Trigger({ request, label }: { request: UndoRequest; label: string }) {
  const show = useUndo();
  return (
    <Pressable accessibilityRole="button" onPress={() => show(request)}>
      <Text>{label}</Text>
    </Pressable>
  );
}

async function setup(...requests: UndoRequest[]) {
  await render(
    <UndoProvider>
      {requests.map((r, i) => (
        <Trigger key={r.message} request={r} label={`borrar ${i}`} />
      ))}
    </UndoProvider>,
  );
}

const advance = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('UndoProvider', () => {
  it('muestra el aviso y "Deshacer" ejecuta la acción una vez y lo cierra', async () => {
    const onUndo = jest.fn();
    await setup({ message: 'Se borró Leche', onUndo });
    expect(screen.queryByText('Se borró Leche')).toBeNull();
    await fireEvent.press(screen.getByText('borrar 0'));
    expect(screen.getByText('Se borró Leche')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Deshacer' }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Se borró Leche')).toBeNull();
  });

  it('desaparece solo a los 5 segundos sin deshacer', async () => {
    const onUndo = jest.fn();
    await setup({ message: 'Se borró Leche', onUndo });
    await fireEvent.press(screen.getByText('borrar 0'));
    await advance(UNDO_MS - 100);
    expect(screen.getByText('Se borró Leche')).toBeTruthy();
    await advance(200);
    expect(screen.queryByText('Se borró Leche')).toBeNull();
    expect(onUndo).not.toHaveBeenCalled();
  });

  it('un borrado nuevo reemplaza el aviso y reinicia el tiempo', async () => {
    const first = jest.fn();
    const second = jest.fn();
    await setup({ message: 'uno', onUndo: first }, { message: 'dos', onUndo: second });
    await fireEvent.press(screen.getByText('borrar 0'));
    await advance(4000);
    await fireEvent.press(screen.getByText('borrar 1'));
    await advance(4000);
    expect(screen.queryByText('uno')).toBeNull();
    expect(screen.getByText('dos')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Deshacer' }));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
