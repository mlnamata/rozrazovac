'use client'

import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useState } from 'react'
import { IconAsk, IconExpand } from '@/components/icons'
import { Button, Modal } from '@/components/ui'
import { useClientValue } from '@/lib/client'
import type { AdminQuestion, Assignment } from '@/lib/types'

const time = (iso: string) => new Date(iso).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' })

/** Postranní panel: otázka pro všechny + historie. */
export function QuestionsPanel({
  questions,
  players,
  busy,
  onAsk,
  onShowAnswers,
  onProject,
  onCloseQuestion,
}: {
  questions: AdminQuestion[]
  players: number
  busy: boolean
  onAsk: (body: string) => Promise<unknown>
  onShowAnswers: (id: number) => void
  onProject: (id: number) => void
  onCloseQuestion: (id: number) => void
}) {
  const [text, setText] = useState('')
  const general = questions.filter((q) => q.target_uuid === null)
  const current = general.find((q) => q.active)
  const older = general.filter((q) => !q.active).slice(0, 5)

  return (
    <section className="panel p-4">
      <p className="eyebrow mb-3 flex items-center gap-1.5">
        <IconAsk /> Otázka pro všechny
      </p>

      {current && (
        <div className="mb-4 rounded-lg border border-line bg-paper-2 p-3">
          <p className="font-semibold leading-snug [overflow-wrap:anywhere]">{current.body}</p>
          <p className="num mt-1 text-sm text-mute">
            Odpovědělo {current.answers.length}
            {players ? ` z ${players}` : ''}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => onShowAnswers(current.id)}>
              Odpovědi
            </Button>
            <Button size="sm" onClick={() => onProject(current.id)}>
              <IconExpand /> Promítnout
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => onCloseQuestion(current.id)}>
              Ukončit
            </Button>
          </div>
        </div>
      )}

      <form
        className="flex flex-col gap-2"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!text.trim()) return
          await onAsk(text.trim())
          setText('')
        }}
      >
        <label htmlFor="ask-all" className="text-sm text-ink-2">
          {current ? 'Nová otázka nahradí tu současnou.' : 'Ukáže se všem na telefonu, odpovědi uvidíte tady.'}
        </label>
        <textarea id="ask-all" rows={2} maxLength={300} className="field resize-y" placeholder="Např. Co vás dnes nejvíc bavilo?" value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" variant="ink" size="sm" busy={busy} disabled={!text.trim()} className="self-start">
          Položit všem
        </Button>
      </form>

      {older.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <p className="eyebrow mb-1.5">Předchozí</p>
          <ul className="flex flex-col">
            {older.map((q) => (
              <li key={q.id}>
                <button className="flex w-full items-baseline justify-between gap-2 py-1 text-left text-sm hover:underline" onClick={() => onShowAnswers(q.id)}>
                  <span className="truncate">{q.body}</span>
                  <span className="num shrink-0 text-mute">{q.answers.length}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

/** Otázka pro jednoho hráče (třeba kvůli nevhodné přezdívce) + co už mu bylo položeno. */
export function AskPlayerDialog({
  target,
  suggestion,
  history,
  busy,
  onAsk,
  onClose,
}: {
  target: Assignment | null
  suggestion: string
  history: AdminQuestion[]
  busy: boolean
  onAsk: (body: string) => Promise<unknown>
  onClose: () => void
}) {
  const [text, setText] = useState(suggestion)
  // Otevření pro jiného hráče → předvyplnit jeho návrh.
  const [forUuid, setForUuid] = useState(target?.user_uuid ?? null)
  if ((target?.user_uuid ?? null) !== forUuid) {
    setForUuid(target?.user_uuid ?? null)
    setText(suggestion)
  }

  return (
    <Modal
      open={!!target}
      title={`Otázka pro ${target?.nickname || 'hráče'}`}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Zavřít
          </Button>
          <Button
            variant="ink"
            busy={busy}
            disabled={!text.trim()}
            onClick={async () => {
              await onAsk(text.trim())
              setText('')
            }}
          >
            Položit otázku
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        <p className="text-ink-2">Uvidí ji jen tenhle hráč na svém telefonu. Odpověď se objeví tady i u jeho jména.</p>
        <textarea rows={3} maxLength={300} className="field resize-y" value={text} onChange={(e) => setText(e.target.value)} placeholder="Na co se chcete zeptat?" autoFocus />
        {history.length > 0 && (
          <div className="border-t border-line pt-3">
            <p className="eyebrow mb-2">Dosavadní otázky</p>
            <ul className="flex flex-col gap-2.5">
              {history.map((q) => {
                const a = q.answers[0]
                return (
                  <li key={q.id}>
                    <p className="font-semibold [overflow-wrap:anywhere]">{q.body}</p>
                    {a ? (
                      <p className="[overflow-wrap:anywhere]">
                        <span className="text-mute">Odpověď ({time(a.created_at)}): </span>
                        {a.body}
                      </p>
                    ) : (
                      <p className="text-mute">{q.active ? 'Zatím neodpověděl.' : 'Bez odpovědi.'}</p>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  )
}

export function AnswersDialog({ question, onClose, onProject }: { question: AdminQuestion | null; onClose: () => void; onProject: (id: number) => void }) {
  return (
    <Modal
      open={!!question}
      title="Odpovědi"
      onClose={onClose}
      wide
      actions={
        question && (
          <Button onClick={() => onProject(question.id)}>
            <IconExpand /> Promítnout
          </Button>
        )
      }
    >
      {question && (
        <>
          <p className="mb-3 text-lg font-semibold leading-snug [overflow-wrap:anywhere]">{question.body}</p>
          {question.answers.length === 0 ? (
            <p className="text-mute">Zatím nikdo neodpověděl.</p>
          ) : (
            <ul className="divide-y divide-line">
              {question.answers.map((a) => (
                <li key={a.user_uuid} className="grid grid-cols-[8rem_1fr_auto] gap-3 py-2 text-sm">
                  <span className="truncate font-semibold">{a.nickname || 'bez jména'}</span>
                  <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{a.body}</span>
                  <span className="num text-mute">{time(a.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Modal>
  )
}

/** Promítání otázky: velký text + QR – lidi naskenují a odpoví z telefonu. */
export function QuestionFullscreen({ question, players, onClose }: { question: AdminQuestion; players: number; onClose: () => void }) {
  const url = useClientValue(() => `${window.location.origin}/`, '')
  const [showAnswers, setShowAnswers] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-paper p-6 sm:p-10" role="dialog" aria-label="Promítání otázky">
      <div className="grid flex-1 items-center gap-8 lg:grid-cols-[1fr_auto]">
        <div className="min-w-0">
          <p className="eyebrow mb-3">Otázka pro všechny</p>
          <h2 className="display text-[clamp(36px,6vw,88px)] leading-[0.95] [overflow-wrap:anywhere]">{question.body}</h2>
          <p className="num mt-6 text-2xl text-mute">
            Odpovědělo {question.answers.length}
            {players ? ` z ${players}` : ''}
          </p>
          {showAnswers && (
            <ul className="mt-6 flex max-h-[38vh] flex-wrap content-start gap-2 overflow-y-auto">
              {question.answers.map((a) => (
                <li key={a.user_uuid} className="animate-rise rounded-lg border border-line bg-card px-3 py-2 text-lg">
                  <span className="font-semibold">{a.nickname || 'bez jména'}:</span> {a.body}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-col items-center gap-3">
          <div className="rounded-2xl bg-white p-4 shadow-[0_30px_60px_-30px_rgba(23,22,26,0.5)]">
            {url && <QRCodeSVG value={url} size={Math.min(420, typeof window !== 'undefined' ? window.innerHeight * 0.45 : 320)} marginSize={1} fgColor="#17161a" />}
          </div>
          <p className="display text-2xl">Naskenuj a odpověz</p>
          <p className="text-mute">{url.replace(/^https?:\/\//, '').replace(/\/$/, '')}</p>
        </div>
      </div>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button onClick={() => setShowAnswers((v) => !v)}>{showAnswers ? 'Skrýt odpovědi' : 'Ukázat odpovědi'}</Button>
        <Button variant="ink" onClick={onClose}>
          Zavřít (Esc)
        </Button>
      </div>
    </div>
  )
}
