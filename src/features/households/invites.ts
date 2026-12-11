import { supabase } from '@/lib/supabase';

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

export function inviteShareMessage(householdName: string, code: string): string {
  return `Te invito a "${householdName}" en Mandado. Código: ${code}\n${inviteLink(code)}`;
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

export async function fetchActiveInvitations(householdId: string): Promise<Invitation[]> {
  const { data, error } = await supabase
    .from('invitations')
    .select('id, code, expires_at')
    .eq('household_id', householdId)
    .is('revoked_at', null)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function acceptInvitation(
  code: string,
): Promise<{ status: AcceptStatus; householdId: string | null }> {
  const { data, error } = await supabase.rpc('accept_invitation', { p_code: code });
  if (error) throw new Error(error.message);
  const row = data as unknown as { status: AcceptStatus; household_id: string | null };
  return { status: row.status, householdId: row.household_id };
}
