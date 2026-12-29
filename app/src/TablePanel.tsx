// The Table panel (VTTER-233, VTTER-312): one row for each character, group of foes and pot, with who it is, what is on it and
// what it holds, and the rest folded away. A character's name opens its sheet. The rows are engine/others.ts's, from what the
// API sent this member, and every value and its name come from the GameSet, so another GameSet's rows need no change here. The
// GM changes things in the GM panel, and each player their own beside their sheet.
import type { ReactNode } from 'react'
import { gameSettingsOf } from '../../api/src/game-settings.ts'
import { tokensDefinition } from '../../api/src/tokens.ts'
import AdventureBlock from './AdventureBlock.tsx'
import { AdventureProgress } from './AdventurePlay.tsx'
import type { Game } from './api/types.ts'
import CastFace from './CastFace.tsx'
import { memberName } from './engine/game.ts'
import { liveDefinition } from './engine/live.ts'
import { characterColour } from './engine/pieces.ts'
import { potOf, tableRows, type TableLine, type TableRow } from './engine/others.ts'
import { GameSettingLines } from './GameSettingFields.tsx'
import { Prop } from './LiveTable.tsx'
import { Holds } from './Others.tsx'
import { Allies } from './Rests.tsx'
import ScenePeople from './ScenePeople.tsx'
import { TableTokens } from './TokenActions.tsx'
import type { PartyFaces } from './usePartyFaces.ts'
import type { LiveTable as Live } from './useLiveTable.ts'
import { NO_PORTRAITS, type Portraits } from './usePortraits.ts'

interface Props {
  game: Game; table: Live; faces?: PartyFaces; portraits?: Portraits
  /** Show each one's cards and stacks of tokens on its row, where they are nowhere else on the screen. */
  holds?: boolean
  /** What stands beside the title. */
  children?: ReactNode
  mapName?: (id: string) => string | undefined
  /** Open this character's sheet. */
  onOpen: (characterId: string) => void
}

export default function TablePanel({ game, table, faces = {}, portraits = NO_PORTRAITS, holds = false, children, mapName = () => undefined, onOpen }: Props) {
  const { live, error, connected } = table
  const rows = tableRows(game, live)
  const gm = game.role === 'gm'
  // It is on the bar across the top.
  const pot = potOf(live)?.prop.id
  return (
    <section className="panel table-panel" aria-labelledby="party-title">
      <div className="panel-head">
        <h2 id="party-title">Table</h2>
        <span className="muted" role="status">{connected ? 'Live' : 'Catching up…'}</span>
        {children}
      </div>
      {!live
        ? <p className="muted">{error ?? 'Loading the table…'}</p>
        : (
          <>
            {!live.characters.length && <p className="muted">No characters at the table yet.</p>}
            {rows.length > 0 && (
              <ul className="table-rows" aria-label="At the table">
                {rows.map(r => <Row key={r.key} row={r} live={live} holds={holds} onOpen={onOpen} face={faces[r.characterId ?? ''] ?? portraits.fighters[r.lines[0]?.id]} onStale={portraits.stale} />)}
              </ul>
            )}
            {liveDefinition(live.gameSet).table.filter(p => p.id !== pot).map(p => (
              <div key={p.id} className="live-stat-line"><Prop p={p} value={live.table[p.id]} max={null} who="" edit={false} characters={live.characters} set={() => {}} /></div>
            ))}
          </>
        )}
      {!gm && live && <ThisScene game={game} table={table} portraits={portraits} />}
      <TheRest game={game} table={table} mapName={mapName} />
    </section>
  )
}

function Row({ row: r, live, face, holds, onOpen, onStale }: {
  row: TableRow; live: NonNullable<Live['live']>; face?: string; holds: boolean; onOpen: Props['onOpen']; onStale: () => void
}) {
  const fight = live.fight
  const told = r.lines.filter(l => l.values.length || l.marks.length || l.out)
  return (
    <li className={`table-row${r.active ? ' active' : ''}`} aria-label={r.name} data-row={r.key} tabIndex={-1}>
      <CastFace name={r.name} url={face} colour={r.characterId === undefined ? undefined : characterColour(live.characters.findIndex(c => c.characterId === r.characterId))} tone={r.hostile ? 'hostile' : undefined} onStale={onStale} />
      <div className="table-who">
        <p>
          {r.characterId !== undefined
            ? <button type="button" className="party-name" aria-label={`${r.name}: open the sheet`} onClick={() => onOpen(r.characterId!)}>{r.name}</button>
            : <b>{r.name}</b>}
          {(r.by || r.when) && <span className="muted">{[r.by, r.when].filter(Boolean).join(' · ')}</span>}
        </p>
        {told.map(l => <Line key={l.id} line={l} named={r.lines.length > 1} />)}
      </div>
      {holds && r.hold && <div className="table-holds"><Holds row={r.hold} fight={fight} /></div>}
    </li>
  )
}

const Line = ({ line: l, named }: { line: TableLine; named: boolean }) => (
  <p className="table-values">
    {named && <span>{l.name}</span>}
    {l.values.map(v => <span key={v.label}>{v.label} <b>{v.text}</b></span>)}
    {l.marks.map(m => <span key={m} className="chip-tag">{m}</span>)}
    {l.out && <span className="muted">out of the fight</span>}
  </p>
)

/** Who is here besides the characters. Nothing at all when nobody is. */
function ThisScene({ game, table, portraits }: { game: Game; table: Live; portraits: Portraits }) {
  const { allies = [], cast, play } = table.live!
  // Those met earlier are behind the People button on the stage (VTTER-350).
  const people = (table.live!.people ?? []).filter(p => !p.away)
  const helping = !cast && (!play || play.status === 'running') ? allies : []
  const names = [...new Set([...people, ...helping].map(p => p.name))]
  if (!names.length) return null
  const shown = names.length > 2 ? [names[0], `${names.length - 1} more`] : names
  return (
    <details className="table-fold">
      <summary><b>This scene</b> <span className="muted">{shown.join(' and ')} {names.length > 1 ? 'are' : 'is'} here</span></summary>
      <ScenePeople table={table} portraits={portraits} />
      {helping.length > 0 && <Allies game={game} view={table.live!} />}
    </details>
  )
}

/** What rarely changes: the adventure (the GM's is in the GM panel), the Game's settings and what is left to draw from. */
function TheRest({ game, table, mapName }: { game: Game; table: Live; mapName: (id: string) => string | undefined }) {
  const { live } = table
  const gm = game.role === 'gm'
  const tokens = tokensDefinition(live?.gameSet ?? game.gameSet)
  const by = live?.lastChange && game.members.find(m => m.playerId === live.lastChange!.playerId)
  const set = live?.fight?.game.filter(g => g.setting !== undefined) ?? []
  const session = live?.play?.session
  if (gm && !gameSettingsOf(game.gameSet).length && !live?.tokens && !live?.lastChange && !set.length) return null
  return (
    <details className="table-fold">
      <summary><b>{gm ? 'Settings' : 'Adventure and settings'}</b> {!!session && <span className="muted">Session {session}</span>}</summary>
      {!gm && <><AdventureProgress game={game} table={table} /><AdventureBlock game={game} table={table} mapName={mapName} /></>}
      <GameSettingLines game={game} />
      {set.length > 0 && <p className="muted">{set.map(g => `${g.label}: ${g.value}`).join(' · ')}</p>}
      {live && tokens && <TableTokens def={tokens} live={live} />}
      {live?.lastChange && <p className="fine">Last change: {live.lastChange.what}{by && ` (by ${memberName(by)})`}</p>}
    </details>
  )
}
