import { useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { prepareReceiptImages, MAX_RECEIPT_PHOTOS } from '../../utils/receiptImage'
import type { ReceiptLine } from '../../utils/receiptMatch'

interface ReceiptReaderProps {
  /** Told the lines read, the store printed at the top, and the total paid. */
  onRead: (read: { lines: ReceiptLine[]; store: string; total: number | null }) => void
}

/**
 * Reads a store receipt, from photos (or screenshots of an online order) or from its text pasted in (an emailed
 * receipt), into its lines. Nothing is changed here: the lines are matched to
 * the list for the household to check.
 */
export function ReceiptReader({ onRead }: ReceiptReaderProps) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pasting, setPasting] = useState(false)
  const [pastedText, setPastedText] = useState('')

  async function read(body: Record<string, unknown>) {
    setError(null)
    setReading(true)
    try {
      const { data, error: fnError } = await supabase.functions.invoke('read-cart-screenshot', { body })
      if (fnError) throw fnError
      if (!data?.success) throw new Error(data?.error || 'Could not read that receipt.')
      const items = data.items as { name: string; plain_name?: string | null; brand?: string | null; quantity: number | null; unit: string | null; price: number | null }[]
      onRead({
        lines: items.map(item => ({ name: item.name, plainName: item.plain_name ?? '', brand: item.brand ?? null, price: item.price, quantity: item.quantity, unit: item.unit })),
        store: typeof data.store === 'string' ? data.store : '',
        total: typeof data.receiptTotal === 'number' ? data.receiptTotal : null,
      })
      setPasting(false)
      setPastedText('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that receipt. Try again.')
    } finally {
      setReading(false)
    }
  }

  async function readPhotos(files: File[]) {
    if (files.length === 0) return
    if (files.length > MAX_RECEIPT_PHOTOS) {
      setError(`Pick up to ${MAX_RECEIPT_PHOTOS} photos of one receipt.`)
      return
    }
    await read({ images: await prepareReceiptImages(files), receipt: true })
  }

  return (
    <div data-testid="receipt-reader">
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        aria-label="Photos of the receipt"
        onChange={e => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          readPhotos(files)
        }}
      />
      <div className="flex gap-2 flex-wrap">
        <button type="button" className="btn btn-sm" disabled={reading} onClick={() => fileInput.current?.click()}>
          {reading ? 'Reading it…' : 'Read the receipt or order'}
        </button>
        {!pasting && (
          <button type="button" className="btn btn-sm" disabled={reading} onClick={() => setPasting(true)}>
            Paste the receipt
          </button>
        )}
      </div>
      {pasting && (
        <div className="mt-2">
          <textarea
            value={pastedText}
            onChange={e => setPastedText(e.target.value)}
            rows={6}
            maxLength={20000}
            placeholder="Paste the receipt's lines, from an email or the store's site"
            aria-label="Receipt text"
            className="w-full"
            style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '6px 8px', fontSize: 13, color: 'var(--ink)' }}
          />
          <div className="flex gap-2 mt-1">
            <button type="button" className="btn btn-primary btn-sm" disabled={reading || pastedText.trim() === ''} onClick={() => read({ text: pastedText })}>
              {reading ? 'Reading it…' : 'Read it'}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => { setPasting(false); setPastedText('') }}>Cancel</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  )
}
