import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

export const isConfigured = Boolean(url && key)
/** Označení Supabase projektu (část adresy před .supabase.co) – kvůli návodům v adminu. */
export const projectRef = url ? url.replace(/^https?:\/\//, '').split('.')[0] : ''

export const supabase = createClient(url || 'http://localhost', key || 'missing-key', {
  auth: { persistSession: false, autoRefreshToken: false },
})

/** Zavolá databázovou funkci; chybu vrátí s českou hláškou z databáze. */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message || 'Něco se pokazilo, zkuste to znovu.')
  return data as T
}

const MAX_SIDE = 1000

/** Zmenší fotku v prohlížeči (z mobilu mají klidně 8 MB) → WebP. */
async function downscale(file: File): Promise<Blob> {
  if (file.type === 'image/gif') return file
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) return file
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const webp = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.85))
  if (webp?.type === 'image/webp') return webp
  return (await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85))) ?? file
}

export async function uploadSymbolImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error(`${file.name}: není obrázek`)
  const blob = await downscale(file)
  if (blob.size > 3 * 1024 * 1024) throw new Error(`${file.name}: obrázek je moc velký (max 3 MB)`)
  const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/gif' ? 'gif' : blob.type === 'image/png' ? 'png' : 'jpg'
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`
  const { error } = await supabase.storage.from('symbols').upload(path, blob, {
    contentType: blob.type || 'image/jpeg',
    cacheControl: '31536000',
  })
  if (error) throw new Error(`${file.name}: nahrání se nepovedlo (${error.message})`)
  return supabase.storage.from('symbols').getPublicUrl(path).data.publicUrl
}
