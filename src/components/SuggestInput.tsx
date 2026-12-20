import { useRef, useState, type CSSProperties, type InputHTMLAttributes } from 'react'
import { searchRank } from '../utils/search'

interface SuggestInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'list' | 'type'> {
  value: string
  onValueChange: (value: string) => void
  /** What can be picked: shown under the box as it is typed in, narrowed to what matches. */
  options: string[]
  /** For the box around the input, which takes the input's place in the layout (flex-1, a width). */
  wrapperClassName?: string
  wrapperStyle?: CSSProperties
}

const MAX_SHOWN = 6
// The list's tallest, and the phone's footer bar it must not fall behind
const LIST_HEIGHT = 240
const FOOTER_HEIGHT = 64

/**
 * A text box that offers its own list of suggestions underneath, to tap. A
 * phone does not show a text box's built-in list (datalist), so the page
 * draws one itself: the same on a phone and a computer. Anything can still be
 * typed; the suggestions only save typing.
 */
export function SuggestInput({ value, onValueChange, options, wrapperClassName, wrapperStyle, onFocus, onBlur, ...inputProps }: SuggestInputProps) {
  const [open, setOpen] = useState(false)
  // Opens upward when the box is too near the bottom of the screen (or the keyboard) for the list to fit under it
  const [above, setAbove] = useState(false)
  const wrapper = useRef<HTMLSpanElement>(null)
  function show() {
    const box = wrapper.current?.getBoundingClientRect()
    if (box) {
      const view = window.visualViewport
      const bottom = view ? view.offsetTop + view.height : window.innerHeight
      const below = bottom - box.bottom - FOOTER_HEIGHT
      setAbove(below < LIST_HEIGHT && box.top > below)
    }
    setOpen(true)
  }
  const typed = value.trim().toLowerCase()
  const unique = [...new Set(options.filter(Boolean))]
  // Those that start with what was typed come first, then those holding it, then near misses
  const matches = unique
    .map(option => ({ option, rank: searchRank(option, typed) }))
    .filter((entry): entry is { option: string; rank: number } => entry.rank !== null && entry.option.toLowerCase() !== typed)
    .sort((a, b) => a.rank - b.rank)
    .map(entry => entry.option)
    .slice(0, MAX_SHOWN)

  return (
    <span ref={wrapper} className={wrapperClassName} style={{ position: 'relative', display: 'block', ...wrapperStyle }}>
      <input
        {...inputProps}
        type="text"
        value={value}
        autoComplete="off"
        onChange={event => { onValueChange(event.target.value); show() }}
        onFocus={event => { show(); onFocus?.(event) }}
        // Closed a moment later, so a tap on a suggestion lands first
        onBlur={event => { window.setTimeout(() => setOpen(false), 150); onBlur?.(event) }}
      />
      {open && matches.length > 0 && (
        <span
          role="listbox"
          data-testid="suggest-list"
          data-above={above ? 'true' : undefined}
          // Above the phone's footer bar (z 40), so no suggestion is ever behind it
          style={{ position: 'absolute', left: 0, right: 0, ...(above ? { bottom: '100%' } : { top: '100%' }), zIndex: 45, display: 'block', background: 'var(--paper)', border: '1px solid var(--rule-c)', ...(above ? { borderBottom: 0 } : { borderTop: 0 }), maxHeight: LIST_HEIGHT, overflowY: 'auto' }}
        >
          {matches.map(option => (
            <button
              key={option}
              type="button"
              role="option"
              aria-selected={false}
              // Before the box loses the cursor, so the tap is not lost to the list closing
              onPointerDown={event => { event.preventDefault(); onValueChange(option); setOpen(false) }}
              onClick={event => event.preventDefault()}
              style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 10px', fontSize: 14, color: 'var(--ink)', background: 'transparent', border: 0, borderTop: '1px solid var(--rule-softer)', cursor: 'pointer' }}
            >
              {option}
            </button>
          ))}
        </span>
      )}
    </span>
  )
}
