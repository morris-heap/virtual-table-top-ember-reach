// Everyone whose portrait a member may look at (VTTER-350), for the People button on the stage: foes, characters and NPCs. Pure. It only sorts
// what the API sent this member, so it can't show a player anyone the GM hasn't. It names no game.
import type { Game, LiveView } from '../api/types.ts'
import { characterNames } from './live.ts'
import { characterColour, plainName } from './pieces.ts'

export interface Pictured {
  key: string
  name: string
  url?: string
  tone: string
  /** A character's own colour. */
  colour?: string
  /** How an NPC feels, where this member may know. */
  attitude?: string
  /** Where they stand: met earlier, or, for the GM, hidden from players. */
  note?: string
}
export interface PictureGroup { id: 'foes' | 'characters' | 'npcs'; label: string; none: string; people: Pictured[] }

interface Faces { pieces: Record<string, string>; fighters: Record<string, string>; people: Record<string, string> }
const HIDDEN = 'Hidden from players'

export function galleryOf(game: Pick<Game, 'members'>, live: LiveView, faces: Record<string, string>, portraits: Faces): PictureGroup[] {
  const entities = (live.pieces ?? []).filter(p => p.kind === 'entity')
  // Several of one kind look the same, so they are one picture, hidden only while every one of them is.
  const foes = new Map<string, Pictured & { hidden: boolean }>()
  const addFoe = (name: string, url: string | undefined, hidden: boolean) => {
    const was = foes.get(name)
    foes.set(name, { key: `foe ${name}`, name, tone: 'hostile', url: was?.url ?? url, hidden: hidden && (was?.hidden ?? true) })
  }
  for (const e of live.fight?.entities ?? []) if (e.side !== live.fight!.sides[0]) addFoe(plainName(e.name), portraits.fighters[e.id], false)
  for (const p of entities) if (p.tone === 'hostile') addFoe(plainName(p.name), portraits.pieces[p.id], p.shown === false)

  const people = live.people ?? []
  const npcs: Pictured[] = [...people].sort((a, b) => Number(!!a.away) - Number(!!b.away)).map(p => ({
    key: `npc ${p.key}`, name: p.name, tone: 'other', url: portraits.people[p.key], attitude: p.attitude,
    // Only the GM is told who is hidden.
    note: p.away ? 'Met earlier' : p.shown === false ? (p.met ? 'Met earlier, not shown here' : HIDDEN) : undefined,
  }))
  // One seen only as a token is here while it is on the map. A token with no portrait may be a thing or an animal.
  for (const p of entities) {
    const url = portraits.pieces[p.id]
    if (p.tone !== 'hostile' && url && !npcs.some(n => n.name === p.name)) {
      npcs.push({ key: `token ${p.id}`, name: p.name, tone: 'other', url, note: p.shown === false ? HIDDEN : undefined })
    }
  }

  const nameOf = characterNames(game)
  return [
    { id: 'foes', label: 'Foes', none: 'No foes in view.', people: [...foes.values()].map(({ hidden, ...f }) => ({ ...f, note: hidden ? HIDDEN : undefined })) },
    {
      id: 'characters', label: 'Characters', none: 'No characters at the table yet.',
      people: live.characters.map((c, seat) => ({ key: `character ${c.characterId}`, name: nameOf(c.characterId), tone: 'other', url: faces[c.characterId], colour: characterColour(seat) })),
    },
    { id: 'npcs', label: 'NPCs', none: 'Nobody met yet.', people: npcs },
  ]
}
