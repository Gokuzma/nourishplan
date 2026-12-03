import { useEffect, useState } from 'react'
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
  /** Written by the app for the person, when they ticked something off. */
  is_system?: boolean
}

type LooseClient = { from: (table: string) => ReturnType<typeof supabase.from> }

/** The household's notes, newest first; looked at again every minute for what someone else wrote. */
/** How long one of the app's own notes stays on the board. */
const SYSTEM_NOTE_DAYS = 3

function useHouseholdNotes(householdId: string | undefined) {
  return useQuery({
    queryKey: ['household-notes', householdId],
    refetchInterval: 60000,
    queryFn: async (): Promise<Note[]> => {
      // The table is newer than the generated types
      const { data, error } = await (supabase as unknown as LooseClient)
        .from('household_notes')
        .select('id, written_by, body, created_at, is_system')
        .eq('household_id', householdId!)
        .order('created_at', { ascending: false })
        .limit(30)
      if (error) throw error
      // The app's own notes (a thaw ticked off, a day closed) are news for a few days, then drop off
      // the board by themselves. Notes people write stay until someone clears them.
      const keepSince = new Date(Date.now() - SYSTEM_NOTE_DAYS * 86400000).toISOString()
      return ((data ?? []) as unknown as Note[]).filter(note => !note.is_system || note.created_at >= keepSince)
    },
    enabled: !!householdId,
  })
}

const SEEN_KEY = 'notes-seen-at'

/**
 * A small flag at the top of the Today page when someone else has left a
 * note this device has not dismissed yet: who, and what it says. "Got it"
 * puts it away; the note itself stays on the board.
 */
export function NewNotesFlag() {
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const { data: members = [] } = useHouseholdMembers()
  const { data: notes = [] } = useHouseholdNotes(membership?.household_id)
  const [seenAt, setSeenAt] = useState(() => {
    try { return localStorage.getItem(SEEN_KEY) ?? '' } catch { return '' }
  })
  // Several new notes take turns in the flag, a few seconds each
  const [turn, setTurn] = useState(0)
  const freshCount = session ? notes.filter(note => note.written_by !== session.user.id && note.created_at > seenAt).length : 0
  useEffect(() => {
    if (freshCount < 2) return
    const id = window.setInterval(() => setTurn(current => current + 1), 5000)
    return () => window.clearInterval(id)
  }, [freshCount])
  if (!session) return null
  // Oldest first, so they read in the order they were left
  const fresh = notes.filter(note => note.written_by !== session.user.id && note.created_at > seenAt).reverse()
  if (fresh.length === 0) return null
  const position = turn % fresh.length
  const dismiss = () => {
    const now = new Date().toISOString()
    try { localStorage.setItem(SEEN_KEY, now) } catch { /* shown again next time */ }
    setSeenAt(now)
    setTurn(0)
  }
  return (
    <div data-testid="new-notes-flag" role="status" className="flex items-center justify-between gap-3" style={{ margin: '10px 0', padding: '8px 12px', border: '1px solid var(--rule-c)', borderLeft: '3px solid var(--tomato)' }}>
      {/* Every new note is laid out in the same spot, only the one whose turn it is showing: the box is
          as tall as the longest of them, so the page does not move as they change. Tapping moves on. */}
      <div style={{ overflow: 'hidden', minWidth: 0, flex: 1, display: 'grid', alignItems: 'center' }} onClick={() => fresh.length > 1 && setTurn(current => current + 1)}>
        {fresh.map((note, index) => {
          const noteAuthor = members.find(member => member.user_id === note.written_by)?.profiles?.display_name ?? 'Someone'
          const isShown = index === position
          return (
            <p
              key={isShown ? `${note.id}:shown` : note.id}
              aria-hidden={!isShown}
              className={isShown && fresh.length > 1 ? 'note-roll' : undefined}
              style={{ gridArea: '1 / 1', fontSize: 14, overflowWrap: 'anywhere', visibility: isShown ? 'visible' : 'hidden', cursor: fresh.length > 1 ? 'pointer' : undefined }}
            >
              <span className="mono" style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--tomato)', marginRight: 8 }}>
                {fresh.length > 1 ? `${index + 1} of ${fresh.length} · ` : ''}{note.is_system ? 'Done' : `Note from ${noteAuthor}`}
              </span>
              {note.is_system ? `${noteAuthor} ` : ''}{note.body.length > 140 ? `${note.body.slice(0, 140)}…` : note.body}
            </p>
          )
        })}
      </div>
      <button type="button" className="btn btn-sm" onClick={dismiss} style={{ flexShrink: 0 }}>Got it</button>
    </div>
  )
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

  const { data: notes = [] } = useHouseholdNotes(householdId)

  const write = useMutation({
    mutationFn: async (body: string) => {
      const { error } = await (supabase as unknown as LooseClient)
        .from('household_notes')
        .insert({ household_id: householdId!, written_by: session!.user.id, body } as never)
      if (error) throw error
    },
    onSuccess: () => { setText(''); queryClient.invalidateQueries({ queryKey }) },
  })
  const clear = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as unknown as LooseClient)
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
            <p style={{ fontSize: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: note.is_system ? 'var(--ink-dim)' : undefined }}>
              {note.is_system ? `${nameOf(note.written_by)} ` : ''}{note.body}
            </p>
            <p style={{ fontSize: 12, color: 'var(--ink-soft)' }}>{note.is_system ? 'system' : nameOf(note.written_by)} · {when(note.created_at)}</p>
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
