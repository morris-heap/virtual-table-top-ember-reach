// Read-only enemy stat blocks and NPCs of an adventure (data/adventure.json, rules/gm-guide.md §2). A stat block's
// fields come from the adventure's GameSet (VTTER-248), so this names none of them.
import type { Enemy, Npc, Scene } from './api/types.ts'
import { attitudeLabel, attributeLine, foeLines, foeValueText, sceneLabel, type AdventureRules } from './engine/adventure.ts'

export function EnemyBlock({ e, rules }: { e: Enemy; rules: AdventureRules }) {
  const stats = rules.foe.fields.filter(f => f.type !== 'lines').map(f => [f, foeValueText(e, f)] as const).filter(([, v]) => v !== '')
  return (
    <li className="scene">
      <div className="scene-head"><b>{e.name}</b> <span className="chip-tag">{sceneLabel(e.tier)}</span></div>
      {stats.length > 0 && <p>{stats.map(([f, v]) => `${f.label} ${v}`).join(' · ')}</p>}
      <p className="muted"><i>Attributes:</i> {attributeLine(e.attributes, rules)}</p>
      {rules.foe.fields.filter(f => f.type === 'lines' && foeLines(e, f).length > 0).map(f => (
        <ul key={f.id}>{foeLines(e, f).map(t => <li key={t}><i>{f.item ?? f.label}:</i> {t}</li>)}</ul>
      ))}
    </li>
  )
}

export function NpcBlock({ n, rules }: { n: Npc; rules: AdventureRules }) {
  return (
    <li className="scene">
      <div className="scene-head"><b>{n.name}</b> {attitudeLabel(rules, n.attitude) && <span className="chip-tag">{attitudeLabel(rules, n.attitude)}</span>}{n.role && <span className="muted">{n.role}</span>}</div>
      <p className="muted"><i>Attributes:</i> {attributeLine(n.attributes, rules)}</p>
      {n.description && <p>{n.description}</p>}
      {n.secret && <p className="muted"><i>GM only:</i> {n.secret}</p>}
    </li>
  )
}

/** Who is in a scene, by name: its NPCs, then its enemies with counts. */
export function SceneWho({ scene, enemies, npcs }: { scene: Scene; enemies: Enemy[]; npcs: Npc[] }) {
  return (
    <>
      {scene.npcs.length > 0 && <p className="muted">NPCs: {scene.npcs.map(id => npcs.find(n => n.id === id)?.name ?? id).join(', ')}</p>}
      {scene.enemies.length > 0 && (
        <p className="muted">Enemies: {scene.enemies.map(x => `${x.count} × ${enemies.find(e => e.id === x.id)?.name ?? x.id}`).join(', ')}</p>
      )}
    </>
  )
}

export default function AdventureCast({ enemies, npcs, rules }: { enemies: Enemy[]; npcs: Npc[]; rules: AdventureRules }) {
  return (
    <>
      {npcs.length > 0 && (
        <section className="panel" aria-labelledby="npcs-title">
          <h2 id="npcs-title">NPCs</h2>
          <ul className="scenes">{npcs.map(n => <NpcBlock key={n.id} n={n} rules={rules} />)}</ul>
        </section>
      )}
      {enemies.length > 0 && (
        <section className="panel" aria-labelledby="enemies-title">
          <h2 id="enemies-title">Enemies</h2>
          <ul className="scenes">{enemies.map(e => <EnemyBlock key={e.id} e={e} rules={rules} />)}</ul>
        </section>
      )}
    </>
  )
}
