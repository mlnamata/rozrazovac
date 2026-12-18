'use client'

import { IconAsk, IconLock, IconTrash, IconUnlock } from '@/components/icons'
import { SymbolView } from '@/components/SymbolView'
import { teamColor } from '@/lib/colors'
import { teamName } from '@/lib/library'
import type { Assignment, SymbolItem } from '@/lib/types'

type Handlers = {
  onMove: (uid: string, index: number) => void
  onDelete: (a: Assignment) => void
  onLockPlayer: (uid: string, locked: boolean) => void
  onLockTeam: (index: number, locked: boolean) => void
  onRename: (a: Assignment) => void
  /** Chybí, dokud databáze nemá otázky. */
  onAsk?: (a: Assignment) => void
}

type Props = Handlers & {
  symbols: SymbolItem[]
  assignments: Assignment[]
  online: Set<string>
  /** Proč má hráč trestné jméno (uuid → text). */
  reasons: Map<string, string>
  /** Osobní otázka/odpověď (uuid → text). */
  questionInfo: Map<string, string>
  busy: boolean
}

export function TeamsBoard({ symbols, assignments, online, reasons, questionInfo, busy, ...h }: Props) {
  const teams = symbols.map((_, i) => assignments.filter((a) => a.image_index === i))
  const orphans = assignments.filter((a) => a.image_index >= symbols.length)
  const max = Math.max(1, ...teams.map((t) => t.length))

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {teams.map((players, i) => {
        const color = teamColor(i)
        const allLocked = players.length > 0 && players.every((p) => p.locked)
        return (
          <section key={i} className="panel flex flex-col overflow-hidden">
            <header className="flex items-center gap-3 p-3">
              <SymbolView symbol={symbols[i]} size="md" />
              <div className="min-w-0 flex-1">
                <p className="eyebrow">Tým {i + 1}</p>
                <h3 className="display text-2xl [overflow-wrap:anywhere]">{teamName(symbols[i], i)}</h3>
              </div>
              <div className="text-right">
                <p className="display num text-4xl" style={{ color: color.base }}>
                  {players.length}
                </p>
                <p className="text-[11px] text-mute">hráčů</p>
              </div>
            </header>
            {/* poměrný pruh – na první pohled je vidět, kdo má víc */}
            <div className="mx-3 h-1.5 overflow-hidden rounded-full bg-paper-2">
              <div className="h-full rounded-full transition-[width]" style={{ width: `${(players.length / max) * 100}%`, background: color.base }} />
            </div>
            <div className="flex items-center justify-between px-3 pb-1 pt-2">
              <span className="text-xs text-mute">{allLocked ? 'Celý tým je zamčený' : `${players.filter((p) => p.locked).length} zamčených`}</span>
              <button
                disabled={busy || players.length === 0}
                onClick={() => h.onLockTeam(i, !allLocked)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold hover:bg-paper-2 disabled:opacity-40"
                title={allLocked ? 'Odemknout celý tým' : 'Zamknout celý tým – vyrovnání ani zamíchání ho nezmění'}
              >
                {allLocked ? <IconUnlock /> : <IconLock />}
                {allLocked ? 'Odemknout tým' : 'Zamknout tým'}
              </button>
            </div>
            {players.length === 0 ? (
              <p className="px-3 pb-4 pt-1 text-sm text-mute">Zatím nikdo.</p>
            ) : (
              <ul className="divide-y divide-line border-t border-line">
                {players.map((p) => (
                  <PlayerRow key={p.user_uuid} p={p} online={online.has(p.user_uuid)} reason={reasons.get(p.user_uuid)} question={questionInfo.get(p.user_uuid)} symbols={symbols} busy={busy} {...h} />
                ))}
              </ul>
            )}
          </section>
        )
      })}
      {orphans.length > 0 && (
        <section className="panel border-bad/50 p-3">
          <h3 className="display mb-2 text-xl text-bad">Bez platného týmu ({orphans.length})</h3>
          <ul className="divide-y divide-line">
            {orphans.map((p) => (
              <PlayerRow key={p.user_uuid} p={p} online={online.has(p.user_uuid)} reason={reasons.get(p.user_uuid)} question={questionInfo.get(p.user_uuid)} symbols={symbols} busy={busy} {...h} />
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function PlayerRow({
  p,
  online,
  reason,
  question,
  symbols,
  busy,
  ...h
}: Handlers & { p: Assignment; online: boolean; reason?: string; question?: string; symbols: SymbolItem[]; busy: boolean }) {
  return (
    <li className="flex items-center gap-2 px-3 py-1.5">
      <span className={`h-2 w-2 shrink-0 rounded-full ${online ? 'bg-ok' : 'bg-line'}`} title={online ? 'Online' : 'Offline'} />
      <button className="group min-w-0 flex-1 text-left" onClick={() => h.onRename(p)} title="Přejmenovat">
        <span className="block truncate text-sm font-semibold group-hover:underline">
          {p.nickname || <span className="font-normal text-mute">bez jména</span>}
          {p.is_joke_name && <span className="ml-1.5 rounded bg-warn/15 px-1 text-[10px] font-semibold uppercase text-warn">trest</span>}
        </span>
        {reason && (
          <span className="block truncate text-xs text-mute" title={reason}>
            {reason}
          </span>
        )}
        {question && (
          <span className="block truncate text-xs text-ink-2" title={question}>
            {question}
          </span>
        )}
      </button>
      {h.onAsk && (
      <button
        onClick={() => h.onAsk?.(p)}
        aria-label={`Položit otázku ${p.nickname}`}
        title="Položit otázku jen tomuto hráči"
        className="rounded-md p-1.5 text-mute hover:bg-paper-2 hover:text-ink"
      >
        <IconAsk />
      </button>
      )}
      <button
        disabled={busy}
        onClick={() => h.onLockPlayer(p.user_uuid, !p.locked)}
        aria-pressed={p.locked}
        aria-label={p.locked ? `Odemknout ${p.nickname}` : `Zamknout ${p.nickname}`}
        title={p.locked ? 'Zamčený – vyrovnání ani zamíchání ho nepřesune' : 'Zamknout proti přeřazení'}
        className={`rounded-md p-1.5 ${p.locked ? 'bg-ink text-paper' : 'text-mute hover:bg-paper-2 hover:text-ink'}`}
      >
        {p.locked ? <IconLock /> : <IconUnlock />}
      </button>
      <select
        disabled={busy}
        value={p.image_index}
        onChange={(e) => h.onMove(p.user_uuid, Number(e.target.value))}
        aria-label={`Přeřadit ${p.nickname}`}
        title="Přeřadit do jiného týmu"
        className="w-[6.5rem] shrink-0 rounded-md border border-line bg-card px-1 py-1 text-xs"
      >
        {symbols.map((s, i) => (
          <option key={i} value={i}>
            {i + 1}. {teamName(s, i)}
          </option>
        ))}
      </select>
      <button
        disabled={busy}
        onClick={() => h.onDelete(p)}
        aria-label={`Smazat ${p.nickname}`}
        title="Smazat hráče"
        className="rounded-md p-1.5 text-mute hover:bg-bad/10 hover:text-bad"
      >
        <IconTrash />
      </button>
    </li>
  )
}
