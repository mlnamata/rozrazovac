'use client'

import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useMemo, useState } from 'react'
import { IconCopy, IconExpand, IconLock, IconQr, IconScale, IconShuffle, IconUnlock } from '@/components/icons'
import { Brand, Button, Modal, Spinner } from '@/components/ui'
import { useGame } from '@/hooks/useGame'
import { usePresence } from '@/hooks/usePresence'
import { teamName } from '@/lib/library'
import { useClientValue } from '@/lib/client'
import { isConfigured, projectRef, rpc } from '@/lib/supabase'
import type { AdminQuestion, Assignment, BadAttempt, GameState, GameStatus, RebalanceMove, SymbolItem } from '@/lib/types'
import { Presentation } from './Presentation'
import { AnswersDialog, AskPlayerDialog, QuestionFullscreen, QuestionsPanel } from './Questions'
import { TeamSetup } from './TeamSetup'
import { TeamsBoard } from './TeamsBoard'

const PW_KEY = 'tymovka_admin_pw'

export default function AdminPage() {
  // Heslo si pamatujeme jen v rámci záložky (sessionStorage) a vždy ho ověříme na serveru.
  // undefined = ještě nevíme (server / hydratace)
  const saved = useClientValue<string | null | undefined>(() => sessionStorage.getItem(PW_KEY), undefined)
  const [password, setPassword] = useState<string | null>(null)
  const [verified, setVerified] = useState<string | null>(null) // které uložené heslo už bylo ověřeno

  useEffect(() => {
    if (!saved || !isConfigured) return
    rpc<boolean>('admin_login', { p_password: saved })
      .then((ok) => {
        if (ok) setPassword(saved)
      })
      .catch(() => {})
      .finally(() => setVerified(saved))
  }, [saved])

  const checking = saved === undefined || (!!saved && verified !== saved && !password)

  if (!isConfigured) {
    return (
      <Centered>
        <p>
          Chybí připojení k databázi. Nastavte <code>NEXT_PUBLIC_SUPABASE_URL</code> a <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
        </p>
      </Centered>
    )
  }
  if (checking) {
    return (
      <Centered>
        <Spinner />
      </Centered>
    )
  }
  if (!password) {
    return (
      <Login
        onOk={(pw) => {
          sessionStorage.setItem(PW_KEY, pw)
          setPassword(pw)
        }}
      />
    )
  }
  return (
    <Dashboard
      password={password}
      onLogout={() => {
        sessionStorage.removeItem(PW_KEY)
        setPassword(null)
      }}
    />
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-5">{children}</main>
}

function Login({ onOk }: { onOk: (pw: string) => void }) {
  const [pw, setPw] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <Centered>
      <Brand />
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setErr(null)
          try {
            if (await rpc<boolean>('admin_login', { p_password: pw })) onOk(pw)
            else setErr('Špatné heslo.')
          } catch (e) {
            setErr(e instanceof Error ? e.message : 'Přihlášení se nepovedlo.')
          } finally {
            setBusy(false)
          }
        }}
      >
        <h1 className="display text-4xl">Organizátor</h1>
        <label htmlFor="pw" className="eyebrow mt-2">
          Heslo
        </label>
        <input id="pw" type="password" autoComplete="current-password" className="field h-12" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
        {err && (
          <p className="text-sm text-bad" role="alert">
            {err}
          </p>
        )}
        <Button type="submit" variant="ink" size="lg" busy={busy} className="mt-1">
          Přihlásit se
        </Button>
      </form>
    </Centered>
  )
}

const STATUS_LABEL: Record<GameStatus, string> = { SETUP: 'Příprava', ACTIVE: 'Soutěž běží', ENDED: 'Soutěž ukončena' }
const STATUS_DOT: Record<GameStatus, string> = { SETUP: 'bg-warn', ACTIVE: 'bg-ok animate-pulse', ENDED: 'bg-mute' }

type Confirm = { title: string; body: React.ReactNode; action: string; danger?: boolean; run: () => Promise<unknown> }

function Dashboard({ password, onLogout }: { password: string; onLogout: () => void }) {
  const { game, assignments, error, reload } = useGame()
  const online = usePresence(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [preview, setPreview] = useState<RebalanceMove[] | null>(null)
  const [bad, setBad] = useState<BadAttempt[]>([])
  const [badOpen, setBadOpen] = useState(false)
  const [redraw, setRedraw] = useState(false)
  const [questions, setQuestions] = useState<AdminQuestion[]>([])
  const [askTarget, setAskTarget] = useState<Assignment | null>(null)
  const [answersId, setAnswersId] = useState<number | null>(null)
  const [projectId, setProjectId] = useState<number | null>(null)
  const [presenting, setPresenting] = useState(false)
  const [dropOffline, setDropOffline] = useState(true)
  const [qrBig, setQrBig] = useState(false)

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 3500)
    return () => window.clearTimeout(t)
  }, [toast])

  /** Spustí admin akci; heslo doplní samo, chybu ukáže. */
  const act = async <T,>(fn: string, args: Record<string, unknown> = {}, ok?: string): Promise<T | undefined> => {
    setBusy(true)
    try {
      const res = await rpc<T>(fn, { p_password: password, ...args })
      if (ok) setToast({ text: ok })
      void reload()
      return res
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setToast({ text: msg, bad: true })
      if (msg.includes('Špatné heslo')) onLogout()
      return undefined
    } finally {
      setBusy(false)
    }
  }

  const counts = useMemo(() => (game ? game.images.map((_, i) => assignments.filter((a) => a.image_index === i).length) : []), [game, assignments])

  // Co hráči napsali – načte se znovu při každém novém pokusu (počítadlo chodí realtime) a v novém kole.
  const badCount = game?.bad_nickname_count ?? 0
  const round = game?.round ?? 0
  useEffect(() => {
    let alive = true
    rpc<BadAttempt[]>('admin_bad_nicknames', { p_password: password })
      .then((list) => {
        if (alive) setBad(list ?? [])
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [password, badCount, round])

  // Otázky a odpovědi – znovu při každé změně (question_seq chodí realtime).
  const questionSeq = game?.question_seq ?? 0
  useEffect(() => {
    let alive = true
    rpc<AdminQuestion[]>('admin_questions', { p_password: password })
      .then((list) => {
        if (alive) setQuestions(list ?? [])
      })
      .catch(() => {}) // databáze bez otázek
    return () => {
      alive = false
    }
  }, [password, questionSeq])

  /** Poslední osobní otázka u hráče → krátký řádek v seznamu týmů. */
  const questionInfo = useMemo(() => {
    const m = new Map<string, string>()
    for (const q of questions) {
      if (!q.target_uuid || m.has(q.target_uuid)) continue // seznam je od nejnovější
      const a = q.answers[0]
      m.set(q.target_uuid, a ? `odpověď: „${a.body}“` : q.active ? 'otázka čeká na odpověď' : '')
    }
    return m
  }, [questions])

  /** Proč má hráč trestné jméno. Bez nové migrace (chybí user_uuid) to nejde poznat → nic. */
  const reasons = useMemo(() => {
    const m = new Map<string, string>()
    if (bad.some((b) => b.user_uuid === undefined)) return m
    for (const a of assignments) {
      if (!a.is_joke_name) continue
      const typed = bad.find((b) => b.user_uuid === a.user_uuid && b.kind !== 'egg') // seznam je od nejnovějšího
      m.set(a.user_uuid, typed ? `napsal „${typed.nickname}“` : 'nezadal přezdívku')
    }
    return m
  }, [bad, assignments])

  if (!game) {
    return (
      <Centered>
        {error ? (
          <>
            <p>{error}</p>
            <Button onClick={() => void reload()}>Zkusit znovu</Button>
          </>
        ) : (
          <Spinner />
        )}
      </Centered>
    )
  }

  const status = game.status
  const spread = counts.length ? Math.max(...counts) - Math.min(...counts) : 0
  const onlineCount = online.size
  const waiting = [...online].filter((id) => !assignments.some((a) => a.user_uuid === id)).length
  // Přelosování: kdo z přiřazených má stránku otevřenou. Když nikdo, presence asi nejede → nechat všechny.
  const presentIds = assignments.filter((a) => online.has(a.user_uuid)).map((a) => a.user_uuid)
  const presenceKnown = presentIds.length > 0
  const offlineCount = assignments.length - presentIds.length
  const lockedCount = assignments.filter((a) => a.locked).length
  // Nové funkce potřebují aktualizovanou databázi (sloupec question_seq v game_state).
  const dbReady = game.question_seq !== undefined

  const runRedraw = async () => {
    const keep = presenceKnown && dropOffline ? presentIds : null
    const res = await act<{ players: number; removed: number; moved: number }>('admin_reshuffle_round', { p_keep: keep })
    if (res) setToast({ text: `Kolo ${game ? game.round + 1 : ''} – nový tým: ${res.players} ${czPlayers(res.players)}${res.removed ? `, odebráno ${res.removed}` : ''}` })
    setRedraw(false)
  }

  const saveSymbols = async (next: SymbolItem[]) => {
    // chybu (např. „nelze odebrat tým s hráči“) ukáže přímo editor týmů
    await rpc('admin_set_symbols', { p_password: password, p_images: next })
    void reload()
  }

  const startRebalance = async () => {
    const moves = await act<RebalanceMove[]>('admin_rebalance', { p_apply: false })
    if (moves) setPreview(moves)
  }

  const handlers = {
    onMove: (uid: string, index: number) => void act('admin_move_player', { p_user_uuid: uid, p_index: index }),
    onLockPlayer: (uid: string, locked: boolean) => void act('admin_set_player_lock', { p_user_uuid: uid, p_locked: locked }),
    onLockTeam: (index: number, locked: boolean) =>
      void act('admin_set_team_lock', { p_index: index, p_locked: locked }, locked ? 'Tým zamčen' : 'Tým odemčen'),
    onDelete: (a: Assignment) =>
      setConfirm({
        title: 'Smazat hráče?',
        body: (
          <p>
            <strong>{a.nickname || 'Hráč bez jména'}</strong> zmizí ze hry. Pokud má stránku otevřenou, může se připojit znovu.
          </p>
        ),
        action: 'Smazat',
        danger: true,
        run: () => act('admin_delete_player', { p_user_uuid: a.user_uuid }, 'Hráč smazán'),
      }),
    onRename: (a: Assignment) => {
      const name = window.prompt('Nová přezdívka', a.nickname)
      if (name !== null) void act('admin_rename_player', { p_user_uuid: a.user_uuid, p_nickname: name })
    },
  }

  return (
    <div className="min-h-dvh">
      {/* horní lišta */}
      <header className="sticky top-0 z-20 border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <Brand />
          <span className="ml-1 inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1 text-sm font-semibold">
            <span className={`h-2 w-2 rounded-full ${STATUS_DOT[status]}`} />
            {STATUS_LABEL[status]}
            {status === 'ACTIVE' && ` · kolo ${game.round}`}
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {status === 'SETUP' && (
              <Button variant="signal" busy={busy} disabled={game.images.length < 2} onClick={() => void act('admin_set_status', { p_status: 'ACTIVE' }, 'Soutěž začala')}>
                Začít soutěž
              </Button>
            )}
            {status === 'ACTIVE' && dbReady && assignments.length > 0 && (
              <Button variant="outline" onClick={() => setPresenting(true)} title="Losování, který tým řekne svůj názor">
                Prezentace
              </Button>
            )}
            {status === 'ACTIVE' && dbReady && (
              <Button
                variant="signal"
                disabled={busy || assignments.length === 0}
                title="Stejní lidé, nové týmy"
                onClick={() => {
                  setDropOffline(true)
                  setRedraw(true)
                }}
              >
                <IconShuffle /> Nové kolo
              </Button>
            )}
            {status === 'ACTIVE' && (
              <Button
                variant="ink"
                disabled={busy}
                onClick={() =>
                  setConfirm({
                    title: 'Ukončit soutěž?',
                    body: <p>Hráčům se ukáže konec soutěže. Týmy i hráči zůstanou uložení, takže můžete případně pokračovat.</p>,
                    action: 'Ukončit soutěž',
                    run: () => act('admin_set_status', { p_status: 'ENDED' }, 'Soutěž ukončena'),
                  })
                }
              >
                Ukončit soutěž
              </Button>
            )}
            {status === 'ENDED' && (
              <Button variant="ghost" busy={busy} onClick={() => void act('admin_set_status', { p_status: 'ACTIVE' }, 'Soutěž znovu běží')}>
                Pokračovat
              </Button>
            )}
            {status === 'ENDED' && (
              <Button
                variant="signal"
                disabled={busy}
                onClick={() =>
                  setConfirm({
                    title: 'Začít novou soutěž?',
                    body: (
                      <p>
                        Smažou se všichni hráči ({assignments.length}) a hra se vrátí do přípravy – lidé se znovu připojí přes QR kód. Symboly týmů a instrukce
                        zůstanou.
                      </p>
                    ),
                    action: 'Začít novou soutěž',
                    danger: true,
                    run: async () => {
                      await act('admin_new_round', {}, 'Nová soutěž připravena')
                      // otevřené otázky z minulé soutěže zavřít
                      for (const q of questions.filter((x) => x.active)) await rpc('admin_close_question', { p_password: password, p_id: q.id }).catch(() => {})
                    },
                  })
                }
              >
                Začít novou soutěž
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={onLogout}>
              Odhlásit
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-5 px-4 py-5">
        {!dbReady && (
          <section className="rounded-[10px] border-2 border-warn bg-warn/10 p-4 text-sm" role="alert">
            <p className="font-semibold">Databáze nemá poslední aktualizaci – Nové kolo, Prezentace a Otázky jsou zatím skryté.</p>
            <p className="mt-1">
              V Supabase otevřete projekt <strong className="num">{projectRef || '?'}</strong> (adresa v prohlížeči musí obsahovat{' '}
              <code>/project/{projectRef}</code>), v něm SQL Editor → New query, vložte celý soubor <code>supabase/AKTUALIZACE.sql</code> z repozitáře a
              dejte Run. Po úspěchu tahle zpráva sama zmizí.
            </p>
          </section>
        )}
        {/* čísla */}
        <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Stat label="Online" value={onlineCount} hint={waiting ? `${waiting} čeká na tým` : 'na hráčské stránce'} />
          <Stat label="V týmech" value={assignments.length} hint={`${game.images.length} týmů`} />
          <Stat
            label="Vyrovnanost"
            value={assignments.length ? (spread <= 1 ? 'OK' : `±${spread}`) : '–'}
            hint={spread <= 1 ? 'rozdíl nejvýš 1' : 'rozdíl mezi týmy'}
            tone={assignments.length && spread > 1 ? 'warn' : undefined}
          />
          <Stat
            label="Nevhodné přezdívky"
            value={game.bad_nickname_count}
            hint={game.bad_nickname_count ? 'zobrazit seznam' : 'zatím nikdo'}
            onClick={game.bad_nickname_count ? () => setBadOpen(true) : undefined}
          />
        </section>

        {/* ovládání kola */}
        {status !== 'SETUP' && (
          <section className="panel flex flex-wrap items-center gap-2 p-3">
            <Button
              variant={game.assignment_locked ? 'ink' : 'outline'}
              busy={busy}
              onClick={() =>
                void act('admin_set_assignment_lock', { p_locked: !game.assignment_locked }, game.assignment_locked ? 'Přiřazování odemčeno' : 'Přiřazování zamčeno')
              }
              title="Zamčené přiřazování = noví hráči čekají, dokud neodemknete"
            >
              {game.assignment_locked ? <IconLock /> : <IconUnlock />}
              {game.assignment_locked ? 'Přiřazování zamčené' : 'Zamknout přiřazování'}
            </Button>
            <Button disabled={busy || assignments.length === 0} onClick={() => void startRebalance()} title="Navrhne přesuny, vy je schválíte">
              <IconScale /> Vyrovnat týmy
            </Button>
            {game.assignment_locked && <span className="text-sm text-mute">Noví hráči teď čekají na odemčení.</span>}
          </section>
        )}

        <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
          <div className="grid content-start gap-5">
            {status !== 'SETUP' && (
              <TeamsBoard symbols={game.images} assignments={assignments} online={online} reasons={reasons} questionInfo={questionInfo} busy={busy} onAsk={dbReady ? setAskTarget : undefined} {...handlers} />
            )}
            <TeamSetup symbols={game.images} counts={counts} onSave={saveSymbols} />
          </div>

          <aside className="grid content-start gap-5">
            <QrPanel onExpand={() => setQrBig(true)} />
            {dbReady && (
              <QuestionsPanel
                questions={questions}
                players={assignments.length}
                busy={busy}
                onAsk={(body) => act('admin_ask', { p_body: body, p_target_uuid: null }, 'Otázka položena všem')}
                onShowAnswers={setAnswersId}
                onProject={setProjectId}
                onCloseQuestion={(id) => void act('admin_close_question', { p_id: id }, 'Otázka ukončena')}
              />
            )}
            <Instructions game={game} onSave={(text) => act('admin_set_instructions', { p_text: text }, 'Instrukce uloženy')} />
            <PasswordChange onSave={(pw) => act('admin_change_password', { p_new_password: pw }, 'Heslo změněno – přihlaste se znovu').then(onLogout)} />
          </aside>
        </div>
      </main>

      {/* potvrzení */}
      <Modal
        open={!!confirm}
        title={confirm?.title ?? ''}
        onClose={() => setConfirm(null)}
        actions={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              Zrušit
            </Button>
            <Button
              variant={confirm?.danger ? 'signal' : 'ink'}
              busy={busy}
              onClick={async () => {
                await confirm?.run()
                setConfirm(null)
              }}
            >
              {confirm?.action}
            </Button>
          </>
        }
      >
        {confirm?.body}
      </Modal>

      <AskPlayerDialog
        target={askTarget}
        suggestion={(() => {
          const typed = askTarget && bad.find((b) => b.user_uuid === askTarget.user_uuid && b.kind !== 'egg')
          return typed ? `Proč sis chtěl dát přezdívku „${typed.nickname}“?` : ''
        })()}
        history={askTarget ? questions.filter((q) => q.target_uuid === askTarget.user_uuid) : []}
        busy={busy}
        onAsk={(body) => act('admin_ask', { p_body: body, p_target_uuid: askTarget?.user_uuid }, 'Otázka odeslána')}
        onClose={() => setAskTarget(null)}
      />
      <AnswersDialog
        question={questions.find((q) => q.id === answersId) ?? null}
        onClose={() => setAnswersId(null)}
        onProject={(id) => {
          setAnswersId(null)
          setProjectId(id)
        }}
      />
      {projectId !== null && questions.some((q) => q.id === projectId) && (
        <QuestionFullscreen question={questions.find((q) => q.id === projectId)!} players={assignments.length} onClose={() => setProjectId(null)} />
      )}
      {presenting && (
        <Presentation
          game={game}
          assignments={assignments}
          question={questions.find((q) => q.target_uuid === null && q.active)}
          password={password}
          onError={(text) => setToast({ text, bad: true })}
          onClose={() => setPresenting(false)}
        />
      )}

      {/* přelosování: stejní lidé, nové týmy */}
      <Modal
        open={redraw}
        title="Nové kolo?"
        onClose={() => setRedraw(false)}
        actions={
          <>
            <Button variant="ghost" onClick={() => setRedraw(false)}>
              Zrušit
            </Button>
            <Button variant="signal" busy={busy} onClick={() => void runRedraw()}>
              Rozhodit týmy
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-sm">
          <p>
            Týmy se rozhodí znovu: hráči si nechají přezdívky, dostanou nový tým a začne kolo <span className="num">{game.round + 1}</span>. Na telefonu se jim znovu spustí
            odpočet a ukáže nový symbol.
          </p>
          {presenceKnown ? (
            <label className="flex cursor-pointer items-start gap-2.5">
              <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-signal" checked={dropOffline} onChange={(e) => setDropOffline(e.target.checked)} />
              <span>
                Odebrat ty, kdo už odešli (nemají stránku otevřenou){' '}
                <span className="num text-mute">
                  – {offlineCount} z {assignments.length}
                </span>
              </span>
            </label>
          ) : (
            <p className="text-mute">Nedá se zjistit, kdo je právě online, takže zůstanou všichni.</p>
          )}
          {lockedCount > 0 && <p className="text-mute">Zamčení hráči ({lockedCount}) zůstanou ve svém týmu.</p>}
        </div>
      </Modal>

      {/* návrh vyrovnání – musí se schválit */}
      <Modal
        open={!!preview}
        title="Vyrovnat týmy"
        onClose={() => setPreview(null)}
        actions={
          <>
            <Button variant="ghost" onClick={() => setPreview(null)}>
              {preview?.length ? 'Zamítnout' : 'Zavřít'}
            </Button>
            {!!preview?.length && (
              <Button
                variant="ink"
                busy={busy}
                onClick={async () => {
                  const done = await act<RebalanceMove[]>('admin_rebalance', { p_apply: true })
                  if (done) setToast({ text: `Přesunuto ${done.length} hráčů` })
                  setPreview(null)
                }}
              >
                Schválit {preview.length} přesunů
              </Button>
            )}
          </>
        }
      >
        {preview && preview.length === 0 ? (
          <p>Týmy jsou vyrovnané (nebo jde přesunout jen zamčené hráče). Není co měnit.</p>
        ) : (
          <>
            <p className="mb-3 text-ink-2">Navrhované přesuny. Zamčení hráči se nepřesouvají. Nic se nestane, dokud to neschválíte.</p>
            <ul className="divide-y divide-line rounded-lg border border-line">
              {preview?.map((m) => (
                <li key={m.user_uuid} className="flex items-center gap-2 px-3 py-2 text-sm">
                  <span className="flex-1 truncate font-semibold">{m.nickname || 'bez jména'}</span>
                  <span className="text-mute">{teamName(game.images[m.from], m.from)}</span>
                  <span aria-hidden>→</span>
                  <span className="font-semibold">{teamName(game.images[m.to], m.to)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Modal>

      <Modal open={badOpen} title="Nevhodné přezdívky" onClose={() => setBadOpen(false)}>
        {bad.length === 0 ? (
          <p className="text-sm text-mute">Seznam se zatím nenačetl.</p>
        ) : (
          <ul className="divide-y divide-line">
            {bad.map((b, i) => {
              const who = b.user_uuid ? assignments.find((a) => a.user_uuid === b.user_uuid) : undefined
              return (
                <li key={i} className="flex items-start justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold [overflow-wrap:anywhere]">„{b.nickname}“</p>
                    <p className="text-xs text-mute">
                      {b.kind === 'egg' ? 'Sprostá hláška, jméno mu zůstalo' : 'Trest – dostal náhradní jméno'}
                      {who
                        ? ` · teď ${who.nickname} (${teamName(game.images[who.image_index], who.image_index)})`
                        : b.user_uuid
                          ? ' · do týmu se zatím nepřipojil'
                          : ''}
                    </p>
                  </div>
                  <span className="num shrink-0 text-mute">{new Date(b.created_at).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' })}</span>
                </li>
              )
            })}
          </ul>
        )}
      </Modal>

      {qrBig && <QrFullscreen joined={assignments.length} onClose={() => setQrBig(false)} />}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-4 left-1/2 z-50 -translate-x-1/2 animate-rise rounded-lg px-4 py-2.5 text-sm font-semibold shadow-lg ${toast.bad ? 'bg-bad text-white' : 'bg-ink text-paper'}`}
        >
          {toast.text}
        </div>
      )}
    </div>
  )
}

/** 1 hráč, 2–4 hráči, 5+ hráčů */
function czPlayers(n: number) {
  return n === 1 ? 'hráč' : n >= 2 && n <= 4 ? 'hráči' : 'hráčů'
}

function Stat({
  label,
  value,
  hint,
  tone,
  onClick,
}: {
  label: string
  value: number | string
  hint: string
  tone?: 'warn'
  onClick?: () => void
}) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag onClick={onClick} className={`panel px-4 py-3 text-left ${onClick ? 'hover:border-ink' : ''}`}>
      <p className="eyebrow">{label}</p>
      <p className={`display num mt-1 text-4xl ${tone === 'warn' ? 'text-warn' : ''}`}>{value}</p>
      <p className={`mt-0.5 text-xs text-mute ${onClick ? 'underline underline-offset-2' : ''}`}>{hint}</p>
    </Tag>
  )
}

function useJoinUrl() {
  return useClientValue(() => `${window.location.origin}/`, '')
}

function QrPanel({ onExpand }: { onExpand: () => void }) {
  const url = useJoinUrl()
  const [copied, setCopied] = useState(false)
  return (
    <section className="panel p-4">
      <p className="eyebrow mb-3 flex items-center gap-1.5">
        <IconQr /> Připojení hráčů
      </p>
      <div className="grid place-items-center rounded-lg bg-white p-3">{url && <QRCodeSVG value={url} size={200} marginSize={1} fgColor="#17161a" />}</div>
      <p className="mt-3 truncate text-center text-sm font-semibold">{url.replace(/^https?:\/\//, '')}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button size="sm" onClick={onExpand}>
          <IconExpand /> Promítnout
        </Button>
        <Button
          size="sm"
          onClick={async () => {
            await navigator.clipboard?.writeText(url).catch(() => {})
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1500)
          }}
        >
          <IconCopy /> {copied ? 'Zkopírováno' : 'Kopírovat'}
        </Button>
      </div>
    </section>
  )
}

function QrFullscreen({ joined, onClose }: { joined: number; onClose: () => void }) {
  const url = useJoinUrl()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-paper p-6" role="dialog" aria-label="QR kód pro připojení" onClick={onClose}>
      <h2 className="display text-center text-[clamp(40px,7vw,96px)]">Naskenuj a zjisti svůj tým</h2>
      <div className="rounded-2xl bg-white p-5 shadow-[0_30px_60px_-30px_rgba(23,22,26,0.5)]">
        {url && <QRCodeSVG value={url} size={Math.min(560, typeof window !== 'undefined' ? window.innerHeight * 0.55 : 400)} marginSize={1} fgColor="#17161a" />}
      </div>
      <p className="display text-3xl">{url.replace(/^https?:\/\//, '').replace(/\/$/, '')}</p>
      <p className="num text-lg text-mute">Připojeno: {joined}</p>
      <p className="text-sm text-mute">Kliknutím nebo klávesou Esc zavřete</p>
    </div>
  )
}

function Instructions({ game, onSave }: { game: GameState; onSave: (text: string) => Promise<unknown> }) {
  const [text, setText] = useState(game.instructions)
  const [dirty, setDirty] = useState(false)
  // Převezmi změnu z databáze, pokud právě nepíšu.
  const [serverText, setServerText] = useState(game.instructions)
  if (serverText !== game.instructions) {
    setServerText(game.instructions)
    if (!dirty) setText(game.instructions)
  }
  return (
    <section className="panel p-4">
      <label htmlFor="instr" className="eyebrow mb-2 block">
        Instrukce pro hráče
      </label>
      <textarea
        id="instr"
        rows={5}
        className="field resize-y"
        placeholder={'víš co víš jak\n'}
        value={text}
        maxLength={2000}
        onChange={(e) => {
          setText(e.target.value)
          setDirty(true)
        }}
      />
      <p className="mt-1 text-xs text-mute">Zobrazí se hráčům pod jejich týmem.</p>
      <Button
        size="sm"
        variant="ink"
        className="mt-3"
        disabled={!dirty}
        onClick={async () => {
          await onSave(text)
          setDirty(false)
        }}
      >
        Uložit instrukce
      </Button>
    </section>
  )
}

function PasswordChange({ onSave }: { onSave: (pw: string) => Promise<unknown> }) {
  const [open, setOpen] = useState(false)
  const [pw, setPw] = useState('')
  return (
    <section className="panel p-4">
      {!open ? (
        <button className="text-sm font-semibold text-mute hover:text-ink" onClick={() => setOpen(true)}>
          Změnit heslo organizátora
        </button>
      ) : (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (pw.length >= 6) void onSave(pw)
          }}
        >
          <label htmlFor="newpw" className="eyebrow">
            Nové heslo (min. 6 znaků)
          </label>
          <input id="newpw" type="password" autoComplete="new-password" className="field" value={pw} onChange={(e) => setPw(e.target.value)} />
          <div className="flex gap-2">
            <Button size="sm" variant="ink" type="submit" disabled={pw.length < 6}>
              Uložit
            </Button>
            <Button size="sm" variant="ghost" type="button" onClick={() => setOpen(false)}>
              Zrušit
            </Button>
          </div>
        </form>
      )}
    </section>
  )
}
