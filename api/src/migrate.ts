// Heroes saved before rules v0.29 carry the old names (VTTER-173), and before v0.30 the old "undead" spell text
// (VTTER-199). This renames them wherever a hero is read or saved: parseSheet (API writes, and saves from a tab that
// still runs the old app), the DynamoDB store and the app's repositories. Saved foes are renamed too (VTTER-200, below).
// Nothing rewrites the table in bulk.
//
// Only values that came from our own catalogue are changed, and only on an exact match, so it is safe to run twice
// and never rewrites what a player typed.
import core from '../../data/core.json'
import foeRenames from '../../data/foe-renames.json'
import mapData from '../../data/map.json'
import type { CharacterSheet } from './sheet.ts'

/** The parts of a saved hero these renames touch. */
interface SavedHero extends Partial<Pick<CharacterSheet, 'rulesVersion'>> {
  calling?: string
  background?: string
  contacts?: string
  talents?: string[]
  spells?: { name: string; effect: string }[]
  attacks?: { name: string }[]
}

const CALLINGS = new Map([
  ['Warden', 'Anchor'], ['Blade', 'Reachblade'], ['Hexer', 'Rifter'],
  ['Mender', 'Flamekeeper'], ['Pathfinder', 'Driftchaser'],
])

const KILNHEART_TALENTS = new Map([['Last Spark', 'Flashpoint']])
const DRIFTCHASER_TALENTS = new Map([['Guide', 'Dead Reckoning']])

const SPELLS = new Map([['Forge Lance', 'Reach Lance']])

/** Catalogue spell text that used a retired term, by the spell's name: every old text, then today's. */
const SPELL_TEXT = new Map<string, [string[], string]>([
  ['Mindspike', [['2d6 psychic damage, target takes a Bane on its next action'], '2d6 psychic damage, target takes a Peril on its next action']],
  ['Radiant Lash', [['1d8 radiant damage. Undead take a Bane next turn', '1d8 radiant damage. Undead take a Peril next turn'],
    '1d8 radiant damage. Soulless foes take a Peril next turn']],
  ['Smite the Dark', [['3d6 radiant damage, doubled against undead'], '3d6 radiant damage, doubled against Soulless foes']],
  ['Bless', [['Boon on their next Test'], 'Plunder on their next Test']],
])

/** Old Background → new Background, with the contact each one wrote into the sheet. Skills are the same. */
const BACKGROUNDS: [string, string, string, string][] = [
  ['Ash-farmer', 'A village elder who owes you a favor', 'Drift-farmer', "Your home island's elder, if you can find the island again"],
  ['Forge-scavenger', 'A fence in the Ruin Market', 'Scar-miner', 'A fence in the Scar Market who buys strange stones, no questions asked'],
  ['Temple foundling', 'A priest of the Last Flame', 'Flamekeeper foundling', 'A Flamekeeper priest'],
  ['Disgraced noble', 'An estranged sibling at court', 'Anchorhold noble', 'An estranged sibling at court'],
  ['Caravan guard', 'A merchant who trusts you', 'Convoy marine', 'A Tether merchant who trusts you'],
  ['Street performer', 'A gossip who hears everything', 'Harbor busker', "A gossip who hears every sailor's tale"],
  ['Hedge scholar', 'A rival academic', 'Reach scholar', 'A rival scholar with a competing theory of the Reach'],
  ['Deserter', 'An old squad-mate, still enlisted', 'Node-war deserter', 'An old squad-mate, still fighting for the node'],
]
const BACKGROUND_NAMES = new Map(BACKGROUNDS.map(([from, , to]) => [from, to]))
/** The whole line the editor writes when you pick a Background. */
const CONTACT_LINES = new Map(BACKGROUNDS.map(([from, said, to, says]) => [`${said} (from ${from})`, `${says} (from ${to})`]))

const renamed = (names: Map<string, string>, value: string) => names.get(value) ?? value

/**
 * Built-in adventures renamed since a Game was saved, old id → new id (VTTER-199). A Game's adventure reference is
 * translated when it is read or saved, and the app accepts an old id in a link.
 */
export const BUILT_IN_ALIASES: Readonly<Record<string, string>> = { 'soot-kings-hearth': 'pocketwarden' }

/** Today's id for a built-in adventure; any other id, as it is. */
export function builtInId(id: string): string {
  return BUILT_IN_ALIASES[id] ?? id
}

/** Rules versions are "major.minor" numbers, so compare the numbers: as text, "0.9" would come after "0.29". */
export function olderRules(version: string, than: string = core.version): boolean {
  const [a, b] = [version, than].map(v => v.split('.').map(Number))
  if ([...a, ...b].some(Number.isNaN)) return false
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0)
  }
  return false
}

/**
 * A hero, or part of one (a list summary holds only a few fields), under today's names. Fields that aren't there
 * stay that way.
 */
export function migrateSheet<T extends object>(hero: T): T {
  const out = { ...hero } as SavedHero
  if (out.calling !== undefined) out.calling = renamed(CALLINGS, out.calling)
  if (out.background !== undefined) out.background = renamed(BACKGROUND_NAMES, out.background)
  if (out.contacts !== undefined) out.contacts = out.contacts.split('\n').map(line => renamed(CONTACT_LINES, line)).join('\n')
  if (out.talents !== undefined) {
    const names = out.calling === 'Kilnheart' ? KILNHEART_TALENTS : out.calling === 'Driftchaser' ? DRIFTCHASER_TALENTS : null
    if (names) out.talents = out.talents.map(t => renamed(names, t))
  }
  if (out.spells !== undefined) {
    out.spells = out.spells.map(spell => {
      const text = SPELL_TEXT.get(spell.name)
      return { ...spell, name: renamed(SPELLS, spell.name), ...(text && text[0].includes(spell.effect) && { effect: text[1] }) }
    })
  }
  if (out.attacks !== undefined) out.attacks = out.attacks.map(a => ({ ...a, name: renamed(SPELLS, a.name) }))
  if (out.rulesVersion !== undefined && olderRules(out.rulesVersion)) out.rulesVersion = core.version
  return out as T
}

// Foes renamed for rules v0.30 (VTTER-200): saved adventures and maps are translated on read, like heroes above.
/** Per old foe: its new name, each old line's new one (null drops it), and its old damage text's new one. */
const FOE_RENAMES = foeRenames.foes as Record<string, { name: string; lines: Record<string, string | null>; damage?: Record<string, string> }>
const ANY_FOE_LINES = new Map(Object.entries(foeRenames.anyFoe))

/** Today's name for a foe saved under one we retired; any other name, as it is. */
export function renamedFoe(name: string): string {
  return FOE_RENAMES[name]?.name ?? name
}

interface SavedFoe { name: string; traits: string[]; dread: string[]; damage?: string }

/**
 * One saved foe stat block: its name if it is still an old one, and every line and its damage text while they still
 * equal our old text. A line the new block no longer has is dropped.
 */
export function migrateFoe<T extends SavedFoe>(foe: T): T {
  const entry = FOE_RENAMES[foe.name]
  const lines = entry?.lines ?? {}
  const line = (text: string) => (text in lines ? lines[text] : ANY_FOE_LINES.get(text) ?? text)
  const kept = (texts: string[]) => texts.map(line).filter((t): t is string => t !== null)
  const out = { ...foe }
  if (typeof foe.name === 'string') out.name = renamedFoe(foe.name)
  if (Array.isArray(foe.traits)) out.traits = kept(foe.traits)
  if (Array.isArray(foe.dread)) out.dread = kept(foe.dread)
  if (typeof foe.damage === 'string' && entry?.damage?.[foe.damage] !== undefined) out.damage = entry.damage[foe.damage]
  return out
}

const ATTRIBUTE_KEYS = core.attributes.map(a => a.toLowerCase())

/**
 * A foe or NPC saved before it had Attributes (VTTER-180): each missing Attribute is 0. Values that are there stay as
 * they are.
 */
export function withAttributes<T extends object>(entry: T): T {
  const saved = (entry as { attributes?: unknown }).attributes
  const have = saved && typeof saved === 'object' && !Array.isArray(saved) ? (saved as Record<string, unknown>) : {}
  if (ATTRIBUTE_KEYS.every(a => typeof have[a] === 'number')) return entry
  return { ...entry, attributes: Object.fromEntries(ATTRIBUTE_KEYS.map(a => [a, typeof have[a] === 'number' ? have[a] : 0])) }
}

/**
 * An adventure, or a summary of one: its foes under today's names, and every foe and NPC with its six Attributes.
 * Fields that aren't there stay that way. Foes and NPCs are translated only in an adventure of the default GameSet
 * (one that names none, or names it): every older adventure is one, and another GameSet's foes have no old names
 * (VTTER-248).
 */
export function migrateAdventure<T extends object>(adventure: T): T {
  const { enemies, npcs, scenes, gameSet } = adventure as { enemies?: unknown; npcs?: unknown; scenes?: unknown; gameSet?: unknown }
  const out = { ...adventure } as Record<string, unknown>
  const isEntry = (x: unknown): x is object => !!x && typeof x === 'object'
  if (Array.isArray(scenes)) out.scenes = scenes.map(s => (isEntry(s) ? migrateScene(s) : s))
  if (gameSet !== undefined && gameSet !== mapData.defaultGameSet) return out as T
  if (Array.isArray(enemies)) out.enemies = enemies.map(e => (isEntry(e) ? withAttributes(migrateFoe(e as SavedFoe)) : e))
  if (Array.isArray(npcs)) out.npcs = npcs.map(n => (isEntry(n) ? withAttributes(n) : n))
  return out as T
}

/**
 * A scene saved before VTTER-222 had one `text` field. It becomes the GM notes, never the read-aloud text, so nothing
 * written for the GM alone is ever shown to players. Missing lists and the stage item read as empty. Safe to run twice:
 * a scene that already has `gmNotes` keeps it, and `text` is dropped either way.
 */
export function migrateScene<T extends object>(scene: T): T {
  const s = scene as Record<string, unknown>
  const { text, ...rest } = s
  const out: Record<string, unknown> = { ...rest }
  if (typeof out.gmNotes !== 'string') out.gmNotes = typeof text === 'string' ? text : ''
  if (typeof out.readAloud !== 'string') out.readAloud = ''
  for (const key of ['checks', 'rewards', 'enemies', 'npcs']) if (!Array.isArray(out[key])) out[key] = []
  if (!out.stage || typeof out.stage !== 'object') out.stage = { kind: 'none' }
  return out as T
}

/** A map object: an Entity's foe reference under today's name. Every other field, and every other object, as it is. */
export function migrateFoeRef<T extends object>(object: T): T {
  const { ref } = object as { ref?: { foe?: unknown } }
  const foe = ref?.foe
  if (typeof foe !== 'string' || renamedFoe(foe) === foe) return object
  return { ...object, ref: { ...ref, foe: renamedFoe(foe) } }
}
