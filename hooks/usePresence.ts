'use client'

import { useEffect, useState } from 'react'
import { isConfigured, supabase } from '@/lib/supabase'

/**
 * Kdo má právě otevřenou hráčskou stránku (Supabase Realtime Presence).
 * Hráč se hlásí pod svým UUID, admin jen poslouchá (userUuid = null).
 */
export function usePresence(userUuid: string | null): Set<string> {
  const [online, setOnline] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    if (!isConfigured) return
    const key = userUuid ?? `admin-${Math.random().toString(36).slice(2)}`
    const channel = supabase.channel('tymovka-lobby', { config: { presence: { key } } })
    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<{ role: string }>()
        setOnline(
          new Set(
            Object.entries(state)
              .filter(([, metas]) => metas.some((m) => m.role === 'player'))
              .map(([k]) => k),
          ),
        )
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED' && userUuid) await channel.track({ role: 'player' })
      })
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [userUuid])

  return online
}
