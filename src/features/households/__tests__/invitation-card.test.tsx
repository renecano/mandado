import { fireEvent, render, screen } from '@testing-library/react-native';

import { InvitationCard } from '../components/InvitationCard';
import { type InvitationRecord, invitationState } from '../invites';

const future = new Date(Date.now() + 86_400_000).toISOString();
const past = new Date(Date.now() - 86_400_000).toISOString();

const invitation = (over: Partial<InvitationRecord> = {}): InvitationRecord => ({
  id: 'i1',
  code: 'ABC234',
  expires_at: future,
  revokedAt: null,
  uses: [],
  ...over,
});

const use = (name: string, isMember = true) => ({
  userId: name,
  name,
  color: '#1D4ED8',
  joinedAt: '2026-12-10T12:00:00Z',
  isMember,
});

describe('invitationState', () => {
  it('vigente, vencida o revocada (la revocación manda)', () => {
    expect(invitationState(invitation())).toBe('active');
    expect(invitationState(invitation({ expires_at: past }))).toBe('expired');
    expect(invitationState(invitation({ revokedAt: past }))).toBe('revoked');
  });
});

describe('InvitationCard', () => {
  const noop = () => undefined;

  it('vigente sin usos: ofrece compartir y revocar', async () => {
    const onShare = jest.fn();
    const onRevoke = jest.fn();
    await render(
      <InvitationCard invitation={invitation()} onShare={onShare} onRevoke={onRevoke} />,
    );
    expect(screen.getByText('Nadie ha entrado todavía.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Compartir' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Revocar' }));
    expect(onShare).toHaveBeenCalled();
    expect(onRevoke).toHaveBeenCalled();
  });

  it('muestra quién entró y quién ya no está', async () => {
    await render(
      <InvitationCard
        invitation={invitation({ uses: [use('Beto'), use('Carla', false)] })}
        onShare={noop}
        onRevoke={noop}
      />,
    );
    expect(screen.getByText('Entraron con este código:')).toBeTruthy();
    expect(screen.getByText(/^Beto · 10 de diciembre$/)).toBeTruthy();
    expect(screen.getByText(/^Carla · 10 de diciembre · ya no está en el hogar$/)).toBeTruthy();
  });

  it('revocada: conserva el historial y ya no se puede compartir', async () => {
    await render(
      <InvitationCard
        invitation={invitation({ revokedAt: past, uses: [use('Beto')] })}
        onShare={noop}
        onRevoke={noop}
      />,
    );
    expect(screen.getByText('Revocada')).toBeTruthy();
    expect(screen.getByText(/Beto/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Compartir' })).toBeNull();
  });
});
