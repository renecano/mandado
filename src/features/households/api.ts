import { supabase } from '@/lib/supabase';

export type Role = 'owner' | 'member';
export type Household = { id: string; name: string };
export type ListRow = { id: string; household_id: string; name: string };
export type Member = {
  id: string;
  user_id: string;
  role: Role;
  display_name: string;
  avatar_color: string;
};

export const NAME_MAX = 60;

export function isValidName(input: string): boolean {
  const n = input.trim().length;
  return n >= 1 && n <= NAME_MAX;
}

function fail(error: { message: string } | null): asserts error is null {
  if (error) throw new Error(error.message);
}

export async function fetchHouseholds(): Promise<Household[]> {
  const { data, error } = await supabase
    .from('households')
    .select('id, name')
    .order('created_at', { ascending: true });
  fail(error);
  return data ?? [];
}

export async function fetchHousehold(id: string): Promise<Household | null> {
  const { data, error } = await supabase
    .from('households')
    .select('id, name')
    .eq('id', id)
    .maybeSingle();
  fail(error);
  return data;
}

export async function createHousehold(name: string, listName: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_household', {
    p_name: name.trim(),
    p_list_name: listName.trim(),
  });
  fail(error);
  return data as string;
}

export async function renameHousehold(id: string, name: string): Promise<void> {
  const { error } = await supabase.from('households').update({ name: name.trim() }).eq('id', id);
  fail(error);
}

export async function fetchLists(householdId: string): Promise<ListRow[]> {
  const { data, error } = await supabase
    .from('lists')
    .select('id, household_id, name')
    .eq('household_id', householdId)
    .is('deleted_at', null)
    .order('created_at', { ascending: true });
  fail(error);
  return data ?? [];
}

export async function createList(householdId: string, name: string): Promise<void> {
  const { error } = await supabase
    .from('lists')
    .insert({ household_id: householdId, name: name.trim() });
  fail(error);
}

export async function deleteList(id: string): Promise<void> {
  const { error } = await supabase
    .from('lists')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id);
  fail(error);
}

export async function fetchMembers(householdId: string): Promise<Member[]> {
  const { data, error } = await supabase
    .from('household_members')
    .select('id, user_id, role, profiles(display_name, avatar_color)')
    .eq('household_id', householdId)
    .order('joined_at', { ascending: true });
  fail(error);
  return (data ?? []).map((row) => {
    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    return {
      id: row.id,
      user_id: row.user_id,
      role: row.role as Role,
      display_name: profile?.display_name ?? '?',
      avatar_color: profile?.avatar_color ?? '#475569',
    };
  });
}

export async function removeMember(memberId: string): Promise<void> {
  const { error } = await supabase.from('household_members').delete().eq('id', memberId);
  fail(error);
}

export async function setMemberRole(memberId: string, role: Role): Promise<void> {
  const { error } = await supabase.from('household_members').update({ role }).eq('id', memberId);
  fail(error);
}
