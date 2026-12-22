import { useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { prepareReceiptImage } from '../../utils/receiptImage'
import { useCreateCustomFood, useUpdateCustomFood } from '../../hooks/useCustomFoods'
import type { CustomFood, FoodSize } from '../../types/database'
import { MICRO_FIELDS } from '../../utils/microFields'

interface CustomFoodFormProps {
  food?: CustomFood
  onSave: () => void
  onCancel: () => void
  /** With it, a new food can be saved and logged in one go: told the food once it is saved. */
  onSaveAndLog?: (food: CustomFood) => void
}

function numericField(value: string): number | null {
  const n = parseFloat(value)
  return isNaN(n) ? null : n
}

interface SizeText {
  /** The size as saved, whose other figures (fibre, sugar, sodium) stay. */
  kept?: FoodSize
  description: string
  grams: string
  calories: string
  protein: string
  fat: string
  carbs: string
}
const SIZE_FIELDS = { grams: 'Amount', calories: 'kcal', protein: 'Protein', fat: 'Fat', carbs: 'Carbs' } as const

export function CustomFoodForm({ food, onSave, onCancel, onSaveAndLog }: CustomFoodFormProps) {
  // Set by "Save and log" just before the form is sent, so the one save path serves both buttons
  const logAfterSave = useRef(false)
  const isEdit = !!food
  // No weight given by its maker: its figures are for one serving, and no amount is asked for
  const byServing = !!food?.by_serving
  const createFood = useCreateCustomFood()
  const updateFood = useUpdateCustomFood()

  const [name, setName] = useState(food?.name ?? '')
  const [brand, setBrand] = useState(food?.brand ?? '')
  const [servingDescription, setServingDescription] = useState(food?.serving_description ?? '')
  const [servingGrams, setServingGrams] = useState(food ? String(food.serving_grams) : '')
  // A drink is measured in millilitres; everything else by weight
  const [isLiquid, setIsLiquid] = useState(!!food?.is_liquid)
  // What the nutrition typed below is for: 100 g (or ml), or one serving as a label gives it
  const [basis, setBasis] = useState<'100' | 'serving'>('100')
  const unit = isLiquid ? 'ml' : 'g'
  const [calories, setCalories] = useState(food ? String(food.calories_per_100g) : '')
  const [protein, setProtein] = useState(food ? String(food.protein_per_100g) : '')
  const [fat, setFat] = useState(food ? String(food.fat_per_100g) : '')
  const [carbs, setCarbs] = useState(food ? String(food.carbs_per_100g) : '')
  const [fiber, setFiber] = useState(food?.fiber_per_100g != null ? String(food.fiber_per_100g) : '')
  const [sugar, setSugar] = useState(food?.sugar_per_100g != null ? String(food.sugar_per_100g) : '')
  const [sodium, setSodium] = useState(food?.sodium_per_100g != null ? String(food.sodium_per_100g) : '')
  const [microInputs, setMicroInputs] = useState<Record<string, string>>(() => {
    if (!food?.micronutrients) return {}
    return Object.fromEntries(
      Object.entries(food.micronutrients).map(([k, v]) => [k, String(v)])
    )
  })
  const [showMicros, setShowMicros] = useState(false)
  // The other sizes it comes in, each with the nutrition of one of it
  const [sizes, setSizes] = useState<SizeText[]>(() => (food?.sizes ?? []).map(size => ({
    kept: size, description: size.description, grams: String(size.grams), calories: String(size.calories), protein: String(size.protein), fat: String(size.fat), carbs: String(size.carbs),
  })))
  const changeSize = (index: number, key: keyof typeof SIZE_FIELDS | 'description', value: string) =>
    setSizes(current => current.map((size, at) => (at === index ? { ...size, [key]: value } : size)))
  const [error, setError] = useState<string | null>(null)

  // A picture of the food's nutrition facts (a label, a restaurant's page) read into the boxes below,
  // as the picture gives them: per serving. What it could not read is left empty to fill in by hand
  const pictureInput = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)
  const [readNote, setReadNote] = useState<string | null>(null)
  async function readPicture(files: File[]) {
    if (files.length === 0) return
    setError(null)
    setReadNote(null)
    setReading(true)
    try {
      const images = await Promise.all(files.slice(0, 2).map(prepareReceiptImage))
      const { data, error: fnError } = await supabase.functions.invoke('read-nutrition-label', { body: { images } })
      if (fnError) throw fnError
      if (!data?.success) throw new Error(data?.error || 'Could not read that picture.')
      const read = data.food as Record<string, string | number | null>
      const put = (value: string | number | null, set: (text: string) => void) => { if (value !== null && value !== undefined) set(String(value)) }
      put(read.name, setName)
      put(read.brand, setBrand)
      put(read.serving_description, setServingDescription)
      if (!byServing) put(read.serving_size, setServingGrams)
      if (read.serving_unit === 'ml' || read.serving_unit === 'g') setIsLiquid(read.serving_unit === 'ml')
      setBasis('serving')
      put(read.calories, setCalories)
      put(read.protein_g, setProtein)
      put(read.fat_g, setFat)
      put(read.carbs_g, setCarbs)
      put(read.fiber_g, setFiber)
      put(read.sugar_g, setSugar)
      put(read.sodium_mg, setSodium)
      const missing = [
        read.serving_size === null ? 'the serving size' : null,
        read.calories === null ? 'calories' : null,
        read.protein_g === null ? 'protein' : null,
        read.fat_g === null ? 'fat' : null,
        read.carbs_g === null ? 'carbs' : null,
      ].filter(Boolean)
      setReadNote(missing.length > 0
        ? `Read from the picture, per serving. It did not show ${missing.join(', ')}: fill those in. Check the rest before saving.`
        : 'Read from the picture, per serving. Check it against the picture before saving.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that picture.')
    } finally {
      setReading(false)
      if (pictureInput.current) pictureInput.current.value = ''
    }
  }

  const inputClass = 'w-full rounded-[--radius-card] border border-accent/30 bg-surface px-3 py-2 text-sm text-text placeholder:text-text/40 focus:outline-none focus:ring-2 focus:ring-primary/40'
  const labelClass = 'block text-sm font-medium text-text/70 mb-1'

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    // Which button sent the form: read once, so a failed check does not leave it set for the next plain save
    const andLog = logAfterSave.current
    logAfterSave.current = false

    if (!name.trim()) { setError('Name is required.'); return }
    const sg = numericField(servingGrams)
    if (sg === null || sg <= 0) { setError('Serving size must be greater than 0.'); return }
    const cal = numericField(calories)
    if (cal === null || cal < 0) { setError('Calories must be 0 or greater.'); return }
    const prot = numericField(protein)
    if (prot === null || prot < 0) { setError('Protein must be 0 or greater.'); return }
    const fatVal = numericField(fat)
    if (fatVal === null || fatVal < 0) { setError('Fat must be 0 or greater.'); return }
    const carbVal = numericField(carbs)
    if (carbVal === null || carbVal < 0) { setError('Carbs must be 0 or greater.'); return }

    // Figures typed for one serving are kept per 100, as every food is
    const factor = basis === 'serving' ? 100 / sg : 1
    const per100 = (value: number | null) => (value === null ? null : Math.round(value * factor * 100) / 100)
    const micronutrients: Record<string, number> = {}
    for (const field of MICRO_FIELDS) {
      const val = per100(numericField(microInputs[field.key] ?? ''))
      if (val !== null) micronutrients[field.key] = val
    }

    // A row left wholly empty is dropped; one half filled in is asked about
    const typedSizes = sizes.filter(size => size.description.trim() || Object.keys(SIZE_FIELDS).some(key => !(byServing && key === 'grams') && size[key as keyof typeof SIZE_FIELDS].trim()))
    const savedSizes: FoodSize[] = []
    const usual = servingDescription.trim()
    for (const size of typedSizes) {
      const label = size.description.trim()
      const figures = { grams: numericField(size.grams), calories: numericField(size.calories), protein: numericField(size.protein), fat: numericField(size.fat), carbs: numericField(size.carbs) }
      if (!label || !(figures.grams! > 0) || Object.values(figures).some(value => value === null || value < 0)) { setError(`Fill in the whole row for ${label || 'each size'}, or remove it.`); return }
      if ([usual, ...savedSizes.map(saved => saved.description)].some(other => other.toLowerCase() === label.toLowerCase())) { setError(`There are two sizes called ${label}.`); return }
      savedSizes.push({ ...size.kept, description: label, ...(figures as Record<keyof typeof figures, number>) })
    }
    if (savedSizes.length > 0 && !usual) { setError('Name the usual size under Serving description, such as Medium.'); return }

    const payload = {
      // An ingredient a recipe brought in becomes the household's own once it is given a brand or a serving
      ...(food?.kind === 'ingredient' && (brand.trim() || usual) ? { kind: 'own' as const } : {}),
      sizes: savedSizes,
      name: name.trim(),
      brand: brand.trim() || null,
      serving_description: servingDescription.trim() || null,
      serving_grams: sg,
      ...(food?.weight_estimated && sg !== food.serving_grams ? { weight_estimated: false } : {}),
      is_liquid: isLiquid,
      calories_per_100g: per100(cal)!,
      protein_per_100g: per100(prot)!,
      fat_per_100g: per100(fatVal)!,
      carbs_per_100g: per100(carbVal)!,
      fiber_per_100g: per100(numericField(fiber)),
      sugar_per_100g: per100(numericField(sugar)),
      sodium_per_100g: per100(numericField(sodium)),
      micronutrients,
    }

    try {
      if (isEdit && food) {
        await updateFood.mutateAsync({ id: food.id, updates: payload })
      } else {
        const created = await createFood.mutateAsync(payload)
        if (andLog && onSaveAndLog) {
          onSaveAndLog(created)
          return
        }
      }
      onSave()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save food.')
      logAfterSave.current = false
    }
  }

  const isPending = createFood.isPending || updateFood.isPending

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div>
        <input ref={pictureInput} type="file" accept="image/*" multiple className="hidden" aria-label="Picture of the nutrition facts" onChange={e => readPicture(Array.from(e.target.files ?? []))} />
        <button type="button" onClick={() => pictureInput.current?.click()} disabled={reading} className="btn btn-sm">
          {reading ? 'Reading the picture…' : 'Fill in from a screenshot or a label photo'}
        </button>
        {readNote && <p className="text-xs text-text/60 mt-1" role="status" data-testid="label-read-note">{readNote}</p>}
      </div>
      <div>
        <label className={labelClass}>Name *</label>
        <input
          type="text"
          value={name}
          onChange={e => setName(e.target.value)}
          className={inputClass}
          placeholder="e.g. Homemade Granola"
        />
      </div>

      <div>
        <label className={labelClass}>Brand</label>
        <input
          type="text"
          value={brand}
          onChange={e => setBrand(e.target.value)}
          className={inputClass}
          maxLength={80}
          placeholder="e.g. Starbucks (optional)"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass}>Serving description</label>
          <input
            type="text"
            value={servingDescription}
            onChange={e => setServingDescription(e.target.value)}
            className={inputClass}
            placeholder="e.g. 2 cookies"
          />
        </div>
        {!byServing && <div>
          <label className={labelClass}>Serving size *</label>
          <div className="flex gap-2">
            <input
              type="number"
              value={servingGrams}
              onChange={e => setServingGrams(e.target.value)}
              className={inputClass}
              placeholder={isLiquid ? 'millilitres' : 'grams'}
              aria-label={`Serving size in ${isLiquid ? 'millilitres' : 'grams'}`}
              min="0.1"
              step="0.1"
            />
            <select
              value={unit}
              onChange={e => setIsLiquid(e.target.value === 'ml')}
              aria-label="Serving size unit"
              className="rounded-[--radius-card] border border-accent/30 bg-surface px-2 py-2 text-sm text-text"
            >
              <option value="g">g</option>
              <option value="ml">ml</option>
            </select>
          </div>
        </div>}
      </div>

      <div className="flex items-center gap-2 flex-wrap -mb-2">
        <span className="text-xs text-text/50 font-medium uppercase tracking-wide">Nutrition per</span>
        {byServing ? <span className="text-sm text-text">{servingDescription.trim() || 'serving'}</span> : <select
          value={basis}
          onChange={e => setBasis(e.target.value as '100' | 'serving')}
          aria-label="What the nutrition below is for"
          className="rounded-[--radius-card] border border-accent/30 bg-surface px-2 py-1 text-sm text-text"
        >
          <option value="100">100 {unit}</option>
          <option value="serving">one serving, as on the label</option>
        </select>}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass}>Calories (kcal) *</label>
          <input
            type="number"
            value={calories}
            onChange={e => setCalories(e.target.value)}
            className={inputClass}
            placeholder="0"
            min="0"
            step="0.1"
          />
        </div>
        <div>
          <label className={labelClass}>Protein (g) *</label>
          <input
            type="number"
            value={protein}
            onChange={e => setProtein(e.target.value)}
            className={inputClass}
            placeholder="0"
            min="0"
            step="0.1"
          />
        </div>
        <div>
          <label className={labelClass}>Fat (g) *</label>
          <input
            type="number"
            value={fat}
            onChange={e => setFat(e.target.value)}
            className={inputClass}
            placeholder="0"
            min="0"
            step="0.1"
          />
        </div>
        <div>
          <label className={labelClass}>Carbs (g) *</label>
          <input
            type="number"
            value={carbs}
            onChange={e => setCarbs(e.target.value)}
            className={inputClass}
            placeholder="0"
            min="0"
            step="0.1"
          />
        </div>
      </div>

      {/* Other sizes: one food, not an entry a size */}
      <div className="flex flex-col gap-3" data-testid="food-sizes">
        {sizes.map((size, index) => (
          <div key={index} className="flex flex-col gap-2 border-l-2 border-secondary/50 pl-3">
            <div className="flex items-center gap-2">
              <input type="text" value={size.description} onChange={e => changeSize(index, 'description', e.target.value)} className={inputClass} placeholder="Size, e.g. Large" aria-label={`Size ${index + 1} name`} maxLength={40} />
              <button type="button" onClick={() => setSizes(current => current.filter((_, at) => at !== index))} className="shrink-0 text-text/40 hover:text-red-500 p-2" aria-label={`Remove ${size.description || `size ${index + 1}`}`}>×</button>
            </div>
            <div className={`grid gap-1.5 ${byServing ? 'grid-cols-4' : 'grid-cols-5'}`}>
              {(Object.keys(SIZE_FIELDS) as (keyof typeof SIZE_FIELDS)[]).filter(key => !byServing || key !== 'grams').map(key => (
                <label key={key} className="text-xs text-text/60 min-w-0">
                  {key === 'grams' ? unit : SIZE_FIELDS[key]}
                  <input type="number" value={size[key]} onChange={e => changeSize(index, key, e.target.value)} className="w-full rounded-[--radius-card] border border-accent/30 bg-surface px-1.5 py-1.5 text-sm text-text" aria-label={`Size ${index + 1} ${SIZE_FIELDS[key].toLowerCase()}`} min="0" step="0.1" />
                </label>
              ))}
            </div>
          </div>
        ))}
        <button type="button" onClick={() => setSizes(current => [...current, { description: '', grams: byServing ? '100' : '', calories: '', protein: '', fat: '', carbs: '' }])} className="text-left text-sm text-primary/80 hover:text-primary font-medium">
          + Add another size
        </button>
        {sizes.length > 0 && <p className="text-xs text-text/50">Each size has the nutrition of one of it. The figures above are for {servingDescription.trim() || 'the usual size, named under Serving description'}.</p>}
      </div>

      {/* Expandable micronutrients */}
      <button
        type="button"
        onClick={() => setShowMicros(v => !v)}
        className="text-left text-sm text-primary/80 hover:text-primary font-medium flex items-center gap-1"
      >
        <span>{showMicros ? '▾' : '▸'}</span>
        Add micronutrients
      </button>

      {showMicros && (
        <div className="grid grid-cols-2 gap-3 pl-2 border-l-2 border-secondary/50">
          <div>
            <label className={labelClass}>Fiber (g)</label>
            <input type="number" value={fiber} onChange={e => setFiber(e.target.value)} className={inputClass} placeholder="0" min="0" step="0.1" />
          </div>
          <div>
            <label className={labelClass}>Sugar (g)</label>
            <input type="number" value={sugar} onChange={e => setSugar(e.target.value)} className={inputClass} placeholder="0" min="0" step="0.1" />
          </div>
          <div>
            <label className={labelClass}>Sodium (mg)</label>
            <input type="number" value={sodium} onChange={e => setSodium(e.target.value)} className={inputClass} placeholder="0" min="0" step="0.1" />
          </div>
          {MICRO_FIELDS.map(field => (
            <div key={field.key}>
              <label className={labelClass}>{field.label}</label>
              <input
                type="number"
                value={microInputs[field.key] ?? ''}
                onChange={e => setMicroInputs(prev => ({ ...prev, [field.key]: e.target.value }))}
                className={inputClass}
                placeholder="0"
                min="0"
                step="0.01"
              />
            </div>
          ))}
        </div>
      )}

      {/* The label as it stands while it is typed: per serving and per 100, whichever way it was entered */}
      {(() => {
        const size = numericField(servingGrams)
        const typedCalories = numericField(calories)
        if (byServing || typedCalories === null || size === null || size <= 0) return null
        const toServing = basis === 'serving' ? 1 : size / 100
        const to100 = basis === 'serving' ? 100 / size : 1
        const line = (factor: number) => [
          `${Math.round(typedCalories * factor)} kcal`,
          numericField(protein) !== null ? `P ${Math.round(numericField(protein)! * factor * 10) / 10} g` : null,
          numericField(carbs) !== null ? `C ${Math.round(numericField(carbs)! * factor * 10) / 10} g` : null,
          numericField(fat) !== null ? `F ${Math.round(numericField(fat)! * factor * 10) / 10} g` : null,
        ].filter(Boolean).join(' · ')
        return (
          <div data-testid="food-label-preview" style={{ border: '1.5px solid var(--rule-c)', padding: '8px 10px' }}>
            <p className="font-bold text-sm" style={{ borderBottom: '3px solid var(--rule-c)', paddingBottom: 2, marginBottom: 4 }}>Nutrition Facts</p>
            <p className="flex justify-between gap-3 text-xs" style={{ padding: '2px 0', borderBottom: '1px solid var(--rule-soft)' }}>
              <span className="font-medium">Per serving ({size} {unit}){servingDescription.trim() ? `, ${servingDescription.trim()}` : ''}</span>
              <span className="text-right">{line(toServing)}</span>
            </p>
            <p className="flex justify-between gap-3 text-xs" style={{ padding: '2px 0' }}>
              <span className="font-medium">Per 100 {unit}</span>
              <span className="text-right">{line(to100)}</span>
            </p>
          </div>
        )
      })()}

      {error && (
        <p className="text-sm text-red-500">{error}</p>
      )}

      <div className="flex gap-3 pt-1 flex-wrap">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-[--radius-btn] border border-secondary py-2.5 text-sm font-medium text-text/60 hover:text-text hover:border-accent/40 transition-colors"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isPending}
          className="flex-1 rounded-[--radius-btn] bg-primary py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 transition-opacity"
        >
          {isPending ? 'Saving…' : isEdit ? 'Update Food' : 'Save Food'}
        </button>
        {!isEdit && onSaveAndLog && (
          <button
            type="submit"
            disabled={isPending}
            onClick={() => { logAfterSave.current = true }}
            className="basis-full rounded-[--radius-btn] border border-primary py-2.5 text-sm font-semibold text-primary hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            Save and log one serving
          </button>
        )}
      </div>
    </form>
  )
}
