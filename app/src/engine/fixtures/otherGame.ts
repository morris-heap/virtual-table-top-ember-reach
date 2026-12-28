// A made-up GameSet's sheet, unlike any shipped one: levels from 0, a numbers field that isn't called Attributes, and one
// field of every type. Shared code must view, edit and explain it with no change (VTTER-255).
export const OTHER = 'testset'

export const otherSheet = (more: object = {}) => ({
  rulesVersion: '2.1',
  levels: { min: 0, max: 4 },
  constants: { plating: 3, drills: 2 },
  picks: [
    { field: 'frame', rows: [
      { name: 'Scout', hull: 4, best: ['Aim'], trained: { Gunnery: 1 }, motto: 'Look first', mods: [{ name: 'Cloak', cost: 2 }, { name: 'Lens', cost: 1 }], store: 'light' },
      { name: 'Hauler', hull: 9, best: ['Drive', 'Nerve'], trained: { Salvage: 2 }, motto: 'Haul it home', mods: [{ name: 'Winch', cost: 1 }], store: 'heavy', issue: ['Crate'] },
    ], defaults: { racks: 0 } },
  ],
  fields: [
    { id: 'frame', label: 'Frame', type: 'text', max: 20 },
    { id: 'favoured', label: 'Favoured', type: 'choice', options: ['Aim', 'Drive', 'Nerve'], blank: true },
    { id: 'stats', label: 'Stats', type: 'numbers', names: ['Aim', 'Drive', 'Nerve'], min: 0, max: 6 },
    { id: 'training', label: 'Training', type: 'ranks', one: 'a training', names: ['Gunnery', 'Salvage'], max: 'level + 2' },
    { id: 'hullLeft', label: 'Hull left', type: 'int', max: 99 },
    { id: 'strikes', label: 'Strikes', type: 'int', max: 2 },
    { id: 'paint', label: 'Paint', type: 'choice', options: [{ id: 'red', name: 'Bright red', glare: 1 }, { id: 'grey', name: 'Plain grey', glare: 0 }] },
    { id: 'sealed', label: 'Sealed', type: 'flag' },
    { id: 'scars', label: 'Scars', type: 'list', options: ['Aim', 'Drive', 'Nerve'], maxItems: 4 },
    { id: 'mods', label: 'Mods', type: 'list', max: 30 },
    { id: 'cargo', label: 'Cargo', type: 'rows', columns: [{ id: 'name', label: 'What', type: 'text', min: 1, max: 20 }, { id: 'tons', label: 'Tons', type: 'int', max: 9 }] },
    { id: 'motto', label: 'Motto', type: 'text', max: 60 },
    { id: 'diary', label: 'Diary', type: 'text' },
  ],
  maxima: { hull: 'plating + frame.hull + nerve' },
  derived: { glare: 'paint.glare + if(sealed, 5, 0)' },
  summary: ['frame'],
  create: [{ field: 'frame', missing: 'Pick a Frame.', gives: [] }],
  guide: {
    points: { field: 'stats', buy: { points: 4, max: 2, atMax: 1, low: 0, atLow: 3 }, cap: 4, bonus: { pick: 'frame', field: 'favoured', any: 'anyBest', names: 'best', by: 2 } },
    ranks: { field: 'training', free: 'drills', given: [{ pick: 'frame', column: 'trained' }] },
    follows: [{ pick: 'frame', to: 'motto', text: '{frame.motto}!' }],
    offers: [
      { field: 'mods', pick: 'frame', column: 'mods', allowed: 'level + 1' },
      { field: 'cargo', pick: 'frame', column: 'store', lists: { light: [{ name: 'Rations', tons: 1 }], heavy: [{ name: 'Crate', tons: 5 }, { name: 'Rations', tons: 1 }] }, always: 'issue', allowed: '1' },
    ],
    steps: [
      { id: 'frame', title: 'Frame', summary: ['{frame}', 'none yet'], done: 'frame.hull' },
      { id: 'stats', title: 'Stats', summary: '{points.left} to spend', done: 'points.complete' },
    ],
  },
  actions: { patch: { needs: 'max.hull', set: [{ to: 'hullLeft', formula: 'max.hull' }, { to: 'diary', text: 'Patched the {frame}.' }] } },
  ...more,
})

/** The same game with things to carry and strike with (VTTER-357), in words and formulas of its own. */
export const armedSheet = () => {
  const base = otherSheet()
  return {
    ...base,
    fields: [
      ...base.fields,
      { id: 'hold', label: 'Hold', type: 'items', max: 30 },
      { id: 'mirrored', label: 'Mirrored', type: 'flag' },
      { id: 'salvos', label: 'Salvos', type: 'rows', columns: [
        { id: 'name', label: 'Gun', type: 'text', min: 1, max: 20 }, { id: 'roll', label: 'Roll', type: 'text', max: 20 },
        { id: 'heat', label: 'Heat', type: 'text', max: 20 }, { id: 'traits', label: 'Traits', type: 'text', max: 60 },
      ] },
    ],
    equipment: {
      field: 'hold',
      properties: [{ id: 'hot', label: 'Hot {value}', rule: 'Adds {value} heat.' }],
      tables: [
        { id: 'guns', label: 'Guns', option: '{row.name} ({row.tons} tons)', rows: [
          { id: 'lance', name: 'Rail lance', tons: 9, drill: 'Gunnery', dice: '2d6', heat: 3, properties: [{ id: 'hot', column: 'heat' }] },
          { id: 'ram', name: 'Ram', tons: 0, drill: 'Salvage', dice: '1d6', heat: 0 },
        ] },
        { id: 'plates', label: 'Plates', rows: [{ id: 'mirror', name: 'Mirror plate' }], to: 'mirrored' },
      ],
      attacks: {
        field: 'salvos', table: 'guns', always: ['ram'], grips: [{ id: 'fixed', label: 'fixed', column: 'dice' }], tags: 'traits',
        numbers: { drilled: 'lookup(self, row.drill)', total: 'aim + 2 * drilled' },
        set: { roll: '{total} on {row.held}', heat: '{row.heat} heat' },
      },
    },
  }
}

/** The same game when its table keeps the hull (VTTER-358): nothing on the sheet may fill it in. */
export const keptSheet = () => {
  const base = otherSheet()
  return {
    ...base, fields: base.fields.map(f => (f.id === 'hullLeft' ? { ...f, kept: 'hull' } : f)),
    actions: { patch: { needs: 'max.hull', set: [{ to: 'diary', text: 'Patched the {frame}.' }] } },
  }
}
export const keptScreen = () => {
  const base = otherScreen()
  const [inputs, ...rest] = base.edit.identity
  return { ...base, edit: { ...base.edit, identity: [{ ...inputs, items: inputs.items!.filter(i => i.field !== 'hullLeft') }, ...rest] } }
}

const rule = { label: 'Field manual', anchor: 'frames' }
export const otherScreen = (more: object = {}) => ({
  values: { crew: ['Ada', 'Bo'] },
  marks: { field: 'scars', steps: ['minor', 'major'], text: '{step} scar', title: 'A {step} scar' },
  items: { mods: { tag: '{cost} slots' }, cargo: { text: '{tons} tons' } },
  view: {
    identity: [
      { type: 'facts', fields: ['frame', 'strikes'] },
      { type: 'quote', field: 'motto' },
      { type: 'group', title: 'Stats', blocks: [{ type: 'numbers', field: 'stats' }] },
      { type: 'totals', items: [{ label: 'Hull', value: 'hullLeft', max: 'max.hull' }, { label: 'Glare', value: 'derived.glare', signed: true }] },
    ],
    columns: [
      [
        { label: 'Scars', title: 'Scars', sub: '{count.scars} so far', blocks: [{ type: 'slots', field: 'scars', count: '2', empty: 'Clean', next: '' }, { type: 'pips', field: 'strikes', label: 'Strikes:', on: 'struck', off: 'clear' }] },
        { label: 'Training', title: 'Training to {top.training}', blocks: [{ type: 'ranks', field: 'training', perRow: 2, heads: ['Drill', 'Level'] }] },
      ],
      [
        { label: 'Mods', title: 'Mods', blocks: [{ type: 'items', field: 'mods', empty: 'Stock.' }] },
        { label: 'Cargo', title: 'Cargo', when: 'count.cargo > 0', blocks: [{ type: 'table', field: 'cargo', centre: ['tons'], empty: 'Nothing.' }] },
        { label: 'Log', title: 'Log', blocks: [{ type: 'line', items: [{ label: 'Paint', text: '{paint.name}' }] }, { type: 'text', fields: ['diary'], empty: 'Blank pages.' }] },
      ],
    ],
  },
  edit: {
    identity: [
      { type: 'inputs', items: [{ field: 'frame', help: 'frame', id: 'frame' }, { field: 'paint', help: 'frame' }, { field: 'sealed', help: 'frame' }, { field: 'hullLeft', help: 'frame' }], action: { id: 'patch', label: 'Patch the hull' } },
      { type: 'group', id: 'stats', title: 'Stats', blocks: [{ type: 'numbers', field: 'stats', left: 'To spend:', chip: 'best', bonusLabel: 'Best stat', bonusHelp: 'frame' }] },
    ],
    columns: [
      [
        { label: 'Training', title: 'Training', blocks: [{ type: 'hint', text: 'Drills left: [[{ranks.left}]]', left: 'ranks.left' }, { type: 'ranks', field: 'training' }] },
        { label: 'Scars', title: 'Scars', blocks: [{ type: 'slots', field: 'scars', count: '2', one: 'Scar' }] },
      ],
      [
        { label: 'Mods', title: 'Mods', blocks: [{ type: 'offers', field: 'mods' }] },
        { label: 'Cargo', title: 'Cargo', blocks: [{
          type: 'rows', field: 'cargo', one: 'crate',
          add: {
            label: 'Depot', button: 'Load it', rows: [{ name: 'Ore', load: 2, drill: 'Salvage' }, { name: 'Scrap', load: 1 }],
            option: '{row.name}', numbers: { drilled: 'lookup(self, row.drill)', weight: 'row.load + drilled' }, set: { name: '{row.name}', tons: '{weight}' },
          },
        }] },
        { label: 'Log', title: 'Log', blocks: [{ type: 'prose', field: 'diary', help: 'frame' }] },
      ],
    ],
  },
  help: {
    for: 'For the {frame}',
    topics: {
      name: { title: 'Name', paragraphs: ['Who flies it.'], rule },
      level: { title: 'Level', paragraphs: ['From {levels.min} to {levels.max}.'], rule },
      frame: { title: 'Frame', for: true, paragraphs: ['{frame} is best at {frame.best|or}.', 'Ask {values.crew|list}.'], math: '{plating} + {frame.hull} + {nerve} = {max.hull}', rule },
    },
  },
  ...more,
})
