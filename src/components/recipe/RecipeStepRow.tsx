import { useState } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { RecipeStep } from '../../types/database'

interface RecipeStepRowProps {
  step: RecipeStep
  index: number
  onChange: (patch: Partial<RecipeStep>) => void
  onDelete: () => void
  /** Asks the recipe helper to reword this step to be done another way */
  onAskOtherWay?: (how: string) => void
}

export function RecipeStepRow({ step, index, onChange, onDelete, onAskOtherWay }: RecipeStepRowProps) {
  const [asking, setAsking] = useState(false)
  const [how, setHow] = useState('')
  // The step as it is being typed: saved when the box is left, so the cursor stays where it is
  const [draft, setDraft] = useState<string | null>(null)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: step.id })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  }

  function ask() {
    if (!onAskOtherWay || !how.trim()) return
    onAskOtherWay(how.trim())
    setAsking(false)
    setHow('')
  }

  return (
    <div ref={setNodeRef} style={style}>
    <div className="flex items-start gap-2 py-2 px-1">
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="text-text/30 cursor-grab touch-none pt-2"
        aria-label={`Drag to reorder step ${index + 1}`}
        title="Drag to reorder"
      >
        <svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor" aria-hidden="true">
          <circle cx="3" cy="3" r="1.5" /><circle cx="9" cy="3" r="1.5" />
          <circle cx="3" cy="8" r="1.5" /><circle cx="9" cy="8" r="1.5" />
          <circle cx="3" cy="13" r="1.5" /><circle cx="9" cy="13" r="1.5" />
        </svg>
      </button>
      <span className="text-xs text-text/40 font-sans w-6 pt-2 tabular-nums">{index + 1}</span>
      <textarea
        value={draft ?? step.text}
        onFocus={() => setDraft(step.text)}
        onChange={e => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== null && draft !== step.text) onChange({ text: draft })
          setDraft(null)
        }}
        rows={2}
        placeholder="Describe the step"
        aria-label={`Step ${index + 1}`}
        className="flex-1 resize-y bg-background border border-accent/20 rounded-[--radius-btn] px-3 py-2 text-sm font-sans text-text focus:outline-none focus:ring-2 focus:ring-primary/40"
      />
      <div className="flex items-center gap-1 shrink-0">
        <input
          type="number"
          min="0"
          step="1"
          value={step.duration_minutes}
          onChange={e => onChange({ duration_minutes: Math.max(0, Number(e.target.value) || 0) })}
          className="w-16 bg-background border border-accent/20 rounded-[--radius-btn] px-2 py-2 text-sm font-sans text-right text-text focus:outline-none focus:ring-2 focus:ring-primary/40"
          aria-label={`Duration for step ${index + 1} in minutes`}
        />
        <span className="text-xs text-text/50 font-sans">min</span>
      </div>
      <button
        type="button"
        onClick={() => onChange({ is_active: !step.is_active })}
        className={`shrink-0 px-2 py-1 rounded-full text-xs font-medium font-sans ${step.is_active ? 'bg-accent/10 text-accent' : 'bg-primary/10 text-primary'}`}
        aria-label={step.is_active ? 'Mark step as passive wait' : 'Mark step as hands-on'}
      >
        {step.is_active ? 'Active' : 'Passive'}
      </button>
      <button
        type="button"
        onClick={onDelete}
        className="shrink-0 text-text/30 hover:text-red-500 p-1"
        aria-label={`Delete step ${index + 1}`}
        title="Delete step"
      >
        ×
      </button>
    </div>
    {onAskOtherWay && (
      <div className="pl-14 pr-1 -mt-1 pb-1 text-xs font-sans">
        {asking ? (
          <div className="flex gap-2 items-center">
            <input
              type="text"
              value={how}
              onChange={e => setHow(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') ask() }}
              maxLength={100}
              autoFocus
              placeholder="How instead? e.g. with the cheese grater"
              aria-label={`Step ${index + 1}: how instead`}
              className="flex-1 min-w-0 bg-background border border-accent/20 rounded-[--radius-btn] px-2 py-1 text-xs text-text"
            />
            <button type="button" onClick={ask} disabled={!how.trim()} className="text-primary underline disabled:opacity-40">Ask</button>
            <button type="button" onClick={() => { setAsking(false); setHow('') }} className="text-text/50">Cancel</button>
          </div>
        ) : (
          <button type="button" onClick={() => setAsking(true)} className="text-text/50 hover:text-primary underline" data-testid="step-other-way">
            Another way
          </button>
        )}
      </div>
    )}
    </div>
  )
}
