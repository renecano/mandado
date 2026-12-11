import { supabase } from '@/lib/supabase';

export type Role = 'owner' | 'member';

export const NAME_MAX = 60;

export function isValidName(input: string): boolean {
  const n = input.trim().length;
  return n >= 1 && n <= NAME_MAX;
}

function fail(error: { message: string } | null): asserts error is null {
  if (error) throw new Error(error.message);
}

export async function createHousehold(name: string, listName: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_household', {
    p_name: name.trim(),
    p_list_name: listName.trim(),
  });
  fail(error);
  return data as string;
}

export async function removeMember(memberId: string): Promise<void> {
  const { error } = await supabase.from('household_members').delete().eq('id', memberId);
  fail(error);
}

export async function setMemberRole(memberId: string, role: Role): Promise<void> {
  const { error } = await supabase.from('household_members').update({ role }).eq('id', memberId);
  fail(error);
}
