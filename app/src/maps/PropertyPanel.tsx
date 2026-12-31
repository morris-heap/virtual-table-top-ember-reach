// The selected object's properties (docs/mockups/map-editor.html). Every value is checked against the
// map's GameSet (data/gamesets/<id>/map.json). Movement properties are tagged "acts now"; the rest "acts later" or "describes".
import { useState } from 'react'
import { gameSetOf, materialOf, materialsOf, type MapModifier } from '../engine/gameSets.ts'
import {
  chainOf, effectiveCovers, footprint, isAudioLink, isPatrol, KIND_LABELS, linkPortals, MAP_LIMITS, materialIdOf, objectLabel, patrolOf, picksMaterial,
  propertyAllowed, propertyDef, setPatrol, sourcedProps, STATIC_SIZES, typeDef, typesOfKind, unitsOf, valueOn, variantLabel, variantSetOf,
  type MapDoc, type MapObject, type PropertyDef, type PropScalar, type PropValue, type ValueSpec,
} from '../engine/mapModel.ts'
import { boundsOn, unitOf } from '../engine/mapUnits.ts'
import { buriedUnder } from '../engine/mapRules.ts'
import { encodeRuns, decodeRuns } from '../engine/runs.ts'
import { middleHex } from '../engine/mapView.ts'

const ACTS_LABEL = { now: 'acts now', later: 'acts later', describes: 'describes' } as const

/**
 * The variant dropdown, grouped by classification (VTTER-207). It follows what the object is made of (a stone altar:
 * marble; a wooden table: oak), or its type's own list. Renders nothing when there is no set.
 */
export function VariantSelect({ object, gameSet, value, onChange }: {
  gameSet: string | undefined;
  object: Pick<MapObject, 'kind' | 'type' | 'material'>; value: string | undefined; onChange(v: string | undefined): void
}) {
  const set = variantSetOf(object, gameSet)
  if (!set) return null
  return (
    <label className="field map-type">
      <span>{set.label}</span>
      <select value={value ?? ''} onChange={e => onChange(e.target.value || undefined)}>
        <option value="">Any</option>
        {set.groups.map(g => (
          <optgroup key={g.label} label={g.label}>
            {g.ids.map(id => <option key={id} value={id}>{variantLabel(id, set)}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  )
}

/** The size dropdown for a Static Object (VTTER-207): Large and bigger cover a ring of hexes per step. */
export function SizeSelect({ value, onChange }: { value: string | undefined; onChange(v: string | undefined): void }) {
  return (
    <label className="field map-type">
      <span>Size</span>
      <select value={value ?? ''} onChange={e => onChange(e.target.value || undefined)}>
        <option value="">One hex</option>
        {STATIC_SIZES.map(s => <option key={s.id} value={s.id}>{s.label}{s.radius ? ` (${1 + 3 * s.radius * (s.radius + 1)} hexes)` : ''}</option>)}
      </select>
    </label>
  )
}

/** A modifier in words: "Cooling +2", "Speed at most 1". */
function modifierText(m: MapModifier): string {
  const on = m.on.charAt(0).toUpperCase() + m.on.slice(1)
  switch (m.op) {
    case 'add': return `${on} ${m.value < 0 ? '−' : '+'}${Math.abs(m.value)}`
    case 'set': return `${on} becomes ${m.value}`
    case 'at-least': return `${on} at least ${m.value}`
    case 'at-most': return `${on} at most ${m.value}`
  }
}

/** A sensible first value for a property the author adds: its GameSet default, else one from its kind of value. */
function firstValue(def: PropertyDef, kind: MapObject['kind']): PropValue {
  if (def.default !== undefined) return def.default
  const v = blank(def.value)
  // A trap on a Static Object fires when someone uses or opens it (VTTER-207).
  if (kind === 'static' && def.effect === 'trap' && typeof v === 'object' && def.value.fields?.on?.options?.includes('touch')) return { ...v, on: 'touch' }
  return v
}

/** A sensible first value for a kind of value. */
function blank(spec: ValueSpec): PropValue {
  switch (spec.type) {
    case 'flag': return true
    case 'number': return Math.max(spec.min ?? 0, Math.min(spec.max ?? 12, 12))
    case 'text': case 'audio': return ''
    case 'enum': return spec.options?.[0] ?? ''
    case 'object': {
      const out: Record<string, PropScalar> = {}
      for (const [k, f] of Object.entries(spec.fields ?? {})) out[k] = blank(f) as PropScalar
      return out
    }
  }
}

/** An audio link and a player for it (VTTER-290). Nothing is fetched from the link until the author presses play. */
function AudioInput({ value, max, label, onChange }: { value: string; max: number | undefined; label: string; onChange(v: string): void }) {
  const [failed, setFailed] = useState('')
  const link = value.trim()
  return (
    <>
      <label className="field">
        <span>{label} (link to an audio file)</span>
        <input type="url" value={value} maxLength={max} placeholder="https://…/rain.mp3" onChange={e => onChange(e.target.value)} />
      </label>
      {isAudioLink(link) && <audio key={link} className="map-audio" aria-label={`Play ${label}`} controls preload="none" src={link} onError={() => setFailed(link)} />}
      {link !== '' && failed === link && (
        <p className="notice error" role="alert">This link didn't play. It must go straight to an audio file, such as an .mp3, not to a web page.</p>
      )}
    </>
  )
}

/** The map a value is on: its unit is what a measured one is in (VTTER-273). */
type OnMap = Pick<MapDoc, 'gameSet' | 'unit' | 'scale'>

function ValueInput({ spec, value, label, on, onChange }: { spec: ValueSpec; value: PropValue | undefined; label: string; on: OnMap; onChange(v: PropValue): void }) {
  switch (spec.type) {
    case 'flag':
      return (
        <label className="map-check">
          <input type="checkbox" checked={value === true} onChange={e => onChange(e.target.checked)} /> {label}
        </label>
      )
    case 'number':
      if (spec.measured) {
        const { min, max } = boundsOn(unitsOf(on.gameSet), spec, on)
        const unit = unitOf(unitsOf(on.gameSet), on)?.label
        return (
          <label className="field">
            <span>{label}{unit && ` (${unit})`}</span>
            <input type="number" min={min} max={max} step="any" value={typeof value === 'number' ? value : ''}
              onChange={e => onChange(e.target.value === '' ? min : Number(e.target.value))} />
          </label>
        )
      }
      return (
        <label className="field">
          <span>{label}</span>
          <input type="number" min={spec.min} max={spec.max} value={typeof value === 'number' ? value : ''}
            onChange={e => onChange(e.target.value === '' ? (spec.min ?? 0) : Math.round(Number(e.target.value)))} />
        </label>
      )
    case 'text':
      return (
        <label className="field">
          <span>{label}</span>
          <input value={typeof value === 'string' ? value : ''} maxLength={spec.max} onChange={e => onChange(e.target.value)} />
        </label>
      )
    case 'audio':
      return <AudioInput value={typeof value === 'string' ? value : ''} max={spec.max} label={label} onChange={onChange} />
    case 'enum':
      return (
        <label className="field">
          <span>{label}</span>
          <select value={typeof value === 'string' ? value : ''} onChange={e => onChange(e.target.value)}>
            {spec.options?.map(o => <option key={o} value={o}>{spec.labels?.[o] ?? o}</option>)}
          </select>
        </label>
      )
    case 'object': {
      const v = (value && typeof value === 'object' ? value : {}) as Record<string, PropScalar>
      return (
        <div className="map-fields">
          {Object.entries(spec.fields ?? {}).map(([k, f]) => (
            <ValueInput key={k} spec={f} on={on} label={k} value={v[k]} onChange={x => onChange({ ...v, [k]: x as PropScalar })} />
          ))}
          {spec.grants?.map(g => (
            <ValueInput key={g} spec={{ type: 'flag' }} on={on} label={`grants ${g}`} value={v[g]}
              onChange={x => { const next = { ...v }; if (x === true) next[g] = true; else delete next[g]; onChange(next) }} />
          ))}
        </div>
      )
    }
  }
}

export default function PropertyPanel({ map, object, onChange, onEditMap, onRemove }: {
  map: Pick<MapDoc, 'objects' | 'width' | 'height' | 'gameSet' | 'unit' | 'scale'>
  object: MapObject
  onChange(patch: Partial<MapObject>): void
  /** A change to more than this object: linking two paired portals sets both. */
  onEditMap(edit: <M extends Pick<MapDoc, 'objects' | 'gameSet'>>(map: M) => M): void
  onRemove(): void
}) {
  const [adding, setAdding] = useState('')
  const type = typeDef(object.type, map.gameSet)
  const label = (o: MapObject) => objectLabel(o, map.gameSet)
  const set = gameSetOf(map.gameSet)
  const own = object.props ?? {}
  // What the object would have without its own values: from its material, overridden by its type.
  const inherited = sourcedProps({ ...object, props: undefined }, map.gameSet)
  const merged = sourcedProps(object, map.gameSet)
  // A `false` with nothing underneath to turn off isn't worth showing.
  const shown = Object.keys(merged).filter(n => own[n] !== false || n in inherited)
  // A lock has its own switch below, so it isn't offered again here.
  const missing = set.properties.filter(p => propertyAllowed(p, object.type, map.gameSet) && !shown.includes(p.name) && p.effect !== 'lock')
  const lock = type?.opens ? set.properties.find(p => p.effect === 'lock' && propertyAllowed(p, object.type, map.gameSet)) : undefined
  const ref = object.kind === 'entity' ? type?.ref : undefined
  const partners = type?.pairs ? map.objects.filter(o => o.type === object.type && o.id !== object.id) : []
  const patrols = map.objects.filter(o => isPatrol(o, map.gameSet))
  const walkers = isPatrol(object, map.gameSet) ? map.objects.filter(o => o.kind === 'entity' && o.links?.includes(object.id)) : []
  // Where the author picks no material, what it gives is simply the type's.
  const picks = picksMaterial(object.kind)
  const madeOf = picks ? materialOf(set, materialIdOf(object, map.gameSet))?.label ?? materialIdOf(object, map.gameSet) : type?.label ?? object.type
  const typeMaterial = type?.material ?? 'none'
  const buried = buriedUnder(map, object.id)

  const setProp = (name: string, v: PropValue | undefined) => {
    const next = { ...own }
    if (v === undefined) delete next[name]
    else next[name] = v
    onChange({ props: next })
  }
  // Not this object, and nothing layered on it (that would make a loop).
  const parents = map.objects.filter(o => o.id !== object.id && !chainOf(map, o.id).some(x => x.id === object.id))
  const covers = effectiveCovers(object, map.gameSet)

  return (
    <div className="map-props">
      <h2>{label(object)}</h2>
      <div className="map-tags">
        <span className="map-tag">{KIND_LABELS[object.kind]}</span>
        <span className="map-tag">type: {object.type}</span>
        {object.on && <span className="map-tag">on: {label(map.objects.find(o => o.id === object.on) ?? object)}</span>}
      </div>

      <label className="field">
        <span>Name</span>
        <input value={object.name ?? ''} maxLength={MAP_LIMITS.nameMax} placeholder={type?.label} onChange={e => onChange({ name: e.target.value })} />
      </label>
      <label className="field">
        <span>Type</span>
        <select value={object.type} onChange={e => onChange({ type: e.target.value })}>
          {/* A retired type, or one this game doesn't have, stays listed while the object still is one. */}
          {!typesOfKind(object.kind, map.gameSet).some(t => t.id === object.type) && <option value={object.type}>{type ? `${type.label} (no longer offered)` : object.type}</option>}
          {typesOfKind(object.kind, map.gameSet).map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
      </label>
      {picks && (
        <label className="field">
          <span>Material</span>
          <select value={materialIdOf(object, map.gameSet)} onChange={e => onChange({ material: e.target.value === typeMaterial ? undefined : e.target.value })}>
            {materialsOf(set).map(m => <option key={m.id} value={m.id}>{m.label}{m.id === typeMaterial ? ` (${type?.label}'s own)` : ''}</option>)}
          </select>
        </label>
      )}
      <label className="field">
        <span>Sits on</span>
        <select value={object.on ?? ''} onChange={e => onChange({ on: e.target.value || undefined })}>
          <option value="">Nothing (top layer)</option>
          {parents.map(o => <option key={o.id} value={o.id}>{label(o)} ({KIND_LABELS[o.kind]})</option>)}
        </select>
      </label>
      {object.kind === 'route' && (
        <label className="field">
          <span>Line</span>
          <select value={object.line ?? 'fill'} onChange={e => onChange({ line: e.target.value as 'fill' | 'edge', at: [] })}>
            <option value="fill">Fill: it occupies hexes (a river, a road)</option>
            <option value="edge">Edge: it lies between hexes (a wall, a fence)</option>
          </select>
        </label>
      )}
      <VariantSelect gameSet={map.gameSet} object={object} value={object.variant} onChange={variant => onChange({ variant })} />
      {object.kind === 'static' && (
        <SizeSelect value={object.size} onChange={size => {
          // A new size repaints the footprint around the middle of what it covers now.
          const centre = middleHex(map, decodeRuns(object.at))
          onChange(centre === undefined ? { size } : { size, at: encodeRuns(footprint(map, centre, size)) })
        }} />
      )}
      {ref && (
        <label className="field">
          <span>{ref.label}</span>
          <input value={object.ref?.[ref.field] ?? ''} maxLength={MAP_LIMITS.nameMax}
            onChange={e => onChange({ ref: e.target.value ? { [ref.field]: e.target.value } : undefined })} />
        </label>
      )}
      {type?.help && <p className="muted">{type.help}</p>}
      {object.kind === 'entity' && (
        <label className="field">
          <span>Patrols</span>
          <select value={patrolOf(map, object)?.id ?? ''} onChange={e => onEditMap(m => setPatrol(m, object.id, e.target.value || undefined))}>
            <option value="">Nothing: it stays put</option>
            {patrols.map(o => <option key={o.id} value={o.id}>{label(o)}</option>)}
          </select>
        </label>
      )}
      {walkers.length > 0 && <p className="muted">Walked by {walkers.map(label).join(', ')}.</p>}
      {type?.pairs && (
        <label className="field">
          <span>Leads to</span>
          <select value={object.links?.[0] ?? ''} onChange={e => onEditMap(m => linkPortals(m, object.id, e.target.value || undefined))}>
            <option value="">Nowhere yet</option>
            {partners.map(o => <option key={o.id} value={o.id}>{label(o)}</option>)}
          </select>
        </label>
      )}
      {lock && (
        <label className="map-check">
          <input type="checkbox" checked={lock.name in merged} onChange={e => setProp(lock.name, e.target.checked ? firstValue(lock, object.kind) : undefined)} />
          <span><b>Is locked</b> <span className="muted">· it won't open until someone passes the Test below</span></span>
        </label>
      )}

      <label className="map-check map-gm">
        <input type="checkbox" checked={!!object.gmOnly} onChange={e => onChange({ gmOnly: e.target.checked })} />
        <span><b>GM-only</b> <span className="muted">· players never receive it, or anything on it</span></span>
      </label>

      <h3>Properties</h3>
      {buried.hexes > 0 && (
        <p className="notice" role="note">
          What {madeOf} does is hidden by {buried.by.map(label).join(', ')} on {buried.hexes} {buried.hexes === 1 ? 'hex' : 'hexes'}.
        </p>
      )}
      {shown.length === 0 && <p className="muted">None.</p>}
      {shown.map(name => {
        const def = propertyDef(name, map.gameSet)
        if (!def) return <p key={name} className="notice error">Unknown property “{name}”.</p>
        const value = merged[name].value
        const from = merged[name].from
        const mine = from === 'object'
        const under = inherited[name]
        const underLabel = under?.from === 'material' ? madeOf : type?.label
        const off = value === false
        // Starting open changes some properties (an open door stops blocking sight): say so where it applies.
        const opened = Object.entries(own).some(([n, v]) => v === true && propertyDef(n, map.gameSet)?.effect === 'starts-open')
        const openChange = opened && type?.opens && type.whenOpen && name in type.whenOpen ? type.whenOpen[name] : undefined
        return (
          <div key={name} className={`map-prop${off ? ' off' : ''}`}>
            <header>
              <span>{def.label}<small className="muted"> · {mine ? 'set here' : `from ${underLabel}`}</small></span>
              <span className={`map-tag ${def.acts}`}>{ACTS_LABEL[def.acts]}</span>
            </header>
            <p className="muted">{def.help}</p>
            {def.effect === 'modifier' && !off && <p className="muted">{(def.modifiers ?? []).map(modifierText).join(', ')} for anyone here.</p>}
            {openChange !== undefined && (
              <p className="notice" role="note">
                While it starts open: {openChange === false ? 'off' : String(openChange)}.
              </p>
            )}
            {def.value.type !== 'flag' && !off && <ValueInput spec={def.value} on={map} label="Value" value={value} onChange={v => setProp(name, v)} />}
            <div className="row-actions">
              {def.value.type === 'flag'
                ? <button type="button" className="link-btn" onClick={() => setProp(name, off ? (under ? undefined : true) : (under ? false : undefined))}>{off ? 'Turn on' : 'Turn off'}</button>
                : mine && <button type="button" className="link-btn" onClick={() => setProp(name, undefined)}>{under ? `Back to ${underLabel}'s value` : 'Remove'}</button>}
            </div>
          </div>
        )
      })}
      <div className="map-add-prop">
        <label className="field">
          <span>Add a property</span>
          <select value={adding} onChange={e => setAdding(e.target.value)}>
            <option value="">Choose…</option>
            {missing.map(p => <option key={p.name} value={p.name}>{p.label} ({ACTS_LABEL[p.acts]})</option>)}
          </select>
        </label>
        <button type="button" className="account-btn" disabled={!adding} onClick={() => { const def = propertyDef(adding, map.gameSet)!; setProp(adding, valueOn(def.value, firstValue(def, object.kind), map)); setAdding('') }}>Add</button>
      </div>
      {covers.length > 0 && <p className="muted">Covers {covers.join(', ')} for anyone standing on it.</p>}

      <label className="field">
        <span>GM note</span>
        <textarea rows={3} maxLength={MAP_LIMITS.noteMax} value={object.note ?? ''} onChange={e => onChange({ note: e.target.value })}
          placeholder="Only the GM sees this." />
      </label>

      <button type="button" className="account-btn danger" onClick={onRemove}>Remove {label(object)}</button>
    </div>
  )
}
