'use client'

import { useRef, useState } from 'react'
import { IconImage, IconLink, IconMinus, IconPlus, IconRefresh, IconSmile, IconGrid, IconPencil } from '@/components/icons'
import { SymbolView } from '@/components/SymbolView'
import { Button, Modal } from '@/components/ui'
import { teamColor } from '@/lib/colors'
import { LIBRARY, librarySymbol, pickFromLibrary, teamName } from '@/lib/library'
import { uploadSymbolImage } from '@/lib/supabase'
import type { SymbolItem } from '@/lib/types'

const MAX_TEAMS = 20
const isLibrary = (s: SymbolItem) => s.src.startsWith('/library/')

type Props = {
  symbols: SymbolItem[]
  counts: number[]
  onSave: (next: SymbolItem[]) => Promise<void>
}

/**
 * Týmy = sloty. Počet nastavíte tlačítky; nové sloty se vyplní z knihovny.
 * Každý slot jde vyměnit (knihovna / fotka / odkaz / emoji) a přejmenovat.
 */
export function TeamSetup({ symbols, counts, onSave }: Props) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [editing, setEditing] = useState<number | null>(null)
  const bulkRef = useRef<HTMLInputElement>(null)

  const save = async (next: SymbolItem[]) => {
    setErr(null)
    setBusy(true)
    try {
      await onSave(next)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const setCount = (n: number) => {
    const target = Math.max(0, Math.min(MAX_TEAMS, n))
    if (target === symbols.length) return
    if (target > symbols.length) return save([...symbols, ...pickFromLibrary(target - symbols.length, symbols)])
    return save(symbols.slice(0, target))
  }

  const reshuffleLibrary = () => {
    const custom = symbols.filter((s) => !isLibrary(s))
    const fresh = pickFromLibrary(symbols.length, custom)
    let k = 0
    return save(symbols.map((s) => (isLibrary(s) ? (fresh[k++] ?? s) : s)))
  }

  // Hromadné fotky: nahradí postupně sloty z knihovny, co přebývá, přidá jako nové týmy.
  const bulkUpload = async (files: FileList | null) => {
    if (!files?.length) return
    setErr(null)
    setBusy(true)
    const urls: string[] = []
    const errors: string[] = []
    for (const f of Array.from(files)) {
      try {
        urls.push(await uploadSymbolImage(f))
      } catch (e) {
        errors.push(e instanceof Error ? e.message : String(e))
      }
    }
    if (bulkRef.current) bulkRef.current.value = ''
    const next = symbols.slice()
    for (const src of urls) {
      const slot = next.findIndex(isLibrary)
      const item: SymbolItem = { kind: 'image', src }
      if (slot === -1) next.push(item)
      else next[slot] = item
    }
    setBusy(false)
    if (urls.length) await save(next.slice(0, MAX_TEAMS))
    if (errors.length) setErr(errors.join(' · '))
  }

  const replace = (i: number, item: SymbolItem) => {
    const next = symbols.slice()
    next[i] = { ...item, name: item.name ?? (symbols[i] && !isLibrary(symbols[i]) ? symbols[i].name : undefined) }
    setEditing(null)
    return save(next)
  }

  const rename = (i: number, name: string) => {
    const next = symbols.slice()
    next[i] = { ...next[i], name: name.trim().slice(0, 24) || undefined }
    return save(next)
  }

  return (
    <section className="panel p-4 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-1">Počet týmů</p>
          <div className="flex items-center gap-2">
            <Button size="sm" aria-label="Ubrat tým" disabled={busy || symbols.length === 0} onClick={() => void setCount(symbols.length - 1)}>
              <IconMinus />
            </Button>
            <span className="display num w-14 text-center text-5xl" aria-live="polite">
              {symbols.length}
            </span>
            <Button size="sm" aria-label="Přidat tým" disabled={busy || symbols.length >= MAX_TEAMS} onClick={() => void setCount(symbols.length + 1)}>
              <IconPlus />
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-ink px-4 text-sm font-semibold text-paper hover:bg-ink-2 ${busy ? 'pointer-events-none opacity-40' : ''}`}>
            <IconImage /> Nahrát vlastní fotky
            <input ref={bulkRef} type="file" accept="image/*" multiple className="sr-only" onChange={(e) => void bulkUpload(e.target.files)} />
          </label>
          <Button disabled={busy || !symbols.some(isLibrary)} onClick={() => void reshuffleLibrary()} title="Vymění obrázky z knihovny za jiné náhodné">
            <IconRefresh /> Jiné z knihovny
          </Button>
        </div>
      </div>

      <p className="mt-3 text-sm text-mute">
        Každý tým má svůj symbol. Když nenahrajete vlastní fotky, použijí se obrázky z knihovny. Klikněte na tým, pokud ho chcete vyměnit nebo přejmenovat.
      </p>

      {symbols.length === 0 ? (
        <div className="mt-4 flex flex-col items-center gap-3 rounded-lg border border-dashed border-line px-4 py-8 text-center">
          <p className="text-ink-2">Zatím žádné týmy.</p>
          <div className="flex flex-wrap justify-center gap-2">
            {[2, 3, 4, 5, 6].map((n) => (
              <Button key={n} variant={n === 4 ? 'ink' : 'outline'} disabled={busy} onClick={() => void setCount(n)}>
                {n} týmy
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {symbols.map((s, i) => (
            <li key={i}>
              <button
                onClick={() => setEditing(i)}
                disabled={busy}
                className="group relative flex w-full flex-col items-center gap-2 rounded-lg border border-line bg-paper/60 px-2 pb-3 pt-4 text-center transition-colors hover:border-ink disabled:opacity-60"
              >
                <span className="absolute inset-x-0 top-0 h-1.5 rounded-t-lg" style={{ background: teamColor(i).base }} />
                <SymbolView symbol={s} size="md" />
                <span className="display max-w-full text-xl [overflow-wrap:anywhere]">{teamName(s, i)}</span>
                <span className="text-[11px] text-mute">
                  {isLibrary(s) ? 'z knihovny' : s.kind === 'emoji' ? 'emoji' : 'vlastní'}
                  {counts[i] ? ` · ${counts[i]} hráčů` : ''}
                </span>
                <IconPencil className="absolute right-2 top-3 text-mute opacity-0 transition-opacity group-hover:opacity-100" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {busy && <p className="mt-3 text-sm text-mute">Ukládám…</p>}
      {err && (
        <p className="mt-3 rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad" role="alert">
          {err}
        </p>
      )}

      {editing !== null && symbols[editing] && (
        <SlotEditor
          index={editing}
          symbol={symbols[editing]}
          used={symbols}
          onClose={() => setEditing(null)}
          onReplace={(item) => void replace(editing, item)}
          onRename={(name) => void rename(editing, name)}
        />
      )}
    </section>
  )
}

type Tab = 'library' | 'file' | 'url' | 'emoji'
const QUICK_EMOJI = ['🦊', '🐸', '🐙', '🦄', '🐝', '🐧', '🦁', '🐢', '🍕', '🌵', '🚀', '⚡', '🔥', '🌈', '🍉', '🎸', '👽', '🤖', '🐳', '🍄']

function SlotEditor({
  index,
  symbol,
  used,
  onClose,
  onReplace,
  onRename,
}: {
  index: number
  symbol: SymbolItem
  used: SymbolItem[]
  onClose: () => void
  onReplace: (item: SymbolItem) => void
  onRename: (name: string) => void
}) {
  const [tab, setTab] = useState<Tab>('library')
  const [name, setName] = useState(symbol.name ?? '')
  const [url, setUrl] = useState('')
  const [emoji, setEmoji] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const usedSrc = new Set(used.map((s) => s.src))

  const upload = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setErr(null)
    try {
      onReplace({ kind: 'image', src: await uploadSymbolImage(file) })
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const tabs: [Tab, string, React.ReactNode][] = [
    ['library', 'Knihovna', <IconGrid key="g" />],
    ['file', 'Fotka', <IconImage key="i" />],
    ['url', 'Odkaz', <IconLink key="l" />],
    ['emoji', 'Emoji', <IconSmile key="s" />],
  ]

  return (
    <Modal open title={`Tým ${index + 1}`} onClose={onClose} wide>
      <div className="mb-5 flex items-center gap-4">
        <SymbolView symbol={symbol} size="md" />
        <form
          className="flex flex-1 items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            onRename(name)
          }}
        >
          <label className="flex flex-1 flex-col gap-1">
            <span className="eyebrow">Název týmu</span>
            <input className="field" value={name} maxLength={24} placeholder={`Tým ${index + 1}`} onChange={(e) => setName(e.target.value)} />
          </label>
          <Button type="submit" variant="ink">
            Uložit název
          </Button>
        </form>
      </div>

      <div role="tablist" className="mb-4 flex gap-1 border-b border-line">
        {tabs.map(([t, label, icon]) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-semibold ${tab === t ? 'border-ink text-ink' : 'border-transparent text-mute hover:text-ink'}`}
          >
            {icon}
            {label}
          </button>
        ))}
      </div>

      {tab === 'library' && (
        <ul className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
          {LIBRARY.map((e) => {
            const item = librarySymbol(e)
            const taken = usedSrc.has(item.src) && item.src !== symbol.src
            return (
              <li key={e.file}>
                <button
                  disabled={taken}
                  onClick={() => onReplace(item)}
                  title={taken ? `${e.name} – už použito` : e.name}
                  className={`flex w-full flex-col items-center gap-1 rounded-lg border p-1.5 text-[11px] ${
                    item.src === symbol.src ? 'border-ink bg-paper-2' : 'border-transparent hover:border-line'
                  } disabled:opacity-25`}
                >
                  <SymbolView symbol={item} size="md" />
                  <span className="truncate">{e.name}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {tab === 'file' && (
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-line p-8 text-center hover:border-ink">
          <IconImage className="text-3xl" />
          <span className="font-semibold">{busy ? 'Nahrávám…' : 'Vybrat fotku'}</span>
          <span className="text-xs text-mute">PNG, JPG, WebP nebo GIF. Velké fotky se samy zmenší.</span>
          <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => void upload(e.target.files?.[0])} />
        </label>
      )}

      {tab === 'url' && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!/^https?:\/\/\S+$/i.test(url.trim())) return setErr('Zadejte adresu obrázku začínající http:// nebo https://')
            onReplace({ kind: 'image', src: url.trim() })
          }}
        >
          <input className="field" inputMode="url" placeholder="https://…/obrazek.png" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Adresa obrázku" />
          <Button type="submit" variant="ink">
            Použít
          </Button>
        </form>
      )}

      {tab === 'emoji' && (
        <div className="flex flex-col gap-3">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              const v = emoji.trim()
              if (!v || [...v].length > 8) return setErr('Vložte jedno emoji')
              onReplace({ kind: 'emoji', src: v })
            }}
          >
            <input className="field text-xl" placeholder="Vložte emoji" value={emoji} onChange={(e) => setEmoji(e.target.value)} aria-label="Emoji" />
            <Button type="submit" variant="ink">
              Použít
            </Button>
          </form>
          <div className="flex flex-wrap gap-1">
            {QUICK_EMOJI.map((e) => (
              <button key={e} onClick={() => onReplace({ kind: 'emoji', src: e })} className="rounded-md px-2 py-1 text-2xl hover:bg-paper-2" aria-label={`Použít ${e}`}>
                {e}
              </button>
            ))}
          </div>
        </div>
      )}

      {err && (
        <p className="mt-3 rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad" role="alert">
          {err}
        </p>
      )}
    </Modal>
  )
}
