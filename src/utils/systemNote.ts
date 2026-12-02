import { supabase } from '../lib/supabase'

/**
 * Leaves a note on the household's board that the app writes for someone who
 * has just ticked a thing off: what they did, to follow their name ("completed
 * thaw: Frozen Shrimp"). The board shows it as "<Person> <did what> · system ·
 * <when>". Failing to leave it never stops what was being done.
 */
export async function postSystemNote(householdId: string | undefined, userId: string | undefined, didWhat: string): Promise<void> {
  if (!householdId || !userId) return
  try {
    // The table is newer than the generated types
    await (supabase as unknown as { from: (table: string) => ReturnType<typeof supabase.from> })
      .from('household_notes')
      .insert({ household_id: householdId, written_by: userId, body: didWhat.slice(0, 1000), is_system: true } as never)
  } catch {
    // the note is a courtesy
  }
}
