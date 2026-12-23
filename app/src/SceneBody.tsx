// A scene as the GM reads it (VTTER-222): read-aloud text, GM notes, checks, rewards and what the stage shows. Used
// wherever someone may read the whole adventure (its author, a friend it was shared with, a built-in's spoilers, the
// GM of a Game). A player at the table never receives a scene, not even its title: they see what the GM
// puts on the stage (VTTER-221), and the API sends them only the adventure's summary.
import type { Scene } from './api/types.ts'
import { checkLine, normaliseScene, sceneLabel, stageLabel, type AdventureRules } from './engine/adventure.ts'

export default function SceneBody({ scene, rules, mapName = () => undefined }: {
  scene: Scene; rules: AdventureRules; mapName?: (id: string) => string | undefined
}) {
  // An API not yet updated (the app and the API deploy apart) may still send a scene's one `text` field: it is GM notes.
  const s = normaliseScene(scene)
  return (
    <>
      {s.readAloud && <blockquote className="read-aloud scene-text"><span className="muted">Read aloud: </span>{s.readAloud}</blockquote>}
      {s.gmNotes && <p className="scene-text"><span className="muted">GM notes: </span>{s.gmNotes}</p>}
      {s.checks.length > 0 && (
        <ul className="muted" aria-label={`Checks in ${s.title}`}>
          {s.checks.map(c => <li key={c.id}><b>{c.label}</b> · {checkLine(c, rules)}</li>)}
        </ul>
      )}
      {s.rewards.length > 0 && (
        <p className="muted">Rewards: {s.rewards.map(r => `${r.text} (${sceneLabel(r.kind)})`).join(', ')}</p>
      )}
      {s.stage.kind !== 'none' && <p className="muted">Stage: {stageLabel(s, mapName)}</p>}
    </>
  )
}
