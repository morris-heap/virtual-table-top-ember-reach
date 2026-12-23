// Turn the text of an adventure .json file into a draft for the editor. Pure: no DOM, no network.
// Limits come from /data through problems() in adventure.ts. The draft is for the editor's GameSet (VTTER-248): its
// checks, levels and foe fields are read with that GameSet's rules, so this names no game.
import type { AdventureDraft, Enemy, Npc, Scene, SceneCheck, SceneEnemy, SceneReward } from '../api/types.ts'
import {
  attributeKeys, CHECK_KINDS, checkSkillsOf, DEFAULT_ADVENTURE_GAMESET, emptyAdventure, emptyEnemy, emptyNpc, emptyScene, newEntryId, newSceneId,
  problems, REWARD_KINDS, rulesOf, SCENE_TYPES, type AdventureRules, type FoeField,
} from './adventure.ts'

export type ImportResult = { ok: true; draft: AdventureDraft } | { ok: false; errors: string[] }

/** Pull the JSON out of a reply: drops a code fence, and any chatter before the first { and after the last }. */
function extractJson(raw: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw)
  const body = fenced ? fenced[1] : raw
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  return start >= 0 && end > start ? body.slice(start, end + 1) : body
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const level = (v: unknown, fallback: number, { min, max }: AdventureRules['levels']): number =>
  typeof v === 'number' && Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : fallback

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isInteger(v) ? v : fallback)
const optNum = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) ? v : null)
/** One whole number per Attribute; anything missing or not a whole number is 0. Out-of-range values: problems(). */
const attributes = (v: unknown, rules: AdventureRules) => {
  const o = rec(v)
  return Object.fromEntries(attributeKeys(rules).map(k => [k, num(o[k], 0)])) as Enemy['attributes']
}
/** One of the GameSet's foe fields: a number, text (a number becomes text) or lines. Missing: the blank foe's value. */
function foeValue(v: unknown, f: FoeField, blank: Enemy): Enemy[string] {
  if (f.type === 'lines') return strings(v).map(t => t.trim()).filter(Boolean)
  if (f.type === 'text') return str(v).trim() || (typeof v === 'number' ? String(v) : '')
  return f.optional ? optNum(v) : num(v, blank[f.id] as number)
}
const cleanId = (v: unknown, prefix: string, ids: string[], rand?: () => number): string => {
  let id = str(v).trim().toLowerCase()
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id) || ids.includes(id)) id = newEntryId(prefix, ids, rand)
  ids.push(id)
  return id
}

function readSceneEnemies(v: unknown): SceneEnemy[] {
  return (Array.isArray(v) ? v : []).map(raw => {
    const o = rec(raw)
    return { id: str(o.id).trim(), count: num(o.count, 1) }
  }).filter(x => x.id)
}

function readChecks(v: unknown, rules: AdventureRules, rand?: () => number): SceneCheck[] {
  const ids: string[] = []
  const names = rules.attributes
  const skills = checkSkillsOf(rules)
  const { difficulties, default: usual } = rules.checks
  const usualDc = (difficulties.find(d => d.name === usual.difficulty) ?? difficulties[0]).dc
  return (Array.isArray(v) ? v : []).map(raw => {
    const o = rec(raw)
    const attribute = names.find(a => a.toLowerCase() === str(o.attribute).trim().toLowerCase()) ?? names[0]
    const skill = skills.find(k => k.toLowerCase() === str(o.skill).trim().toLowerCase()) ?? ''
    const kind = CHECK_KINDS.find(k => k === str(o.kind).toLowerCase()) ?? 'single'
    // A DC that isn't a listed difficulty is left for problems() to report.
    return { id: cleanId(o.id, 'check', ids, rand), label: str(o.label).trim(), attribute, skill, dc: num(o.dc, usualDc), kind }
  })
}

function readRewards(v: unknown, rand?: () => number): SceneReward[] {
  const ids: string[] = []
  return (Array.isArray(v) ? v : []).map(raw => {
    const o = rec(raw)
    const kind = REWARD_KINDS.find(k => k === str(o.kind).toLowerCase()) ?? REWARD_KINDS[0]
    return { id: cleanId(o.id, 'reward', ids, rand), kind, text: str(o.text).trim() }
  })
}

function readEnemies(v: unknown, rules: AdventureRules, rand?: () => number): Enemy[] {
  const ids: string[] = []
  return (Array.isArray(v) ? v : []).map(raw => {
    const o = rec(raw)
    const blank = emptyEnemy(ids, rules, rand)
    const tier = str(o.tier).toLowerCase()
    const enemy: Enemy = {
      id: cleanId(o.id, 'enemy', ids, rand),
      name: str(o.name).trim(),
      tier: rules.foe.tiers.includes(tier) ? tier : blank.tier,
      attributes: attributes(o.attributes, rules),
    }
    for (const f of rules.foe.fields) enemy[f.id] = foeValue(o[f.id], f, blank)
    return enemy
  })
}

function readNpcs(v: unknown, rules: AdventureRules, rand?: () => number): Npc[] {
  const ids: string[] = []
  return (Array.isArray(v) ? v : []).map(raw => {
    const o = rec(raw)
    const attitude = str(o.attitude).toLowerCase()
    return {
      id: cleanId(o.id, 'npc', ids, rand),
      name: str(o.name).trim(),
      role: str(o.role).trim(),
      attitude: rules.attitudes?.options.some(a => a.id === attitude) ? attitude : emptyNpc([], rules, rand).attitude,
      attributes: attributes(o.attributes, rules),
      description: str(o.description).trim(),
      secret: str(o.secret).trim(),
    }
  })
}

/**
 * Turn pasted text into a draft the editor can load, or list what is wrong. Never saves anything. The draft is for
 * `gameSet`, the editor's own: an adventure's GameSet never changes, so a file can't move it to another.
 */
export function parseImport(raw: string, rand?: () => number, gameSet: string = DEFAULT_ADVENTURE_GAMESET): ImportResult {
  if (!raw.trim()) return { ok: false, errors: ['Paste the adventure JSON first.'] }
  let data: unknown
  try {
    data = JSON.parse(extractJson(raw))
  } catch {
    return { ok: false, errors: ["That isn't valid JSON. Ask the AI to reply with the JSON only."] }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, errors: ['Expected one JSON object.'] }
  const o = data as Record<string, unknown>
  for (const key of ['scenes', 'enemies', 'npcs']) {
    if (o[key] !== undefined && !Array.isArray(o[key])) return { ok: false, errors: [`"${key}" must be a list.`] }
  }

  const errors: string[] = []
  const base = emptyAdventure(gameSet)
  const rules = rulesOf(gameSet)
  const ids: string[] = []
  const scenes: Scene[] = (Array.isArray(o.scenes) ? o.scenes : []).map((raw, i) => {
    const s = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
    if (!raw || typeof raw !== 'object') errors.push(`Scene ${i + 1} must be an object.`)
    const type = str(s.type)
    if (!SCENE_TYPES.includes(type)) errors.push(`Scene ${i + 1}: "type" must be one of ${SCENE_TYPES.join(', ')}.`)
    let id = str(s.id).trim().toLowerCase()
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id) || ids.includes(id)) id = newSceneId(ids, rand)
    ids.push(id)
    // An old file's one `text` field is GM notes, never read-aloud text (VTTER-222). A stage map points at someone's own
    // map, which an imported file can't name, so the stage always starts empty.
    return {
      ...emptyScene(id),
      title: str(s.title).trim(),
      type: SCENE_TYPES.includes(type) ? type : SCENE_TYPES[0],
      readAloud: str(s.readAloud).trim(),
      gmNotes: (typeof s.gmNotes === 'string' ? s.gmNotes : str(s.text)).trim(),
      checks: readChecks(s.checks, rules, rand),
      rewards: readRewards(s.rewards, rand),
      enemies: readSceneEnemies(s.enemies),
      npcs: strings(s.npcs).map(n => n.trim()).filter(Boolean),
    }
  })

  const draft: AdventureDraft = {
    ...base,
    title: str(o.title).trim(),
    summary: str(o.summary).trim(),
    levelMin: level(o.levelMin, rules.levels.min, rules.levels),
    levelMax: level(o.levelMax, rules.levels.max, rules.levels),
    scenes,
    enemies: readEnemies(o.enemies, rules, rand),
    npcs: readNpcs(o.npcs, rules, rand),
    hooks: strings(o.hooks).map(h => h.trim()).filter(Boolean),
  }
  errors.push(...problems(draft))
  return errors.length ? { ok: false, errors } : { ok: true, draft }
}
