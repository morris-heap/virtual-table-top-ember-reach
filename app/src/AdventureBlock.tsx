import type { Game } from './api/types.ts'
import { levelRange, rulesOf, sceneLabel } from './engine/adventure.ts'
import SceneBody from './SceneBody.tsx'
import type { LiveTable as Live } from './useLiveTable.ts'

/**
 * The Game's adventure. The API sends the scenes only to the GM (and the player of a solo Game); every other member
 * gets the title, level range and summary (VTTER-237), and sees of a scene only what the GM puts on the stage (VTTER-221).
 */
export default function AdventureBlock({ game, table, mapName, onMove = sceneId => void table.change({ stage: { sceneId } }) }: {
  game: Game; table: Live; mapName: (id: string) => string | undefined; onMove?: (sceneId: string) => void
}) {
  const info = game.adventureInfo
  if (!info) return <p className="muted">The adventure for this Game is no longer available.</p>
  const full = game.adventureContent
  // Only the GM's view of the live table names the current scene (VTTER-222).
  const current = table.live?.stage.sceneId ?? null
  return (
    <>
      <p><b>{info.title}</b> <span className="muted">{levelRange(info)}</span></p>
      <p>{info.summary}</p>
      {full
        ? (
          <ol className="scenes">
            {full.scenes.map(s => (
              <li key={s.id} className="scene" aria-current={s.id === current ? 'step' : undefined}>
                <div className="scene-head">
                  <b>{s.title}</b> <span className="chip-tag">{sceneLabel(s.type)}</span>
                  {s.id === current && <span className="chip-tag">Now</span>}
                  {game.role === 'gm' && table.live && s.id !== current && (
                    <span className="row-actions">
                      <button type="button" className="account-btn" disabled={table.busy} onClick={() => onMove(s.id)}>
                        Move here
                      </button>
                    </span>
                  )}
                </div>
                <SceneBody scene={s} rules={rulesOf(game.gameSet)} mapName={mapName} />
              </li>
            ))}
          </ol>
        )
        : <p className="muted">Your Game Master tells the story and shows you things on the stage.</p>}
    </>
  )
}
