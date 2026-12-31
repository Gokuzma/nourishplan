// Shrinks a receipt photo on the device before upload: long edge ≤ 1600 px, JPEG.
export const RECEIPT_MAX_EDGE = 1600
export const MAX_RECEIPT_PHOTOS = 3

export interface ReceiptImage {
  data: string
  media_type: 'image/jpeg'
}

/**
 * The photo as it is shown on the phone (its "this way up" tag followed),
 * turned a further quarter turn clockwise `quarterTurns` times.
 */
export async function prepareReceiptImage(file: File, quarterTurns = 0): Promise<ReceiptImage> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, RECEIPT_MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  const sideways = quarterTurns % 2 === 1
  const canvas = document.createElement('canvas')
  canvas.width = sideways ? height : width
  canvas.height = sideways ? width : height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not read that photo.')
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate((quarterTurns * Math.PI) / 2)
  ctx.drawImage(bitmap, -width / 2, -height / 2, width, height)
  bitmap.close()
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
  return { data: dataUrl.slice(dataUrl.indexOf(',') + 1), media_type: 'image/jpeg' }
}

/** Several photos, each the way up it is shown. */
export function prepareReceiptImages(files: File[]): Promise<ReceiptImage[]> {
  // Not files.map(prepareReceiptImage): the photo's place in the list would be taken as its turns
  return Promise.all(files.map(file => prepareReceiptImage(file)))
}

/**
 * Reads photos with `read`, which gives null when nothing could be read. A
 * photo taken on its side is tried again turned a quarter each way.
 */
export async function readTurning<T>(files: File[], read: (images: ReceiptImage[]) => Promise<T | null>): Promise<T | null> {
  for (const quarterTurns of [0, 1, 3]) {
    const found = await read(await Promise.all(files.map(file => prepareReceiptImage(file, quarterTurns))))
    if (found !== null) return found
  }
  return null
}
