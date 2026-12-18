'use client'

import { useSyncExternalStore } from 'react'

const noopSubscribe = () => () => {}

/**
 * Hodnota dostupná jen v prohlížeči (localStorage, window.location…).
 * Na serveru a při hydrataci vrací `serverValue`, pak hned skutečnou hodnotu.
 * `read` musí vracet stabilní hodnotu (řetězec / null).
 */
export function useClientValue<T>(read: () => T, serverValue: T): T {
  return useSyncExternalStore(noopSubscribe, read, () => serverValue)
}
