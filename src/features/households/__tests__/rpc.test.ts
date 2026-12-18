import { createHousehold, removeMember, setMemberRole } from '../api';
import { acceptInvitation, createInvitation, fetchInvitations, revokeInvitation } from '../invites';

// Las llamadas a Supabase se simulan con una función por prueba; lo que se verifica es el contrato:
// qué se manda al servidor y cómo se traducen sus errores.
const mockRpc = jest.fn();
const mockEq = jest.fn();
const mockDelete = jest.fn(() => ({ eq: mockEq }));
const mockUpdate = jest.fn(() => ({ eq: mockEq }));
const mockFrom = jest.fn(() => ({ delete: mockDelete, update: mockUpdate }));

jest.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...a: unknown[]) => mockRpc(...a),
    from: (...a: unknown[]) => mockFrom(...(a as [])),
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
});

describe('hogares', () => {
  it('createHousehold recorta los nombres y devuelve el id', async () => {
    mockRpc.mockResolvedValue({ data: 'hh-1', error: null });
    await expect(createHousehold('  Casa  ', ' Súper ')).resolves.toBe('hh-1');
    expect(mockRpc).toHaveBeenCalledWith('create_household', {
      p_name: 'Casa',
      p_list_name: 'Súper',
    });
  });

  it('createHousehold propaga el mensaje del servidor', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'name too long' } });
    await expect(createHousehold('x', 'y')).rejects.toThrow('name too long');
  });

  it('removeMember borra por id y falla con el error del servidor', async () => {
    mockEq.mockResolvedValueOnce({ error: null });
    await removeMember('m-1');
    expect(mockFrom).toHaveBeenCalledWith('household_members');
    expect(mockEq).toHaveBeenCalledWith('id', 'm-1');
    mockEq.mockResolvedValueOnce({ error: { message: 'denied' } });
    await expect(removeMember('m-2')).rejects.toThrow('denied');
  });

  it('setMemberRole cambia solo el rol y falla con el error del servidor', async () => {
    mockEq.mockResolvedValueOnce({ error: null });
    await setMemberRole('m-1', 'owner');
    expect(mockUpdate).toHaveBeenCalledWith({ role: 'owner' });
    mockEq.mockResolvedValueOnce({ error: { message: 'last owner' } });
    await expect(setMemberRole('m-1', 'member')).rejects.toThrow('last owner');
  });
});

describe('invitaciones', () => {
  it('createInvitation devuelve solo id, código y vencimiento', async () => {
    mockRpc.mockResolvedValue({
      data: { id: 'i-1', code: 'ABC234', expires_at: '2026-12-20T00:00:00Z', extra: 'x' },
      error: null,
    });
    await expect(createInvitation('hh-1')).resolves.toEqual({
      id: 'i-1',
      code: 'ABC234',
      expires_at: '2026-12-20T00:00:00Z',
    });
    expect(mockRpc).toHaveBeenCalledWith('create_invitation', { p_household_id: 'hh-1' });
  });

  it('createInvitation y revokeInvitation propagan errores', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'not owner' } });
    await expect(createInvitation('hh-1')).rejects.toThrow('not owner');
    await expect(revokeInvitation('i-1')).rejects.toThrow('not owner');
  });

  it('revokeInvitation manda el id', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    await revokeInvitation('i-1');
    expect(mockRpc).toHaveBeenCalledWith('revoke_invitation', { p_id: 'i-1' });
  });

  it('fetchInvitations convierte revoked_at y tolera data nula', async () => {
    mockRpc.mockResolvedValueOnce({
      data: [
        { id: 'i-1', code: 'ABC234', expires_at: 'e', revoked_at: 'r', uses: [] },
        { id: 'i-2', code: 'XYZ789', expires_at: 'e2', revoked_at: null, uses: [] },
      ],
      error: null,
    });
    const rows = await fetchInvitations('hh-1');
    expect(rows.map((r) => [r.id, r.revokedAt])).toEqual([
      ['i-1', 'r'],
      ['i-2', null],
    ]);
    mockRpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(fetchInvitations('hh-1')).resolves.toEqual([]);
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } });
    await expect(fetchInvitations('hh-1')).rejects.toThrow('boom');
  });

  it('acceptInvitation traduce el estado y el hogar', async () => {
    mockRpc.mockResolvedValueOnce({ data: { status: 'ok', household_id: 'hh-9' }, error: null });
    await expect(acceptInvitation('ABC234')).resolves.toEqual({
      status: 'ok',
      householdId: 'hh-9',
    });
    expect(mockRpc).toHaveBeenCalledWith('accept_invitation', { p_code: 'ABC234' });
    mockRpc.mockResolvedValueOnce({
      data: { status: 'rate_limited', household_id: null },
      error: null,
    });
    await expect(acceptInvitation('ABC234')).resolves.toEqual({
      status: 'rate_limited',
      householdId: null,
    });
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'offline' } });
    await expect(acceptInvitation('ABC234')).rejects.toThrow('offline');
  });
});
