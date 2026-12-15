import { supabase } from '@/lib/supabase';

import { webInviteLink } from './links';

export type Invitation = { id: string; code: string; expires_at: string };

export type AcceptStatus =
  'ok' | 'already_member' | 'invalid' | 'expired' | 'revoked' | 'rate_limited';

export const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

/** Normaliza lo que escribe o pega la persona: mayúsculas, sin espacios ni guiones. */
export function normalizeCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export function isValidCode(input: string): boolean {
  return CODE_RE.test(input);
}

export function inviteLink(code: string): string {
  return `mandado://invite/${code}`;
}

/** Extrae el código de `mandado://invite/ABC123` (o devuelve null). */
export function parseInviteLink(url: string): string | null {
  const match = /^mandado:\/\/invite\/([A-Za-z0-9]{6})\/?$/.exec(url.trim());
  const code = match?.[1];
  return code ? code.toUpperCase() : null;
}

export function inviteShareMessage(
  householdName: string,
  code: string,
  webBase: string | undefined = process.env.EXPO_PUBLIC_INVITE_WEB_BASE,
): string {
  const link = webBase ? webInviteLink(webBase, code) : inviteLink(code);
  return `Te invito a "${householdName}" en Mandado. Código: ${code}\n${link}`;
}

export async function createInvitation(householdId: string): Promise<Invitation> {
  const { data, error } = await supabase.rpc('create_invitation', {
    p_household_id: householdId,
  });
  if (error) throw new Error(error.message);
  const inv = data as unknown as Invitation;
  return { id: inv.id, code: inv.code, expires_at: inv.expires_at };
}

export async function revokeInvitation(id: string): Promise<void> {
  const { error } = await supabase.rpc('revoke_invitation', { p_id: id });
  if (error) throw new Error(error.message);
}

/** Quién se unió al hogar con una invitación. */
export type InvitationUse = {
  userId: string;
  name: string;
  color: string;
  joinedAt: string;
  isMember: boolean;
};

export type InvitationRecord = Invitation & {
  revokedAt: string | null;
  uses: InvitationUse[];
};

export type InvitationState = 'active' | 'revoked' | 'expired';

export function invitationState(
  inv: Pick<InvitationRecord, 'expires_at' | 'revokedAt'>,
  now = new Date(),
): InvitationState {
  if (inv.revokedAt) return 'revoked';
  return new Date(inv.expires_at) > now ? 'active' : 'expired';
}

/** Vigentes, más las revocadas o vencidas que alguien usó. Solo el owner recibe filas. */
export async function fetchInvitations(householdId: string): Promise<InvitationRecord[]> {
  const { data, error } = await supabase.rpc('list_invitations', {
    p_household_id: householdId,
  });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as (Invitation & {
    revoked_at: string | null;
    uses: InvitationUse[];
  })[];
  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    expires_at: r.expires_at,
    revokedAt: r.revoked_at,
    uses: r.uses,
  }));
}

export async function acceptInvitation(
  code: string,
): Promise<{ status: AcceptStatus; householdId: string | null }> {
  const { data, error } = await supabase.rpc('accept_invitation', { p_code: code });
  if (error) throw new Error(error.message);
  const row = data as unknown as { status: AcceptStatus; household_id: string | null };
  return { status: row.status, householdId: row.household_id };
}
