import { useEffect, useRef, useState } from 'react'
import type { StorageLocation, InventoryUnit } from '../../types/database'
import { useBulkAddInventoryItems } from '../../hooks/useInventory'
import { useCreateSpendLog } from '../../hooks/useSpendLog'
import { useHousehold } from '../../hooks/useHousehold'
import { localToday } from '../../utils/localDate'
import { getWeekStart } from '../../utils/mealPlan'
import { matchSavedStore } from '../../utils/cost'
import { readTurning, MAX_RECEIPT_PHOTOS } from '../../utils/receiptImage'
import { supabase } from '../../lib/supabase'
import { Icon } from '../Icon'
import { ModalCloseButton } from '../ModalCloseButton'

interface BulkAddInventoryModalProps {
  isOpen: boolean
  onClose: () => void
  // Photos picked from the Inventory page's "Scan receipt" button; read on open.
  initialReceiptFiles?: File[] | null
}

export interface ParsedInventoryItem {
  food_name: string
  quantity: number
  unit: InventoryUnit
  storage_location: StorageLocation
  expires_at: string | null
  purchase_price: number | null
  brand: string | null
  unit_grams?: number | null
  is_ready_meal?: boolean
  ready_meal_slots?: string[] | null
  serving_grams?: number | null
  servings_per_unit?: number | null
  serving_calories?: number | null
  serving_protein_g?: number | null
  serving_carbs_g?: number | null
  serving_fat_g?: number | null
  /** Receipt only: the shelf price before savings, when savings applied. */
  regular_price?: number | null
}


// Must match MAX_INPUT_CHARS / MAX_ITEMS in supabase/functions/parse-inventory
const MAX_INPUT_CHARS = 8000
const MAX_ITEMS = 100
const NEARLY_FULL_CHARS = 7000
const AUTO_STOP_CHARS = 7600

const UNIT_OPTIONS: InventoryUnit[] = ['g', 'kg', 'ml', 'L', 'units']
const LOCATION_OPTIONS: { label: string; value: StorageLocation }[] = [
  { label: 'Pantry', value: 'pantry' },
  { label: 'Fridge', value: 'fridge' },
  { label: 'Freezer', value: 'freezer' },
  { label: 'Household', value: 'household' },
]

const PLACEHOLDER = `Tell it what you have — talk, type, or paste.

"2 kg of rice and 3 cans of tuna in the pantry, a dozen eggs and milk in the fridge, two chicken breasts in the freezer"

Or paste rows straight from a spreadsheet.`

// Minimal ambient typing for the vendor-prefixed Web Speech API.
interface SpeechRecognitionLike {
  continuous: boolean
  interimResults: boolean
  lang: string
  start(): void
  stop(): void
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
}

function getSpeechRecognition(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike
    webkitSpeechRecognition?: new () => SpeechRecognitionLike
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export function BulkAddInventoryModal({ isOpen, onClose, initialReceiptFiles }: BulkAddInventoryModalProps) {
  const bulkAdd = useBulkAddInventoryItems()
  const createSpendLog = useCreateSpendLog()
  const [step, setStep] = useState<'input' | 'review'>('input')
  const [text, setText] = useState('')
  const [interim, setInterim] = useState('')
  const [listening, setListening] = useState(false)
  const [parsing, setParsing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [items, setItems] = useState<ParsedInventoryItem[]>([])
  const [truncated, setTruncated] = useState(false)
  const [autoStopped, setAutoStopped] = useState(false)
  const [readingReceipt, setReadingReceipt] = useState(false)
  const [receiptTotal, setReceiptTotal] = useState<number | null>(null)
  const [logSpend, setLogSpend] = useState(true)
  // The total as typed: the reader can misread it, so it can be corrected before it is logged
  const [totalText, setTotalText] = useState('')
  const [alreadyLogged, setAlreadyLogged] = useState(false)
  // Which week's budget the shop counts towards: next week's on a week's last day, unless chosen
  const [forWeek, setForWeek] = useState<'this' | 'next'>('this')
  // Receipt scans save their prices for this store
  const [fromReceipt, setFromReceipt] = useState(false)
  const [store, setStore] = useState('')
  const { data: membership } = useHousehold()
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const voiceSupported = getSpeechRecognition() !== null

  // Reset when (re)opened; stop the mic when closed or unmounted
  useEffect(() => {
    if (isOpen) {
      setStep('input')
      setText('')
      setInterim('')
      setItems([])
      setError(null)
      setTruncated(false)
      setAutoStopped(false)
      setReceiptTotal(null)
      setTotalText('')
      setAlreadyLogged(false)
      setFromReceipt(false)
      setStore('')
      setLogSpend(true)
      if (initialReceiptFiles && initialReceiptFiles.length > 0) handleScanReceipt(initialReceiptFiles)
    }
    return () => stopListening()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  function stopListening() {
    if (recognitionRef.current) {
      recognitionRef.current.onend = null
      recognitionRef.current.stop()
      recognitionRef.current = null
    }
    setListening(false)
    setInterim('')
  }

  function toggleListening() {
    if (listening) {
      stopListening()
      return
    }
    const Impl = getSpeechRecognition()
    if (!Impl) return
    const recognition = new Impl()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = 'en-CA'
    setAutoStopped(false)
    recognition.onresult = (event) => {
      let interimText = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]
        if (result.isFinal) {
          const transcript = result[0].transcript.trim()
          if (transcript) {
            setText(prev => {
              const next = prev.trim() ? `${prev.trim()}, ${transcript}` : transcript
              if (next.length >= AUTO_STOP_CHARS) {
                setAutoStopped(true)
                queueMicrotask(stopListening)
              }
              return next
            })
          }
        } else {
          interimText += result[0].transcript
        }
      }
      setInterim(interimText)
    }
    // Browsers stop recognition after silence; restart while the user wants it on
    recognition.onend = () => {
      try { recognition.start() } catch { setListening(false) }
    }
    recognition.onerror = () => stopListening()
    recognitionRef.current = recognition
    recognition.start()
    setListening(true)
  }

  async function handleParse() {
    stopListening()
    setError(null)
    setParsing(true)
    try {
      const { data, error: fnError } = await supabase.functions.invoke('parse-inventory', {
        body: { input: text },
      })
      if (fnError) throw fnError
      if (!data?.success) throw new Error(data?.error || 'Could not understand that list.')
      setItems(data.items as ParsedInventoryItem[])
      setTruncated(data.truncated === true)
      setReceiptTotal(null)
      setStep('review')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not understand that list. Try again.')
    } finally {
      setParsing(false)
    }
  }

  async function handleScanReceipt(files: File[]) {
    stopListening()
    setError(null)
    if (files.length > MAX_RECEIPT_PHOTOS) {
      setError(`Pick up to ${MAX_RECEIPT_PHOTOS} photos of one receipt.`)
      return
    }
    setParsing(true)
    setReadingReceipt(true)
    try {
      let failure = 'Could not read that receipt.'
      // A photo on its side is tried again, turned
      const data = await readTurning(files, async images => {
        const { data: found, error: fnError } = await supabase.functions.invoke('parse-inventory', { body: { images } })
        if (fnError) throw fnError
        if (!found?.success) {
          if (found?.error) failure = found.error
          return null
        }
        return found
      })
      if (!data) throw new Error(failure)
      setItems(data.items as ParsedInventoryItem[])
      setTruncated(data.truncated === true)
      const total = typeof data.receiptTotal === 'number' ? data.receiptTotal : null
      setReceiptTotal(total)
      setTotalText(total != null ? total.toFixed(2) : '')
      // A shop already logged today is usually this one read again: don't count it twice by default
      const householdId = membership?.household_id
      let loggedToday = false
      if (total != null && householdId) {
        const { data: earlier } = await supabase
          .from('spend_logs')
          .select('id')
          .eq('household_id', householdId)
          .eq('source', 'grocery')
          .eq('log_date', localToday())
          .limit(1)
        loggedToday = (earlier ?? []).length > 0
      }
      setAlreadyLogged(loggedToday)
      setLogSpend(!loggedToday)
      const today = localToday()
      const weekStart = getWeekStart(new Date(today + 'T00:00:00Z'), membership?.households?.week_start_day ?? 0)
      const lastDay = new Date(weekStart + 'T00:00:00Z')
      lastDay.setUTCDate(lastDay.getUTCDate() + 6)
      setForWeek(today >= lastDay.toISOString().slice(0, 10) ? 'next' : 'this')
      let storeName = typeof data.store === 'string' ? data.store : ''
      if (storeName && householdId) {
        const { data: saved } = await supabase
          .from('food_prices')
          .select('store')
          .eq('household_id', householdId)
          .limit(5000)
        const names = [...new Set((saved ?? []).map((row: { store?: string }) => row.store ?? '').filter(Boolean))]
        storeName = matchSavedStore(storeName, names)
      }
      setStore(storeName)
      setFromReceipt(true)
      setStep('review')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that receipt. Try again.')
    } finally {
      setParsing(false)
      setReadingReceipt(false)
    }
  }

  function updateItem(index: number, updates: Partial<ParsedInventoryItem>) {
    // A price changed by hand replaces the receipt's: the shelf price no longer applies
    const cleared = 'purchase_price' in updates ? { regular_price: null } : {}
    setItems(prev => prev.map((it, i) => (i === index ? { ...it, ...cleared, ...updates } : it)))
  }

  function removeItem(index: number) {
    setItems(prev => prev.filter((_, i) => i !== index))
  }

  async function handleAddAll() {
    setError(null)
    const valid = items.filter(it => it.food_name.trim() && it.quantity > 0)
    if (valid.length === 0) {
      setError('Nothing to add — every row needs a name and a quantity.')
      return
    }
    try {
      await bulkAdd.mutateAsync(
        valid.map(it => ({
          food_name: it.food_name.trim(),
          brand: it.brand ?? undefined,
          quantity_remaining: it.quantity,
          unit: it.unit,
          storage_location: it.storage_location,
          expires_at: it.expires_at,
          purchase_price: it.purchase_price,
          regular_price: fromReceipt ? it.regular_price ?? null : null,
          store: fromReceipt ? store.trim() : undefined,
          unit_grams: it.unit === 'units' ? it.unit_grams ?? null : null,
          is_ready_meal: it.is_ready_meal ?? false,
          ready_meal_slots: it.is_ready_meal ? it.ready_meal_slots ?? null : null,
          serving_grams: it.is_ready_meal ? it.serving_grams ?? null : null,
          servings_per_unit: it.is_ready_meal ? it.servings_per_unit ?? null : null,
          serving_calories: it.is_ready_meal ? it.serving_calories ?? null : null,
          serving_protein_g: it.is_ready_meal ? it.serving_protein_g ?? null : null,
          serving_carbs_g: it.is_ready_meal ? it.serving_carbs_g ?? null : null,
          serving_fat_g: it.is_ready_meal ? it.serving_fat_g ?? null : null,
          nutrition_source: it.is_ready_meal && it.serving_calories != null ? 'estimate' as const : null,
        }))
      )
      const spent = Math.round(Number(totalText) * 100) / 100
      if (receiptTotal != null && logSpend && spent > 0) {
        await createSpendLog.mutateAsync({ amount: spent, is_partial: false, source: 'grocery', for_week: forWeek })
      }
      onClose()
    } catch {
      setError('Could not save the items. Check your connection and try again.')
    }
  }

  if (!isOpen) return null

  const charCount = text.trim().length
  const overLimit = charCount > MAX_INPUT_CHARS
  const nearlyFull = charCount >= NEARLY_FULL_CHARS

  return (
    <>
      <div className="fixed inset-0 bg-black/40 z-50" onClick={onClose} aria-hidden="true" />
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
        <div className="bg-surface rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg max-h-[85vh] overflow-y-auto p-6 relative">
          <ModalCloseButton onClose={onClose} />
          <h2 className="text-lg font-bold text-text mb-1">
            {step === 'input' ? 'Bulk add to inventory' : `Review ${items.length} item${items.length === 1 ? '' : 's'}`}
          </h2>

          {step === 'input' ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-text/60">
                Say it, type it, or paste it from a spreadsheet — everything gets sorted into items you can review before saving.
              </p>
              <textarea
                value={interim ? `${text}${text.trim() ? ', ' : ''}${interim}` : text}
                onChange={e => setText(e.target.value)}
                rows={7}
                className="w-full rounded-[--radius-btn] border border-secondary bg-background px-3 py-2 text-sm text-text focus:outline-none focus:border-accent"
                placeholder={PLACEHOLDER}
              />
              <div data-testid="batch-meter">
                <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden" aria-hidden="true">
                  <div
                    className={`h-full ${overLimit ? 'bg-red-600' : nearlyFull ? 'bg-amber-500' : 'bg-primary'}`}
                    style={{ width: `${Math.min(100, (charCount / MAX_INPUT_CHARS) * 100)}%` }}
                  />
                </div>
                <p className={`text-xs mt-1 ${overLimit ? 'text-red-600' : 'text-text/60'}`}>
                  {charCount.toLocaleString('en-CA')} / {MAX_INPUT_CHARS.toLocaleString('en-CA')} characters · up to {MAX_ITEMS} items per batch
                </p>
                {overLimit ? (
                  <p className="text-xs text-red-600 mt-1" role="alert">
                    Too long for one batch — remove {(charCount - MAX_INPUT_CHARS).toLocaleString('en-CA')} characters, or cut the end and add it in the next batch.
                  </p>
                ) : autoStopped ? (
                  <p className="text-xs text-amber-700 mt-1" role="status">
                    This batch is full, so the mic stopped. Tap Continue to review it, then start the next batch.
                  </p>
                ) : nearlyFull ? (
                  <p className="text-xs text-amber-700 mt-1" role="status">
                    Nearly full — finish this area, then tap Continue and start a new batch.
                  </p>
                ) : null}
              </div>
              {listening && (
                <p className="text-xs text-red-600 animate-pulse" role="status">
                  ● Listening… speak naturally, tap the mic again to stop.
                </p>
              )}
              {readingReceipt && (
                <p className="text-sm text-text/60" role="status">Reading your receipt…</p>
              )}
              {error && <p className="text-sm text-red-600">{error}</p>}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <label
                  className={`rounded-[--radius-btn] px-4 py-2.5 text-sm font-semibold bg-secondary text-text hover:bg-secondary/70 transition-colors cursor-pointer ${parsing ? 'opacity-50 pointer-events-none' : ''}`}
                  title={`Take or pick a photo of the receipt — up to ${MAX_RECEIPT_PHOTOS} photos for a long one`}
                >
                  📷 Scan receipt
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    aria-label="Scan a receipt"
                    disabled={parsing}
                    onChange={e => {
                      const files = Array.from(e.target.files ?? [])
                      e.target.value = ''
                      if (files.length > 0) handleScanReceipt(files)
                    }}
                  />
                </label>
                {voiceSupported && (
                  <button
                    type="button"
                    onClick={toggleListening}
                    aria-pressed={listening}
                    aria-label={listening ? 'Stop dictating' : 'Dictate your list'}
                    className={`rounded-[--radius-btn] px-4 py-2.5 text-sm font-semibold transition-colors ${
                      listening ? 'bg-red-600 text-white' : 'bg-secondary text-text hover:bg-secondary/70'
                    }`}
                  >
                    {listening ? '■ Stop' : '🎤 Dictate'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleParse}
                  disabled={parsing || !text.trim() || overLimit}
                  className="flex-1 rounded-[--radius-btn] bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-50 transition-colors"
                >
                  {parsing ? 'Sorting it out…' : 'Continue'}
                </button>
                <button type="button" onClick={onClose} className="text-sm text-text/50 hover:text-text transition-colors px-2 py-2.5">
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-text/60">
                Check the details — tap any field to adjust, then add everything at once.
              </p>
              {truncated && (
                <p className="text-sm text-amber-700" role="alert">
                  Only the first {MAX_ITEMS} items were read. Add these, then bulk add the rest of that list as a new batch.
                </p>
              )}
              <div className="flex flex-col gap-2">
                {items.map((item, i) => (
                  <div key={i} className="rounded-[--radius-btn] border border-secondary p-3 flex flex-col gap-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={item.food_name}
                        onChange={e => updateItem(i, { food_name: e.target.value })}
                        aria-label={`Item ${i + 1} name`}
                        className="flex-1 rounded-[--radius-btn] border border-secondary bg-background px-2 py-1.5 text-sm text-text focus:outline-none focus:border-accent"
                      />
                      <button
                        type="button"
                        onClick={() => removeItem(i)}
                        aria-label={`Remove ${item.food_name}`}
                        className="text-text/40 hover:text-red-600 transition-colors px-1"
                      >
                        <Icon name="x" size={16} />
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        value={item.quantity}
                        onChange={e => updateItem(i, { quantity: e.target.value === '' ? 0 : Number(e.target.value) })}
                        min={0}
                        step="any"
                        aria-label={`Item ${i + 1} quantity`}
                        className="w-20 rounded-[--radius-btn] border border-secondary bg-background px-2 py-1.5 text-sm text-text focus:outline-none focus:border-accent"
                      />
                      <select
                        value={item.unit}
                        onChange={e => updateItem(i, { unit: e.target.value as InventoryUnit })}
                        aria-label={`Item ${i + 1} unit`}
                        className="rounded-[--radius-btn] border border-secondary bg-background px-2 py-1.5 text-sm text-text focus:outline-none focus:border-accent"
                      >
                        {UNIT_OPTIONS.map(u => <option key={u} value={u}>{u}</option>)}
                      </select>
                      <select
                        value={item.storage_location}
                        onChange={e => updateItem(i, { storage_location: e.target.value as StorageLocation })}
                        aria-label={`Item ${i + 1} location`}
                        className="flex-1 rounded-[--radius-btn] border border-secondary bg-background px-2 py-1.5 text-sm text-text focus:outline-none focus:border-accent"
                      >
                        {LOCATION_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                      </select>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-text/70">
                      <input
                        type="checkbox"
                        checked={item.is_ready_meal ?? false}
                        onChange={e => updateItem(i, { is_ready_meal: e.target.checked })}
                        aria-label={`Item ${i + 1} is a ready meal`}
                      />
                      Ready meal
                      {item.is_ready_meal && item.serving_calories != null && (
                        <span className="text-text/50">· ≈ {Math.round(item.serving_calories)} kcal per serving (estimate)</span>
                      )}
                    </label>
                    {(item.expires_at || item.purchase_price != null || item.brand) && (
                      <p className="text-xs text-text/50">
                        {[
                          item.brand,
                          item.expires_at ? `expires ${item.expires_at}` : null,
                          item.purchase_price != null
                            ? `$${item.purchase_price.toFixed(2)}${item.unit === 'units' && item.quantity > 1 ? ` ($${(item.purchase_price / item.quantity).toFixed(2)} each)` : ''}`
                            : null,
                        ].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
              {fromReceipt && (
                <label className="flex items-center gap-2 text-sm text-text">
                  Prices saved for
                  <input
                    type="text"
                    value={store}
                    onChange={e => setStore(e.target.value)}
                    placeholder="Store"
                    aria-label="Store"
                    data-testid="receipt-store"
                    className="flex-1 rounded border border-secondary bg-background px-2 py-0.5 text-sm text-text"
                  />
                </label>
              )}
              {receiptTotal != null && (
                <label className="flex items-start gap-2 text-sm text-text">
                  <input
                    type="checkbox"
                    checked={logSpend}
                    onChange={e => setLogSpend(e.target.checked)}
                    className="mt-1"
                  />
                  <span>
                    Add the receipt total, $
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      value={totalText}
                      onChange={e => setTotalText(e.target.value)}
                      aria-label="Receipt total"
                      data-testid="receipt-total"
                      className="w-20 rounded border border-secondary bg-background px-1 py-0.5 text-sm text-text"
                    />
                    , to{' '}
                    <select
                      value={forWeek}
                      onChange={e => setForWeek(e.target.value === 'next' ? 'next' : 'this')}
                      aria-label="Which week this shop is for"
                      data-testid="receipt-week"
                      className="rounded border border-secondary bg-background px-1 py-0.5 text-sm text-text"
                    >
                      <option value="this">this week's</option>
                      <option value="next">next week's</option>
                    </select>
                    {' '}grocery spend
                    <span className="block text-xs text-text/50">
                      {alreadyLogged
                        ? 'A shop is already logged for today, so this is unticked. Tick it only if this is a different shop.'
                        : 'Check it against the TOTAL line. Untick if you already logged this shop from the grocery list.'}
                    </span>
                  </span>
                </label>
              )}
              {error && <p className="text-sm text-red-600">{error}</p>}
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setStep('input')}
                  className="text-sm text-text/50 hover:text-text transition-colors px-2 py-2.5"
                >
                  ← Back
                </button>
                <button
                  type="button"
                  onClick={handleAddAll}
                  disabled={bulkAdd.isPending || items.length === 0}
                  className="flex-1 rounded-[--radius-btn] bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-50 transition-colors"
                >
                  {bulkAdd.isPending || createSpendLog.isPending ? 'Adding…' : `Add ${items.length} item${items.length === 1 ? '' : 's'}`}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
