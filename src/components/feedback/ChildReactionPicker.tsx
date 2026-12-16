import { useState } from 'react'
import { REACTION_CHOICES } from '../../utils/childReactions'
import type { ChildReaction } from '../../types/database'

interface ChildReactionPickerProps {
  /** Who and what is being marked, for screen readers ("Alex, Chicken Pot Pie"). */
  label: string
  onPick: (reaction: ChildReaction, note: string) => void
  /** The answer already saved for this day, shown picked. */
  current?: ChildReaction | null
  /** Offers "Didn't have it", which clears the question without counting the meal. */
  allowSkip?: boolean
  disabled?: boolean
}

/** Loved it / ate some / wouldn't eat it, with an optional note given before picking. */
export function ChildReactionPicker({ label, onPick, current, allowSkip, disabled }: ChildReactionPickerProps) {
  const [noteOpen, setNoteOpen] = useState(false)
  const [note, setNote] = useState('')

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
            onClick={() => onPick(choice.value, note)}
          >
            {choice.label}
          </button>
        ))}
        {allowSkip && (
          <button type="button" disabled={disabled} className="btn btn-sm btn-ghost" onClick={() => onPick('skipped', '')}>
            Didn&apos;t have it
          </button>
        )}
        {!noteOpen && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setNoteOpen(true)}>
            + note
          </button>
        )}
      </div>
      {noteOpen && (
        <input
          type="text"
          value={note}
          onChange={event => setNote(event.target.value)}
          maxLength={500}
          placeholder="Optional note, e.g. ate the chicken, left the peas"
          aria-label={`Note about ${label}`}
          className="w-full border border-accent/30 rounded px-2 py-1 text-sm bg-background text-text"
        />
      )}
    </div>
  )
}
