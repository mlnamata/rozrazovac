import type { SymbolItem } from '@/lib/types'

/**
 * Vestavěná knihovna symbolů (Microsoft Fluent Emoji 3D, licence MIT – public/library/LICENSE-fluentui-emoji.txt).
 * Obrázky leží v /public/library, takže je servíruje stejný hosting jako aplikaci.
 */
export const LIBRARY: { file: string; name: string }[] = [
  { file: 'fox', name: 'Lišky' },
  { file: 'frog', name: 'Žáby' },
  { file: 'octopus', name: 'Chobotnice' },
  { file: 'unicorn', name: 'Jednorožci' },
  { file: 'honeybee', name: 'Včely' },
  { file: 'penguin', name: 'Tučňáci' },
  { file: 'lion', name: 'Lvi' },
  { file: 'turtle', name: 'Želvy' },
  { file: 'owl', name: 'Sovy' },
  { file: 'panda', name: 'Pandy' },
  { file: 'hedgehog', name: 'Ježci' },
  { file: 'koala', name: 'Koaly' },
  { file: 'butterfly', name: 'Motýli' },
  { file: 'dolphin', name: 'Delfíni' },
  { file: 'crab', name: 'Krabi' },
  { file: 'snail', name: 'Šneci' },
  { file: 'flamingo', name: 'Plameňáci' },
  { file: 't-rex', name: 'Dinosauři' },
  { file: 'spouting_whale', name: 'Velryby' },
  { file: 'rocket', name: 'Rakety' },
  { file: 'pizza', name: 'Pizzy' },
  { file: 'cactus', name: 'Kaktusy' },
  { file: 'watermelon', name: 'Melouny' },
  { file: 'avocado', name: 'Avokáda' },
  { file: 'mushroom', name: 'Houby' },
  { file: 'pineapple', name: 'Ananasy' },
  { file: 'cherries', name: 'Třešně' },
  { file: 'doughnut', name: 'Koblihy' },
  { file: 'rainbow', name: 'Duhy' },
  { file: 'fire', name: 'Plameny' },
  { file: 'high_voltage', name: 'Blesky' },
  { file: 'star', name: 'Hvězdy' },
  { file: 'snowflake', name: 'Vločky' },
  { file: 'sunflower', name: 'Slunečnice' },
  { file: 'crown', name: 'Koruny' },
  { file: 'ghost', name: 'Duchové' },
  { file: 'robot', name: 'Roboti' },
  { file: 'alien', name: 'Mimozemšťani' },
  { file: 'guitar', name: 'Kytary' },
  { file: 'soccer_ball', name: 'Míče' },
  { file: 'anchor', name: 'Kotvy' },
  { file: 'gem_stone', name: 'Diamanty' },
]

export const librarySymbol = (entry: (typeof LIBRARY)[number]): SymbolItem => ({
  kind: 'image',
  src: `/library/${entry.file}.webp`,
  name: entry.name,
})

/** Náhodné symboly z knihovny, které ještě nejsou použité. */
export function pickFromLibrary(count: number, used: SymbolItem[]): SymbolItem[] {
  const taken = new Set(used.map((s) => s.src))
  const free = LIBRARY.filter((e) => !taken.has(`/library/${e.file}.webp`))
  for (let i = free.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[free[i], free[j]] = [free[j], free[i]]
  }
  return free.slice(0, count).map(librarySymbol)
}

/** Jméno týmu: z knihovny, vlastní, nebo „Tým 3“. */
export const teamName = (symbol: SymbolItem | undefined, index: number) => symbol?.name?.trim() || `Tým ${index + 1}`
