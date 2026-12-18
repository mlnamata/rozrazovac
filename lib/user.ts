const UUID_KEY = 'user_uuid'
const NICK_KEY = 'user_nickname'

function makeUuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  // starší mobilní prohlížeče / http bez randomUUID
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function safeSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* anonymní režim bez úložiště – nevadí */
  }
}

export function getUserUuid(): string {
  let id = safeGet(UUID_KEY)
  if (!id || id.length < 8) {
    id = makeUuid()
    safeSet(UUID_KEY, id)
  }
  return id
}

export const getSavedNickname = () => safeGet(NICK_KEY) ?? ''
export const saveNickname = (nick: string) => safeSet(NICK_KEY, nick)

/** Zda už hráč v daném kole viděl odpočet (po refreshi se neopakuje). */
export const wasRevealed = (round: number) => safeGet(`revealed_${round}`) === '1'
export const markRevealed = (round: number) => safeSet(`revealed_${round}`, '1')
