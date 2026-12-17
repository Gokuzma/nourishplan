import { useState } from 'react'
import { REACTION_CHOICES } from '../../utils/childReactions'
import type { ChildReaction } from '../../types/database'

interface ChildReactionPickerProps {
  /** Who and what is being marked, for screen readers ("Alex, Chicken Pot Pie"). */
  label: string
  onPick: (reaction: ChildReaction, note: string) => void
  /** Saves a note on the answer already picked. */
  onSaveNote: (note: string) => void
  /** The answer already saved for this day, shown picked. */
  current?: ChildReaction | null
  /** The note already saved with it. */
  currentNote?: string | null
  /** Offers "Didn't have it", which clears the question without counting the meal. */
  allowSkip?: boolean
  /** Opens with the note box showing. */
  noteOpenAtStart?: boolean
  /** Shown once an answer is picked, to put the row away. */
  onDone?: () => void
  disabled?: boolean
}

/**
 * Loved it / ate some / wouldn't eat it. Picking saves at once; a note can be
 * written before picking or added after, and is saved with "Save note".
 */
export function ChildReactionPicker({ label, onPick, onSaveNote, current, currentNote, noteOpenAtStart, allowSkip, onDone, disabled }: ChildReactionPickerProps) {
  const [noteOpen, setNoteOpen] = useState(!!noteOpenAtStart)
  const [note, setNote] = useState(currentNote ?? '')
  const savedNote = (currentNote ?? '').trim()
  const picked = !!current && current !== 'skipped'
  const noteChanged = note.trim() !== savedNote

  function pick(reaction: ChildReaction) {
    onPick(reaction, note)
    // After an answer, offer the note straight away
    if (reaction !== 'skipped') setNoteOpen(true)
  }

  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label={`How ${label} went`} className="flex flex-wrap items-center gap-2">
        {REACTION_CHOICES.map(choice => (
          <button
            key={choice.value}
            type="button"
            disabled={disabled}
            aria-pressed={current === choice.value}
            className={`btn btn-sm ${current === choice.value ? 'btn-primary' : ''}`}
            onClick={() => pick(choice.value)}
          >
            {choice.label}
          </button>
        ))}
        {allowSkip && !picked && (
          <button type="button" disabled={disabled} className="btn btn-sm btn-ghost" onClick={() => pick('skipped')}>
            Didn&apos;t have it
          </button>
        )}
        {!noteOpen && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setNoteOpen(true)}>
            {savedNote ? 'edit note' : '+ note'}
          </button>
        )}
        {picked && onDone && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={onDone}>
            Done
          </button>
        )}
      </div>
      {noteOpen && (
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={note}
            onChange={event => setNote(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && picked && noteChanged) onSaveNote(note)
            }}
            maxLength={500}
            placeholder="Optional note, e.g. ate the chicken, left the peas"
            aria-label={`Note about ${label}`}
            className="flex-1 min-w-0 border border-accent/30 rounded px-2 py-1 text-base bg-background text-text"
          />
          {picked && (
            <button type="button" disabled={disabled || !noteChanged} className="btn btn-sm" onClick={() => onSaveNote(note)}>
              {noteChanged || !savedNote ? 'Save note' : 'Saved'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
