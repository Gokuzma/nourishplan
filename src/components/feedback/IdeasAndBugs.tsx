import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '../../hooks/useAuth'
import { useSaveFeedbackNote, type FeedbackKind } from '../../hooks/useFeedbackNotes'
import { Icon } from '../Icon'

const BODY_MAX = 4000

/**
 * The ideas and bugs log: a small button on every signed-in screen that opens
 * a form for a bug or an idea. Mounted once in App and portaled to body. The
 * button sits under the z-50 pop-ups so it never covers their content; the
 * form opens above everything.
 */
export function IdeasAndBugs() {
  const { session } = useAuth()
  const saveNote = useSaveFeedbackNote()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<FeedbackKind>('bug')
  const [text, setText] = useState('')
  const [justSaved, setJustSaved] = useState(false)

  if (!session) return null

  function close() {
    setOpen(false)
    setJustSaved(false)
    saveNote.reset()
  }

  async function save() {
    const body = text.trim()
    if (!body) return
    setJustSaved(false)
    try {
      await saveNote.mutateAsync({ kind, body })
    } catch {
      return
    }
    setText('')
    setJustSaved(true)
  }

  const kindClass = (k: FeedbackKind) =>
    `flex-1 text-center px-3 py-1.5 text-sm font-sans cursor-pointer transition-colors ${
      kind === k ? 'bg-primary text-white' : 'text-text/60 hover:text-text'
    }`

  return createPortal(
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Log a bug or idea"
        title="Log a bug or idea"
        className="fixed right-3 bottom-[132px] md:bottom-20 z-40 w-10 h-10 rounded-full bg-surface border border-accent/40 text-text/70 shadow-md flex items-center justify-center hover:text-primary hover:border-primary transition-colors print:hidden"
      >
        <Icon name="bulb" size={20} />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-start sm:items-center justify-center p-3 pt-12"
          onKeyDown={e => { if (e.key === 'Escape') close() }}
        >
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={close} />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ideas-bugs-title"
            className="relative bg-surface rounded-2xl shadow-xl w-full sm:max-w-sm p-4 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between">
              <h3 id="ideas-bugs-title" className="font-semibold text-text font-sans">Log a bug or idea</h3>
              <button
                type="button"
                onClick={close}
                aria-label="Close"
                className="text-text/40 hover:text-text transition-colors text-xl leading-none"
              >
                &times;
              </button>
            </div>
            <p className="text-xs text-text/50 font-sans">
              Write what you saw or what you want. The app adds the screen you are on.
            </p>

            <div role="radiogroup" aria-label="Kind" className="flex border border-accent/30 rounded-lg overflow-hidden">
              {(['bug', 'idea'] as const).map(k => (
                <label key={k} className={kindClass(k)}>
                  <input
                    type="radio"
                    name="feedback-kind"
                    value={k}
                    checked={kind === k}
                    onChange={() => setKind(k)}
                    className="sr-only"
                  />
                  {k === 'bug' ? 'Bug' : 'Idea'}
                </label>
              ))}
            </div>

            <textarea
              aria-label="Note"
              value={text}
              onChange={e => { setText(e.target.value.slice(0, BODY_MAX)); setJustSaved(false) }}
              rows={5}
              autoFocus
              placeholder="What happened, or what do you want?"
              className="w-full px-3 py-2 text-sm rounded-lg border border-accent/20 bg-transparent text-text font-sans resize-y"
            />

            {justSaved && (
              <p role="status" className="text-xs text-primary font-sans">Note saved. Write another, or close.</p>
            )}
            {saveNote.isError && (
              <p role="alert" className="text-xs text-red-600 font-sans">
                The note was not saved. Check your connection and try again.
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={close}
                className="rounded-[--radius-btn] px-4 py-2 text-sm text-text/60 hover:text-text transition-colors"
              >
                Close
              </button>
              <button
                type="button"
                onClick={save}
                disabled={!text.trim() || saveNote.isPending}
                className="rounded-[--radius-btn] bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-50 transition-colors"
              >
                {saveNote.isPending ? 'Saving…' : 'Save note'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>,
    document.body,
  )
}
