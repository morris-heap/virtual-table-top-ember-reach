// Everything only the GM has, in one panel beside the stage (VTTER-233): the scene, checks, the fight and its foes, every
// live value, rests, counters and attitudes, and the adventure itself. On a phone it is the fifth tab. Each part shows only
// when the game has it, and the buttons at the top go straight to one. The API sends none of this to a player.
import { useRef } from 'react'
import type { Game } from './api/types.ts'
import { AdventureProgress } from './AdventurePlay.tsx'
import CheckCalls from './CheckCalls.tsx'
import type { ReadyRoll } from './CheckRoll.tsx'
import AdventureBlock from './AdventureBlock.tsx'
import { FightControls } from './FightTracker.tsx'
import LiveTable from './LiveTable.tsx'
import MapEnemies, { type Placing } from './MapEnemies.tsx'
import ScenePanel from './ScenePanel.tsx'
import ScenePeople from './ScenePeople.tsx'
import { hasStory } from './engine/story.ts'
import StoryPanel from './StoryPanel.tsx'
import type { LiveTable as Live } from './useLiveTable.ts'
import type { Portraits } from './usePortraits.ts'

export default function GmPanel({ game, table, held, portraits, mapName, endFirst, onEndFirst, onMove, onRoll, onPlace }: {
  game: Game; table: Live
  /** The same table, held still between sessions. */
  held: Live
  portraits: Portraits
  mapName: (id: string) => string | undefined
  endFirst: boolean; onEndFirst: (on: boolean) => void
  onMove: (sceneId: string) => void
  onRoll: (roll: ReadyRoll) => void
  /** The GM taps the map next, to say where these go. */
  onPlace: (placing: Placing) => void
}) {
  const parts = useRef<Record<string, HTMLElement | null>>({})
  const { live, busy, change } = table
  const status = live?.play?.status ?? 'running'
  const running = status === 'running'
  const under = running || status === 'paused'
  const story = live && { game, view: live, running, busy: busy || !under, change }
  const all = [
    // The scene stays after its adventure's end, to say what was written back.
    { id: 'scene', label: 'Scene', on: under, body: <><ScenePanel game={game} table={table} mapName={mapName} endFirst={endFirst} onEndFirst={onEndFirst} onMove={onMove} /><ScenePeople table={table} portraits={portraits} /></> },
    { id: 'enemies', label: 'Enemies', on: !!live?.enemies, body: <MapEnemies table={table} onPlace={onPlace} /> },
    { id: 'checks', label: 'Checks', on: running && !!live?.calls?.called, body: live && running && <CheckCalls game={game} view={live} busy={busy} change={change} onRoll={onRoll} /> },
    { id: 'fight', label: 'Fight', on: !!live?.fight || (running && live?.fight !== undefined), body: (live?.fight || running) && <FightControls table={held} portraits={portraits} /> },
    { id: 'values', label: 'Values', on: true, body: <LiveTable game={game} table={table} /> },
    { id: 'story', label: 'Story', on: !!story && hasStory(story), body: story && <StoryPanel {...story} /> },
    {
      id: 'adventure', label: 'Adventure', on: true, body: (
        <section className="panel" aria-labelledby="gm-adv-title">
          <h2 id="gm-adv-title">Adventure</h2>
          <AdventureProgress game={game} table={table} />
          <AdventureBlock game={game} table={table} mapName={mapName} onMove={onMove} />
        </section>
      ),
    },
  ]
  const go = (id: string) => {
    const part = parts.current[id]
    part?.scrollIntoView({ block: 'start' })
    part?.focus({ preventScroll: true })
  }
  return (
    <>
      <div className="gm-parts" role="group" aria-label="Go to">
        {all.filter(p => p.on).map(p => <button key={p.id} type="button" className="chip" onClick={() => go(p.id)}>{p.label}</button>)}
      </div>
      {all.map(p => (
        <div key={p.id} ref={el => { parts.current[p.id] = el }} className="gm-part" role="group" aria-label={p.label} tabIndex={-1}>{p.body}</div>
      ))}
    </>
  )
}
