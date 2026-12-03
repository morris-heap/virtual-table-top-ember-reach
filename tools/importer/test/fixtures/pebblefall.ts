/**
 * Pebblefall: a made-up GameSet for the schema tests. Two sides of walkers throw stones with slings. It is not a real
 * game, and nothing here ships.
 */
import type { GameSetDefinition } from '../../src/gameset/schema.ts'

export const MATERIALS = ['none', 'mud', 'stone']

export function pebblefall(): GameSetDefinition {
  return {
    gameSet: 'pebblefall',
    version: '0.1.0',
    notes: [{ text: 'First release of this edition.' }],
    playedFrom: ['scenario'],
    gm: 'none',
    sides: { from: 'scenario', min: 2 },
    turnOrder: 'alternate-entities',
    movement: 'hex',
    dice: 'server',
    properties: { round: { type: 'int', min: 0, default: 0, live: true } },
    tables: {
      sling: {
        properties: {
          name: { type: 'string', max: 40 },
          reach: { type: 'int', min: 1 },
          aim: { type: 'int' },
          harm: { type: 'int', min: 0 },
          kind: { type: 'string', options: ['light', 'heavy'], default: 'light' },
        },
        rows: { pebble: { name: 'Pebble sling', reach: 3, aim: 1, harm: 2 } },
      },
      walker: {
        object: 'entity',
        properties: {
          name: { type: 'string', max: 40 },
          side: { type: 'string', live: true },
          guard: { type: 'int', min: 1 },
          wear: { type: 'int', min: 0, default: 0, live: true },
          limit: { type: 'int', min: 1 },
          strain: { type: 'formula', value: 'max(0, wear - limit)' },
          sling: { type: 'reference', table: 'sling', default: 'pebble' },
        },
      },
    },
    diceChecks: { shot: { type: 'add-and-beat', dice: '1d10', add: 'sling.aim', against: 'target.guard' } },
    effects: { hit: [{ do: 'add', target: 'target', property: 'wear', value: 'sling.harm' }] },
    actions: {
      throw: {
        cost: { slots: { die: 1 } },
        steps: [
          { do: 'roll', check: 'shot', as: 'shotRoll' },
          { do: 'apply', effect: 'hit', target: 'target', when: 'shotRoll.total >= target.guard' },
        ],
        grantedBy: 'basic',
      },
    },
    actionEconomy: { slots: { die: { count: 2, refresh: 'start-of-turn' } }, turnOrder: 'alternate-entities' },
    map: {
      properties: [{ name: 'difficult', material: true }, { name: 'patrol' }],
      materials: { mud: { ground: { difficult: true } } },
    },
  }
}

/** The next patch of the same edition, with a general note. */
export function nextPatch(def: GameSetDefinition, version = '0.1.1'): GameSetDefinition {
  return { ...structuredClone(def), version, notes: [{ text: 'Balance changes.' }] }
}
