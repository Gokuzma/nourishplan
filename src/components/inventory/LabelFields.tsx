import { useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { readTurning } from '../../utils/receiptImage'
import { MICRO_FIELDS } from '../../utils/microFields'
import { SERVING_SIZE_UNITS, applyReadLabel, type ReadLabel, type ServingSizeUnit, type ServingText } from '../../utils/labelFields'

const SERVING_NUTRIENTS: { key: 'calories' | 'protein' | 'carbs' | 'fat'; label: string }[] = [
  { key: 'calories', label: 'Calories' },
  { key: 'protein', label: 'Protein (g)' },
  { key: 'carbs', label: 'Carbs (g)' },
  { key: 'fat', label: 'Fat (g)' },
]
const MORE_NUTRIENTS: { key: 'fiber' | 'sugar' | 'sodium'; label: string }[] = [
  { key: 'fiber', label: 'Fibre (g)' },
  { key: 'sugar', label: 'Sugar (g)' },
  { key: 'sodium', label: 'Sodium (mg)' },
]

const inputClass = 'w-full rounded-[--radius-btn] border border-secondary bg-background px-3 py-2 text-sm text-text focus:outline-none focus:border-primary'

interface LabelFieldsProps {
  serving: ServingText
  onServingChange: (serving: ServingText) => void
  micros: Record<string, string>
  onMicrosChange: (micros: Record<string, string>) => void
  /** Kept by count: the servings in one package can be given. */
  counted: boolean
  /** The size of one package, for working out the servings in it. */
  packSize: number | null
  /** The serving's size as worked out, in g or ml, for offering a piece weight. */
  servingGrams: number | null
  pieceGrams?: number | ''
  onPieceGrams?: (grams: number) => void
  previewRows: [string, string][] | null
  /** Told what the picture showed besides the label (its name and brand). */
  onRead?: (read: ReadLabel) => void
}

// The nutrition boxes of a label, as the package gives them per serving, with
// a reader for a photo or screenshot of the Nutrition Facts and a preview.
export function LabelFields({ serving, onServingChange, micros, onMicrosChange, counted, packSize, servingGrams, pieceGrams, onPieceGrams, previewRows, onRead }: LabelFieldsProps) {
  const pictureInput = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)
  const [readNote, setReadNote] = useState<string | null>(null)
  const [readError, setReadError] = useState<string | null>(null)

  async function readPicture(files: File[]) {
    if (files.length === 0) return
    setReadNote(null)
    setReadError(null)
    setReading(true)
    try {
      let failure = 'Could not read that picture.'
      // A label read with no calories, kept in case no turn reads more
      let partly: ReadLabel | null = null
      // A photo on its side is tried again, turned
      const read = await readTurning(files.slice(0, 2), async images => {
        const { data, error } = await supabase.functions.invoke('read-nutrition-label', { body: { images } })
        if (error) throw error
        if (!data?.success) {
          if (data?.error) failure = data.error
          return null
        }
        if ((data.food as ReadLabel).calories == null) {
          partly = partly ?? (data.food as ReadLabel)
          return null
        }
        return data.food as ReadLabel
      }) ?? partly
      if (!read) throw new Error(failure)
      const filled = applyReadLabel(serving, micros, read)
      onServingChange(filled.serving)
      onMicrosChange(filled.micros)
      onRead?.(read)
      const missing = [
        read.serving_size == null ? 'the serving size' : null,
        read.calories == null ? 'calories' : null,
        read.protein_g == null ? 'protein' : null,
        read.fat_g == null ? 'fat' : null,
        read.carbs_g == null ? 'carbs' : null,
      ].filter(Boolean)
      setReadNote(missing.length > 0
        ? `Read from the picture. It did not show ${missing.join(', ')}: fill those in. Check the rest against the picture.`
        : 'Read from the picture. Check it against the picture before saving.')
    } catch (err) {
      setReadError(err instanceof Error ? err.message : 'Could not read that picture.')
    } finally {
      setReading(false)
      if (pictureInput.current) pictureInput.current.value = ''
    }
  }

  // "2 pancakes" of 55 g makes one pancake 27.5 g: offered as the piece weight, never set on its own
  const counted_ = serving.label.trim().match(/^(\d+(?:\.\d+)?)\s+\S/)
  const pieceOffer = onPieceGrams && counted_ && servingGrams != null && servingGrams > 0 && Number(counted_[1]) > 0
    ? Math.round((servingGrams / Number(counted_[1])) * 10) / 10
    : null

  return (
    <div data-testid="item-label">
      <span className="block text-sm font-medium text-text/70 mb-1">Nutrition, as on the label (optional)</span>
      <div className="mb-2">
        <input
          ref={pictureInput}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={e => readPicture(Array.from(e.target.files ?? []))}
          data-testid="label-picture-input"
        />
        <button type="button" className="btn btn-sm" disabled={reading} onClick={() => pictureInput.current?.click()} data-testid="read-label-picture">
          {reading ? 'Reading the label…' : 'Read from a photo or screenshot'}
        </button>
        {readNote && <p className="text-xs text-text/60 mt-1" role="status">{readNote}</p>}
        {readError && <p className="text-xs text-red-600 mt-1">{readError}</p>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="col-span-2">
          <span className="text-xs text-text/50">Serving size, as on the label: what it is and how much</span>
          <div className="flex gap-2">
            <input type="text" value={serving.label} maxLength={80} onChange={e => onServingChange({ ...serving, label: e.target.value })} aria-label="Serving in words" placeholder="e.g. 2 pancakes" className="flex-1 min-w-0 rounded-[--radius-btn] border border-secondary bg-background px-3 py-2 text-sm text-text focus:outline-none focus:border-primary" />
            <input type="number" inputMode="decimal" min={0} step="any" value={serving.size} onChange={e => onServingChange({ ...serving, size: e.target.value })} aria-label="Serving size" placeholder="55" className="w-20 rounded-[--radius-btn] border border-secondary bg-background px-3 py-2 text-sm text-text focus:outline-none focus:border-primary" />
            <select value={serving.sizeUnit} onChange={e => onServingChange({ ...serving, sizeUnit: e.target.value as ServingSizeUnit })} aria-label="Unit of the serving size" className="rounded-[--radius-btn] border border-secondary bg-background px-3 py-2 text-sm text-text focus:outline-none focus:border-primary">
              {(Object.keys(SERVING_SIZE_UNITS) as ServingSizeUnit[]).map(sizeUnit => <option key={sizeUnit} value={sizeUnit}>{sizeUnit}</option>)}
            </select>
          </div>
          {pieceOffer != null && !(pieceGrams !== '' && pieceGrams !== undefined && Number(pieceGrams) === pieceOffer) && (
            <button type="button" onClick={() => onPieceGrams!(pieceOffer)} className="mt-1 text-xs underline text-text/60 hover:text-text" data-testid="use-piece-weight">
              Use {pieceOffer} g as one piece ({serving.label.trim()} ÷ {counted_![1]})
            </button>
          )}
        </div>
        {counted && (
          <label className="block">
            <span className="text-xs text-text/50">Servings per package</span>
            <input
              type="number" inputMode="decimal" min={0} step="any" value={serving.perPack}
              onChange={e => onServingChange({ ...serving, perPack: e.target.value })}
              aria-label="Servings per package"
              // Worked out from the two sizes when they are known: typed, it takes over
              placeholder={packSize != null && packSize > 0 && Number(serving.size) > 0 ? String(Math.round((packSize / Number(serving.size)) * 100) / 100) : ''}
              className={inputClass}
            />
          </label>
        )}
        {SERVING_NUTRIENTS.map(nutrient => (
          <label key={nutrient.key} className="block">
            <span className="text-xs text-text/50">{nutrient.label}</span>
            <input type="number" inputMode="decimal" min={0} step="any" value={serving[nutrient.key]} onChange={e => onServingChange({ ...serving, [nutrient.key]: e.target.value })} aria-label={`${nutrient.label} per serving`} className={inputClass} />
          </label>
        ))}
        {MORE_NUTRIENTS.map(nutrient => (
          <label key={nutrient.key} className="block">
            <span className="text-xs text-text/50">{nutrient.label}</span>
            <input type="number" inputMode="decimal" min={0} step="any" value={serving[nutrient.key]} onChange={e => onServingChange({ ...serving, [nutrient.key]: e.target.value })} aria-label={`${nutrient.label} per serving`} className={inputClass} />
          </label>
        ))}
        {MICRO_FIELDS.map(nutrient => (
          <label key={nutrient.key} className="block">
            <span className="text-xs text-text/50">{nutrient.label}</span>
            <input type="number" inputMode="decimal" min={0} step="any" value={micros[nutrient.key] ?? ''} onChange={e => onMicrosChange({ ...micros, [nutrient.key]: e.target.value })} aria-label={`${nutrient.label} per serving`} className={inputClass} />
          </label>
        ))}
      </div>
      <p className="text-xs text-text/50 mt-1">Per serving, as on the package. With the package's size, the servings per package are worked out for you.</p>
      {previewRows && (
        <div className="mt-2" data-testid="item-label-preview" style={{ border: '1.5px solid var(--rule-c)', padding: '8px 10px' }}>
          <p className="font-bold text-sm" style={{ borderBottom: '3px solid var(--rule-c)', paddingBottom: 2, marginBottom: 4 }}>Nutrition Facts</p>
          {previewRows.map(([label, value]) => (
            <p key={label} className="flex justify-between gap-3 text-xs" style={{ padding: '2px 0', borderBottom: '1px solid var(--rule-soft)' }}>
              <span className="font-medium">{label}</span>
              <span className="text-right">{value}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  )
}
