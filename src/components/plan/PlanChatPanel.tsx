import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAssignSlot } from '../../hooks/useMealPlan'
import { useAssignInventoryItem } from '../../hooks/useAssignInventoryItem'
import { useGetOrCreateMealForRecipe } from '../../hooks/useMeals'
import { usePlanChatMessages, useSendPlanChat, type PlanChatChange } from '../../hooks/usePlanChat'
import { DEFAULT_SLOTS } from '../../utils/mealPlan'
import { slotLabel } from '../../utils/slotStates'

interface PlanChatPanelProps {
  planId: string
  weekStart: string
  /** How many times each slot's recipe is made, as the plan portions it, so amounts for the week can be answered */
  cookScaleBySlotId?: Map<string, number>
  onClose: () => void
}

const EXAMPLE_PROMPTS = [
  'Swap Tuesday dinner for something lighter',
  'Which dinner this week has the most protein?',
  'Move Friday dinner to Wednesday',
]

function changeKey(messageId: string, change: PlanChatChange): string {
  return `${messageId}:${change.day_index}:${change.slot_name}`
}

/**
 * A conversation about the week's plan. The planner answers in plain words and
 * may suggest specific slot changes; nothing on the plan changes until one is
 * accepted here.
 */
// A ready question: the always-on-hand basics the week's meals take as in the house, and the swaps made
const BASICS_AND_SWAPS_QUESTION = 'Which always-on-hand basics do this week\'s meals use, and what swaps were made?'

export function PlanChatPanel({ planId, weekStart, cookScaleBySlotId, onClose }: PlanChatPanelProps) {
  const { data: messages = [] } = usePlanChatMessages(planId)
  const sendChat = useSendPlanChat()
  const assignSlot = useAssignSlot()
  const assignInventoryItem = useAssignInventoryItem(weekStart)
  const mealForRecipe = useGetOrCreateMealForRecipe()
  const [draft, setDraft] = useState('')
  const [sendError, setSendError] = useState<string | null>(null)
  const [accepted, setAccepted] = useState<Set<string>>(new Set())
  const [failed, setFailed] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  // The message box is ready to type in when the panel opens, and again after each reply
  // (it is turned off while a reply is coming, which loses the cursor)
  const draftRef = useRef<HTMLTextAreaElement>(null)
  const waiting = sendChat.isPending
  useEffect(() => {
    if (!waiting) draftRef.current?.focus()
  }, [waiting])

  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [messages.length, sendChat.isPending])

  async function send(asked?: string) {
    const message = (asked ?? draft).trim()
    if (!message || sendChat.isPending) return
    setSendError(null)
    try {
      await sendChat.mutateAsync({ planId, message, cookScales: cookScaleBySlotId ? Object.fromEntries(cookScaleBySlotId) : undefined })
      if (!asked) setDraft('')
    } catch (err) {
      setSendError(err instanceof Error && err.message ? err.message : 'The planner could not answer just now. Try again in a moment.')
    }
  }

  async function applyChange(messageId: string, change: PlanChatChange) {
    const key = changeKey(messageId, change)
    setFailed(prev => { const next = new Set(prev); next.delete(key); return next })
    try {
      const slotOrder = DEFAULT_SLOTS.indexOf(change.slot_name as typeof DEFAULT_SLOTS[number])
      const slot = {
        planId,
        dayIndex: change.day_index,
        slotName: change.slot_name,
        slotOrder: slotOrder >= 0 ? slotOrder : DEFAULT_SLOTS.length,
        isOverride: true,
      }
      if (change.inventory_item_id) {
        await assignInventoryItem.mutateAsync({ ...slot, inventoryItemId: change.inventory_item_id })
      } else {
        if (!change.recipe_id) throw new Error('The change names nothing to put in the slot')
        const newMealId = await mealForRecipe.mutateAsync(change.recipe_id)
        await assignSlot.mutateAsync({ ...slot, mealId: newMealId })
      }
      setAccepted(prev => new Set(prev).add(key))
    } catch {
      setFailed(prev => new Set(prev).add(key))
    }
  }

  async function accept(messageId: string, changes: PlanChatChange[]) {
    if (saving) return
    setSaving(true)
    // One at a time: a "move" is two changes that belong together
    for (const change of changes) {
      if (accepted.has(changeKey(messageId, change))) continue
      await applyChange(messageId, change)
    }
    setSaving(false)
  }
  // On a wide screen the page makes room for the panel, so nothing sits under it
  useEffect(() => {
    document.body.classList.add('side-panel-open')
    return () => document.body.classList.remove('side-panel-open')
  }, [])


  return createPortal(
    <div className="fixed inset-0 z-50 pointer-events-none" role="dialog" aria-label="Talk the week through">
      <div className="fixed inset-x-0 bottom-0 max-h-[80vh] rounded-t-2xl md:inset-x-auto md:right-0 md:top-0 md:bottom-0 md:w-[380px] md:max-h-none md:rounded-none bg-surface shadow-2xl border border-accent/20 flex flex-col pointer-events-auto font-sans">
        <div className="flex items-center justify-between px-4 py-3 border-b border-accent/20">
          <h3 className="font-semibold text-text">Talk it through</h3>
          <button onClick={onClose} aria-label="Close chat" className="text-text/40 hover:text-text transition-colors text-xl leading-none">&times;</button>
        </div>

        <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto px-4 py-3 flex flex-col gap-3">
          {messages.length === 0 && !sendChat.isPending && (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-text/60">
                Ask for a change to this week in your own words, or ask a question about a meal. For example:
              </p>
              {EXAMPLE_PROMPTS.map(prompt => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => setDraft(prompt)}
                  className="w-full text-left px-3 py-2 rounded-lg border border-accent/30 bg-surface hover:bg-primary/5 text-sm text-text transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {messages.map(message => {
            const pending = message.changes.filter(change => !accepted.has(changeKey(message.id, change)))
            return message.role === 'user' ? (
              <div key={message.id} className="self-end max-w-[85%] px-3 py-2 rounded-2xl bg-primary/10 text-sm text-text whitespace-pre-wrap">
                {message.content}
              </div>
            ) : (
              <div key={message.id} className="self-start max-w-[95%] flex flex-col gap-2">
                <div className="px-3 py-2 rounded-2xl border border-accent/20 text-sm text-text whitespace-pre-wrap">
                  {message.content}
                </div>
                {message.changes.map(change => {
                  const key = changeKey(message.id, change)
                  return (
                    <div key={key} className="px-3 py-2 rounded-lg border border-accent/30 bg-surface text-sm text-text" data-testid="plan-chat-change">
                      <span className="block">
                        {slotLabel(weekStart, change.day_index, change.slot_name)}: {change.current_meal ?? 'empty'} → {change.inventory_item_id ? change.item_name : change.recipe_name}
                      </span>
                      {change.calories != null && (
                        <span className="block text-xs text-text/50">
                          {change.calories} kcal · P {change.protein ?? 0}g
                        </span>
                      )}
                      {change.reason && <span className="block text-xs text-text/60 mt-1">{change.reason}</span>}
                      {accepted.has(key) ? (
                        <p className="text-xs text-text/60 mt-2">Added to the plan</p>
                      ) : (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => accept(message.id, [change])}
                          className="btn btn-sm mt-2"
                        >
                          Accept
                        </button>
                      )}
                      {failed.has(key) && (
                        <p role="alert" className="text-xs text-red-600 mt-1">That change could not be saved. Try again.</p>
                      )}
                    </div>
                  )
                })}
                {message.changes.length >= 2 && pending.length > 0 && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => accept(message.id, message.changes)}
                    className="btn btn-sm self-start"
                  >
                    Accept all
                  </button>
                )}
              </div>
            )
          })}

          {sendChat.isPending && <p className="self-start text-sm text-text/60">Thinking…</p>}
        </div>

        <div className="px-4 py-3 border-t border-accent/20 flex flex-col gap-2">
          {sendError && <p role="alert" className="text-xs text-red-600">{sendError}</p>}
          <div className="flex items-end gap-2">
            <textarea
              ref={draftRef}
              value={draft}
              onChange={e => setDraft(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  send()
                }
              }}
              aria-label="Message"
              maxLength={1000}
              rows={2}
              disabled={sendChat.isPending}
              placeholder="What would you like to change?"
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-accent/20 bg-transparent text-text resize-none disabled:opacity-60"
            />
            <button
              type="button"
              onClick={() => send()}
              disabled={sendChat.isPending || !draft.trim()}
              className="btn btn-sm"
            >
              Send
            </button>
          </div>
          <button
            type="button"
            className="btn btn-sm self-start"
            disabled={sendChat.isPending}
            onClick={() => send(BASICS_AND_SWAPS_QUESTION)}
          >
            Basics and swaps this week
          </button>
          <p className="text-xs text-text/50">Nothing changes on the plan until you accept it.</p>
        </div>
      </div>
    </div>,
    document.body,
  )
}
