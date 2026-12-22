// What a scene holds for play (VTTER-222): read-aloud text, GM notes, checks, rewards and the stage item.
// The editor's part of each scene; the foe and NPC pickers stay in AdventureEditor.
import type { AdventureDraft, Scene } from './api/types.ts'
import {
  addCheck, addReward, CHECK_KINDS, checkSkillsOf, EDITOR_STAGE_KINDS, LIMITS, removeCheck, removeReward, REWARD_KINDS, rulesOf, sceneLabel, setStageMap, stageMapOf, updateCheck, updateReward, updateScene,
} from './engine/adventure.ts'
import { mapChoiceLabel, type MapChoice } from './engine/mapModel.ts'

export default function SceneFields({ draft, scene: s, n, maps, change }: {
  draft: AdventureDraft
  scene: Scene
  /** The scene's place in the list, from 1, for labels. */
  n: number
  /** My maps and the built-in ones, for the stage picker; null while they load or if they failed to. */
  maps: MapChoice[] | null
  change: (next: AdventureDraft) => void
}) {
  // What a check may name comes from the adventure's GameSet (VTTER-248).
  const rules = rulesOf(draft.gameSet)
  const stageMap = stageMapOf(s)
  const known = maps?.some(m => m.id === stageMap) ?? false
  return (
    <>
      <label className="field">
        <span>Read-aloud text <span className="muted">(you read it out; only a solo player sees it)</span></span>
        <textarea rows={3} value={s.readAloud} maxLength={LIMITS.readAloudMax} onChange={e => change(updateScene(draft, s.id, { readAloud: e.target.value }))} />
      </label>
      <label className="field">
        <span>GM notes <span className="muted">(only you see these)</span></span>
        <textarea rows={4} value={s.gmNotes} maxLength={LIMITS.gmNotesMax} onChange={e => change(updateScene(draft, s.id, { gmNotes: e.target.value }))} />
      </label>

      <fieldset className="field">
        <legend>Checks <span className="muted">(players never see the DC)</span></legend>
        {s.checks.map((c, j) => (
          <div key={c.id} className="grid">
            <label className="field">
              <span>Label</span>
              <input value={c.label} maxLength={LIMITS.checkLabelMax} aria-label={`Scene ${n} check ${j + 1} label`} placeholder="Spot the loose plank" onChange={e => change(updateCheck(draft, s.id, c.id, { label: e.target.value }))} />
            </label>
            <label className="field">
              <span>Attribute</span>
              <select value={c.attribute} aria-label={`Scene ${n} check ${j + 1} Attribute`} onChange={e => change(updateCheck(draft, s.id, c.id, { attribute: e.target.value }))}>
                {rules.attributes.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Skill</span>
              <select value={c.skill} aria-label={`Scene ${n} check ${j + 1} skill`} onChange={e => change(updateCheck(draft, s.id, c.id, { skill: e.target.value }))}>
                {rules.checks.attributeOnly && <option value="">No skill</option>}
                {checkSkillsOf(rules).map(k => <option key={k} value={k}>{k}</option>)}
              </select>
            </label>
            <label className="field">
              <span>DC</span>
              <select value={c.dc} aria-label={`Scene ${n} check ${j + 1} DC`} onChange={e => change(updateCheck(draft, s.id, c.id, { dc: Number(e.target.value) }))}>
                {rules.checks.difficulties.map(d => <option key={d.dc} value={d.dc}>{d.dc} {d.name}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Kind</span>
              <select value={c.kind} aria-label={`Scene ${n} check ${j + 1} kind`} onChange={e => change(updateCheck(draft, s.id, c.id, { kind: e.target.value as typeof c.kind }))}>
                {CHECK_KINDS.map(k => <option key={k} value={k}>{sceneLabel(k)}</option>)}
              </select>
            </label>
            <span className="row-actions">
              <button type="button" className="account-btn" aria-label={`Remove scene ${n} check ${j + 1}`} onClick={() => change(removeCheck(draft, s.id, c.id))}>Remove</button>
            </span>
          </div>
        ))}
        <div>
          <button type="button" className="account-btn" disabled={s.checks.length >= LIMITS.maxSceneChecks} onClick={() => change(addCheck(draft, s.id))}>Add check</button>
        </div>
      </fieldset>

      <fieldset className="field">
        <legend>Rewards <span className="muted">(hidden until you hand them out)</span></legend>
        {s.rewards.map((r, j) => (
          <div key={r.id} className="row">
            <select value={r.kind} aria-label={`Scene ${n} reward ${j + 1} kind`} onChange={e => change(updateReward(draft, s.id, r.id, { kind: e.target.value as typeof r.kind }))}>
              {REWARD_KINDS.map(k => <option key={k} value={k}>{sceneLabel(k)}</option>)}
            </select>
            <input value={r.text} maxLength={LIMITS.lineMax} aria-label={`Scene ${n} reward ${j + 1}`} placeholder="50 silver each" onChange={e => change(updateReward(draft, s.id, r.id, { text: e.target.value }))} />
            <button type="button" className="account-btn" aria-label={`Remove scene ${n} reward ${j + 1}`} onClick={() => change(removeReward(draft, s.id, r.id))}>Remove</button>
          </div>
        ))}
        <div>
          <button type="button" className="account-btn" disabled={s.rewards.length >= LIMITS.maxSceneRewards} onClick={() => change(addReward(draft, s.id))}>Add reward</button>
        </div>
      </fieldset>

      {EDITOR_STAGE_KINDS.includes('map') && (
        <label className="field">
          <span>On the stage</span>
          <select value={stageMap ?? ''} aria-label={`Scene ${n} stage`} onChange={e => change(setStageMap(draft, s.id, maps?.find(m => m.id === e.target.value) ?? null))}>
            <option value="">Nothing</option>
            {stageMap && !known && <option value={stageMap}>{maps ? 'A map no longer available' : 'Loading your maps…'}</option>}
            {(maps ?? []).map(m => <option key={m.id} value={m.id}>{mapChoiceLabel(m)}</option>)}
          </select>
        </label>
      )}
    </>
  )
}
