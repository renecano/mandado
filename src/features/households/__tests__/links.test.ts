import { inviteShareMessage } from '../invites';
import { appPathForUrl, codeFromInviteUrl, webInviteLink } from '../links';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

describe('enlaces de invitación', () => {
  it('reconoce el esquema propio y el https del dominio, en mayúsculas', () => {
    expect(codeFromInviteUrl('mandado://invite/abc234')).toBe('ABC234');
    expect(codeFromInviteUrl('https://renecano.com/mandado/invitar/ABC234')).toBe('ABC234');
    expect(codeFromInviteUrl('https://renecano.com/mandado/invitar/ABC234/?utm=1')).toBe('ABC234');
  });

  it.each([
    'https://renecano.com/mandado/otra/ABC234',
    'http://renecano.com/mandado/invitar/ABC234',
    'https://renecano.com/mandado/invitar/ABC23', // corto
    'https://renecano.com/mandado/invitar/ABC230', // 0 no está en el alfabeto
    'https://renecano.com/mandado/invitar/ABC234/extra',
    'mandado://invite/ABC2345',
    '',
  ])('rechaza %j', (url) => {
    expect(codeFromInviteUrl(url)).toBeNull();
  });

  it('mapea un enlace de invitación a la ruta interna y deja pasar lo demás', () => {
    expect(appPathForUrl('https://renecano.com/mandado/invitar/ABC234')).toBe('/invite/ABC234');
    expect(appPathForUrl('/profile')).toBeNull();
  });

  it('arma el enlace web sin barras repetidas', () => {
    expect(webInviteLink('https://renecano.com/', 'ABC234')).toBe(
      'https://renecano.com/mandado/invitar/ABC234',
    );
  });

  it('comparte el enlace web solo si el dominio está configurado', () => {
    expect(inviteShareMessage('Casa', 'ABC234', undefined)).toContain('mandado://invite/ABC234');
    expect(inviteShareMessage('Casa', 'ABC234', 'https://renecano.com')).toContain(
      'https://renecano.com/mandado/invitar/ABC234',
    );
  });
});
