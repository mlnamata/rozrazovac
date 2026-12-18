export type GameStatus = 'SETUP' | 'ACTIVE' | 'ENDED'

/** Symbol týmu: obrázek (knihovna / nahraný / URL) nebo emoji, volitelně s názvem týmu. */
export type SymbolItem = { kind: 'image' | 'emoji'; src: string; name?: string }

export type GameState = {
  id: number
  status: GameStatus
  images: SymbolItem[]
  instructions: string
  assignment_locked: boolean
  round: number
  bad_nickname_count: number
  updated_at: string
}

export type Assignment = {
  user_uuid: string
  image_index: number
  nickname: string
  is_joke_name: boolean
  locked: boolean
  created_at: string
}

export type JoinResult =
  | { status: 'ok'; assignment: Assignment }
  | { status: 'not_active' | 'locked' | 'no_symbols' }

/** Pokus o nevhodnou přezdívku. `user_uuid`/`kind` chybí, dokud není spuštěná migrace duvod_trestu. */
export type BadAttempt = { user_uuid?: string; nickname: string; kind?: 'offensive' | 'egg'; created_at: string }

export type RebalanceMove = { user_uuid: string; nickname: string; from: number; to: number }

/** `images` může obsahovat i holé URL (starší data) – sjednotíme. */
export function normalizeSymbols(raw: unknown): SymbolItem[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((item): SymbolItem | null => {
      if (typeof item === 'string') return { kind: 'image', src: item }
      if (item && typeof item === 'object' && typeof (item as SymbolItem).src === 'string') {
        const it = item as SymbolItem
        return { kind: it.kind === 'emoji' ? 'emoji' : 'image', src: it.src, name: typeof it.name === 'string' ? it.name : undefined }
      }
      return null
    })
    .filter((x): x is SymbolItem => x !== null)
}
