import { useState } from 'react'
import { useHousehold, useMemberProfiles } from '../../hooks/useHousehold'
import { useDueChildReactions, useSaveChildReaction, type DueChildReaction } from '../../hooks/useChildReactions'
import { ChildReactionPicker } from './ChildReactionPicker'
import { REACTION_LABEL } from '../../utils/childReactions'
import { localToday } from '../../utils/localDate'
import type { ChildReaction } from '../../types/database'

/**
 * "How did Alex do?": each child's reaction to today's (and, once more,
 * yesterday's) meals. Kept apart from the star ratings, so it never changes
 * what the planner picks; it is a record for the family.
 *
 * On a child's own view (childId) it lists that child's meals all day, answered
 * ones as a short line so a note can be added or the answer changed. Elsewhere
 * (showFromHour) it appears only from that hour, and only for meals not yet
 * answered; a row answered there stays open for a note until "Done".
 */
export function ChildReactionsCard({ childId, showFromHour }: { childId?: string; showFromHour?: number }) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const { data: profiles = [] } = useMemberProfiles()
  const children = profiles.filter(profile => profile.is_child && (!childId || profile.id === childId))
  const today = localToday()

  const { data: dueRows = [] } = useDueChildReactions(householdId, children.map(child => child.id), today)
  const save = useSaveChildReaction()
  // Answered rows opened to add a note or change the answer, until "Done"
  const [open, setOpen] = useState<Set<string>>(new Set())
  // Answers picked here, shown at once while the list refreshes
  const [picked, setPicked] = useState<Record<string, ChildReaction>>({})

  const keyOf = (item: DueChildReaction) => `${item.profileId}:${item.recipeId}`
  const rows = childId ? dueRows : dueRows.filter(item => !item.saved || open.has(keyOf(item)))
  const tooEarly = showFromHour !== undefined && new Date().getHours() < showFromHour

  if (!householdId || rows.length === 0 || tooEarly) return null

  const nameOf = new Map(children.map(child => [child.id, child.name]))
  const oneChild = new Set(rows.map(item => item.profileId)).size === 1
  const heading = oneChild ? `How did ${nameOf.get(rows[0].profileId)} do?` : 'How did the kids do?'

  function setOpenFor(item: DueChildReaction, isOpen: boolean) {
    setOpen(previous => {
      const next = new Set(previous)
      if (isOpen) next.add(keyOf(item))
      else next.delete(keyOf(item))
      return next
    })
  }

  function saveAnswer(item: DueChildReaction, reaction: ChildReaction, note: string) {
    save.mutate({ householdId: householdId!, profileId: item.profileId, recipeId: item.recipeId, recipeName: item.recipeName, eatenOn: item.eatenOn, reaction, note })
  }

  function pick(item: DueChildReaction, reaction: ChildReaction, note: string) {
    saveAnswer(item, reaction, note || item.saved?.note || '')
    setPicked(previous => ({ ...previous, [keyOf(item)]: reaction }))
    // Stay open for a note; "Didn't have it" puts the meal away
    setOpenFor(item, reaction !== 'skipped')
  }

  function saveNote(item: DueChildReaction, note: string) {
    const reaction = picked[keyOf(item)] ?? item.saved?.reaction
    if (!reaction) return
    saveAnswer(item, reaction, note)
  }

  return (
    <div className="bg-secondary rounded-[--radius-card] border border-accent/30 p-4 mt-3" data-testid="child-reactions-card">
      <h3 className="text-base font-semibold text-text">{heading}</h3>
      <p className="text-xs text-text/60 mb-2">Just for your records: this doesn&apos;t change the meal plan.</p>
      <div className="divide-y divide-secondary/50">
        {rows.map(item => {
          const childName = nameOf.get(item.profileId) ?? 'Child'
          const current = picked[keyOf(item)] ?? item.saved?.reaction
          const title = (
            <span className="text-sm font-medium text-text">
              {!oneChild && <span className="text-text/60 font-normal">{childName} · </span>}
              {item.recipeName}
              {item.eatenOn !== today && (
                <span className="ml-2 text-xs font-normal text-text/60">yesterday</span>
              )}
            </span>
          )

          if (item.saved && !open.has(keyOf(item))) {
            return (
              <div key={keyOf(item)} className="py-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                {title}
                <span className="text-sm text-text/70">· {REACTION_LABEL[item.saved.reaction]}</span>
                {item.saved.note && <span className="text-sm text-text/60 italic">“{item.saved.note}”</span>}
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpenFor(item, true)}>
                  {item.saved.note ? 'edit note' : '+ note'}
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpenFor(item, true)}>
                  change
                </button>
              </div>
            )
          }

          return (
            <div key={keyOf(item)} className="py-2 flex flex-col gap-1">
              {title}
              <ChildReactionPicker
                label={`${childName}, ${item.recipeName}`}
                allowSkip
                current={current}
                currentNote={item.saved?.note}
                noteOpenAtStart={!!item.saved}
                disabled={save.isPending}
                onPick={(reaction, note) => pick(item, reaction, note)}
                onSaveNote={note => saveNote(item, note)}
                onDone={() => setOpenFor(item, false)}
              />
            </div>
          )
        })}
      </div>
      {save.isError && <p className="text-xs text-red-600 mt-2">That could not be saved. Try again.</p>}
    </div>
  )
}
