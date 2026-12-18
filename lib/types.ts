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
  /** Zvýší se při každé nové otázce/odpovědi (chybí, dokud neproběhne migrace otázek). */
  question_seq?: number
  /** Prezentace: tým, který je na řadě (null = nikdo), a kdo už mluvil. */
  presenting_team?: number | null
  presented?: number[]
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

/** Otázka, jak ji vidí hráč (jen nezodpovězené). */
export type PlayerQuestion = { id: number; body: string; personal: boolean }

export type QuestionAnswer = { user_uuid: string; nickname: string; body: string; created_at: string }

/** Otázka, jak ji vidí organizátor. target_uuid = null → pro všechny. */
export type AdminQuestion = {
  id: number
  body: string
  target_uuid: string | null
  active: boolean
  created_at: string
  answers: QuestionAnswer[]
}
