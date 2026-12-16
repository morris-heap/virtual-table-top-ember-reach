import { describe, expect, it } from 'vitest'
import core from '../../../data/core.json'
import mapData from '../../../data/map.json'
import { parseMap } from '../../../api/src/map.ts'
import { actsNow, BRUSHES, brushOf, brushStroke, eraseStroke, isEdgeBrush, TEMPLATES, templateMap, touchingEdges, type Brush, type StrokeState } from './mapBrush.ts'
import { edgeBetween, indexOf, type Grid } from './hex.ts'
import { addObject, mapWarnings, newMap, typeDef, type MapDoc } from './mapModel.ts'
import { blockRect, rectShape, shapeAgrees, withShape } from './mapShape.ts'
import { decodeRuns, encodeRuns } from './runs.ts'

const doc = (): MapDoc => ({ ...newMap('Brushes', 'small', 12, 12), id: 'x', updatedAt: '' })
const g: Grid = { width: 12, height: 12 }
const at = (c: number, r: number) => indexOf(g, c, r)
const brush = (id: string): Brush => brushOf(id)!

/** One stroke over these indexes, as the editor makes it. */
function stroke(map: MapDoc, b: Brush, indexes: number[]) {
  let state: StrokeState | undefined
  for (const i of indexes) ({ map, state } = brushStroke(map, b, i, state))
  return map
}

describe('the brushes in data/map.json', () => {
  it('each paints a known type, and their ids are unique', () => {
    expect(BRUSHES.length).toBeGreaterThan(0)
    expect(new Set(BRUSHES.map(b => b.id)).size).toBe(BRUSHES.length)
    for (const b of BRUSHES) expect(typeDef(b.type), b.id).toBeDefined()
  })

  it('wall and door snap to edges, floor and water to hexes', () => {
    expect(isEdgeBrush(brush('wall'))).toBe(true)
    expect(isEdgeBrush(brush('door'))).toBe(true)
    expect(isEdgeBrush(brush('floor'))).toBe(false)
    expect(isEdgeBrush(brush('water'))).toBe(false)
  })
})

describe('brushStroke', () => {
  it('makes a new object with its type and defaults', () => {
    const map = stroke(doc(), brush('water'), [at(2, 2), at(2, 3)])
    expect(map.objects).toHaveLength(1)
    expect(map.objects[0]).toMatchObject({ type: 'water', kind: 'space' })
    expect(decodeRuns(map.objects[0].at)).toEqual([at(2, 2), at(2, 3)].sort((a, b) => a - b))
  })

  it('extends an object a new stroke touches, and makes a new one for a stroke apart', () => {
    let map = stroke(doc(), brush('mud'), [at(2, 2)])
    map = stroke(map, brush('mud'), [at(2, 3)])
    expect(map.objects).toHaveLength(1)
    map = stroke(map, brush('mud'), [at(8, 8)])
    expect(map.objects).toHaveLength(2)
  })

  it('merges two objects a stroke joins into the oldest, moving what sat on and linked to the other', () => {
    let map = stroke(doc(), brush('floor'), [at(1, 1)])
    map = stroke(map, brush('floor'), [at(1, 5)])
    expect(map.objects).toHaveLength(2)
    const [a, b] = map.objects.map(o => o.id)
    const r = addObject(map, 'chest', { on: b, at: encodeRuns([at(1, 5)]), links: [b] })
    map = stroke(r.map, brush('floor'), [at(1, 2), at(1, 3), at(1, 4)])
    const rooms = map.objects.filter(o => o.type === 'room')
    expect(rooms.map(o => o.id)).toEqual([a])
    expect(decodeRuns(rooms[0].at)).toHaveLength(5)
    const chest = map.objects.find(o => o.id === r.id)!
    expect(chest.on).toBe(a)
    expect(chest.links).toEqual([a])
    expect(mapWarnings(map)).toEqual([])
  })

  it('never extends an object with a drawn shape, so its hexes and shape always agree', () => {
    const r = addObject(doc(), 'room', {})
    const shaped = withShape(g, r.map.objects[0], rectShape(blockRect(1, 1, 3, 3)))
    let map = { ...r.map, objects: [shaped] }
    map = stroke(map, brush('floor'), [at(4, 2)])
    expect(map.objects).toHaveLength(2)
    expect(map.objects[0]).toEqual(shaped)
    expect(shapeAgrees(g, map.objects[0])).toBe(true)
  })

  it('puts a new ground object on the Enclosure under it', () => {
    let map = stroke(doc(), brush('floor'), [at(3, 3), at(3, 4)])
    map = stroke(map, brush('rubble'), [at(3, 4)])
    expect(map.objects[1]).toMatchObject({ type: 'rubble', on: map.objects[0].id })
  })

  it('joins wall edges that share a corner, and keeps walls apart separate', () => {
    const e1 = edgeBetween(g, at(4, 4), at(4, 5))!
    const e2 = touchingEdges(g, e1)[0]
    let map = stroke(doc(), brush('wall'), [e1])
    map = stroke(map, brush('wall'), [e2])
    expect(map.objects).toHaveLength(1)
    expect(map.objects[0]).toMatchObject({ kind: 'route', line: 'edge' })
    map = stroke(map, brush('wall'), [edgeBetween(g, at(9, 9), at(9, 10))!])
    expect(map.objects).toHaveLength(2)
  })

  it('touchingEdges gives the four edges that share a corner, inside the map', () => {
    const e = edgeBetween(g, at(5, 5), at(5, 6))!
    const t = touchingEdges(g, e)
    expect(t).toHaveLength(4)
    expect(t).not.toContain(e)
  })
})

describe('eraseStroke', () => {
  it('peels the top layer only, and keeps to it for the whole stroke', () => {
    let map = stroke(doc(), brush('floor'), [at(2, 2), at(2, 3), at(2, 4)])
    map = stroke(map, brush('water'), [at(2, 3)])
    let r = eraseStroke(map, at(2, 3), false)
    expect(r.map.objects.map(o => o.type)).toEqual(['room'])
    // The same stroke goes on over the room's hexes, but it locked on to the water, which is gone.
    r = eraseStroke(r.map, at(2, 4), false, r.id)
    expect(decodeRuns(r.map.objects[0].at)).toHaveLength(3)
  })

  it('removes an object left with nothing, and drops a drawn shape it erases from', () => {
    let map = stroke(doc(), brush('start'), [at(5, 5)])
    map = eraseStroke(map, at(5, 5), false).map
    expect(map.objects).toEqual([])
    const r = addObject(doc(), 'room', {})
    map = { ...r.map, objects: [withShape(g, r.map.objects[0], rectShape(blockRect(1, 1, 3, 3)))] }
    map = eraseStroke(map, at(2, 2), false).map
    expect(map.objects[0].shape).toBeUndefined()
  })

  it('erases an edge from the wall on it', () => {
    const e = edgeBetween(g, at(4, 4), at(4, 5))!
    const map = stroke(doc(), brush('wall'), [e])
    expect(eraseStroke(map, e, true).map.objects).toEqual([])
  })
})

describe('actsNow', () => {
  it('says what Difficult costs, from data/core.json', () => {
    const map = stroke(doc(), brush('trees'), [at(1, 1)])
    const cost = Math.min(core.movement.difficultCost, core.movement.difficultCap)
    expect(actsNow(map.objects[0])).toContain(`Difficult: costs ${cost} to enter`)
  })

  it('words a wall from plainWords', () => {
    const map = stroke(doc(), brush('wall'), [edgeBetween(g, at(4, 4), at(4, 5))!])
    expect(actsNow(map.objects[0])).toContain(`Blocks: ${mapData.plainWords['blocks-edge']}`)
  })

  it('says nothing for plain floor', () => {
    expect(actsNow(stroke(doc(), brush('floor'), [at(1, 1)]).objects[0])).toEqual([])
  })
})

describe('templates (data/map-templates.json)', () => {
  it.each(TEMPLATES.map(t => [t.id]))('%s makes a map the editor and the API accept', id => {
    const map = templateMap(id, 'From a template')
    expect(map.objects.length).toBeGreaterThan(0)
    expect(mapWarnings(map)).toEqual([])
    expect(() => parseMap(map)).not.toThrow()
    for (const o of map.objects) {
      expect(o.at.length, `${o.type} covers something`).toBeGreaterThan(0)
      expect(shapeAgrees({ width: map.width, height: map.height }, o)).toBe(true)
    }
  })

  it('leaves the open edges free of walls, where its doors are', () => {
    const map = templateMap('tavern', 'Inn')
    const tg = { width: map.width, height: map.height }
    const front = edgeBetween(tg, indexOf(tg, 4, 6), indexOf(tg, 4, 7))!
    const walls = map.objects.filter(o => o.type === 'wall').flatMap(o => decodeRuns(o.at))
    expect(walls).not.toContain(front)
    expect(map.objects.find(o => o.type === 'door' && decodeRuns(o.at).includes(front))).toBeDefined()
  })
})
