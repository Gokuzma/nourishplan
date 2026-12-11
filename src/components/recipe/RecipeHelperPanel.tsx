import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useInventoryItems } from '../../hooks/useInventory'
import { useRecipes } from '../../hooks/useRecipes'
import {
  useRecipeChatMessages,
  useResetRecipeChat,
  useSaveRecipeDraft,
  useSendRecipeChat,
  type RecipeDraft,
} from '../../hooks/useRecipeChat'
import { formatIngredientQuantity } from '../../utils/ingredientDisplay'

interface RecipeHelperPanelProps {
  onClose: () => void
}

const EXAMPLE_PROMPTS = [
  'Three dinners from what we have, with as little shopping as possible',
  'A slow cooker meal that uses up what expires soonest',
  'Two packed lunches the kids will eat',
]

// Drafts saved since the app was opened, by draft key, with the id of the
// recipe each became. Kept outside the panel so a draft stays marked saved
// when the panel is closed and opened again.
const savedDrafts = new Map<string, string>()

function draftKey(messageId: string, index: number): string {
  return `${messageId}:${index}`
}

function DraftCard({
  draft,
  haveNames,
  savedRecipeId,
  saving,
  busy,
  failed,
  onSave,
}: {
  draft: RecipeDraft
  haveNames: Set<string>
  savedRecipeId: string | undefined
  saving: boolean
  busy: boolean
  failed: boolean
  onSave: () => void
}) {
  const [showSteps, setShowSteps] = useState(false)

  return (
    <div className="px-3 py-2 rounded-lg border border-accent/30 bg-surface text-sm text-text" data-testid="recipe-helper-draft">
      <span className="block font-semibold">{draft.name}</span>
      {draft.description && <span className="block text-xs text-text/60 mt-0.5">{draft.description}</span>}
      <span className="block text-xs text-text/50 mt-0.5">
        Serves {draft.servings} · {draft.slot}
      </span>
      <ul className="mt-2">
        {draft.ingredients.map((ingredient, index) => {
          const have = haveNames.has(ingredient.name.trim().toLowerCase())
          return (
            <li key={index} className="flex items-baseline justify-between gap-2 py-0.5">
              <span>
                {ingredient.name}
                <span className="text-xs text-text/50"> · {have ? 'have it' : 'to buy'}</span>
              </span>
              <span className="text-xs text-text/60 shrink-0">{formatIngredientQuantity(ingredient).text}</span>
            </li>
          )
        })}
      </ul>
      {draft.instructions && (
        <button
          type="button"
          onClick={() => setShowSteps(shown => !shown)}
          aria-expanded={showSteps}
          className="mt-2 text-xs text-text/60 underline"
        >
          {showSteps ? 'Hide steps' : 'Show steps'}
        </button>
      )}
      {showSteps && <p className="mt-1 text-xs text-text/80 whitespace-pre-wrap">{draft.instructions}</p>}
      {savedRecipeId ? (
        <p className="text-xs text-text/60 mt-2">
          Saved.{' '}
          <Link to={`/recipes/${savedRecipeId}`} className="underline">Open the recipe</Link>
        </p>
      ) : (
        <button type="button" disabled={busy} onClick={onSave} className="btn btn-sm mt-2 block">
          {saving ? 'Saving…' : 'Save to my recipes'}
        </button>
      )}
      {failed && <p role="alert" className="text-xs text-red-600 mt-1">That recipe could not be saved. Try again.</p>}
    </div>
  )
}

/**
 * A conversation about the recipes the household needs. The helper answers in
 * plain words and may draft recipes from what is in the house; a draft becomes
 * a recipe only when it is saved here.
 */
export function RecipeHelperPanel({ onClose }: RecipeHelperPanelProps) {
  const { data: messages = [], isError: loadFailed } = useRecipeChatMessages()
  const { data: inventory = [] } = useInventoryItems()
  const sendChat = useSendRecipeChat()
  const resetChat = useResetRecipeChat()
  const saveDraft = useSaveRecipeDraft()
  const [draft, setDraft] = useState('')
  const [sendError, setSendError] = useState<string | null>(null)
  const [remaining, setRemaining] = useState<number | null>(null)
  const [saved, setSaved] = useState<Map<string, string>>(() => new Map(savedDrafts))
  const [savingKey, setSavingKey] = useState<string | null>(null)
  // A draft whose name is already among the saved recipes shows as saved, so a
  // reload does not offer to save it a second time
  const { data: savedRecipes } = useRecipes()
  const savedByName = new Map((savedRecipes ?? []).map(recipe => [recipe.name.trim().toLowerCase(), recipe.id]))
  const [failed, setFailed] = useState<Set<string>>(new Set())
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

  const haveNames = new Set(
    inventory
      .filter(item => item.removed_at === null && item.quantity_remaining > 0)
      .map(item => item.food_name.trim().toLowerCase()),
  )

  async function send(text: string) {
    const message = text.trim()
    if (!message || sendChat.isPending) return
    setSendError(null)
    try {
      const answer = await sendChat.mutateAsync(message)
      setRemaining(answer.remaining)
      setDraft('')
    } catch (err) {
      setSendError(err instanceof Error && err.message ? err.message : 'The recipe helper could not answer just now. Try again in a moment.')
    }
  }

  async function startOver() {
    if (resetChat.isPending || sendChat.isPending) return
    setSendError(null)
    try {
      await resetChat.mutateAsync()
    } catch (err) {
      setSendError(err instanceof Error && err.message ? err.message : 'The conversation could not be cleared. Try again.')
    }
  }

  async function save(key: string, recipeDraft: RecipeDraft) {
    if (savingKey) return
    setSavingKey(key)
    setFailed(prev => { const next = new Set(prev); next.delete(key); return next })
    try {
      const recipe = await saveDraft.mutateAsync(recipeDraft)
      savedDrafts.set(key, recipe.id)
      setSaved(prev => new Map(prev).set(key, recipe.id))
    } catch {
      setFailed(prev => new Set(prev).add(key))
    } finally {
      setSavingKey(null)
    }
  }
  // On a wide screen the page makes room for the panel, so nothing sits under it
  useEffect(() => {
    document.body.classList.add('side-panel-open')
    return () => document.body.classList.remove('side-panel-open')
  }, [])


  return createPortal(
    <div className="fixed inset-0 z-50 pointer-events-none" role="dialog" aria-label="Recipe helper">
      <div className="fixed inset-x-0 bottom-0 max-h-[80vh] rounded-t-2xl md:inset-x-auto md:right-0 md:top-0 md:bottom-0 md:w-[380px] md:max-h-none md:rounded-none bg-surface shadow-2xl border border-accent/20 flex flex-col pointer-events-auto font-sans">
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-accent/20">
          <h3 className="font-semibold text-text">Recipe helper</h3>
          <div className="flex items-center gap-3">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={startOver}
                disabled={resetChat.isPending || sendChat.isPending}
                className="text-xs text-text/60 underline disabled:opacity-60"
              >
                Start over
              </button>
            )}
            <button onClick={onClose} aria-label="Close recipe helper" className="text-text/40 hover:text-text transition-colors text-xl leading-none">&times;</button>
          </div>
        </div>

        <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto px-4 py-3 flex flex-col gap-3">
          {loadFailed && <p role="alert" className="text-xs text-red-600">The conversation could not be loaded. Close this and try again.</p>}
          {messages.length === 0 && !sendChat.isPending && !loadFailed && (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-text/60">
                Say what you need and the helper writes recipes from what is in your inventory. Ask for changes until a recipe is right, then save it. For example:
              </p>
              {EXAMPLE_PROMPTS.map(prompt => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => send(prompt)}
                  className="w-full text-left px-3 py-2 rounded-lg border border-accent/30 bg-surface hover:bg-primary/5 text-sm text-text transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {messages.map(message => (
            message.role === 'user' ? (
              <div key={message.id} className="self-end max-w-[85%] px-3 py-2 rounded-2xl bg-primary/10 text-sm text-text whitespace-pre-wrap">
                {message.content}
              </div>
            ) : (
              <div key={message.id} className="self-start w-full max-w-[95%] flex flex-col gap-2">
                <div className="px-3 py-2 rounded-2xl border border-accent/20 text-sm text-text whitespace-pre-wrap">
                  {message.content}
                </div>
                {message.recipes.map((recipeDraft, index) => {
                  const key = draftKey(message.id, index)
                  return (
                    <DraftCard
                      key={key}
                      draft={recipeDraft}
                      haveNames={haveNames}
                      savedRecipeId={saved.get(key) ?? savedByName.get(recipeDraft.name.trim().toLowerCase())}
                      saving={savingKey === key}
                      busy={savingKey !== null}
                      failed={failed.has(key)}
                      onSave={() => save(key, recipeDraft)}
                    />
                  )
                })}
              </div>
            )
          ))}

          {sendChat.isPending && <p className="self-start text-sm text-text/60">Writing. Recipes can take a minute…</p>}
        </div>

        <div className="px-4 py-3 border-t border-accent/20 flex flex-col gap-2">
          {sendError && (
            <div className="flex items-center gap-2 flex-wrap" role="alert">
              <p className="text-xs text-red-600">{sendError}</p>
              {draft.trim() && (
                <button type="button" className="btn btn-sm" disabled={sendChat.isPending} onClick={() => send(draft)} data-testid="recipe-chat-retry">
                  Try again
                </button>
              )}
            </div>
          )}
          <div className="flex items-end gap-2">
            <textarea
              ref={draftRef}
              value={draft}
              onChange={e => setDraft(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  send(draft)
                }
              }}
              aria-label="Message"
              maxLength={1000}
              rows={2}
              disabled={sendChat.isPending}
              placeholder="What recipes do you need?"
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-accent/20 bg-transparent text-text resize-none disabled:opacity-60"
            />
            <button
              type="button"
              onClick={() => send(draft)}
              disabled={sendChat.isPending || !draft.trim()}
              className="btn btn-sm"
            >
              Send
            </button>
          </div>
          <p className="text-xs text-text/50">
            Nothing is saved until you save a recipe.
            {remaining !== null && ` ${remaining} ${remaining === 1 ? 'message' : 'messages'} left today.`}
          </p>
        </div>
      </div>
    </div>,
    document.body,
  )
}
