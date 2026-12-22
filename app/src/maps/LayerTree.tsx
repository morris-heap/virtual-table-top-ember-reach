// The layer tree (docs/mockups/map-editor.html): every layer (one object) nested under the one it sits on (`on`). The
// selected row is the current layer, which everything drawn joins (VTTER-269).
import { childrenOf, effectiveProps, KIND_LABELS, linksLine, objectLabel, propertyDef, typeDef, type MapDoc, type MapObject } from '../engine/mapModel.ts'

/** The tags a row shows: GM-only, and the properties that act now. */
function tags(o: MapObject, gameSet?: string) {
  const now = Object.keys(effectiveProps(o, gameSet)).filter(p => propertyDef(p, gameSet)?.acts === 'now')
  return { gm: !!o.gmOnly, now }
}

function kindLine(o: MapObject, gameSet?: string) {
  const kind = KIND_LABELS[o.kind]
  const type = typeDef(o.type, gameSet)
  if (o.kind === 'route') return `${kind} · ${o.line ?? 'fill'}`
  if (o.kind === 'entity' || o.kind === 'static' || type?.marker) return `${kind} · ${type?.label ?? o.type}`
  return o.name ? `${kind} · ${type?.label ?? o.type}` : kind
}

type Tree = Pick<MapDoc, 'objects'> & Partial<Pick<MapDoc, 'gameSet'>>

function Branch({ map, parent, selectedId, onSelect, depth }: {
  map: Tree; parent: string | null; selectedId: string | null; onSelect(id: string): void; depth: number
}) {
  const kids = childrenOf(map, parent)
  if (!kids.length || depth > 12) return null
  return (
    <ul role={depth ? 'group' : 'tree'} aria-label={depth ? undefined : 'Layers'}>
      {kids.map(o => {
        const t = tags(o, map.gameSet)
        const selected = o.id === selectedId
        const links = linksLine(map, o)
        return (
          <li key={o.id} role="treeitem" aria-selected={selected}>
            <button type="button" className={`layer${selected ? ' sel' : ''}`} aria-current={selected || undefined} onClick={() => onSelect(o.id)}>
              <span className="layer-name">{objectLabel(o, map.gameSet)}</span>
              <small>{kindLine(o, map.gameSet)}</small>
              {selected && <span className="map-tag current">Current</span>}
              {links && <small className="layer-links">{links}</small>}
              {t.now.map(p => <span key={p} className="map-tag now">{p}</span>)}
              {t.gm && <span className="map-tag gm">GM</span>}
            </button>
            <Branch map={map} parent={o.id} selectedId={selectedId} onSelect={onSelect} depth={depth + 1} />
          </li>
        )
      })}
    </ul>
  )
}

export default function LayerTree({ map, selectedId, onSelect }: { map: Tree; selectedId: string | null; onSelect(id: string): void }) {
  if (!map.objects.length) return <p className="muted">No layers yet. Pick a kind and a type, then press Add.</p>
  // Objects whose `on` points at nothing on the map still show, at the top level.
  const ids = new Set(map.objects.map(o => o.id))
  const orphans = map.objects.filter(o => o.on && !ids.has(o.on))
  return (
    <div className="map-tree">
      <Branch map={map} parent={null} selectedId={selectedId} onSelect={onSelect} depth={0} />
      {orphans.length > 0 && (
        <ul aria-label="Not on any layer">
          {orphans.map(o => (
            <li key={o.id}><button type="button" className="layer" onClick={() => onSelect(o.id)}>{objectLabel(o, map.gameSet)} <small>sits on a missing object</small></button></li>
          ))}
        </ul>
      )}
    </div>
  )
}
