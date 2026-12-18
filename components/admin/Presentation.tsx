'use client'

import confetti from 'canvas-confetti'
import { useCallback, useEffect, useRef, useState } from 'react'
import { SymbolView } from '@/components/SymbolView'
import { Button } from '@/components/ui'
import { teamColor } from '@/lib/colors'
import { teamName } from '@/lib/library'
import { playFanfare, playTick, unlockAudio } from '@/lib/sound'
import { rpc } from '@/lib/supabase'
import type { AdminQuestion, Assignment, GameState } from '@/lib/types'

type Phase = 'idle' | 'spinning' | 'shown'

/**
 * Prezentační režim na plátno: losuje, který tým řekne svůj názor.
 * Každý tým přijde na řadu jednou, pak se začíná znovu (hlídá databáze).
 * Telefony vylosovaného týmu se rozsvítí až po doběhnutí animace.
 */
export function Presentation({
  game,
  assignments,
  question,
  password,
  onError,
  onClose,
}: {
  game: GameState
  assignments: Assignment[]
  question: AdminQuestion | undefined
  password: string
  onError: (msg: string) => void
  onClose: () => void
}) {
  const teams = game.images.map((_, i) => i).filter((i) => assignments.some((a) => a.image_index === i))
  // Kdo už mluvil: z odpovědi losování hned, z databáze (realtime) průběžně.
  const [done, setDone] = useState<number[]>(game.presented ?? [])
  const [serverDone, setServerDone] = useState(game.presented)
  if (serverDone !== game.presented) {
    setServerDone(game.presented)
    if (game.presented) setDone(game.presented)
  }
  const [phase, setPhase] = useState<Phase>(game.presenting_team != null ? 'shown' : 'idle')
  const [shown, setShown] = useState<number | null>(game.presenting_team ?? null)
  const timer = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current)
    },
    [],
  )

  const draw = useCallback(async () => {
    if (phase === 'spinning' || teams.length === 0) return
    unlockAudio()
    setPhase('spinning')
    let pick: number
    try {
      const res = await rpc<{ pick: number; presented: number[] }>('admin_present_draw', { p_password: password })
      pick = res.pick
      setDone(res.presented)
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e))
      setPhase(shown == null ? 'idle' : 'shown')
      return
    }
    // „Ruleta“: projíždí týmy, zpomaluje a zastaví na vylosovaném.
    const order = teams.length > 1 ? teams : [pick]
    const steps = 16 + order.length * 2
    // start dopočítaný tak, aby poslední krok skončil na vylosovaném týmu
    let pos = (order.indexOf(pick) - steps + order.length * 100) % order.length
    let step = 0
    const tick = () => {
      step += 1
      pos = (pos + 1) % order.length
      setShown(order[pos])
      playTick()
      if (step >= steps) {
        setShown(pick)
        setPhase('shown')
        playFanfare()
        const c = teamColor(pick)
        void confetti({ particleCount: 140, spread: 90, origin: { y: 0.55 }, colors: [c.base, c.tint, '#ffffff'] })
        rpc('admin_present_announce', { p_password: password, p_team: pick }).catch(() => {})
        return
      }
      const t = step / steps
      timer.current = window.setTimeout(tick, 60 + 420 * t * t * t)
    }
    tick()
  }, [phase, teams, password, shown, onError])

  const close = useCallback(() => {
    rpc('admin_present_stop', { p_password: password, p_reset: false }).catch(() => {})
    onClose()
  }, [password, onClose])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      if ((e.key === ' ' || e.key === 'Enter') && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        void draw()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [draw, close])

  const color = shown != null ? teamColor(shown) : null
  const left = teams.filter((i) => !done.includes(i)).length

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col p-6 transition-colors duration-300 sm:p-10"
      style={{ background: phase === 'shown' && color ? color.base : '#f2eee5', color: phase === 'shown' && color ? color.on : undefined }}
      role="dialog"
      aria-label="Prezentace"
    >
      <header className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <p className="eyebrow" style={{ color: 'inherit', opacity: 0.7 }}>
            Prezentace · kdo řekne svůj názor
          </p>
          {question && <p className="mt-2 max-w-4xl text-[clamp(20px,2.6vw,36px)] font-semibold leading-tight [overflow-wrap:anywhere]">{question.body}</p>}
        </div>
        <p className="num shrink-0 text-lg opacity-70">
          Zbývá {left} z {teams.length}
        </p>
      </header>

      <main className="grid flex-1 place-items-center">
        {teams.length === 0 ? (
          <p className="display text-4xl">Zatím žádný tým nemá hráče.</p>
        ) : shown == null ? (
          <div className="text-center">
            <p className="display text-[clamp(48px,9vw,140px)] leading-none">Který tým?</p>
            <p className="mt-4 text-xl opacity-70">Mezerníkem nebo tlačítkem losujete</p>
          </div>
        ) : (
          <div key={phase === 'shown' ? `s${shown}` : 'spin'} className={`flex flex-col items-center gap-6 text-center ${phase === 'shown' ? 'animate-pop' : ''}`}>
            <div className="grid h-[min(42vh,420px)] w-[min(42vh,420px)] place-items-center rounded-3xl bg-white/90 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.5)]">
              <SymbolView symbol={game.images[shown]} size="hero" />
            </div>
            <p className="display text-[clamp(48px,9vw,150px)] leading-none">{teamName(game.images[shown], shown)}</p>
            {phase === 'shown' && <p className="text-2xl font-semibold opacity-85">Jste na řadě – řekněte svůj názor</p>}
          </div>
        )}
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-4">
        <ul className="flex flex-wrap gap-2" aria-label="Týmy">
          {teams.map((i) => {
            const isDone = done.includes(i)
            return (
              <li
                key={i}
                title={teamName(game.images[i], i)}
                className={`grid h-12 w-12 place-items-center rounded-lg bg-white/80 ${isDone ? 'opacity-35' : ''} ${i === shown && phase === 'shown' ? 'ring-4 ring-ink' : ''}`}
              >
                <SymbolView symbol={game.images[i]} size="sm" />
              </li>
            )
          })}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="ghost"
            onClick={() => {
              rpc('admin_present_stop', { p_password: password, p_reset: true }).catch(() => {})
              setDone([])
              setShown(null)
              setPhase('idle')
            }}
          >
            Začít znovu
          </Button>
          <Button variant="outline" onClick={close}>
            Ukončit (Esc)
          </Button>
          <Button variant="signal" size="lg" busy={phase === 'spinning'} disabled={teams.length === 0} onClick={() => void draw()}>
            {phase === 'shown' ? 'Další tým' : 'Losovat tým'}
          </Button>
        </div>
      </footer>
    </div>
  )
}
