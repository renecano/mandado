import {
  INVITE_ALPHABET,
  inviteLink,
  inviteShareMessage,
  isValidCode,
  normalizeCode,
  parseInviteLink,
} from '../invites';

describe('invitaciones (puro)', () => {
  it('normaliza lo que se escribe o pega', () => {
    expect(normalizeCode(' ab-c 234 ')).toBe('ABC234');
    expect(normalizeCode('abcdefghijk')).toBe('ABCDEF');
  });

  it('valida el alfabeto sin ambiguos (sin I, O, 0, 1)', () => {
    expect(INVITE_ALPHABET).toHaveLength(32);
    expect(isValidCode('ABC234')).toBe(true);
    expect(isValidCode('ABC0O1')).toBe(false);
    expect(isValidCode('ABC23')).toBe(false);
    expect(isValidCode('abc234')).toBe(false);
  });

  it('arma y lee el enlace mandado://invite/CODE', () => {
    expect(inviteLink('ABC234')).toBe('mandado://invite/ABC234');
    expect(parseInviteLink('mandado://invite/abc234')).toBe('ABC234');
    expect(parseInviteLink('mandado://invite/ABC234/')).toBe('ABC234');
    expect(parseInviteLink('https://x.mx/invite/ABC234')).toBeNull();
    expect(parseInviteLink('mandado://invite/ABC')).toBeNull();
  });

  it('el mensaje de compartir incluye código y enlace', () => {
    const msg = inviteShareMessage('Familia', 'ABC234');
    expect(msg).toContain('ABC234');
    expect(msg).toContain('mandado://invite/ABC234');
  });
});
