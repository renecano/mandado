import { SyncStreamConnectionMethod } from '@powersync/common';

const mockConnect = jest.fn().mockResolvedValue(undefined);
jest.mock('@/lib/powersync', () => ({ powersync: { connect: mockConnect } }));
jest.mock('@/lib/supabase', () => ({ supabase: { auth: {} } }));
jest.mock('@/features/auth/lastUser', () => ({ loadDbOwner: async () => null }));

describe('connectSync', () => {
  it('conecta por WebSocket: en Android de desarrollo el streaming HTTP nunca conecta', async () => {
    process.env.EXPO_PUBLIC_POWERSYNC_URL = 'https://ejemplo.powersync.test';
    const { connectSync } = jest.requireActual<typeof import('@/lib/sync')>('@/lib/sync');

    await connectSync();

    // Sin `connectionMethod`, el SDK elige HTTP cuando existe expo/fetch.
    expect(mockConnect).toHaveBeenCalledTimes(1);
    expect(mockConnect.mock.calls[0]![0]).toMatchObject({
      powerSyncEndpoint: 'https://ejemplo.powersync.test',
      connectionMethod: SyncStreamConnectionMethod.WEB_SOCKET,
    });
  });
});
