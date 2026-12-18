'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { isConfigured, supabase } from '@/lib/supabase'
import { normalizeSymbols, type Assignment, type GameState } from '@/lib/types'

type RawGame = Omit<GameState, 'images'> & { images: unknown }
const toGame = (raw: RawGame): GameState => ({ ...raw, images: normalizeSymbols(raw.images) })

const FALLBACK_MS = 15_000

type Loaded = { seq: number; game: RawGame | null; assignments: Assignment[] } | { seq: number; error: string }

async function load(seq: number): Promise<Loaded | null> {
  if (!isConfigured) return null
  const [g, a] = await Promise.all([
    supabase.from('game_state').select('*').eq('id', 1).maybeSingle(),
    supabase.from('assignments').select('*').order('created_at'),
  ])
  if (g.error || a.error) return { seq, error: 'Nepodařilo se načíst hru. Zkontrolujte připojení.' }
  return { seq, game: g.data as RawGame | null, assignments: (a.data ?? []) as Assignment[] }
}

/**
 * Stav hry + všechna přiřazení živě přes Supabase Realtime.
 * Pojistka pro mobily (websocket v kapse padá): obnovení při návratu do záložky,
 * po znovupřipojení a každých 15 s. Starší odpověď nikdy nepřepíše novější.
 */
export function useGame() {
  const [game, setGame] = useState<GameState | null>(null)
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)
  const applied = useRef(0)

  const apply = useCallback((res: Loaded | null) => {
    if (!res || res.seq < applied.current) return // starší odpověď nepřepíše novější
    if ('error' in res) {
      setError(res.error)
      return
    }
    applied.current = res.seq
    setError(null)
    if (res.game) setGame(toGame(res.game))
    setAssignments(res.assignments)
  }, [])

  const reload = useCallback(() => load(++seq.current).then(apply), [apply])

  useEffect(() => {
    if (!isConfigured) return
    load(++seq.current).then(apply)

    const channel = supabase
      .channel('tymovka-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_state' }, (payload) => {
        if (payload.eventType !== 'DELETE') setGame(toGame(payload.new as RawGame))
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'assignments' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const gone = (payload.old as Partial<Assignment>).user_uuid
          setAssignments((prev) => prev.filter((x) => x.user_uuid !== gone))
          return
        }
        const row = payload.new as Assignment
        setAssignments((prev) => {
          const i = prev.findIndex((x) => x.user_uuid === row.user_uuid)
          if (i === -1) return [...prev, row]
          const next = prev.slice()
          next[i] = row
          return next
        })
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void reload() // dorovnat, co šlo mimo
      })

    const onVisible = () => {
      if (document.visibilityState === 'visible') void reload()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    const timer = window.setInterval(onVisible, FALLBACK_MS)

    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
      window.clearInterval(timer)
      void supabase.removeChannel(channel)
    }
  }, [reload, apply])

  return { game, assignments, error, reload }
}
