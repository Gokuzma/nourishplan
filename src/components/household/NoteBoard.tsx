import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useHousehold, useHouseholdMembers } from '../../hooks/useHousehold'
import { SectionHead, Rule } from '../editorial'

interface Note {
  id: string
  written_by: string | null
  body: string
  created_at: string
}

/**
 * The household's note board: a short note anyone in the household leaves
 * for the others ("used the last of the milk", "dinner at 6"). Everyone sees
 * them, with who wrote each and when; anyone can clear one once it is dealt
 * with. Looked at again every minute for what someone else has written.
 */
export function NoteBoard() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const { data: members = [] } = useHouseholdMembers()
  const [text, setText] = useState('')
  const queryKey = ['household-notes', householdId]

  const { data: notes = [] } = useQuery({
    queryKey,
    refetchInterval: 60000,
    queryFn: async (): Promise<Note[]> => {
      // The table is newer than the generated types
      const { data, error } = await (supabase as unknown as { from: (table: string) => ReturnType<typeof supabase.from> })
        .from('household_notes')
        .select('id, written_by, body, created_at')
        .eq('household_id', householdId!)
        .order('created_at', { ascending: false })
        .limit(30)
      if (error) throw error
      return (data ?? []) as unknown as Note[]
    },
    enabled: !!householdId,
  })

  const write = useMutation({
    mutationFn: async (body: string) => {
      const { error } = await (supabase as unknown as { from: (table: string) => ReturnType<typeof supabase.from> })
        .from('household_notes')
        .insert({ household_id: householdId!, written_by: session!.user.id, body } as never)
      if (error) throw error
    },
    onSuccess: () => { setText(''); queryClient.invalidateQueries({ queryKey }) },
  })
  const clear = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as unknown as { from: (table: string) => ReturnType<typeof supabase.from> })
        .from('household_notes')
        .delete()
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  })

  if (!householdId || !session) return null
  const nameOf = (userId: string | null) =>
    userId === session.user.id ? 'You' : members.find(member => member.user_id === userId)?.profiles?.display_name ?? 'Someone'
  const when = (iso: string) => new Date(iso).toLocaleString('en-CA', { weekday: 'short', hour: 'numeric', minute: '2-digit' })

  return (
    <div data-testid="note-board" style={{ marginTop: 16 }}>
      <SectionHead label="Notes" aux={notes.length > 0 ? `${notes.length}` : undefined} />
      <Rule />
      <form
        className="flex gap-2"
        style={{ padding: '10px 0 6px' }}
        onSubmit={event => { event.preventDefault(); if (text.trim() !== '') write.mutate(text.trim()) }}
      >
        <input
          type="text"
          value={text}
          onChange={event => setText(event.target.value)}
          maxLength={1000}
          placeholder="Leave a note for the household…"
          aria-label="A note for the household"
          className="flex-1 min-w-0"
          style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '6px 8px', fontSize: 14, color: 'var(--ink)' }}
        />
        <button type="submit" className="btn btn-sm" disabled={write.isPending || text.trim() === ''}>Post</button>
      </form>
      {write.isError && <p role="alert" className="text-xs text-red-600">That note could not be saved. Try again.</p>}
      {notes.map(note => (
        <div key={note.id} className="flex items-start justify-between gap-3" style={{ padding: '6px 0', borderTop: '1px dashed var(--rule-soft)' }}>
          <div className="min-w-0">
            <p style={{ fontSize: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{note.body}</p>
            <p style={{ fontSize: 12, color: 'var(--ink-soft)' }}>{nameOf(note.written_by)} · {when(note.created_at)}</p>
          </div>
          <button
            type="button"
            onClick={() => clear.mutate(note.id)}
            disabled={clear.isPending}
            aria-label="Clear this note"
            style={{ fontSize: 12, color: 'var(--ink-dim)', textDecoration: 'underline', background: 'none', border: 0, padding: 0, cursor: 'pointer', flexShrink: 0 }}
          >
            Clear
          </button>
        </div>
      ))}
    </div>
  )
}
