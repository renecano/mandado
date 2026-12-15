/* eslint-disable @typescript-eslint/no-require-imports -- los módulos se recargan con otra plataforma en cada caso */
const nativeModule = {
  recognizeText: jest.fn(),
  scanDocument: jest.fn(),
};

function loadWithPlatform(os: 'android' | 'ios') {
  jest.resetModules();
  jest.doMock('react-native', () => ({ Platform: { OS: os } }));
  jest.doMock('expo', () => ({ requireNativeModule: jest.fn(() => nativeModule) }));
  return require('../index') as typeof import('../index');
}

describe('ticket-scan', () => {
  beforeEach(() => jest.clearAllMocks());

  it('en Android carga el módulo nativo y delega las llamadas', async () => {
    const scan = loadWithPlatform('android');
    nativeModule.scanDocument.mockResolvedValue({ cancelled: false, pages: ['file:///a.jpg'] });
    nativeModule.recognizeText.mockResolvedValue({ text: 'x', width: 1, height: 1, blocks: [] });

    expect(scan.isTicketScanAvailable()).toBe(true);
    await expect(scan.scanDocument()).resolves.toEqual({
      cancelled: false,
      pages: ['file:///a.jpg'],
    });
    expect(nativeModule.scanDocument).toHaveBeenCalledWith(3);
    await scan.recognizeText('file:///a.jpg');
    expect(nativeModule.recognizeText).toHaveBeenCalledWith('file:///a.jpg');
  });

  it('en iOS no está disponible y avisa con un error claro', () => {
    const scan = loadWithPlatform('ios');
    expect(scan.isTicketScanAvailable()).toBe(false);
    expect(() => scan.recognizeText('file:///a.jpg')).toThrow(/no está disponible/);
  });

  it('en un build sin el módulo nativo no revienta: reporta no disponible', () => {
    jest.resetModules();
    jest.doMock('react-native', () => ({ Platform: { OS: 'android' } }));
    jest.doMock('expo', () => ({
      requireNativeModule: jest.fn(() => {
        throw new Error("Cannot find native module 'TicketScan'");
      }),
    }));
    const scan = require('../index') as typeof import('../index');
    expect(scan.isTicketScanAvailable()).toBe(false);
  });
});
