'use client'

import { useState } from 'react'
import type { SymbolItem } from '@/lib/types'

type Size = 'hero' | 'lg' | 'md' | 'sm'

const BOX: Record<Size, string> = {
  hero: 'h-[min(46vh,62vw,360px)] w-[min(46vh,62vw,360px)]',
  lg: 'h-32 w-32',
  md: 'h-14 w-14',
  sm: 'h-8 w-8',
}
const EMOJI: Record<Size, string> = {
  hero: 'text-[min(36vh,48vw,280px)]',
  lg: 'text-[96px]',
  md: 'text-[44px]',
  sm: 'text-[24px]',
}

export function SymbolView({ symbol, size = 'md', className = '' }: { symbol: SymbolItem | undefined; size?: Size; className?: string }) {
  const [broken, setBroken] = useState(false)
  const label = symbol?.name ? `Symbol týmu ${symbol.name}` : 'Symbol týmu'
  if (!symbol || broken) {
    return (
      <span className={`${BOX[size]} grid place-items-center rounded-lg border border-dashed border-line text-center text-[11px] text-mute ${className}`}>
        {broken ? 'obrázek nejde načíst' : '?'}
      </span>
    )
  }
  if (symbol.kind === 'emoji') {
    return (
      <span role="img" aria-label={label} className={`${BOX[size]} ${EMOJI[size]} grid select-none place-items-center leading-none ${className}`}>
        {symbol.src}
      </span>
    )
  }
  return (
    <img
      src={symbol.src}
      alt={label}
      draggable={false}
      onError={() => setBroken(true)}
      className={`${BOX[size]} object-contain ${size === 'hero' ? 'drop-shadow-[0_14px_18px_rgba(23,22,26,0.18)]' : ''} ${className}`}
    />
  )
}
