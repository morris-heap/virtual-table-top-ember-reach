// A character's sheet, opened from the party's rows to read (VTTER-233). Lazy-loaded, so the sheet's own code stays out of the
// Game page's bundle. The API leaves out what only the character's player may read, and names it.
import { useEffect, useMemo, useRef } from 'react'
import { parseSheet } from '../../api/src/sheet.ts'
import { gamesApi } from './api/client.ts'
import type { TableSheet as Shared } from './api/types.ts'
import SheetView from './characters/SheetView.tsx'
import { findSheetRules } from './engine/sheetScreen.ts'
import Link from './Link.tsx'
import { pathFor } from './router.ts'
import { LoadState } from './Shell.tsx'
import { useLoad } from './useLoad.ts'

export default function TableSheet({ gameId, characterId, name, face, onClose }: {
  gameId: string; characterId: string; name: string; face?: string; onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  // A modal dialog keeps the focus inside, closes on Escape, and gives the focus back to what opened it.
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])
  const found = useLoad(() => gamesApi.characterSheet(gameId, characterId), [gameId, characterId])
  return (
    <dialog ref={dialog} className="table-sheet" aria-label={`${name}'s sheet`} onClose={onClose}>
      <div className="table-sheet-head">
        <span className="fine">The sheet as it was last saved. What has changed in this adventure is with the party in Table.</span>
        <button type="button" className="account-btn" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      {found.state.status === 'ready'
        ? <Sheet shared={found.state.data} name={name} face={face} />
        : <LoadState state={found.state} reload={found.reload} what="the sheet" />}
    </dialog>
  )
}

function Sheet({ shared: { character, mine, keptBack }, name, face }: { shared: Shared; name: string; face?: string }) {
  const rules = findSheetRules(character.gameSet)
  const sheet = useMemo(() => {
    if (!rules) return null
    const read = parseSheet(character, character.gameSet)
    // Every rank is listed, 0 included, as on the sheet's own page.
    for (const f of rules.def.fields) if (f.type === 'ranks') read[f.id] = Object.fromEntries(f.names.map(n => [n, read[f.id][n] ?? 0]))
    return read
  }, [character, rules])
  if (!rules || !sheet) return <p className="notice" role="status">The app can't show this game's character sheets yet.</p>
  return (
    <>
      {keptBack.length > 0 && <p className="notice">Only {name}'s player can read: {keptBack.join(', ')}.</p>}
      {mine && <p><Link to={pathFor({ name: 'character', id: character.id })} className="account-btn">Edit your sheet</Link></p>}
      <SheetView sheet={sheet} rules={rules} portrait={<div className="cs-portrait-wrap"><div className="cs-portrait">{face ? <img className="cs-portrait-img" src={face} alt="" /> : <div className="cs-portrait-inner"><span>No portrait yet</span></div>}</div></div>} />
    </>
  )
}
