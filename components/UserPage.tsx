'use client'

import confetti from 'canvas-confetti'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { SymbolView } from '@/components/SymbolView'
import { Brand, Button, Spinner } from '@/components/ui'
import { useGame } from '@/hooks/useGame'
import { usePresence } from '@/hooks/usePresence'
import { teamColor } from '@/lib/colors'
import { teamName } from '@/lib/library'
import { checkNickname, pickJokeName } from '@/lib/nicknames'
import { playBoop, playBuzzer, playFanfare, playTick, unlockAudio, vibrate } from '@/lib/sound'
import { isConfigured, rpc } from '@/lib/supabase'
import type { Assignment, GameState, JoinResult, PlayerQuestion } from '@/lib/types'
import { useClientValue } from '@/lib/client'
import { getSavedNickname, getUserUuid, markRevealed, saveNickname, wasRevealed } from '@/lib/user'

type Choice = { round: number; nickname: string; isJoke: boolean }

const ROCK_SECONDS = 10
const COUNTDOWN_FROM = 3

export default function UserPage() {
  // UUID jen v prohlížeči (localStorage) – na serveru ještě není.
  const uuid = useClientValue<string | null>(getUserUuid, null)

  if (!isConfigured) {
    return (
      <Shell>
        <p className="text-center">
          Aplikace ještě není připojená k databázi. Chybí proměnné <code>NEXT_PUBLIC_SUPABASE_URL</code> a{' '}
          <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
        </p>
      </Shell>
    )
  }
  if (!uuid) {
    return (
      <Shell>
        <Spinner label="Připojuji se ke hře…" />
      </Shell>
    )
  }
  return <Player uuid={uuid} />
}

function Player({ uuid }: { uuid: string }) {
  const data = useGame()
  usePresence(uuid)
  const joined = data.assignments.some((a) => a.user_uuid === uuid)
  return (
    <>
      <PlayerScreens uuid={uuid} {...data} />
      {data.game && joined && <QuestionSheet uuid={uuid} seq={data.game.question_seq ?? 0} />}
    </>
  )
}

function PlayerScreens({ uuid, game, assignments, error, reload }: { uuid: string } & ReturnType<typeof useGame>) {

  const [choice, setChoice] = useState<Choice | null>(null)
  const [kicked, setKicked] = useState(false)
  const mine = assignments.find((a) => a.user_uuid === uuid)
  const round = game?.round ?? 0
  const activeChoice = choice && choice.round === round ? choice : null

  // Admin hráče smazal → ukázat formulář znovu (nepřihlašovat ho hned zpátky).
  // Úprava stavu při změně dat přímo v renderu (doporučený vzor Reactu, bez efektu).
  const mineId = mine?.user_uuid ?? null
  const [prev, setPrev] = useState({ mineId, round })
  if (prev.mineId !== mineId || prev.round !== round) {
    setPrev({ mineId, round })
    if (prev.round !== round) setKicked(false)
    else if (mineId) setKicked(false)
    else if (game?.status === 'ACTIVE') {
      setChoice(null)
      setKicked(true)
    }
  }

  if (!game) {
    return (
      <Shell>
        {error ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <p>{error}</p>
            <Button variant="ink" onClick={() => void reload()}>
              Zkusit znovu
            </Button>
          </div>
        ) : (
          <Spinner label="Připojuji se ke hře…" />
        )}
      </Shell>
    )
  }

  const taken = assignments.map((a) => a.nickname)
  const choose = (c: Omit<Choice, 'round'>) => setChoice({ ...c, round })

  if (game.status === 'SETUP') {
    return (
      <Shell>
        <Heading eyebrow="Soutěž brzy začne" title="Připravujeme hru. Čekejte…" />
        {activeChoice ? (
          <Ready choice={activeChoice} onChange={() => setChoice(null)} />
        ) : (
          <NicknameStage
            uuid={uuid}
            taken={taken}
            onChosen={choose}
            hint="Mezitím si vymysli přezdívku. Jakmile organizátor kolo spustí, hned uvidíš svůj tým."
          />
        )}
      </Shell>
    )
  }

  if (game.status === 'ENDED') return <Ended game={game} mine={mine} />

  if (mine) return <Reveal key={round} game={game} mine={mine} />

  if (!activeChoice) {
    return (
      <Shell>
        {kicked && (
          <p className="w-full rounded-lg border border-warn/40 bg-warn/10 px-4 py-3 text-center text-sm">
            Organizátor tě odebral z týmu. Můžeš se připojit znovu.
          </p>
        )}
        <Heading eyebrow={`Soutěž běží · kolo ${round}`} title="Kdo jsi?" />
        <NicknameStage uuid={uuid} taken={taken} onChosen={choose} hint="Zadej přezdívku a zjisti, do jakého týmu patříš." />
      </Shell>
    )
  }

  return <Joining uuid={uuid} game={game} choice={activeChoice} onSettled={() => void reload()} />
}

/* ───────────── rozložení ───────────── */

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-10 pt-5">
      <header className="mb-8">
        <Brand />
      </header>
      <div className="flex flex-1 flex-col items-center justify-center gap-7">{children}</div>
    </main>
  )
}

function Heading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="w-full animate-rise">
      <p className="eyebrow mb-2">{eyebrow}</p>
      <h1 className="display text-[44px]">{title}</h1>
    </div>
  )
}

/* ───────────── přezdívka a easter eggy ───────────── */

type EggStage = { kind: 'egg'; emoji: string; message: string; nickname: string; isJoke: boolean }
type Stage = { kind: 'form' } | { kind: 'rock'; jokeName: string } | EggStage

function NicknameStage({
  uuid,
  taken,
  onChosen,
  hint,
}: {
  uuid: string
  taken: string[]
  onChosen: (c: { nickname: string; isJoke: boolean }) => void
  hint: string
}) {
  const [nick, setNick] = useState(getSavedNickname)
  const [stage, setStage] = useState<Stage>({ kind: 'form' })

  const report = (nickname: string, kind: 'offensive' | 'egg') => {
    const args = { p_user_uuid: uuid, p_nickname: nickname }
    // Starší databáze p_kind nezná → zkusit znovu bez něj.
    void rpc('report_bad_nickname', { ...args, p_kind: kind })
      .catch(() => rpc('report_bad_nickname', args))
      .catch(() => {})
  }

  const submit = (skip: boolean) => {
    unlockAudio() // kliknutí odemkne zvuk na mobilu
    const trimmed = nick.trim().slice(0, 30)
    if (skip || !trimmed) {
      const joke = pickJokeName(taken)
      playBoop()
      setStage({ kind: 'egg', emoji: '🤡', message: `Bez jména? Tak budeš ${joke}.`, nickname: joke, isJoke: true })
      return
    }
    const verdict = checkNickname(trimmed)
    if (verdict.kind === 'offensive') {
      report(trimmed, 'offensive')
      playBuzzer()
      vibrate([200, 100, 200])
      setStage({ kind: 'rock', jokeName: pickJokeName(taken) })
      return
    }
    saveNickname(trimmed)
    if (verdict.kind === 'egg') {
      if (verdict.countsAsBad) report(trimmed, 'egg')
      playBoop()
      setStage({ kind: 'egg', emoji: verdict.emoji, message: verdict.message, nickname: trimmed, isJoke: false })
      return
    }
    onChosen({ nickname: trimmed, isJoke: false })
  }

  if (stage.kind === 'rock') {
    return <Rock jokeName={stage.jokeName} onDone={() => onChosen({ nickname: stage.jokeName, isJoke: true })} />
  }
  if (stage.kind === 'egg') {
    return <Egg stage={stage} onDone={() => onChosen({ nickname: stage.nickname, isJoke: stage.isJoke })} />
  }

  return (
    <form
      className="flex w-full animate-rise flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        submit(false)
      }}
    >
      <p className="mb-2 text-ink-2">{hint}</p>
      <label htmlFor="nick" className="eyebrow">
        Přezdívka
      </label>
      <input
        id="nick"
        value={nick}
        onChange={(e) => setNick(e.target.value)}
        maxLength={30}
        autoComplete="nickname"
        enterKeyHint="go"
        placeholder="Kapitán Kotlík"
        className="field h-14 text-lg"
      />
      <p className="text-xs text-mute">Přezdívku uvidí jen organizátor. Spoluhráče musíš najít podle obrázku.</p>
      <Button type="submit" variant="ink" size="lg" className="mt-2">
        Pokračovat
      </Button>
      <Button type="button" variant="ghost" onClick={() => submit(true)}>
        Přeskočit
      </Button>
    </form>
  )
}

function Egg({ stage, onDone }: { stage: EggStage; onDone: () => void }) {
  const done = useRef(false)
  const finish = useCallback(() => {
    if (done.current) return
    done.current = true
    onDone()
  }, [onDone])
  useEffect(() => {
    const t = window.setTimeout(finish, 4000)
    return () => window.clearTimeout(t)
  }, [finish])
  return (
    <div className="panel flex w-full animate-pop flex-col items-center gap-4 px-6 py-8 text-center">
      <span className="text-7xl" aria-hidden>
        {stage.emoji}
      </span>
      <p className="display text-3xl">{stage.message}</p>
      <Button variant="ink" size="lg" onClick={finish} className="mt-2 w-full">
        Pokračovat
      </Button>
    </div>
  )
}

function useLatest<T>(value: T) {
  const ref = useRef(value)
  useEffect(() => {
    ref.current = value
  })
  return ref
}

function Rock({ jokeName, onDone }: { jokeName: string; onDone: () => void }) {
  const [left, setLeft] = useState(ROCK_SECONDS)
  const doneRef = useLatest(onDone)
  useEffect(() => {
    const t = window.setInterval(() => setLeft((s) => s - 1), 1000)
    return () => window.clearInterval(t)
  }, [])
  useEffect(() => {
    if (left <= 0) doneRef.current()
  }, [left, doneRef])

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-ink px-4 text-center text-paper">
      <img src="/are-you-serious.webp" alt="Are you serious?" className="w-full max-w-3xl animate-shake rounded-xl" />
      <p className="display text-4xl">Tohle jako přezdívka? Vážně?</p>
      <p className={`text-lg transition-opacity ${left <= 4 ? 'opacity-100' : 'opacity-0'}`}>
        Za trest budeš <strong className="text-signal">{jokeName}</strong>.
      </p>
      <p className="display num text-6xl text-signal" aria-live="polite">
        {Math.max(left, 0)}
      </p>
    </div>
  )
}

function Ready({ choice, onChange }: { choice: Choice; onChange: () => void }) {
  return (
    <div className="panel w-full animate-rise p-5">
      <p className="eyebrow mb-1">Jsi na seznamu</p>
      <p className="display text-3xl">{choice.nickname}</p>
      <p className="mt-3 text-ink-2">Až organizátor kolo spustí, losování proběhne samo. Nech stránku otevřenou.</p>
      <div className="mt-4 flex items-center gap-2 text-sm text-mute">
        <span className="h-2 w-2 animate-pulse rounded-full bg-ok" /> čekám na start
      </div>
      {!choice.isJoke && (
        <Button variant="ghost" size="sm" onClick={onChange} className="-ml-2.5 mt-3">
          Změnit přezdívku
        </Button>
      )}
    </div>
  )
}

/* ───────────── přiřazení ───────────── */

function Joining({ uuid, game, choice, onSettled }: { uuid: string; game: GameState; choice: Choice; onSettled: () => void }) {
  const [state, setState] = useState<'joining' | 'locked' | 'error'>('joining')
  const [attempt, setAttempt] = useState(0)
  const inFlight = useRef(false)
  const settled = useLatest(onSettled)
  const locked = game.assignment_locked

  useEffect(() => {
    if (locked || inFlight.current) return
    inFlight.current = true
    rpc<JoinResult>('join_game', { p_user_uuid: uuid, p_nickname: choice.nickname, p_is_joke: choice.isJoke })
      .then((res) => {
        if (res.status === 'locked') setState('locked')
        else {
          setState('joining')
          settled.current() // ok / not_active → načíst čerstvý stav
        }
      })
      .catch(() => setState('error'))
      .finally(() => {
        inFlight.current = false
      })
  }, [locked, uuid, choice, attempt, settled])

  if (locked || state === 'locked') {
    return (
      <Shell>
        <Heading eyebrow="Chvilku strpení" title="Přiřazování je zamčené" />
        <p className="w-full text-ink-2">
          Organizátor teď nikoho nového nepřidává. Nech stránku otevřenou, jakmile odemkne, dostaneš tým automaticky.
        </p>
        <p className="w-full text-sm text-mute">Čekáš jako {choice.nickname}.</p>
        {!locked && (
          <Button variant="outline" onClick={() => setAttempt((n) => n + 1)}>
            Zkusit znovu
          </Button>
        )}
      </Shell>
    )
  }
  if (state === 'error') {
    return (
      <Shell>
        <p className="text-center">Přiřazení se nepovedlo. Zkontroluj připojení.</p>
        <Button
          variant="ink"
          onClick={() => {
            setState('joining')
            setAttempt((n) => n + 1)
          }}
        >
          Zkusit znovu
        </Button>
      </Shell>
    )
  }
  return (
    <Shell>
      <Spinner label="Losuji tým…" />
    </Shell>
  )
}

/* ───────────── odpočet a lístek ───────────── */

function Reveal({ game, mine }: { game: GameState; mine: Assignment }) {
  const [revealed, setRevealed] = useState(() => wasRevealed(game.round))
  if (!revealed) {
    return (
      <Countdown
        onDone={() => {
          markRevealed(game.round)
          setRevealed(true)
          celebrate(mine.image_index)
        }}
      />
    )
  }
  return <Ticket game={game} mine={mine} />
}

function celebrate(index: number) {
  playFanfare()
  vibrate([80, 40, 80, 40, 200])
  const { base } = teamColor(index)
  const opts = { disableForReducedMotion: true, colors: [base, '#17161a', '#f2eee5'], scalar: 0.9 }
  void confetti({ ...opts, particleCount: 120, spread: 80, origin: { y: 0.55 } })
  window.setTimeout(() => {
    void confetti({ ...opts, particleCount: 60, angle: 60, spread: 60, origin: { x: 0, y: 0.75 } })
    void confetti({ ...opts, particleCount: 60, angle: 120, spread: 60, origin: { x: 1, y: 0.75 } })
  }, 300)
}

function Countdown({ onDone }: { onDone: () => void }) {
  const [n, setN] = useState(COUNTDOWN_FROM)
  const doneRef = useLatest(onDone)
  useEffect(() => {
    if (n <= 0) {
      doneRef.current()
      return
    }
    playTick(n === 1)
    vibrate(40)
    const t = window.setTimeout(() => setN((x) => x - 1), 1000)
    return () => window.clearTimeout(t)
  }, [n, doneRef])

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-ink text-paper">
      <p className="eyebrow !text-paper/60">Losuji tvůj tým</p>
      <span key={n} className="display num animate-count text-[42vw] leading-none sm:text-[220px]" aria-live="assertive">
        {Math.max(n, 1)}
      </span>
    </main>
  )
}

function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    const request = async () => {
      try {
        lock = (await navigator.wakeLock?.request('screen')) ?? null
      } catch {
        /* nepodporováno */
      }
    }
    void request()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void request()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      void lock?.release().catch(() => {})
    }
  }, [])
}

function Ticket({ game, mine }: { game: GameState; mine: Assignment }) {
  useWakeLock()
  const idx = mine.image_index
  const color = teamColor(idx)
  const symbol = game.images[idx]
  const name = teamName(symbol, idx)

  // Admin hráče přeřadil → upozornit.
  const [shownIdx, setShownIdx] = useState(idx)
  const [moved, setMoved] = useState(false)
  if (shownIdx !== idx) {
    setShownIdx(idx)
    setMoved(true)
  }
  // Prezentace: náš tým je na řadě → zavibrovat.
  const speaking = game.presenting_team ?? null
  const ourTurn = speaking === idx
  useEffect(() => {
    if (!ourTurn) return
    vibrate([300, 120, 300])
    playFanfare()
  }, [ourTurn])

  useEffect(() => {
    if (!moved) return
    celebrate(idx)
    const t = window.setTimeout(() => setMoved(false), 6000)
    return () => window.clearTimeout(t)
  }, [moved, idx])

  return (
    <main className="min-h-dvh px-4 pb-10 pt-4" style={{ background: color.base }}>
      <div className="mx-auto flex max-w-md flex-col gap-4">
        <div className="flex items-center justify-between" style={{ color: color.on }}>
          <span className="display text-lg">Tymovka</span>
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] opacity-80">Kolo {game.round}</span>
        </div>

        {moved && (
          <div className="animate-pop rounded-lg bg-ink px-4 py-3 text-center font-semibold text-paper" role="status">
            Organizátor tě přesunul do jiného týmu.
          </div>
        )}

        {ourTurn ? (
          <div className="animate-pop rounded-xl bg-ink px-4 py-4 text-center text-paper" role="status">
            <p className="eyebrow !text-paper/60">Prezentace</p>
            <p className="display mt-1 text-4xl">Jste na řadě!</p>
            <p className="mt-1 text-paper/80">Řekněte ostatním svůj názor.</p>
          </div>
        ) : (
          speaking !== null &&
          speaking < game.images.length && (
            <p className="rounded-lg bg-black/15 px-3 py-2 text-center text-sm font-semibold" style={{ color: color.on }} role="status">
              Teď mluví: {teamName(game.images[speaking], speaking)}
            </p>
          )
        )}

        <article key={idx} className="ticket animate-pop shadow-[0_18px_40px_-18px_rgba(0,0,0,0.45)]" style={{ ['--cut' as string]: '70%' }}>
          <div className="flex flex-col items-center px-6 pb-6 pt-7">
            <p className="eyebrow">Tvůj tým</p>
            <h1 className="display mt-1 text-center text-[clamp(34px,11.5vw,72px)] [overflow-wrap:anywhere]" style={{ color: color.base }}>
              {name}
            </h1>
            <div className="mt-4 grid w-full place-items-center rounded-xl py-5" style={{ background: color.tint }}>
              <SymbolView symbol={symbol} size="hero" />
            </div>
          </div>
          <div className="perforation" />
          <div className="grid grid-cols-[1fr_auto] items-end gap-4 px-6 pb-6 pt-5">
            <div className="min-w-0">
              <p className="eyebrow">Hráč</p>
              <p className="display truncate text-2xl">{mine.nickname || 'bez jména'}</p>
            </div>
            <div className="text-right">
              <p className="eyebrow">Tým</p>
              <p className="display num text-2xl">
                {String(idx + 1).padStart(2, '0')}
                <span className="text-mute">/{String(game.images.length).padStart(2, '0')}</span>
              </p>
            </div>
          </div>
        </article>

        <p className="text-center font-semibold" style={{ color: color.on }}>
          Najdi lidi se stejným symbolem.
        </p>

        {game.instructions.trim() && (
          <section className="panel p-4">
            <p className="eyebrow mb-1.5">Instrukce</p>
            <p className="whitespace-pre-wrap leading-relaxed">{game.instructions}</p>
          </section>
        )}

      </div>
    </main>
  )
}

function Ended({ game, mine }: { game: GameState; mine: Assignment | undefined }) {
  return (
    <Shell>
      <Heading eyebrow="Konec soutěže" title="Soutěž skončila. Díky za hru!" />
      {mine && (
        <div className="panel flex w-full items-center gap-4 p-4" style={{ borderLeft: `6px solid ${teamColor(mine.image_index).base}` }}>
          <SymbolView symbol={game.images[mine.image_index]} size="md" />
          <div className="min-w-0">
            <p className="display text-2xl">{teamName(game.images[mine.image_index], mine.image_index)}</p>
          </div>
        </div>
      )}
    </Shell>
  )
}

/* ───────────── otázky od organizátora ───────────── */

function QuestionSheet({ uuid, seq }: { uuid: string; seq: number }) {
  const [list, setList] = useState<PlayerQuestion[]>([])
  const [open, setOpen] = useState(true)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState(false)

  // Znovu načíst při každé změně otázek (seq chodí realtime se stavem hry).
  useEffect(() => {
    let alive = true
    rpc<PlayerQuestion[]>('player_questions', { p_user_uuid: uuid })
      .then((r) => {
        if (alive) setList(r ?? [])
      })
      .catch(() => {}) // databáze bez otázek → nic neukazovat
    return () => {
      alive = false
    }
  }, [uuid, seq])

  const q = list[0]
  // Přišla jiná otázka → otevřít a vyčistit pole.
  const [shownId, setShownId] = useState<number | null>(null)
  if ((q?.id ?? null) !== shownId) {
    setShownId(q?.id ?? null)
    setOpen(true)
    setText('')
    setFailed(false)
  }
  useEffect(() => {
    if (shownId !== null) vibrate(80)
  }, [shownId])

  if (!q) return null

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="fixed bottom-4 right-4 z-30 animate-pop rounded-full bg-ink px-4 py-2.5 text-sm font-semibold text-paper shadow-[0_12px_30px_-12px_rgba(0,0,0,0.6)]"
      >
        Otázka{list.length > 1 ? ` (${list.length})` : ''}
      </button>
    )
  }

  const send = async () => {
    if (!text.trim()) return
    setSending(true)
    setFailed(false)
    try {
      const ok = await rpc<boolean>('answer_question', { p_user_uuid: uuid, p_question_id: q.id, p_answer: text.trim() })
      if (ok) {
        playBoop()
        setList((l) => l.filter((x) => x.id !== q.id))
      } else setFailed(true)
    } catch {
      setFailed(true)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 p-3">
      <form
        className="panel mx-auto max-w-md animate-rise p-4 shadow-[0_-10px_40px_-12px_rgba(0,0,0,0.45)]"
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <p className="eyebrow">{q.personal ? 'Otázka jen pro tebe' : 'Otázka pro všechny'}</p>
        <p className="mt-1 text-lg font-semibold leading-snug [overflow-wrap:anywhere]">{q.body}</p>
        <textarea
          className="field mt-3 min-h-20 resize-none"
          value={text}
          maxLength={500}
          onChange={(e) => setText(e.target.value)}
          placeholder="Tvoje odpověď"
          aria-label="Tvoje odpověď"
        />
        {failed && <p className="mt-2 text-sm text-bad">Odpověď se nepodařilo odeslat. Zkus to znovu.</p>}
        <div className="mt-3 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Později
          </Button>
          <Button type="submit" variant="ink" busy={sending} disabled={!text.trim()}>
            Odeslat
          </Button>
        </div>
      </form>
    </div>
  )
}
