/** 30 „potupných“ přezdívek pro ty, kdo jméno přeskočí nebo zadají něco nevhodného. */
export const JOKE_NAMES = [
  'Blboun', 'Nemehlo', 'Truhlík', 'Pecivál', 'Ťulpas',
  'Trouba', 'Mamlas', 'Ňouma', 'Popleta', 'Lempl',
  'Budižkničemu', 'Kopyto', 'Dřevák', 'Pařez', 'Jelito',
  'Tydýt', 'Trumbera', 'Moula', 'Bambula', 'Hňup',
  'Pako', 'Slepýš', 'Lenochod', 'Bramborák', 'Knedlík',
  'Bačkora', 'Cucák', 'Ťunťa', 'Šnek', 'Ořech',
]

/** Vybere potupné jméno, které ještě nikdo v kole nemá (když dojdou, přidá číslo). */
export function pickJokeName(taken: Iterable<string>): string {
  const used = new Set([...taken].map((n) => n.toLowerCase()))
  const free = JOKE_NAMES.filter((n) => !used.has(n.toLowerCase()))
  if (free.length) return free[Math.floor(Math.random() * free.length)]
  const base = JOKE_NAMES[Math.floor(Math.random() * JOKE_NAMES.length)]
  let i = 2
  while (used.has(`${base} ${i}`.toLowerCase())) i++
  return `${base} ${i}`
}

/** Malá písmena, bez diakritiky, leetspeak → písmena, bez mezer a opakování („kkkurrva“ → „kurva“). */
export function normalizeNickname(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[0@4]/g, (c) => ({ '0': 'o', '@': 'a', '4': 'a' })[c] ?? c)
    .replace(/[1!|]/g, 'i')
    .replace(/3/g, 'e')
    .replace(/[5$]/g, 's')
    .replace(/7/g, 't')
    .replace(/[^a-z]/g, '')
    .replace(/(.)\1+/g, '$1')
}

/**
 * Nevhodné výrazy (hledá se kdekoliv v přezdívce, po normalizaci).
 * Nevypisujeme je hráčům zpět – místo toho přijde The Rock a potupné jméno.
 */
const OFFENSIVE_ROOTS = [
  'negr', 'nigr', 'niga', 'niger', 'cikan', 'cigos', 'cigan',
  'buzerant', 'buzna', 'teplous', 'retard',
  'kokot', 'kurv', 'zmrd', 'mrdk', 'mrdat', 'mrdal', 'jebat', 'jebn', 'jebe', 'kunda',
  'pica', 'pice', 'picu', 'picus', 'curak', 'sracka', 'sukat',
  'hitler', 'nacist', 'hajl', 'heil',
  'fuck', 'shit', 'bitch', 'cunt', 'whore', 'slut', 'fag',
]

export type NicknameVerdict =
  | { kind: 'ok' }
  | { kind: 'offensive' }
  | { kind: 'egg'; emoji: string; message: string; countsAsBad: boolean }

type Egg = { match: string[]; mode?: 'exact' | 'contains'; emoji: string; message: string; bad?: boolean }

/**
 * Easter eggy. `exact` = celá přezdívka, `contains` = kdekoliv.
 * `bad` = počítá se do počítadla nevhodných přezdívek (ale jméno zůstane).
 */
const EGGS: Egg[] = [
  // ── sprostší, ale ne nenávistné: hláška + započítat
  { match: ['hovno', 'hovinko', 'hovna'], mode: 'contains', emoji: '💩', message: 'Tvoje kreativita je taky na hovno.', bad: true },
  { match: ['prdel', 'prdelka'], mode: 'contains', emoji: '🍑', message: 'Takhle vypadá tvoje IQ? Tak pojď, tým tě potřebuje.', bad: true },
  { match: ['debil', 'idiot', 'kreten', 'blbec', 'magor', 'dement'], mode: 'contains', emoji: '🧠', message: 'Sebereflexe je první krok k uzdravení.', bad: true },
  { match: ['penis', 'pindik', 'pták', 'ptak', 'kozy', 'kundicka'], mode: 'exact', emoji: '🍆', message: 'Je ti dvanáct? Asi jo.', bad: true },
  { match: ['sex', 'sexy', 'porno', 'porn'], mode: 'contains', emoji: '🔞', message: 'Klid, tady se jen rozřazuje do týmů.', bad: true },
  { match: ['chcanky', 'chcat', 'prdet', 'prd'], mode: 'exact', emoji: '💨', message: 'Fuj. Okno je tamhle.', bad: true },
  { match: ['dopice', 'doprdele', 'kurnik', 'sakra', 'krucinal'], mode: 'contains', emoji: '🤬', message: 'Nadávat budeš, až prohraješ.', bad: true },

  // ── slang a hlášky
  { match: ['vole', 'kamo', 'bracho', 'kamos', 'tyvole', 'tyjo'], mode: 'exact', emoji: '🤙', message: 'Čau, vole. Tohle si nechám jako tvoje jméno, ať víš.' },
  { match: ['admin', 'administrator', 'root', 'moderator', 'organizator'], mode: 'exact', emoji: '🕵️', message: 'Hezký pokus. Admin je jen jeden a ty to nejsi.' },
  { match: ['buh', 'god', 'jezis', 'jesus', 'alah', 'allah'], mode: 'exact', emoji: '🙏', message: 'I bohové musí do týmu. Bez výjimek.' },
  { match: ['test', 'tester', 'testik'], mode: 'exact', emoji: '🧪', message: 'Test proběhl úspěšně. Ty ne.' },
  { match: ['nikdo', 'anonym', 'anonymous', 'nobody', 'neznamy', 'ghost', 'duch'], mode: 'exact', emoji: '👻', message: 'Nikdo? Tak to tě nikdo nenajde.' },
  { match: ['chucknoris', 'chuck', 'noris'], mode: 'contains', emoji: '💪', message: 'Chuck Norris se do týmu nepřiřazuje. Tým se přiřazuje k němu.' },
  { match: ['batman', 'superman', 'spiderman', 'ironman'], mode: 'exact', emoji: '🦸', message: 'Superhrdina? Tak ukaž, co umíš, v týmu.' },
  { match: ['pepa', 'pepik', 'pepazdepa'], mode: 'exact', emoji: '🚂', message: 'Pepa z Depa dorazil!' },
  { match: ['karel', 'karlik', 'karlos'], mode: 'exact', emoji: '🙄', message: 'Karle, zase ty?' },
  { match: ['jagr', 'jaromirjagr'], mode: 'exact', emoji: '🏒', message: '68 na dresu, 1 v týmu.' },
  { match: ['skibidi', 'sigma', 'rizz', 'gyat', 'ohio', 'mewing'], mode: 'contains', emoji: '🚽', message: 'Skibidi toaleta ti tým nevybere. Ale my jo.' },
  { match: ['bruh', 'bro', 'cringe', 'yolo', 'swag'], mode: 'exact', emoji: '😎', message: 'Bruh. Fakt?' },
  { match: ['ja', 'jo', 'ne', 'ok', 'jmeno', 'prezdivka', 'nick', 'nickname'], mode: 'exact', emoji: '🪞', message: 'Velmi originální.' },
  { match: ['asdf', 'qwerty', 'qwertz', 'asd', 'jkl', 'xyz', 'abc', 'aaa', 'a', 'x'], mode: 'exact', emoji: '⌨️', message: 'Klávesnice ti asi spadla na obličej.' },
  { match: ['nevim', 'idk', 'nwm', 'nevimco'], mode: 'exact', emoji: '🤷', message: 'Nevadí, my taky ne.' },
  { match: ['elon', 'musk', 'elonmusk'], mode: 'exact', emoji: '🚀', message: 'Na Mars se nejede. Jedeš do týmu.' },
  { match: ['kral', 'king', 'kralovna', 'queen', 'princ', 'princezna', 'boss', 'sef'], mode: 'exact', emoji: '👑', message: 'Tvůj trůn je stejně velký jako ostatních.' },
  { match: ['tvojemama', 'tvojemamka', 'tvojemati', 'mama', 'mamka'], mode: 'exact', emoji: '👩', message: 'Ví tvoje máma, že tohle děláš?' },
  { match: ['pivo', 'pivko', 'plzen', 'kozel', 'budvar'], mode: 'exact', emoji: '🍺', message: 'Na zdraví! Ale nejdřív tým.' },
  { match: ['rum', 'vodka', 'slivovice', 'becherovka', 'fernet', 'panak'], mode: 'exact', emoji: '🥃', message: 'Alkohol až po hře.' },
  { match: ['ahoj', 'cau', 'cus', 'nazdar', 'hello', 'hi'], mode: 'exact', emoji: '👋', message: 'Ahoj taky! Ale tohle není jméno.' },
  { match: ['vitez', 'winner', 'sampion', 'legenda', 'goat'], mode: 'exact', emoji: '🐐', message: 'Sebevědomí máš. Teď ještě výsledky.' },
  { match: ['looser', 'loser', 'lusr', 'nula', 'noob', 'nub'], mode: 'exact', emoji: '🫠', message: 'Aspoň že víš, na čem jsi.' },
  { match: ['rakousko', 'slovak', 'nemec', 'polak'], mode: 'exact', emoji: '🗺️', message: 'Mezinárodní posila! Vítej.' },
  { match: ['shrek', 'oslik', 'fiona'], mode: 'exact', emoji: '🧅', message: 'Zlobři jsou jako cibule. Týmy taky.' },
  { match: ['rocky', 'rock', 'therock', 'dwayne', 'johnson'], mode: 'contains', emoji: '🤨', message: 'Can you smell what The Rock is cooking?' },
  { match: ['69', 'sixtynine'], mode: 'exact', emoji: '😏', message: 'Nice.' },
  { match: ['420'], mode: 'exact', emoji: '🌿', message: 'Tady se nehulí.' },
]

/** Výrazy, které by jinak spustily falešný poplach (Picasso, spice…). */
const ALLOWLIST = ['picas', 'spice', 'epice']
/** Krátké kořeny, které musí být celé slovo (jinak „fagot“ apod.). */
const WHOLE_WORD_ROOTS = ['fag']

const NORMALIZED_EGGS = EGGS.map((egg) => ({ egg, terms: egg.match.map(normalizeNickname).filter(Boolean) }))

function isOffensive(raw: string): boolean {
  const words = raw.split(/[\s._\-,;:/\\]+/).map(normalizeNickname).filter(Boolean)
  const joined = normalizeNickname(raw)
  const clean = (t: string) => ALLOWLIST.reduce((acc, a) => acc.split(a).join(''), t)
  for (const root of OFFENSIVE_ROOTS) {
    if (WHOLE_WORD_ROOTS.includes(root)) {
      if (words.includes(root)) return true
      continue
    }
    if (words.some((w) => clean(w).includes(root))) return true
    // „k o k o t“, „ku.rva“ → ve spojeném textu, ale jen delší kořeny (krátké by chytaly cizí jména)
    if (root.length >= 5 && clean(joined).includes(root)) return true
  }
  // slovo rozsekané mezerami/tečkami: „n e g r“, „ku.rva“
  const spaced = raw.replace(/[\s._\-]+/g, '')
  if (spaced.length !== raw.length && words.some((w) => w.length <= 2)) {
    const j = normalizeNickname(spaced)
    if (OFFENSIVE_ROOTS.some((r) => clean(j).includes(r))) return true
  }
  return false
}

export function checkNickname(raw: string): NicknameVerdict {
  const compact = raw.replace(/\s/g, '')
  // čísla (69, 420) se porovnávají bez normalizace
  for (const egg of EGGS) {
    if (egg.match.includes(compact)) return verdictFor(egg)
  }
  const n = normalizeNickname(raw)
  if (!n) return { kind: 'ok' }
  if (isOffensive(raw)) return { kind: 'offensive' }
  for (const { egg, terms } of NORMALIZED_EGGS) {
    const hit = egg.mode === 'contains' ? terms.some((t) => n.includes(t)) : terms.includes(n)
    if (hit) return verdictFor(egg)
  }
  return { kind: 'ok' }
}

function verdictFor(egg: Egg): NicknameVerdict {
  return { kind: 'egg', emoji: egg.emoji, message: egg.message, countsAsBad: Boolean(egg.bad) }
}
