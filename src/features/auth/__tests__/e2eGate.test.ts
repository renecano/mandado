describe('E2E_PASSWORD_LOGIN', () => {
  const original = process.env.EXPO_PUBLIC_E2E;
  afterEach(() => {
    if (original === undefined) delete process.env.EXPO_PUBLIC_E2E;
    else process.env.EXPO_PUBLIC_E2E = original;
  });

  function load(): boolean {
    let value = false;
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      value = require('../e2e').E2E_PASSWORD_LOGIN;
    });
    return value;
  }

  it('solo se activa con exactamente "1"', () => {
    process.env.EXPO_PUBLIC_E2E = '1';
    expect(load()).toBe(true);
  });

  it.each([undefined, '', '0', 'true', 'yes', ' 1'])('con %j queda apagado', (value) => {
    if (value === undefined) delete process.env.EXPO_PUBLIC_E2E;
    else process.env.EXPO_PUBLIC_E2E = value;
    expect(load()).toBe(false);
  });
});
