/** Týmové barvy (index symbolu → barva). Syté, ale ne neonové; text vždy čitelný. */
export const TEAM_COLORS = [
  { base: '#e4572e', tint: '#f8ddd3', on: '#fff' },
  { base: '#2f5fd0', tint: '#d9e2f7', on: '#fff' },
  { base: '#e8b021', tint: '#f8ebc4', on: '#17161a' },
  { base: '#2f7d4f', tint: '#d5e8dc', on: '#fff' },
  { base: '#7a4bc2', tint: '#e5dbf3', on: '#fff' },
  { base: '#0f8a8a', tint: '#cfe8e8', on: '#fff' },
  { base: '#d0487f', tint: '#f5d8e4', on: '#fff' },
  { base: '#8a5a2b', tint: '#eadccc', on: '#fff' },
  { base: '#4d5560', tint: '#dcdfe3', on: '#fff' },
  { base: '#7c9a1e', tint: '#e4ecc9', on: '#17161a' },
]

export const teamColor = (index: number) => TEAM_COLORS[((index % TEAM_COLORS.length) + TEAM_COLORS.length) % TEAM_COLORS.length]
