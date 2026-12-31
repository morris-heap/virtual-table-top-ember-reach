// The generators keep their promise across refactors: the same kind, size and seed give the same map for ever
// (VTTER-74, VTTER-141). The hashes were recorded before the room plan moved into the GameSet. If one changes on
// purpose, say so in a decision, because every seed an author wrote down then gives another map. They were recorded in map
// format 2, where an object held one `shape` (VTTER-269), so a map is put back into that format before it is hashed.
import { describe, expect, it } from 'vitest'
import golden from './fixtures/generated-maps.json'
import { generateMap } from './mapGen.ts'
import type { MapDoc, MapObject } from './mapModel.ts'

async function sha(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16)
}

/** The map as format 2 wrote it. The generators draw at most one shape on an object. */
function asRecorded(map: Omit<MapDoc, 'id' | 'updatedAt'>) {
  const old = (o: MapObject) => {
    if ((o.shapes?.length ?? 0) > 1) throw new Error(`${o.id} has more than one shape`)
    return Object.fromEntries(Object.entries(o).map(([k, v]) => (k === 'shapes' ? ['shape', (v as unknown[])[0]] : [k, v])))
  }
  // A map had no unit or scale then (VTTER-273).
  const { unit: _unit, scale: _scale, ...rest } = map
  return { ...rest, schemaVersion: 2, objects: map.objects.map(old) }
}

describe('a seed an author wrote down', () => {
  it.each(Object.entries(golden.maps))('%s still gives the same map', async (key, hash) => {
    const [kind, size, w, h, seed] = key.split('|')
    const map = generateMap(kind, 'Golden', size, seed, Number(w), Number(h), 'emberreach')
    expect(await sha(JSON.stringify(asRecorded(map)))).toBe(hash)
  })
})
