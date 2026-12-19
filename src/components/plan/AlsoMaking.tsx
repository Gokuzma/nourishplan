import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useDraggable } from '@dnd-kit/core'
import { useRecipes } from '../../hooks/useRecipes'
import {
  useAddPlanExtra,
  useRemovePlanExtra,
  useUpdatePlanExtra,
  type PlanExtraWithRecipe,
} from '../../hooks/usePlanExtras'
import { matchesSearch } from '../../utils/search'

interface AlsoMakingProps {
  planId: string
  dayIndex: number
  /** This day's entries. */
  entries: PlanExtraWithRecipe[]
  /** Whether the add form is open; it is opened from the day's "make" link beside "schedule". */
  adding: boolean
  onAddingChange: (adding: boolean) => void
  /** The plan's first day: with it, each entry can be moved to another day of the week. */
  weekStart?: string
}

const MIN_BATCHES = 0.25
const MAX_BATCHES = 20
const MAX_RECIPES_SHOWN = 6
const inputClass = 'w-full px-2 py-1.5 text-sm rounded-lg border border-accent/30 bg-transparent text-text font-sans'

/** "×1.5" for an entry's batches. */
function batchesLabel(batches: number): string {
  return `×${Number(batches.toFixed(2))}`
}

/**
 * "Also making" for one day of the plan: cooking that is not a meal (a loaf
 * of bread, cookies for an event). Each entry is a number of batches of a
 * recipe. It is no one's nutrition, the planner leaves it where it is, and
 * the grocery list buys for it until it is ticked as made.
 */
export function AlsoMaking({ planId, dayIndex, entries, adding, onAddingChange, weekStart }: AlsoMakingProps) {
  const updateExtra = useUpdatePlanExtra()
  const [editingId, setEditingId] = useState<string | null>(null)

  // A day with nothing to make takes no room
  if (entries.length === 0 && !adding) return null

  return (
    <div className="mt-3 font-sans" data-testid="also-making">
      {entries.length > 0 && (
        <div className="text-xs font-semibold text-text">Also making</div>
      )}
      {entries.map(entry => {
        const name = entry.recipes?.name ?? entry.title ?? 'Recipe'
        if (editingId === entry.id) {
          return (
            <EntryForm
              key={entry.id}
              recipeName={name}
              initialBatches={entry.batches}
              initialNote={entry.note ?? ''}
              onCancel={() => setEditingId(null)}
              onSave={async ({ batches, note }) => {
                await updateExtra.mutateAsync({ id: entry.id, updates: { batches, note } })
                setEditingId(null)
              }}
            />
          )
        }
        return <EntryRow key={entry.id} entry={entry} name={name} weekStart={weekStart} onEdit={() => setEditingId(entry.id)} />
      })}
      {adding && <AddForm planId={planId} dayIndex={dayIndex} onDone={() => onAddingChange(false)} />}
    </div>
  )
}

/** The short names of the week's days, Monday first when the week starts on a Monday. */
function weekDayNames(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, day) => {
    const date = new Date(weekStart + 'T00:00:00Z')
    date.setUTCDate(date.getUTCDate() + day)
    return date.toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
  })
}

/**
 * One thing to make: ticked when made, cooked, edited or removed. On the week grid it is
 * dragged by its handle to another day; on a phone, where one day shows at a time, it is
 * moved with the day picker.
 */
function EntryRow({ entry, name, weekStart, onEdit }: { entry: PlanExtraWithRecipe; name: string; weekStart?: string; onEdit: () => void }) {
  const updateExtra = useUpdatePlanExtra()
  const removeExtra = useRemovePlanExtra()
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `extra-${entry.id}`,
    data: { extra: entry },
  })
  const days = weekStart ? weekDayNames(weekStart) : null

  return (
    <div ref={setNodeRef} className="flex items-center gap-2 flex-wrap text-xs text-text/70 py-1" style={{ opacity: isDragging ? 0.4 : 1 }}>
      {days && (
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Drag ${name} to another day`}
          title="Drag to another day"
          className="hidden md:inline-flex items-center text-text/40 hover:text-text cursor-grab active:cursor-grabbing touch-none leading-none"
          data-testid="also-making-drag"
        >
          <svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor" aria-hidden="true">
            <circle cx="2.5" cy="2.5" r="1.3" /><circle cx="7.5" cy="2.5" r="1.3" />
            <circle cx="2.5" cy="7" r="1.3" /><circle cx="7.5" cy="7" r="1.3" />
            <circle cx="2.5" cy="11.5" r="1.3" /><circle cx="7.5" cy="11.5" r="1.3" />
          </svg>
        </button>
      )}
      <label className="flex items-center gap-1">
        <input
          type="checkbox"
          checked={!!entry.made_at}
          onChange={e => updateExtra.mutate({ id: entry.id, updates: { made_at: e.target.checked ? new Date().toISOString() : null } })}
          aria-label={`${name} made`}
        />
        Made
      </label>
      {entry.recipe_id ? (
        <>
          <span className={entry.made_at ? 'line-through' : undefined}>
            <Link to={`/recipes/${entry.recipe_id}`} className="font-semibold text-text underline">{name}</Link>{' '}
            <span className="tnum">{batchesLabel(entry.batches)}</span>
            {entry.note ? ` · ${entry.note}` : ''}
          </span>
          {!entry.made_at && (
            <Link to={`/cook/${entry.recipe_id}?source=recipe&scale=${entry.batches}`} className="text-primary underline">
              Cook
            </Link>
          )}
          <button type="button" onClick={onEdit} className="text-primary underline">
            Edit
          </button>
        </>
      ) : (
        // A plain thing to make: its words, ticked off when done
        <PlainExtraTitle entry={entry} className="font-semibold text-text" />
      )}
      {days && (
        <select
          value={entry.day_index}
          onChange={e => updateExtra.mutate({ id: entry.id, updates: { day_index: Number(e.target.value) } })}
          aria-label={`Move ${name} to another day`}
          className="md:hidden text-xs rounded border border-accent/30 bg-transparent text-text px-1 py-0.5"
        >
          {days.map((label, day) => <option key={day} value={day}>{day === entry.day_index ? label : `Move to ${label}`}</option>)}
        </select>
      )}
      <button
        type="button"
        onClick={() => removeExtra.mutate(entry.id)}
        aria-label={`Remove ${name}`}
        className="text-text/40 hover:text-text text-base leading-none"
      >
        &times;
      </button>
    </div>
  )
}

interface AddFormProps {
  planId: string
  dayIndex: number
  onDone: () => void
}

/** Picks a recipe by name from all the household's recipes, then its batches and note. */
function AddForm({ planId, dayIndex, onDone }: AddFormProps) {
  const { data: recipes } = useRecipes()
  const addExtra = useAddPlanExtra()
  const [search, setSearch] = useState('')
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null)
  // Something to make with no recipe behind it (a veggie tray): just its words
  const [plain, setPlain] = useState('')
  const [savingPlain, setSavingPlain] = useState(false)

  if (picked) {
    return (
      <EntryForm
        recipeName={picked.name}
        initialBatches={1}
        initialNote=""
        onCancel={onDone}
        onSave={async ({ batches, note }) => {
          await addExtra.mutateAsync({ planId, dayIndex, recipeId: picked.id, batches, note })
          onDone()
        }}
      />
    )
  }

  const term = search.trim().toLowerCase()
  const matches = (recipes ?? []).filter(recipe => matchesSearch(recipe.name, term))
  return (
    <div className="mt-1 flex flex-col gap-2 rounded-lg border border-accent/30 p-2">
      <input
        type="text"
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder="Search your recipes"
        aria-label="Recipe to make"
        className={inputClass}
      />
      <div className="flex flex-col">
        {matches.slice(0, MAX_RECIPES_SHOWN).map(recipe => (
          <button
            key={recipe.id}
            type="button"
            onClick={() => setPicked({ id: recipe.id, name: recipe.name })}
            className="text-sm text-text text-left py-1 hover:text-primary"
          >
            {recipe.name}
          </button>
        ))}
        {matches.length === 0 && <p className="text-xs text-text/50">No recipe with that name.</p>}
        {matches.length > MAX_RECIPES_SHOWN && (
          <p className="text-[11px] text-text/50">{matches.length - MAX_RECIPES_SHOWN} more. Type to narrow them down.</p>
        )}
      </div>
      <form
        className="flex gap-2 items-center pt-2"
        style={{ borderTop: '1px dashed var(--rule-soft)' }}
        onSubmit={async event => {
          event.preventDefault()
          const title = plain.trim()
          if (!title || savingPlain) return
          setSavingPlain(true)
          try {
            await addExtra.mutateAsync({ planId, dayIndex, recipeId: null, title, batches: 1, note: null })
            onDone()
          } catch {
            // Said under the box (addExtra.isError): the words stay to try again
          } finally {
            setSavingPlain(false)
          }
        }}
      >
        <input
          type="text"
          value={plain}
          onChange={e => setPlain(e.target.value)}
          placeholder="Or just a note, e.g. veggie tray for the recital"
          aria-label="Something to make, without a recipe"
          maxLength={120}
          className={inputClass}
        />
        <button type="submit" disabled={plain.trim() === '' || savingPlain} className="text-xs font-semibold text-white bg-primary rounded px-3 py-1.5 disabled:opacity-60 shrink-0">Add</button>
      </form>
      {addExtra.isError && <p role="alert" className="text-xs text-red-600">Could not add it. Try again.</p>}
      <div>
        <button type="button" onClick={onDone} className="text-xs text-text/60">Cancel</button>
      </div>
    </div>
  )
}

interface EntryFormProps {
  recipeName: string
  initialBatches: number
  initialNote: string
  onSave: (values: { batches: number; note: string | null }) => Promise<void>
  onCancel: () => void
}

/** The batches and the note of one entry. */
function EntryForm({ recipeName, initialBatches, initialNote, onSave, onCancel }: EntryFormProps) {
  const [batches, setBatches] = useState(String(initialBatches))
  const [note, setNote] = useState(initialNote)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    const amount = Number(batches)
    if (!(amount >= MIN_BATCHES && amount <= MAX_BATCHES)) {
      setError(`Batches must be between ${MIN_BATCHES} and ${MAX_BATCHES}.`)
      return
    }
    setError(null)
    setSaving(true)
    try {
      await onSave({ batches: amount, note: note.trim() || null })
    } catch {
      setError('Could not save. Try again.')
      setSaving(false)
    }
  }

  return (
    <div className="mt-1 flex flex-col gap-2 rounded-lg border border-accent/30 p-2">
      <div className="text-sm font-semibold text-text">{recipeName}</div>
      <label className="text-xs text-text/60 flex items-center gap-2">
        Batches
        <input
          type="number"
          step="0.25"
          min={MIN_BATCHES}
          max={MAX_BATCHES}
          inputMode="decimal"
          value={batches}
          onChange={e => setBatches(e.target.value)}
          className="w-20 px-2 py-1 text-sm rounded border border-accent/30 bg-transparent text-text"
        />
      </label>
      <input
        type="text"
        value={note}
        onChange={e => setNote(e.target.value)}
        placeholder="Note (optional), e.g. for the bake sale"
        aria-label="Note"
        maxLength={120}
        className={inputClass}
      />
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <div className="flex gap-3">
        <button type="button" onClick={save} disabled={saving} className="text-xs font-semibold text-white bg-primary rounded px-3 py-1.5 disabled:opacity-60">
          Save
        </button>
        <button type="button" onClick={onCancel} className="text-xs text-text/60">Cancel</button>
      </div>
      <p className="text-[11px] text-text/50">
        One batch is the recipe as written. It is added to the grocery list the next time the list is made, until it is ticked as made.
      </p>
    </div>
  )
}

/**
 * The words of a plain thing to make (no recipe behind it), struck through
 * once made, with a way to reword it in place. Shown on the plan and on Today.
 */
export function PlainExtraTitle({ entry, className, icons = false }: { entry: PlanExtraWithRecipe; className?: string; /** A pencil and a garbage can in place of the word Edit (Today, where there is no × to remove it). */ icons?: boolean }) {
  const updateExtra = useUpdatePlanExtra()
  const removeExtra = useRemovePlanExtra()
  const [removing, setRemoving] = useState(false)
  const [editing, setEditing] = useState(false)
  const [words, setWords] = useState(entry.title ?? '')

  if (editing) {
    return (
      <form
        className="flex items-center gap-2 flex-1 min-w-0"
        onSubmit={async event => {
          event.preventDefault()
          const title = words.trim()
          if (!title) return
          try {
            await updateExtra.mutateAsync({ id: entry.id, updates: { title } })
            setEditing(false)
          } catch {
            // The box stays open with the words in it, to try again
          }
        }}
      >
        <input type="text" value={words} onChange={e => setWords(e.target.value)} maxLength={120} autoFocus aria-label="What to make" className={inputClass} />
        <button type="submit" disabled={words.trim() === '' || updateExtra.isPending} className="text-xs font-semibold text-white bg-primary rounded px-3 py-1.5 disabled:opacity-60 shrink-0">Save</button>
        <button type="button" onClick={() => { setWords(entry.title ?? ''); setEditing(false) }} className="text-xs text-text/60 shrink-0">Cancel</button>
      </form>
    )
  }
  return (
    <>
      <span className={`${className ?? ''} ${entry.made_at ? 'line-through' : ''}`} data-testid="also-making-note">{entry.title ?? 'Something to make'}</span>
      {!icons && (
        <button type="button" onClick={() => { setWords(entry.title ?? ''); setEditing(true) }} className="text-primary underline text-xs" aria-label={`Edit ${entry.title ?? 'this'}`}>Edit</button>
      )}
      {icons && !removing && (
        <>
          <button type="button" onClick={() => { setWords(entry.title ?? ''); setEditing(true) }} className="p-1.5 text-text/40 hover:text-text transition-colors shrink-0" aria-label={`Edit ${entry.title ?? 'this'}`}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" /></svg>
          </button>
          <button type="button" onClick={() => setRemoving(true)} className="p-1.5 text-text/30 hover:text-red-400 transition-colors shrink-0" aria-label={`Remove ${entry.title ?? 'this'}`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              <path d="M10 11v6M14 11v6" />
              <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
            </svg>
          </button>
        </>
      )}
      {icons && removing && (
        <span className="flex items-center gap-2 text-xs">
          <span className="text-text/60">Remove it?</span>
          <button type="button" className="btn btn-sm" disabled={removeExtra.isPending} onClick={() => removeExtra.mutate(entry.id)}>Yes, remove</button>
          <button type="button" className="btn btn-sm" onClick={() => setRemoving(false)}>Keep it</button>
        </span>
      )}
    </>
  )
}
