// A character's whole sheet, over the table, to read (VTTER-233), opened from the docked one (PlaySheet.tsx). Lazy-loaded, so the
// sheet's own code stays out of the Game page's bundle. The API leaves out what only the character's player may read, and names it.
import { useEffect, useMemo, useRef } from 'react'
import { gamesApi } from './api/client.ts'
import type { LiveCharacter, TableSheet as Shared } from './api/types.ts'
import LazyPractice from './characters/LazyPractice.tsx'
import SheetView from './characters/SheetView.tsx'
import { withLive } from './engine/playSheet.ts'
import { openSheet } from './engine/sheet.ts'
import { findSheetRules } from './engine/sheetScreen.ts'
import Link from './Link.tsx'
import { pathFor } from './router.ts'
import { RulesButton } from './RulesButton.tsx'
import { LoadState } from './Shell.tsx'
import { useLoad } from './useLoad.ts'

export default function TableSheet({ gameId, characterId, name, face, state, onClose }: {
  gameId: string; characterId: string; name: string; face?: string
  /** Its live values, which the sheet shows as they are now. */
  state: LiveCharacter['state']
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  // A modal dialog keeps the focus inside, closes on Escape, and gives the focus back to what opened it.
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])
  const found = useLoad(() => gamesApi.characterSheet(gameId, characterId), [gameId, characterId])
  return (
    // Escape puts away the sheet alone, not the panel under it.
    <dialog ref={dialog} className="table-sheet" aria-label={`${name}: full sheet`} onClose={onClose} onKeyDown={e => { if (e.key === 'Escape') e.stopPropagation() }}>
      <div className="table-sheet-head">
        <span className="fine">The sheet as it was last saved, with its values at the table now.</span>
        <RulesButton />
        <button type="button" className="account-btn" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      {found.state.status === 'ready'
        ? <Sheet shared={found.state.data} name={name} face={face} state={state} />
        : <LoadState state={found.state} reload={found.reload} what="the sheet" />}
    </dialog>
  )
}

function Sheet({ shared: { character, mine, keptBack }, name, face, state }: { shared: Shared; name: string; face?: string; state: LiveCharacter['state'] }) {
  const rules = findSheetRules(character.gameSet)
  const sheet = useMemo(() => rules && openSheet(character, rules), [character, rules])
  if (!rules || !sheet) return <p className="notice" role="status">The app can't show this game's character sheets yet.</p>
  return (
    <>
      {keptBack.length > 0 && <p className="notice">Only {name}'s player can read: {keptBack.join(', ')}.</p>}
      {mine && <p><Link to={pathFor({ name: 'character', id: character.id })} className="account-btn">Edit your sheet</Link></p>}
      <SheetView
        sheet={withLive(sheet, state, rules)} rules={rules}
        practice={mine ? (row, title, close) => <LazyPractice sheet={sheet} gameSet={character.gameSet} row={row} name={title} close={close} /> : undefined}
        portrait={<div className="cs-portrait-wrap"><div className="cs-portrait">{face ? <img className="cs-portrait-img" src={face} alt="" /> : <div className="cs-portrait-inner"><span>No portrait yet</span></div>}</div></div>}
      />
    </>
  )
}
