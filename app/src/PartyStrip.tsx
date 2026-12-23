// The party, for everyone at the table (VTTER-233): the table's own values and a row for each character with its portrait,
// its main live values and what is on it, in a fight or out of one. A name opens that character's sheet to read. Every
// value and its name come from the GameSet's live properties, so another GameSet's rows need no change here. The GM
// changes them in the GM panel, and each player their own beside their sheet.
import { tokensDefinition } from '../../api/src/tokens.ts'
import type { Game } from './api/types.ts'
import CastFace from './CastFace.tsx'
import { memberName } from './engine/game.ts'
import { inShort, liveDefinition, myLiveCharacter } from './engine/live.ts'
import { Prop } from './LiveTable.tsx'
import { TableTokens } from './TokenActions.tsx'
import type { PartyFaces } from './usePartyFaces.ts'
import type { LiveTable as Live } from './useLiveTable.ts'

export default function PartyStrip({ game, table, faces = {}, onOpen }: {
  game: Game; table: Live; faces?: PartyFaces
  /** Open this character's sheet. */
  onOpen: (characterId: string) => void
}) {
  const { live, error, connected } = table
  const def = liveDefinition(live?.gameSet ?? game.gameSet)
  const tokens = tokensDefinition(live?.gameSet ?? game.gameSet)
  const mine = myLiveCharacter(game, live)?.row.characterId
  const bringer = (characterId: string) => game.members.find(m => m.character?.id === characterId)
  const by = live?.lastChange && game.members.find(m => m.playerId === live.lastChange!.playerId)
  return (
    <section className="panel" aria-labelledby="party-title">
      <div className="panel-head">
        <h2 id="party-title">The table</h2>
        <span className="muted" role="status">{connected ? 'Live' : 'Catching up every few seconds'}</span>
      </div>
      {!live
        ? <p className="muted">{error ?? 'Loading the table…'}</p>
        : (
          <>
            {def.table.map(p => (
              <div key={p.id} className="live-stat-line"><Prop p={p} value={live.table[p.id]} max={null} who="" edit={false} characters={live.characters} set={() => {}} /></div>
            ))}
            {live.characters.length === 0
              ? <p className="muted">No characters at the table yet.</p>
              : (
                <ul className="rows" aria-label="Characters">
                  {live.characters.map(c => {
                    const from = bringer(c.characterId)
                    const name = from?.character?.name ?? 'A character'
                    const values = inShort(def.character, c)
                    return (
                      <li key={c.characterId} className="row party-row" aria-label={name}>
                        <CastFace name={name} url={faces[c.characterId]} />
                        <div className="party-what">
                          <p>
                            <button type="button" className="party-name" aria-haspopup="dialog" aria-label={`${name}: open the sheet`} onClick={() => onOpen(c.characterId)}>{name}</button>
                            <span className="muted">{c.characterId === mine ? 'you' : from && memberName(from)}</span>
                          </p>
                          <p className="party-values">
                            {values.filter(v => !v.mark).map(v => <span key={v.id} className="live-stat">{v.label} <span className="live-value">{v.text}</span></span>)}
                            {values.filter(v => v.mark).map(v => <span key={v.id} className="chip-tag">{v.text}</span>)}
                          </p>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            {tokens && <TableTokens def={tokens} live={live} />}
            {live.lastChange && <p className="fine">Last change: {live.lastChange.what}{by && ` (by ${memberName(by)})`}</p>}
          </>
        )}
    </section>
  )
}
