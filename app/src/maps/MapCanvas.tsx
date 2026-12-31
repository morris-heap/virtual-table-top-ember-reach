// The map itself, on a canvas (VTTER-119). The hexes are the invisible rules layer; what is drawn is art: each object
// is one smooth, textured shape, walls are continuous lines, roads and rivers run through hex centres, and small
// details are scattered from a seed. Clicks and paint strokes still resolve to hexes and edges through hex.ts.
// Shapes are built once per object and culled to the screen, so a 100×100 map stays quick on a phone.
// One finger paints (or, with Select, pans and taps to pick); two fingers pan and pinch to zoom; a mouse wheel zooms.
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Mark } from '../engine/aiming.ts'
import type { Wall } from '../engine/walls.ts'
import { edgeAt, edgeSegment, hexAt, hexCenter, hexCorners, type Grid } from '../engine/hex.ts'
import {
  artKey, artOf, floorGroups, rectRing, shapeParts, boundsOf, bridgeDeck, drawOrder, frameOf, guideOf, openLeaf, portalLength, portalSize, TOKEN_RADIUS, WALL_WIDTH, groundLook, materialLook, pickedLook, variantColor, scatterDecor, snapChain, snapSegment, snapToRings, onWall, type Bridge, type Guide, smoothRing, traceOutline, type Art, type Decor, type Pt, type Ring, type Texture,
  DOOR_LOOK, DOOR_THICK, doorPanels, doorSpans, KEYHOLE, openLeaves, type Box, type DoorSpan,
} from '../engine/mapArt.ts'
import { isLocked, isSecret, isTrap, startsOpen, typeDef, type MapDoc, type MapObject, type Shape } from '../engine/mapModel.ts'
import { areaRing, isArea, lineParts, moveHandle, shapeFromDrag, shapeFromPoints, shapeHandles, type ShapeTool } from '../engine/mapShape.ts'
import type { SymbolId } from '../engine/gameSets.ts'
import { portalJumps } from '../engine/mapRules.ts'
import { closeUp, fitView, gridLines, keepIn, markOf, panBy, pinchStep, visibleRange, zoomAt, type Paint, type View } from '../engine/mapView.ts'
import { decodeRuns } from '../engine/runs.ts'
import { baseColor, materialColor, shade, TextureBank } from './textures.ts'

/** Select, the hex brushes, and the shape tools (VTTER-216). */
export type Tool = 'select' | 'paint' | 'erase' | ShapeTool

/** Below this hex size the map draws flat colours, with no textures, outlines or decoration. */
const FLAT_BELOW = 10
/** Decoration appears from this hex size up. */
const DECOR_FROM = 14
const GRID_FADE_MS = 200
/** From this hex size the grid's lines have a contrasting edge. */
const GRID_EDGE_FROM = 7

/** An object's drawing, with its paths built once. */
interface Built {
  key: string
  a: Art
  shape: Path2D | null
  lines: Path2D | null
  bbox: { x0: number; y0: number; x1: number; y1: number }
  decor?: Decor[]
}

function addRings(p: Path2D, rings: Ring[]) {
  for (const ring of rings) {
    if (!ring.length) continue
    p.moveTo(ring[0][0], ring[0][1])
    for (let k = 1; k < ring.length; k++) p.lineTo(ring[k][0], ring[k][1])
    p.closePath()
  }
}

function addLines(p: Path2D, lines: Pt[][]) {
  for (const line of lines) {
    if (!line.length) continue
    p.moveTo(line[0][0], line[0][1])
    // A one-point line still draws as a dot with round caps.
    if (line.length === 1) p.lineTo(line[0][0], line[0][1])
    for (let k = 1; k < line.length; k++) p.lineTo(line[k][0], line[k][1])
  }
}

function build(a: Art, key: string): Built {
  if (a.kind === 'shape') {
    const shape = new Path2D()
    addRings(shape, a.rings)
    return { key, a, shape, lines: null, bbox: boundsOf(a.rings) }
  }
  if (a.kind === 'route') {
    const lines = new Path2D()
    addLines(lines, a.lines)
    let shape: Path2D | null = null
    if (a.rings) { shape = new Path2D(); addRings(shape, a.rings) }
    const b = boundsOf([...a.lines, ...(a.rings ?? [])])
    return { key, a, shape, lines: a.lines.length ? lines : null, bbox: { x0: b.x0 - 1, y0: b.y0 - 1, x1: b.x1 + 1, y1: b.y1 + 1 } }
  }
  if (a.kind === 'edges' || a.kind === 'dashes') {
    const lines = new Path2D()
    addLines(lines, a.lines)
    return { key, a, shape: null, lines, bbox: boundsOf(a.lines) }
  }
  if (a.kind === 'deck') {
    const { cx, cy, half } = a.deck
    return { key, a, shape: null, lines: null, bbox: { x0: cx - half - 1, y0: cy - half - 1, x1: cx + half + 1, y1: cy + half + 1 } }
  }
  if (a.kind === 'hatch') {
    const b = boundsOf([a.centres])
    return { key, a, shape: null, lines: null, bbox: { x0: b.x0 - 1, y0: b.y0 - 1, x1: b.x1 + 1, y1: b.y1 + 1 } }
  }
  return { key, a, shape: null, lines: null, bbox: boundsOf(a.segments) }
}

/** A small padlock centred on (x, y), `size` tall, in whatever units the context is in (VTTER-207). */
function drawPadlock(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, ink: string) {
  const w = size * 0.8
  const h = size * 0.55
  ctx.save()
  ctx.lineWidth = size * 0.14
  ctx.strokeStyle = ink
  ctx.beginPath()
  ctx.arc(x, y - h / 2, w * 0.32, Math.PI, 0)
  ctx.stroke()
  ctx.fillStyle = '#e0b84a'
  ctx.fillRect(x - w / 2, y - h / 2, w, h)
  ctx.strokeRect(x - w / 2, y - h / 2, w, h)
  ctx.restore()
}

/** A bridge: a plank deck laid across the route, with a rail and posts along each side. World units. */
function drawBridge(ctx: CanvasRenderingContext2D, b: Bridge, wood: string, ink: string) {
  // Drawn along the deck's long side, so the rails are always on the long sides (VTTER-128).
  const d = bridgeDeck(b)
  const half = d.long / 2
  const w = d.short / 2
  ctx.save()
  ctx.translate(d.cx, d.cy)
  ctx.rotate(d.angle)
  // A soft shadow on the water, then the deck.
  ctx.fillStyle = 'rgba(0, 0, 0, .18)'
  ctx.fillRect(-half + 0.06, -w + 0.1, d.long, d.short)
  ctx.fillStyle = wood
  ctx.fillRect(-half, -w, d.long, d.short)
  // Planks run across the deck, the short way.
  ctx.strokeStyle = shade(wood, -0.35, 0.8)
  ctx.lineWidth = 0.025
  ctx.beginPath()
  for (let x = -half + 0.16; x < half; x += 0.16) { ctx.moveTo(x, -w); ctx.lineTo(x, w) }
  ctx.stroke()
  // Rails along both long sides, with posts.
  ctx.strokeStyle = ink
  ctx.lineWidth = 0.07
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (const y of [-w, w]) { ctx.moveTo(-half, y); ctx.lineTo(half, y) }
  ctx.stroke()
  ctx.fillStyle = ink
  const posts = Math.max(1, Math.round(d.long / 0.6))
  for (let k = 0; k <= posts; k++) {
    const x = -half + (k * d.long) / posts
    for (const y of [-w, w]) { ctx.beginPath(); ctx.arc(x, y, 0.06, 0, Math.PI * 2); ctx.fill() }
  }
  ctx.restore()
}

/** A trap door: a square hatch with planks and a ring, on each of its hexes. World units. */
function drawHatch(ctx: CanvasRenderingContext2D, [x, y]: Pt, wood: string, ink: string, open = false) {
  const h = 0.42
  if (open) {
    // Starting open (VTTER-129): a dark square hole, with its lid laid back beside it.
    ctx.fillStyle = 'rgba(15, 10, 8, .85)'
    ctx.fillRect(x - h, y - h, h * 2, h * 2)
    ctx.strokeStyle = ink
    ctx.lineWidth = 0.06
    ctx.strokeRect(x - h, y - h, h * 2, h * 2)
    ctx.fillStyle = wood
    ctx.fillRect(x + h, y - h, h * 0.5, h * 2)
    ctx.strokeRect(x + h, y - h, h * 0.5, h * 2)
    return
  }
  ctx.fillStyle = wood
  ctx.fillRect(x - h, y - h, h * 2, h * 2)
  ctx.strokeStyle = shade(wood, -0.35, 0.8)
  ctx.lineWidth = 0.025
  ctx.beginPath()
  for (let k = 1; k < 4; k++) { const px = x - h + (k * h * 2) / 4; ctx.moveTo(px, y - h); ctx.lineTo(px, y + h) }
  ctx.stroke()
  ctx.strokeStyle = ink
  ctx.lineWidth = 0.06
  ctx.strokeRect(x - h, y - h, h * 2, h * 2)
  ctx.beginPath()
  ctx.arc(x + h * 0.45, y, 0.09, 0, Math.PI * 2)
  ctx.stroke()
}

type DecorKind = 'tuft' | 'tree' | 'pebble' | 'dot' | 'ripple' | 'reed' | 'flame' | 'puff'

/** Which textures get scattered details, how many per hex (inside, and on the rim), and what they look like. */
const DECOR: Partial<Record<Texture, { kind: DecorKind; density: number; rim: number }>> = {
  grass: { kind: 'tuft', density: 0.9, rim: 0.9 },
  forest: { kind: 'tree', density: 1.3, rim: 1.6 },
  rock: { kind: 'pebble', density: 0.3, rim: 0.8 },
  cave: { kind: 'pebble', density: 0.15, rim: 1.4 },
  rubble: { kind: 'pebble', density: 1.4, rim: 1.4 },
  earth: { kind: 'pebble', density: 0.25, rim: 0.25 },
  land: { kind: 'pebble', density: 0.1, rim: 0.1 },
  sand: { kind: 'dot', density: 0.5, rim: 0.5 },
  snow: { kind: 'dot', density: 0.3, rim: 0.3 },
  water: { kind: 'ripple', density: 0.35, rim: 0.2 },
  deep: { kind: 'ripple', density: 0.3, rim: 0.2 },
  shallows: { kind: 'ripple', density: 0.4, rim: 0.4 },
  swamp: { kind: 'reed', density: 0.8, rim: 1 },
  mud: { kind: 'pebble', density: 0.3, rim: 0.3 },
  fire: { kind: 'flame', density: 0.8, rim: 0.6 },
  steam: { kind: 'puff', density: 0.6, rim: 0.4 },
}

function drawDecor(ctx: CanvasRenderingContext2D, items: Decor[], kind: DecorKind, base: string, x0: number, y0: number, x1: number, y1: number) {
  for (const d of items) {
    if (d.x < x0 - 1 || d.x > x1 + 1 || d.y < y0 - 1 || d.y > y1 + 1) continue
    const size = 0.1 + d.r * 0.12
    ctx.beginPath()
    switch (kind) {
      case 'tuft':
        ctx.strokeStyle = shade(base, -0.35, 0.8)
        ctx.lineWidth = 0.035
        for (const lean of [-0.6, 0, 0.6]) { ctx.moveTo(d.x + lean * size * 0.4, d.y); ctx.lineTo(d.x + lean * size, d.y - size * 1.4) }
        ctx.stroke()
        break
      case 'tree':
        ctx.fillStyle = shade(base, -0.25 - d.v * 0.1, 0.9)
        ctx.arc(d.x, d.y, size * 2.2, 0, Math.PI * 2)
        ctx.fill()
        ctx.beginPath()
        ctx.fillStyle = shade(base, 0.15, 0.7)
        ctx.arc(d.x - size * 0.6, d.y - size * 0.6, size * 0.9, 0, Math.PI * 2)
        ctx.fill()
        break
      case 'pebble':
        ctx.fillStyle = shade(base, d.v < 0.5 ? -0.3 : 0.2, 0.9)
        ctx.ellipse(d.x, d.y, size * 0.8, size * 0.55, d.rot, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = shade(base, -0.45, 0.6)
        ctx.lineWidth = 0.02
        ctx.stroke()
        break
      case 'dot':
        ctx.fillStyle = shade(base, d.v < 0.5 ? -0.2 : 0.3, 0.8)
        ctx.arc(d.x, d.y, size * 0.3, 0, Math.PI * 2)
        ctx.fill()
        break
      case 'ripple':
        ctx.strokeStyle = shade(base, 0.4, 0.7)
        ctx.lineWidth = 0.03
        ctx.arc(d.x, d.y, size * 1.6, Math.PI * 1.15, Math.PI * 1.85)
        ctx.stroke()
        break
      case 'reed':
        ctx.strokeStyle = shade(base, -0.4, 0.8)
        ctx.lineWidth = 0.03
        for (const dx of [-0.05, 0, 0.05]) { ctx.moveTo(d.x + dx, d.y); ctx.lineTo(d.x + dx * 2, d.y - size * 2) }
        ctx.stroke()
        break
      case 'flame':
        ctx.fillStyle = d.v < 0.5 ? 'rgba(240, 120, 40, .8)' : 'rgba(255, 200, 80, .8)'
        ctx.moveTo(d.x, d.y - size * 1.8)
        ctx.quadraticCurveTo(d.x + size, d.y, d.x, d.y + size * 0.4)
        ctx.quadraticCurveTo(d.x - size, d.y, d.x, d.y - size * 1.8)
        ctx.fill()
        break
      case 'puff':
        ctx.fillStyle = 'rgba(255, 255, 255, .45)'
        ctx.arc(d.x, d.y, size * 1.5, 0, Math.PI * 2)
        ctx.fill()
        break
    }
  }
}

/** The keyhole's outline, built once (VTTER-208). */
let keyholePath: Path2D | null = null

/** An upright keyhole DOOR_LOOK.keyhole tall, centred on (x, y) in a frame turned `angle` radians. */
function drawKeyhole(ctx: CanvasRenderingContext2D, [x, y]: Pt, angle: number, ink: string) {
  keyholePath ??= new Path2D(KEYHOLE.path)
  const k = DOOR_LOOK.keyhole / (KEYHOLE.bottom - KEYHOLE.top)
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(-angle)
  ctx.scale(k, k)
  ctx.translate(0, -(KEYHOLE.top + KEYHOLE.bottom) / 2)
  ctx.fillStyle = ink
  ctx.fill(keyholePath)
  ctx.restore()
}

const boxPath = (ctx: CanvasRenderingContext2D, b: Box) => ctx.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0)

/**
 * A door (VTTER-208), in world units: one straight light panel, or two for a double door, set into the wall like a
 * printed dungeon map, with a keyhole on each panel when it is locked. Open, it is a jamb at each end and its leaf
 * (or both leaves) swung back.
 */
function drawDoor(ctx: CanvasRenderingContext2D, d: DoorSpan, look: { ink: string; fill: string; right: string; bottom: string }, open: boolean, locked: boolean) {
  const angle = Math.atan2(d.b[1] - d.a[1], d.b[0] - d.a[0])
  const len = d.cut.x1 - d.cut.x0
  ctx.save()
  ctx.translate((d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2)
  ctx.rotate(angle)
  if (open) {
    const t = DOOR_THICK / 2
    ctx.strokeStyle = look.ink
    ctx.lineCap = 'round'
    ctx.lineWidth = 0.07
    ctx.beginPath()
    for (const x of [-len / 2, len / 2]) { ctx.moveTo(x, -t); ctx.lineTo(x, t) }
    ctx.stroke()
    const w = 0.16
    for (const leaf of openLeaves(len, d.double)) {
      ctx.setLineDash([0.06, 0.06])
      ctx.lineWidth = 0.025
      ctx.beginPath()
      ctx.arc(leaf.arc.cx, leaf.arc.cy, leaf.arc.r, leaf.arc.from, leaf.arc.to)
      ctx.stroke()
      ctx.setLineDash([])
      // The leaf lies inside the doorway, against its hinge.
      const x = leaf.hinge[0] < 0 ? leaf.hinge[0] : leaf.hinge[0] - w
      ctx.fillStyle = look.fill
      ctx.lineWidth = 0.04
      ctx.beginPath()
      ctx.rect(x, leaf.tip[1], w, leaf.hinge[1] - leaf.tip[1])
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()
    return
  }
  for (const p of doorPanels(len, angle, d.double)) {
    // The outline is the panel's own box in ink, with the light fill laid inside it.
    ctx.fillStyle = look.ink
    ctx.beginPath()
    boxPath(ctx, p.box)
    ctx.fill()
    ctx.fillStyle = look.fill
    ctx.beginPath()
    boxPath(ctx, p.inner)
    ctx.fill()
    for (const sh of p.shades) {
      ctx.fillStyle = sh.side === 'right' ? look.right : look.bottom
      ctx.beginPath()
      ctx.moveTo(sh.pts[0][0], sh.pts[0][1])
      for (const q of sh.pts.slice(1)) ctx.lineTo(q[0], q[1])
      ctx.closePath()
      ctx.fill()
    }
    if (locked) drawKeyhole(ctx, p.keyhole, angle, look.ink)
  }
  ctx.restore()
}

/** A door, gate, window or opening drawn across its edge, in world units. */
function drawPortal(ctx: CanvasRenderingContext2D, [a, b]: [Pt, Pt], symbol: SymbolId | undefined, c: { ink: string; fill: string; accent: string; gm: string; empty: string }, open = false) {
  const mx = (a[0] + b[0]) / 2
  const my = (a[1] + b[1]) / 2
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
  const len = Math.hypot(b[0] - a[0], b[1] - a[1])
  ctx.save()
  ctx.translate(mx, my)
  ctx.rotate(angle)
  // How much of the gap the symbol fills, and how thick it is (portalSize, VTTER-128).
  const { thick } = portalSize(symbol)
  const half = portalLength(symbol, len) / 2
  const t = thick / 2
  ctx.lineWidth = 0.05
  ctx.strokeStyle = c.ink
  // Starting open (VTTER-129): a door or gate has swung 90° on its hinge, leaving the doorway clear between two
  // jambs; a portcullis is raised, shown as a faint dashed line where its bars come down.
  if (open && (symbol === 'secret-panel' || symbol === 'bars')) {
    const leaf = openLeaf(half * 2)
    ctx.lineCap = 'round'
    ctx.strokeStyle = symbol === 'secret-panel' ? c.gm : c.ink
    ctx.lineWidth = 0.07
    ctx.beginPath()
    for (const x of [-half, half]) { ctx.moveTo(x, -t); ctx.lineTo(x, t) }
    ctx.stroke()
    ctx.setLineDash([0.06, 0.06])
    ctx.lineWidth = 0.025
    ctx.beginPath()
    ctx.arc(leaf.arc.cx, leaf.arc.cy, leaf.arc.r, leaf.arc.from, leaf.arc.to)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.lineWidth = symbol === 'bars' ? 0.07 : thick * 0.6
    ctx.strokeStyle = symbol === 'bars' ? c.ink : c.fill
    ctx.beginPath()
    ctx.moveTo(leaf.hinge[0], leaf.hinge[1])
    ctx.lineTo(leaf.tip[0], leaf.tip[1])
    ctx.stroke()
    if (symbol !== 'bars') {
      ctx.strokeStyle = c.ink
      ctx.lineWidth = 0.03
      ctx.stroke()
    }
    ctx.restore()
    return
  }
  if (open && symbol === 'raised-bars') {
    ctx.strokeStyle = c.ink
    ctx.globalAlpha = 0.45
    ctx.setLineDash([0.08, 0.08])
    ctx.lineWidth = 0.05
    ctx.beginPath()
    ctx.moveTo(-half, 0)
    ctx.lineTo(half, 0)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.globalAlpha = 1
    ctx.restore()
    return
  }
  switch (symbol) {
    case 'secret-panel':
      // A secret door keeps its old look (a door is drawn by drawDoor, VTTER-208).
      ctx.fillStyle = c.fill
      ctx.fillRect(-half, -t, half * 2, thick)
      if (symbol === 'secret-panel') { ctx.strokeStyle = c.gm; ctx.setLineDash([0.08, 0.06]) }
      ctx.strokeRect(-half, -t, half * 2, thick)
      ctx.setLineDash([])
      // A line down the middle where the door's leaves meet.
      ctx.beginPath()
      ctx.moveTo(0, -t)
      ctx.lineTo(0, t)
      ctx.stroke()
      break
    case 'bars':
    case 'raised-bars': {
      ctx.lineWidth = 0.07
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(-half, 0)
      ctx.lineTo(half, 0)
      // Bars across the full gap, closer together on a portcullis.
      const bars = Math.max(3, Math.round((half * 2) / (symbol === 'raised-bars' ? 0.12 : 0.24)) + 1)
      for (let k = 0; k < bars; k++) {
        const x = -half + (k * half * 2) / (bars - 1)
        ctx.moveTo(x, -t)
        ctx.lineTo(x, t)
      }
      ctx.stroke()
      break
    }
    case 'pane':
    case 'slit':
      ctx.fillStyle = 'rgba(190, 220, 235, .95)'
      ctx.fillRect(-half, -t, half * 2, thick)
      ctx.strokeRect(-half, -t, half * 2, thick)
      break
    default: {
      // An opening or a hole: a gap with a jamb at each end.
      ctx.strokeStyle = c.accent
      ctx.lineWidth = 0.08
      ctx.beginPath()
      for (const x of [-half, half]) { ctx.moveTo(x, -t); ctx.lineTo(x, t) }
      ctx.stroke()
    }
  }
  ctx.restore()
}

/** A token on a Game's stage (VTTER-112), already coloured. */
export interface MapToken {
  id: string; hex: number; label: string; colour: string
  /** A square for an Entity, a disc for a character. */
  square?: boolean
  /** Ringed: yours. */
  mine?: boolean
  /** Drawn faint and dashed: players can't see it. */
  faint?: boolean
  /** A portrait, loaded, drawn in place of the label (VTTER-224). */
  picture?: HTMLImageElement
  /** A few words under it, such as where the character is held (VTTER-231). */
  note?: string
  /** Glows, with a pointer over it: it is taking its turn (VTTER-262). */
  acting?: boolean
  /** How it stands to the action being aimed (VTTER-240): marked by shape as well as by colour. */
  aim?: Mark
  /** Ringed with dashes: the turn bar points at it. */
  lit?: boolean
  /** Greyed, with a cross over it: it is out of play (VTTER-306). */
  out?: boolean
}
/** A hex washed with the selection colour: how strongly, and whether one Move reaches it. */
/** The mark on a token an action is being aimed past: a ring for one to pick, a thick one with a dot once picked, a question mark where the range isn't known, and barred where it is too far. */
function drawAim(ctx: CanvasRenderingContext2D, how: Mark, x: number, y: number, rad: number) {
  const ring = (colour: string, width: number, dash: number[] = []) => {
    ctx.beginPath()
    ctx.arc(x, y, rad + 6, 0, Math.PI * 2)
    ctx.setLineDash(dash)
    ctx.strokeStyle = colour
    ctx.lineWidth = width
    ctx.stroke()
    ctx.setLineDash([])
  }
  const badge = (fill: string, text: string) => {
    const [bx, by, r] = [x + rad * 0.8, y - rad * 0.8, Math.max(7, rad * 0.36)]
    ctx.beginPath()
    ctx.arc(bx, by, r, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 1.5
    ctx.stroke()
    ctx.font = `700 ${Math.round(r * 1.4)}px system-ui, sans-serif`
    ctx.fillStyle = '#fff'
    ctx.fillText(text, bx, by + 1)
  }
  ctx.globalAlpha = 1
  if (how === 'far') {
    ctx.fillStyle = 'rgba(29, 35, 48, .6)'
    ctx.beginPath()
    ctx.arc(x, y, rad + 2, 0, Math.PI * 2)
    ctx.fill()
    badge('#5b6472', '–')
    return
  }
  ring('#1d2330', how === 'picked' ? 8 : 6)
  ring('#5ee08a', how === 'picked' ? 5 : 3, how === 'unknown' ? [5, 5] : [])
  if (how === 'unknown') badge('#1d2330', '?')
  if (how === 'picked') badge('#1a7f5a', '✓')
}

/** An arrow from the edge of one token to the edge of another, dark-edged so it reads over any ground. */
function drawArrow(ctx: CanvasRenderingContext2D, a: { x: number; y: number; rad: number }, b: { x: number; y: number; rad: number }) {
  const far = Math.hypot(b.x - a.x, b.y - a.y)
  if (far < 1) return
  const [ux, uy] = [(b.x - a.x) / far, (b.y - a.y) / far]
  const head = Math.max(9, Math.min(16, b.rad * 0.6))
  // The target is ringed, and the tip touches the ring. Side by side there is no room between two tokens, so the arrow
  // starts over the first.
  const tip = far - b.rad - 9
  const room = Math.max(tip - a.rad - 3, Math.min(20, far * 0.6))
  const from = tip - room
  const at = (along: number, across = 0): [number, number] => [a.x + ux * along - uy * across, a.y + uy * along + ux * across]
  ctx.globalAlpha = 1
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const [colour, width] of [['#1d2330', 7], ['#ff8a5c', 3.5]] as const) {
    ctx.strokeStyle = colour
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(...at(from))
    ctx.lineTo(...at(tip))
    ctx.moveTo(...at(tip - head, head * 0.7))
    ctx.lineTo(...at(tip))
    ctx.lineTo(...at(tip - head, -head * 0.7))
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.rad + 5, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.lineCap = 'butt'
  ctx.lineJoin = 'miter'
}

/** `go`: a tap there moves whoever's turn it is (VTTER-311). */
export interface HexTint { hex: number; alpha: number; reach: boolean; go?: boolean }

/** A wall raised on a Game's map (VTTER-372): its hexes in order, and whether it only slows. */
export type MapWall = Pick<Wall, 'cells' | 'does'>

export interface Spot {
  hexes: number[]
  /** What lies over the map, if anything does. */
  lid: HTMLElement | null
  /** Zooms in on them, clear of `cap`, which lies over the top of the map (VTTER-372). */
  close?: boolean
  cap?: HTMLElement | null
  /** Told where the last hex is in the window, and how big a hex is there. */
  onAt?: (at: { x: number; y: number; size: number }) => void
}

interface Props {
  /** For a still picture: always shows the whole map, however small. */
  whole?: boolean
  tokens?: MapToken[]
  tints?: HexTint[]
  walls?: readonly MapWall[]
  /** Called as a mouse passes over each new hex, and as a drag that began on one of `carry` reaches one, which moves those instead of the map (VTTER-372). */
  onOver?: (hex: number, carried: boolean) => void
  carry?: readonly number[]
  /** Hexes to keep in view, clear of whatever covers the bottom of the map, saying where the last of them is (VTTER-311). */
  spot?: Spot
  /** Tokens an arrow is drawn between: from the first to each of the rest (VTTER-240). */
  aimed?: readonly string[]
  map: Pick<MapDoc, 'width' | 'height' | 'objects'> & Partial<Pick<MapDoc, 'gameSet'>>
  /** Seeds the outlines' noise and the decoration, so every map looks its own way and always the same way. */
  mapId: string
  /** Shows the hex grid. It fades in and out; hit testing works the same with or without it. */
  showGrid: boolean
  /** Whether someone keeps the grid on, and how they change it: the button beside the zoom buttons (VTTER-346). Without `onGrid` there is none. */
  gridOn?: boolean
  onGrid?: () => void
  /** What a hex covers, in words, and what it counts as in a fight where that isn't the same (VTTER-273). */
  scale?: { text: string; fights: string | null }
  paint: Paint
  selectedId: string | null
  /** Which of the selected object's drawn shapes is being worked on: its handles show, and a drag changes only it. */
  selectedShape?: number | null
  /** True when the selected object lives on edges (a wall, a door), so strokes pick edges, not hexes. */
  edgeTarget: boolean
  tool: Tool
  /** A hex or edge index touched by a paint or erase stroke. */
  onStroke(index: number): void
  /** The end of a stroke, so the editor can record one change for the whole stroke. */
  onStrokeEnd(): void
  /** A tap with the Select tool: its hex, the exact point, and how near a line must be to be under it, in hex units. */
  onPick(hex: number, at: Pt, reach: number): void
  /** A shape drawn with a shape tool, or, with `index`, one of the selected object's with a handle dragged (VTTER-216). */
  onShape?(shape: Shape, index?: number): void
}

/** How near, in screen pixels, a press must be to a handle or to a polygon's first point to take it. */
const HANDLE_REACH = 12

/** A shape being drawn or changed, before it is handed to the editor: a dragged shape, or clicked points. */
interface Draft { shape?: Shape; pts?: Pt[]; hover?: Pt }

const TAP_SLOP = 6
/** A token that is out of play. */
const OUT_GREY = '#7b7f87'

function css(el: Element, name: string, fallback: string) {
  return getComputedStyle(el).getPropertyValue(name).trim() || fallback
}

/** The height a whole map is fitted into: above your dice, where they lie along the bottom of the stage (VTTER-345, `--tray-fit`). */
const clearOf = (el: Element | null, height: number) => height - Math.min(el ? parseFloat(css(el, '--tray-fit', '0')) || 0 : 0, height * 0.4)

export default function MapCanvas({ map, mapId, showGrid, gridOn = false, onGrid, scale, paint, selectedId, selectedShape = null, edgeTarget, tool, onStroke, onStrokeEnd, onPick, onShape, tokens, tints, walls, onOver, carry, aimed, spot, whole = false }: Props) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [box, setBox] = useState({ width: 600, height: 420 })
  const grid: Grid = { width: map.width, height: map.height }
  const [view, setView] = useState<View>(() => fitView(grid, 600, 420, whole))
  // The last view that fitted the whole map, to tell whether the person has moved it since.
  const fitted = useRef<View | null>(null)

  // Track the container's size; keep the whole map in it until the person pans or zooms.
  useEffect(() => {
    const el = wrap.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width < 10 || height < 10) return
      setBox({ width, height })
      const last = fitted.current
      const next = fitView({ width: map.width, height: map.height }, width, clearOf(el, height), whole)
      fitted.current = next
      setView(v => (last === null || v === last ? next : v))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [map.width, map.height, whole])

  // While something lies over the map, what it is about is moved clear of it, and back once it goes unless the person moved the map.
  const spotKey = spot?.hexes.join(' ') ?? ''
  const lid = spot?.lid ?? null
  const close = spot?.close ?? false
  const cap = spot?.cap ?? null
  const unmoved = useRef<{ from: View; to: View } | null>(null)
  useEffect(() => {
    const el = wrap.current
    if (!el || !spotKey) return
    const frame = el.getBoundingClientRect()
    const top = lid?.getBoundingClientRect().top
    const height = top !== undefined && top < frame.bottom ? Math.max(0, top - frame.top) : frame.height
    setView(v => {
      const base = unmoved.current?.to === v ? unmoved.current.from : v
      const at = spotKey.split(' ').map(h => hexCenter({ width: map.width, height: map.height }, Number(h), base.size))
      const top = cap ? Math.min(cap.getBoundingClientRect().bottom - frame.top, height / 2) : 0
      const next = close ? closeUp(base, { width: map.width, height: map.height }, spotKey.split(' ').map(Number), frame.width, top, clearOf(el, height)) : keepIn(base, at, frame.width, height)
      unmoved.current = { from: base, to: next }
      return next
    })
    return () => setView(v => {
      const was = unmoved.current
      if (!was || was.to !== v) return v
      unmoved.current = null
      return was.from
    })
  }, [spotKey, lid, close, cap, map.width, map.height])
  const onAt = spot?.onAt
  useEffect(() => {
    const last = spotKey.split(' ').at(-1)
    if (!onAt || !last || !wrap.current) return
    const c = hexCenter({ width: map.width, height: map.height }, Number(last), view.size)
    const frame = wrap.current.getBoundingClientRect()
    onAt({ x: frame.left + c.x + view.x, y: frame.top + c.y + view.y, size: view.size })
  }, [onAt, spotKey, view, box, map.width, map.height])

  // The grid fades in and out rather than snapping.
  const [gridAlpha, setGridAlpha] = useState(showGrid ? 1 : 0)
  const gridNow = useRef(gridAlpha)
  useEffect(() => {
    const target = showGrid ? 1 : 0
    if (gridNow.current === target) return
    const from = gridNow.current
    let t0: number | null = null
    let raf = requestAnimationFrame(function step(t) {
      t0 ??= t
      const k = Math.min(1, (t - t0) / GRID_FADE_MS)
      gridNow.current = from + (target - from) * k
      setGridAlpha(gridNow.current)
      if (k < 1) raf = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(raf)
  }, [showGrid])

  // Each object's drawing, rebuilt only when what it depends on changes (artKey).
  const art = useRef(new Map<string, Built>())
  // Walls and doors laid along the outlines they lie on, and the map they were worked out for.
  // Walls and doors on their outlines, and the floors that share one (by the member's id).
  const snapped = useRef<{
    objects: unknown; mapId: string; lines: Map<string, Path2D>; segs: Map<string, [Pt, Pt][]>
    /** Each door's panels as laid on its wall (VTTER-208). */
    doors: Map<string, DoorSpan[]>
    floors: Map<string, { group: string; outline: Path2D; own: Path2D; square: boolean; rule: CanvasFillRule }>
  }>({ objects: null, mapId: '', lines: new Map(), segs: new Map(), doors: new Map(), floors: new Map() })
  const textures = useRef(new TextureBank())
  const [draft, setDraft] = useState<Draft | null>(null)
  const selectedObj = selectedId ? map.objects.find(o => o.id === selectedId) : undefined
  const editing = selectedShape === null ? undefined : selectedObj?.shapes?.[selectedShape]
  // Clicked points belong to the tool and the object they were clicked for.
  const [draftFor, setDraftFor] = useState(`${tool}|${selectedId}`)
  if (draftFor !== `${tool}|${selectedId}`) { setDraftFor(`${tool}|${selectedId}`); setDraft(null) }
  const order = useMemo(() => drawOrder(map), [map])
  const gmShape = useMemo(() => {
    const hexes: number[] = []
    paint.gm.forEach((v, i) => { if (v) hexes.push(i) })
    return hexes.length ? traceOutline({ width: map.width, height: map.height }, hexes).map(r => smoothRing(r, 1)) : []
  }, [paint, map.width, map.height])

  // Draw.
  useEffect(() => {
    const c = canvas.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx || typeof Path2D === 'undefined') return
    const grid: Grid = { width: map.width, height: map.height }
    const dpr = window.devicePixelRatio || 1
    c.width = Math.round(box.width * dpr)
    c.height = Math.round(box.height * dpr)
    const color = (k: string, f: string) => css(c, `--map-${k}`, f)
    const empty = color('empty', '#f1ebe4')
    const line = color('grid', 'rgba(0,0,0,.5)')
    const lineEdge = color('grid-edge', 'rgba(255,255,255,.3)')
    const gm = color('gm', '#6b4fa3')
    const sel = css(c, '--accent', '#d9531e')
    const go = css(c, '--good', '#2f7d4f')
    const wall = color('edge', '#3b302a')
    const portal = color('portal', '#d9531e')
    const ink = css(c, '--text', '#2a2420')
    const s = view.size
    const r = visibleRange(grid, view, box.width, box.height)
    const flat = s < FLAT_BELOW
    const bases = new Map<Texture, string>()
    const base = (t: Texture) => { let b = bases.get(t); if (!b) { b = baseColor(c, t); bases.set(t, b) } return b }

    /** The colour of the material the author picked for an object, if they picked one. */
    const picked = (o: MapObject) => {
      const look = pickedLook(o, map.gameSet)
      return look ? materialColor(c, look) : variantColor(o, map.gameSet)
    }
    /** The colour of ground: what was picked, else its material's where its type names no texture (VTTER-141). */
    const groundColor = (o: MapObject) => {
      const look = groundLook(o, map.gameSet)
      return picked(o) ?? (look && materialColor(c, look))
    }
    const typeOf = (o: MapObject) => typeDef(o.type, map.gameSet)

    // Screen space for the background, grid and marks; world space (1 unit = 1 hex radius) for the art.
    const screen = () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const world = () => ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * view.x, dpr * view.y)
    screen()
    ctx.fillStyle = empty
    ctx.fillRect(0, 0, box.width, box.height)

    // Rebuild what changed, drop what was deleted.
    const live = new Set<string>()
    for (const o of order) {
      live.add(o.id)
      const key = artKey(grid, o, mapId, map.objects, map.gameSet)
      const had = art.current.get(o.id)
      if (had?.key === key && had.a.o === o) continue
      if (had?.key === key) { art.current.set(o.id, { ...had, a: { ...had.a, o } as Art }); continue }
      const a = artOf(grid, o, mapId, map.objects, map.gameSet)
      if (a) art.current.set(o.id, build(a, key))
    }
    for (const id of [...art.current.keys()]) if (!live.has(id)) art.current.delete(id)

    // Walls and doors follow the smoothed outline of the shape they lie on (VTTER-126): the Enclosure they sit on
    // first, then any Enclosure, then any Surface or area Route. Worked out when the map changes, not on every pan.
    if (snapped.current.objects !== map.objects || snapped.current.mapId !== mapId) {
      type ShapeArt = Extract<Art, { kind: 'shape' }>
      const shapes = order.map(o => art.current.get(o.id)?.a).filter((a): a is ShapeArt => a?.kind === 'shape')
      const enclosures = guideOf(shapes.filter(a => a.o.kind === 'enclosure'))
      const areas = order.map(o => art.current.get(o.id)?.a)
        .flatMap(a => (a?.kind === 'route' && a.raw && a.rings ? [{ raw: a.raw, rings: a.rings }] : []))
      const spaces = guideOf([...areas, ...shapes.filter(a => a.o.kind !== 'enclosure')])
      const byId = new Map<string, { raw: ShapeArt['raw']; rings: ShapeArt['rings'] }>(shapes.map(a => [a.o.id, a]))
      for (const o of order) {
        const a = art.current.get(o.id)?.a
        if (a?.kind === 'route' && a.raw && a.rings) byId.set(o.id, { raw: a.raw, rings: a.rings })
      }
      // Floors sharing an outline: the walls on their holder follow it.
      const floors = new Map<string, { group: string; outline: Path2D; own: Path2D; square: boolean; rule: CanvasFillRule }>()
      for (const group of floorGroups(map)) {
        const parts = shapeParts(grid, group.hexes, `${mapId}|${group.id}`, [...group.squares.values()].flat())
        byId.set(group.id, parts)
        const outline = new Path2D()
        addRings(outline, parts.rings)
        for (const id of group.members) {
          const a = art.current.get(id)?.a
          const raw = a?.kind === 'shape' || a?.kind === 'route' ? a.raw : null
          if (!raw) continue
          const mine = new Path2D()
          // Drawn shapes (VTTER-216) fill exactly themselves, as a square room fills its rectangle.
          const exact = (a?.kind === 'shape' || a?.kind === 'route') && a.exact && a.rings ? a.rings : null
          const square = group.squares.get(id)
          addRings(mine, exact ?? (square ? square.map(rectRing) : raw))
          // A square floor's rectangles may overlap, so they fill as their union. Drawn shapes are one already, with any
          // hole between them left open.
          floors.set(id, { group: group.id, outline, own: mine, square: !!square || !!exact, rule: square && !exact ? 'nonzero' : 'evenodd' })
        }
      }
      const own = new Map<string, Guide>()
      const guideFor = (id: string) => {
        const parent = byId.get(id)
        if (!parent) return null
        let gd = own.get(id)
        if (!gd) { gd = guideOf([parent]); own.set(id, gd) }
        return gd
      }
      const guidesFor = (o: { on?: string }) => {
        // Walls on a floor that shares an outline (a dungeon room, VTTER-207) follow the shared outline. Inside it, a
        // square room's walls keep to its own sides before any other room's, so a wall it shares with a longer room
        // stops at its own corners (VTTER-213).
        const floor = o.on ? floors.get(o.on) : undefined
        const on = o.on ? floor?.group ?? o.on : undefined
        const gd = on ? guideFor(on) : null
        const mine = floor?.square && o.on ? guideFor(o.on) : null
        return [gd, mine, enclosures, spaces].filter((x): x is Guide => x !== null)
      }
      // Drawn shapes (VTTER-216): the wall line holding each edge, and each drawn area's outline.
      const wallLine = new Map<number, Pt[][]>()
      const drawnArea = new Map<string, Ring[]>()
      for (const b of art.current.values()) {
        const a = b.a
        if (a.kind === 'edges' && a.exact) for (const e of decodeRuns(a.o.at)) wallLine.set(e, a.lines)
        if ((a.kind === 'shape' || a.kind === 'route') && a.exact && a.rings) drawnArea.set(a.o.id, a.rings)
      }
      /** The drawn wall a portal sits in, if any: the first of its edges that one holds. */
      const wallOf = (o: MapObject) => decodeRuns(o.at).map(e => wallLine.get(e)).find(l => l !== undefined)
      const lines = new Map<string, Path2D>()
      const segs = new Map<string, [Pt, Pt][]>()
      const doors = new Map<string, DoorSpan[]>()
      for (const b of art.current.values()) {
        const a = b.a
        if (a.kind === 'edges') {
          const p = new Path2D()
          // A drawn wall is drawn as it is. A painted one follows the outline it lies on, and a drawn room's sides.
          const under = a.o.on ? drawnArea.get(a.o.on) : undefined
          addLines(p, a.exact ? a.lines : a.lines.map(l => snapToRings(snapChain(l, guidesFor(a.o)), under ?? [])))
          lines.set(a.o.id, p)
        } else if (a.kind === 'portal') {
          const line = wallOf(a.o)
          if (typeOf(a.o)?.symbol === 'panel') {
            // Joined edges make one door, drawn once across them all (VTTER-208); on a drawn wall, laid on its line.
            doors.set(a.o.id, line ? doorSpans(onWall(a.segments, line), []) : doorSpans(a.segments, guidesFor(a.o)))
          } else {
            segs.set(a.o.id, line ? onWall(a.segments, line) : a.segments.map(sg => snapSegment(sg, guidesFor(a.o))))
          }
        }
      }
      snapped.current = { objects: map.objects, mapId, lines, segs, doors, floors }
    }

    const vx0 = -view.x / s
    const vy0 = -view.y / s
    const vx1 = (box.width - view.x) / s
    const vy1 = (box.height - view.y) / s
    const onScreen = (b: Built['bbox']) => b.x1 >= vx0 - 1 && b.x0 <= vx1 + 1 && b.y1 >= vy0 - 1 && b.y0 <= vy1 + 1
    const drawn: Built[] = []
    for (const o of order) {
      const b = art.current.get(o.id)
      if (b && onScreen(b.bbox)) drawn.push(b)
    }

    // Shapes and fill Routes, lowest layer first.
    world()
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    // The art stops at a straight frame inside the map's zigzag hex border, so the map reads as a drawn sheet.
    // Only the drawing is clipped: the border hexes are still there, and the grid still shows them whole.
    ctx.save()
    ctx.beginPath()
    const f = frameOf(grid)
    ctx.rect(f.x0, f.y0, f.x1 - f.x0, f.y1 - f.y0)
    ctx.clip()
    const filled = new Set<string>()
    for (const b of drawn) {
      const a = b.a
      if (a.kind !== 'shape' && a.kind !== 'route') continue
      const bc = groundColor(a.o) ?? base(a.texture)
      const fill = flat ? bc : textures.current.pattern(ctx, a.texture, bc)
      const shared = snapped.current.floors.get(a.o.id)
      if (shared) {
        // One of several floors inside one outline: its hexes, spread a little to reach the outline, clipped to it.
        ctx.save()
        ctx.clip(shared.outline, 'evenodd')
        ctx.fillStyle = fill
        // The first floor of the group also backs the whole of it, so no sliver is left along the outline.
        if (!filled.has(shared.group)) { filled.add(shared.group); ctx.fill(shared.outline, 'evenodd') }
        ctx.fill(shared.own, shared.rule)
        // A square room is exactly its rectangle; other floors spread to reach the outline.
        if (!shared.square) {
          ctx.strokeStyle = fill
          ctx.lineWidth = 0.7
          ctx.stroke(shared.own)
        }
      } else if (b.shape) {
        ctx.fillStyle = fill
        ctx.fill(b.shape, 'evenodd')
        if (!flat) {
          ctx.strokeStyle = shade(bc, -0.35, 0.7)
          ctx.lineWidth = a.kind === 'shape' && a.o.kind === 'enclosure' ? 0.12 : 0.06
          ctx.stroke(b.shape)
        }
      }
      if (b.lines) {
        const width = a.texture === 'water' || a.texture === 'shallows' ? 1.2 : 1.0
        if (!flat) {
          ctx.strokeStyle = shade(bc, -0.3, 0.8)
          ctx.lineWidth = width + 0.14
          ctx.stroke(b.lines)
        }
        ctx.strokeStyle = fill
        ctx.lineWidth = width
        ctx.stroke(b.lines)
      }
      // Decoration: seeded from the map id and hex index, so it never moves and is never stored. It is drawn with
      // its own shape, so the layers above cover it.
      const style = a.kind === 'shape' && s >= DECOR_FROM ? DECOR[a.texture] : undefined
      if (style) {
        b.decor ??= scatterDecor(grid, decodeRuns(a.o.at), `${mapId}|${a.o.id}`, style.density, style.rim)
        // Scattered by hex, so a drawn shape (VTTER-216) keeps it inside its own outline.
        const clip = a.exact && b.shape
        if (clip) { ctx.save(); ctx.clip(b.shape!, 'evenodd') }
        drawDecor(ctx, b.decor, style.kind, bc, vx0, vy0, vx1, vy1)
        if (clip) ctx.restore()
      }
      if (shared) ctx.restore()
      const picture = shared?.own ?? b.shape
      if (a.o.id === selectedId && picture) {
        ctx.strokeStyle = sel
        ctx.lineWidth = 0.1
        ctx.stroke(picture)
      }
    }
    ctx.restore()

    world()
    // GM-only areas: one dashed outline around them.
    if (gmShape.length) {
      const p = new Path2D()
      addRings(p, gmShape)
      ctx.strokeStyle = gm
      ctx.lineWidth = 0.1
      ctx.setLineDash([0.3, 0.25])
      ctx.stroke(p)
      ctx.setLineDash([])
    }

    // Bridges and trap doors: drawn over the water and floor, under the walls.
    for (const b of drawn) {
      const a = b.a
      const ink2 = a.o.id === selectedId ? sel : a.o.gmOnly ? gm : shade(base('wood'), -0.55)
      const made = materialLook(a.o, map.gameSet)
      const deck = picked(a.o) ?? (made ? materialColor(c, made) : base('wood'))
      if (a.kind === 'deck') drawBridge(ctx, a.deck, deck, ink2)
      else if (a.kind === 'hatch') for (const c of a.centres) drawHatch(ctx, c, deck, ink2, startsOpen(a.o, map.gameSet))
    }

    // Walls and fences: one continuous stroke per run of edges, along the outline they lie on. A door takes the place of
    // the wall it sits in, so the wall stops at the door's ends and never shows behind it (VTTER-208).
    const cuts = new Path2D()
    cuts.rect(vx0 - 2, vy0 - 2, vx1 - vx0 + 4, vy1 - vy0 + 4)
    let anyCut = false
    for (const b of drawn) {
      if (b.a.kind !== 'portal') continue
      for (const d of snapped.current.doors.get(b.a.o.id) ?? []) {
        const [mx, my] = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2]
        const angle = Math.atan2(d.b[1] - d.a[1], d.b[0] - d.a[0])
        const [c, sn] = [Math.cos(angle), Math.sin(angle)]
        const corners: Pt[] = [[d.cut.x0, d.cut.y0], [d.cut.x1, d.cut.y0], [d.cut.x1, d.cut.y1], [d.cut.x0, d.cut.y1]]
        corners.forEach(([x, y], k) => (k ? cuts.lineTo : cuts.moveTo).call(cuts, mx + x * c - y * sn, my + x * sn + y * c))
        cuts.closePath()
        anyCut = true
      }
    }
    ctx.save()
    if (anyCut) ctx.clip(cuts, 'evenodd')
    for (const b of drawn) {
      const a = b.a
      const path = a.kind === 'edges' ? snapped.current.lines.get(a.o.id) ?? b.lines : null
      if (a.kind !== 'edges' || !path) continue
      const dashed = typeOf(a.o)?.symbol === 'dashed'
      ctx.strokeStyle = a.o.id === selectedId ? sel : a.o.gmOnly ? gm : picked(a.o) ?? wall
      ctx.lineWidth = dashed ? 0.1 : WALL_WIDTH
      if (dashed) ctx.setLineDash([0.32, 0.12])
      ctx.stroke(path)
      ctx.setLineDash([])
    }
    ctx.restore()

    // Patrols (VTTER-207): a thin dashed line in the GM colour along the path the patrol walks.
    for (const b of drawn) {
      if (b.a.kind !== 'dashes' || !b.lines) continue
      ctx.strokeStyle = b.a.o.id === selectedId ? sel : gm
      ctx.lineWidth = 0.09
      ctx.setLineDash([0.28, 0.18])
      ctx.stroke(b.lines)
      ctx.setLineDash([])
    }

    // Portals: a door or gate symbol on its edge.
    for (const b of drawn) {
      const a = b.a
      if (a.kind !== 'portal') continue
      const locked = isLocked(a.o, map.gameSet)
      if (typeOf(a.o)?.symbol === 'panel') {
        // A door's look is its own (VTTER-208); a Material the author picked colours it.
        const own = picked(a.o)
        const look = {
          ink: a.o.id === selectedId ? sel : a.o.gmOnly ? gm : DOOR_LOOK.ink,
          fill: own ?? DOOR_LOOK.fill,
          right: own ? shade(own, -0.25) : DOOR_LOOK.right,
          bottom: own ? shade(own, -0.4) : DOOR_LOOK.bottom,
        }
        for (const d of snapped.current.doors.get(a.o.id) ?? []) drawDoor(ctx, d, look, startsOpen(a.o, map.gameSet), locked)
        continue
      }
      for (const seg of snapped.current.segs.get(a.o.id) ?? a.segments) {
        drawPortal(ctx, seg, typeOf(a.o)?.symbol, {
          ink: a.o.id === selectedId ? sel : a.o.gmOnly ? gm : ink,
          fill: picked(a.o) ?? base('wood'), accent: portal, gm, empty,
        }, startsOpen(a.o, map.gameSet))
        if (locked) drawPadlock(ctx, (seg[0][0] + seg[1][0]) / 2, (seg[0][1] + seg[1][1]) / 2, 0.3, ink)
      }
    }

    // The grid: hidden for viewing, faded in for editing or on demand. Hit testing never depends on it. It lies over
    // everything the map draws, walls and doors too, so a hex can be followed anywhere (VTTER-374), and under the tokens. A pale and a
    // dark line together read on any ground.
    screen()
    if (gridAlpha > 0.01) {
      ctx.globalAlpha = gridAlpha
      const lines = new Path2D()
      for (const pts of gridLines(grid, view, r)) pts.forEach(([x, y], k) => (k ? lines.lineTo(x, y) : lines.moveTo(x, y)))
      // Zoomed far out the lines are close together, so they are thinner and have no edge.
      if (s >= GRID_EDGE_FROM) {
        ctx.strokeStyle = lineEdge
        ctx.lineWidth = 2.5
        ctx.stroke(lines)
      }
      ctx.strokeStyle = line
      ctx.lineWidth = s >= GRID_EDGE_FROM ? 1 : 0.5
      ctx.stroke(lines)
      ctx.globalAlpha = 1
    }

    // The selected object's hexes, tinted: painting is still per hex.
    const selected = selectedId ? map.objects.find(o => o.id === selectedId) : undefined
    if (selected && !edgeTarget && s >= 5) {
      ctx.fillStyle = 'rgba(217, 83, 30, .22)'
      for (const i of decodeRuns(selected.at)) {
        if (i >= grid.width * grid.height) continue
        const col = i % grid.width
        const row = Math.floor(i / grid.width)
        if (col < r.col0 || col > r.col1 || row < r.row0 || row > r.row1) continue
        const { x, y } = hexCenter(grid, i, s)
        const pts = hexCorners(x + view.x, y + view.y, s)
        ctx.beginPath()
        ctx.moveTo(pts[0][0], pts[0][1])
        for (let k = 1; k < 6; k++) ctx.lineTo(pts[k][0], pts[k][1])
        ctx.closePath()
        ctx.fill()
      }
    }

    // Zoomed far out, a mark is just a dot, so Start and Exit can still be found on a Large map.
    if (s < 5) {
      for (const { hex, o } of paint.marks) {
        const { x, y } = hexCenter(grid, hex, s)
        ctx.fillStyle = o.id === selectedId ? ink : sel
        ctx.fillRect(x + view.x - s, y + view.y - s, s * 2, s * 2)
      }
    }
    // Static Objects and Entities: a disc with a letter.
    if (s >= 5) {
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      // A Magic portal and its partner (VTTER-207): a faint line in the GM colour, so the GM sees where it leads.
      const jumps = portalJumps(map)
      ctx.strokeStyle = gm
      ctx.globalAlpha = 0.35
      ctx.lineWidth = 1.5
      ctx.setLineDash([4, 4])
      for (const [from, to] of jumps) {
        if (from > to) continue
        const a = hexCenter(grid, from, s)
        const b2 = hexCenter(grid, to, s)
        ctx.beginPath()
        ctx.moveTo(a.x + view.x, a.y + view.y)
        ctx.lineTo(b2.x + view.x, b2.y + view.y)
        ctx.stroke()
      }
      ctx.setLineDash([])
      ctx.globalAlpha = 1
      for (const { hex, o, scale = 1 } of paint.marks) {
        ctx.font = `600 ${Math.round(s * 0.8 * Math.min(scale, 2.5))}px system-ui, sans-serif`
        const col = hex % grid.width
        const row = Math.floor(hex / grid.width)
        if (col < r.col0 || col > r.col1 || row < r.row0 || row > r.row1) continue
        const { x, y } = hexCenter(grid, hex, s)
        const px = x + view.x
        const py = y + view.y
        if (o.kind === 'static' && isTrap(o, map.gameSet)) {
          // A trap (VTTER-129): a warning triangle, dashed while Hidden, because players don't see it until it's spotted.
          const r2 = s * TOKEN_RADIUS * 1.1
          ctx.beginPath()
          ctx.moveTo(px, py - r2)
          ctx.lineTo(px + r2 * 0.95, py + r2 * 0.65)
          ctx.lineTo(px - r2 * 0.95, py + r2 * 0.65)
          ctx.closePath()
          ctx.fillStyle = o.id === selectedId ? sel : picked(o) ?? portal
          ctx.fill()
          const secret = isSecret(o, map.gameSet)
          ctx.strokeStyle = o.gmOnly || secret ? gm : ink
          ctx.lineWidth = 1.5
          if (secret) ctx.setLineDash([Math.max(2, s / 8), Math.max(2, s / 10)])
          ctx.stroke()
          ctx.setLineDash([])
          ctx.fillStyle = '#fff'
          ctx.fillText('!', px, py + s * 0.12)
          continue
        }
        ctx.beginPath()
        ctx.arc(px, py, s * TOKEN_RADIUS * scale, 0, Math.PI * 2)
        const made = picked(o)
        ctx.fillStyle = o.id === selectedId ? sel : made
          ?? (typeOf(o)?.pairs ? gm : o.kind === 'entity' ? color(typeOf(o)?.color ?? 'other', '#a3322a') : color('mark', '#fff'))
        ctx.fill()
        ctx.strokeStyle = o.gmOnly ? gm : ink
        ctx.lineWidth = 1.5
        ctx.stroke()
        ctx.fillStyle = o.kind === 'entity' || o.id === selectedId || typeOf(o)?.pairs ? '#fff' : ink
        ctx.fillText(markOf(o, map.gameSet), px, py + 1)
        if (isLocked(o, map.gameSet)) drawPadlock(ctx, px + s * TOKEN_RADIUS * scale * 0.8, py - s * TOKEN_RADIUS * scale * 0.8, s * 0.3, ink)
        if (o.kind === 'static' && startsOpen(o, map.gameSet)) {
          // Something that opens and starts open (a chest, VTTER-129): its lid stands up behind it.
          ctx.beginPath()
          ctx.rect(px - s * 0.5, py - s * TOKEN_RADIUS - s * 0.32, s, s * 0.22)
          ctx.fillStyle = color('mark', '#fff')
          ctx.fill()
          ctx.strokeStyle = ink
          ctx.stroke()
        }
      }
    }

    // Tokens on a Game's stage (VTTER-112): the range wash first, then the tokens, spread out where they share a hex.
    if (tints?.length || tokens?.length || walls?.length) {
      screen()
      ctx.save()
      for (const t of tints ?? []) {
        const { x, y } = hexCenter(grid, t.hex, s)
        const pts = hexCorners(x + view.x, y + view.y, s * 0.92)
        ctx.beginPath()
        pts.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
        ctx.closePath()
        ctx.globalAlpha = t.alpha
        ctx.fillStyle = t.go ? go : sel
        ctx.fill()
        if (t.reach) {
          ctx.globalAlpha = 0.9
          ctx.strokeStyle = t.go ? go : sel
          ctx.lineWidth = 1.5
          ctx.stroke()
        }
      }
      // A wall is a bar through its hexes: whole where nobody can enter, broken where it only slows.
      ctx.save()
      ctx.lineJoin = 'round'
      for (const w of walls ?? []) {
        ctx.lineCap = w.does === 'blocks' ? 'round' : 'butt'
        const at = w.cells.map(hex => { const { x, y } = hexCenter(grid, hex, s); return [x + view.x, y + view.y] as const })
        const colour = w.does === 'blocks' ? '#4aa3d8' : '#d99a3c'
        ctx.globalAlpha = 0.35
        ctx.fillStyle = colour
        for (const [x, y] of at) {
          ctx.beginPath()
          hexCorners(x, y, s * 0.96).forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
          ctx.closePath()
          ctx.fill()
        }
        ctx.globalAlpha = 1
        // Past its first and last centre, so even one hex of it is a bar.
        const [first, last] = [at[0]!, at.at(-1)!]
        const far = Math.hypot(last[0] - first[0], last[1] - first[1]) || 1
        const over = [((last[0] - first[0]) / far || (at.length > 1 ? 0 : 1)) * s * 0.4, ((last[1] - first[1]) / far) * s * 0.4] as const
        if (w.does === 'slows') ctx.setLineDash([s * 0.55, s * 0.35])
        for (const [stroke, width] of [['#1d2330', 0.5], [colour, 0.32]] as const) {
          ctx.beginPath()
          ctx.moveTo(first[0] - over[0], first[1] - over[1])
          for (const [x, y] of at) ctx.lineTo(x, y)
          ctx.lineTo(last[0] + over[0], last[1] + over[1])
          ctx.strokeStyle = stroke
          ctx.lineWidth = s * width
          ctx.stroke()
        }
        ctx.setLineDash([])
      }
      ctx.restore()
      const shared = new Map<number, number>()
      for (const t of tokens ?? []) shared.set(t.hex, (shared.get(t.hex) ?? 0) + 1)
      const placed = new Map<number, number>()
      const spots = new Map<string, { x: number; y: number; rad: number }>()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      // Those that are out lie under whoever stands there now.
      for (const t of [...tokens ?? []].sort((a, b) => Number(b.out ?? false) - Number(a.out ?? false))) {
        const n = shared.get(t.hex)!
        const k = placed.get(t.hex) ?? 0
        placed.set(t.hex, k + 1)
        const c = hexCenter(grid, t.hex, s)
        const turn = (k / n) * Math.PI * 2
        const away = n > 1 ? s * 0.42 : 0
        const x = c.x + view.x + Math.cos(turn) * away
        const y = c.y + view.y + Math.sin(turn) * away
        const rad = Math.max(5, s * (n > 1 ? 0.44 : 0.62))
        spots.set(t.id, { x, y, rad })
        const shape = () => { ctx.beginPath(); if (t.square) ctx.rect(x - rad * 0.86, y - rad * 0.86, rad * 1.72, rad * 1.72); else ctx.arc(x, y, rad, 0, Math.PI * 2) }
        if (t.acting) {
          // A halo behind it, and below a pointer over it, so it stands out by shape as well as by colour.
          ctx.save()
          ctx.shadowColor = '#ffd23f'
          ctx.shadowBlur = Math.max(12, rad) * dpr
          ctx.fillStyle = '#ffd23f'
          ctx.beginPath()
          ctx.arc(x, y, rad + 5, 0, Math.PI * 2)
          ctx.fill()
          ctx.fill()
          ctx.restore()
        }
        ctx.globalAlpha = t.faint ? 0.45 : 1
        shape()
        ctx.fillStyle = t.out ? OUT_GREY : t.colour
        ctx.fill()
        if (t.picture) {
          // The widest square of the portrait, from near its top, where the face is.
          const side = Math.min(t.picture.naturalWidth, t.picture.naturalHeight)
          ctx.save()
          ctx.clip()
          ctx.drawImage(t.picture, (t.picture.naturalWidth - side) / 2, (t.picture.naturalHeight - side) * 0.2, side, side, x - rad, y - rad, rad * 2, rad * 2)
          if (t.out) {
            ctx.globalAlpha *= 0.65
            ctx.fillStyle = OUT_GREY
            ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2)
          }
          ctx.restore()
          shape()
        }
        ctx.strokeStyle = '#fff'
        ctx.lineWidth = 1.5
        if (t.faint) ctx.setLineDash([3, 3])
        ctx.stroke()
        ctx.setLineDash([])
        if (t.mine) {
          ctx.beginPath()
          ctx.arc(x, y, rad + 3, 0, Math.PI * 2)
          ctx.strokeStyle = ink
          ctx.lineWidth = 2
          ctx.stroke()
        }
        ctx.globalAlpha = 1
        if (t.lit) {
          for (const [colour, width] of [['#1d2330', 5], ['#ffd23f', 3]] as const) {
            ctx.beginPath()
            ctx.arc(x, y, rad + 8, 0, Math.PI * 2)
            ctx.strokeStyle = colour
            ctx.lineWidth = width
            ctx.setLineDash([8, 5])
            ctx.stroke()
          }
          ctx.setLineDash([])
        }
        if (t.acting) {
          const tip = y - rad - 7
          const side = Math.max(6, Math.min(12, rad * 0.5))
          ctx.beginPath()
          ctx.moveTo(x, tip)
          ctx.lineTo(x - side, tip - side * 1.3)
          ctx.lineTo(x + side, tip - side * 1.3)
          ctx.closePath()
          ctx.fillStyle = '#ffd23f'
          ctx.strokeStyle = '#1d2330'
          ctx.lineWidth = 1.5
          ctx.fill()
          ctx.stroke()
        }
        ctx.globalAlpha = t.faint ? 0.45 : 1
        if (rad >= 8 && !t.picture) {
          ctx.font = `700 ${Math.round(rad * 0.85)}px system-ui, sans-serif`
          ctx.fillStyle = '#fff'
          ctx.fillText(t.label, x, y + 1)
        }
        if (t.out) {
          // A light cross with a dark edge, so it reads over any portrait and without colour.
          const arm = rad * 0.72
          ctx.lineCap = 'round'
          for (const [colour, width] of [['#1d2330', Math.max(5, rad * 0.34)], ['#fff', Math.max(2.5, rad * 0.17)]] as const) {
            ctx.beginPath()
            ctx.moveTo(x - arm, y - arm)
            ctx.lineTo(x + arm, y + arm)
            ctx.moveTo(x + arm, y - arm)
            ctx.lineTo(x - arm, y + arm)
            ctx.strokeStyle = colour
            ctx.lineWidth = width
            ctx.stroke()
          }
          ctx.lineCap = 'butt'
        }
        if (t.aim) drawAim(ctx, t.aim, x, y, rad)
        if (t.note) {
          // On a plate of its own, so it reads over any ground and over a portrait.
          ctx.font = '600 11px system-ui, sans-serif'
          const w = ctx.measureText(t.note).width + 10
          ctx.fillStyle = '#1d2330'
          ctx.fillRect(x - w / 2, y + rad * 0.55, w, 16)
          ctx.fillStyle = '#fff'
          ctx.fillText(t.note, x, y + rad * 0.55 + 8.5)
        }
      }
      const start = spots.get(aimed?.[0] ?? '')
      for (const id of start ? aimed!.slice(1) : []) {
        const end = spots.get(id)
        if (end) drawArrow(ctx, start!, end)
      }
      ctx.restore()
    }

    // Drawn shapes (VTTER-216): what the selected layer covers for the rules, the picked shape's outline and handles, and
    // a shape being drawn.
    screen()
    const toScreen = ([x, y]: Pt): Pt => [x * s + view.x, y * s + view.y]
    const trace = (pts: Pt[], close: boolean) => {
      pts.map(toScreen).forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      if (close) ctx.closePath()
    }
    const traceShape = (sh: Shape) => {
      if (isArea(sh)) trace(areaRing(sh), true)
      else for (const piece of lineParts(sh)) trace(piece, false)
    }
    if (selectedObj?.shapes?.length) {
      ctx.save()
      ctx.globalAlpha = 0.22
      ctx.fillStyle = sel
      ctx.strokeStyle = sel
      if (selectedObj.shapes.some(isArea)) {
        ctx.beginPath()
        for (const i of decodeRuns(selectedObj.at)) {
          const { x, y } = hexCenter(grid, i, s)
          const pts = hexCorners(x + view.x, y + view.y, s * 0.92)
          ctx.moveTo(pts[0][0], pts[0][1])
          for (let k = 1; k < 6; k++) ctx.lineTo(pts[k][0], pts[k][1])
          ctx.closePath()
        }
        ctx.fill()
      } else {
        // The hex edges a wall line blocks, which can step a little either side of the line.
        ctx.globalAlpha = 0.55
        ctx.lineWidth = Math.max(2, s * 0.12)
        ctx.beginPath()
        for (const e of decodeRuns(selectedObj.at)) {
          const [a, b] = edgeSegment(grid, e, s)
          ctx.moveTo(a[0] + view.x, a[1] + view.y)
          ctx.lineTo(b[0] + view.x, b[1] + view.y)
        }
        ctx.stroke()
      }
      ctx.restore()
      if (tool === 'select' && !draft && editing) {
        ctx.fillStyle = '#fff'
        ctx.strokeStyle = sel
        ctx.lineWidth = 1.5
        // Among several shapes, its own outline shows which one the handles belong to (VTTER-269).
        if (selectedObj.shapes.length > 1) { ctx.beginPath(); traceShape(editing); ctx.stroke() }
        for (const h of shapeHandles(editing)) {
          const [x, y] = toScreen(h)
          ctx.fillRect(x - 4, y - 4, 8, 8)
          ctx.strokeRect(x - 4, y - 4, 8, 8)
        }
      }
    }
    if (draft) {
      ctx.save()
      ctx.strokeStyle = sel
      ctx.lineWidth = 2
      ctx.setLineDash([6, 4])
      ctx.beginPath()
      if (draft.shape) traceShape(draft.shape)
      else if (draft.pts?.length) {
        trace(draft.hover ? [...draft.pts, draft.hover] : draft.pts, false)
      }
      ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = sel
      for (const p of draft.pts ?? []) { const [x, y] = toScreen(p); ctx.fillRect(x - 3, y - 3, 6, 6) }
      ctx.restore()
    }
  }, [map, paint, view, box, selectedId, edgeTarget, order, gmShape, gridAlpha, mapId, draft, selectedObj, editing, tool, tokens, tints, walls, aimed])

  // Pointers: one paints or pans, two pinch.
  /** The hex a mouse was over last. */
  const over = useRef<number | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{
    kind: 'pan' | 'paint' | 'pinch' | 'shape' | 'handle' | 'carry' | 'none'; startX: number; startY: number; moved: boolean; last: number | null
    /** For a dragged shape, where it started; for a handle, which one. */
    from?: Pt; handle?: number
  }>({ kind: 'none', startX: 0, startY: 0, moved: false, last: null })

  /** A screen point in world units (1 = a hex's circumradius). */
  const toWorld = (p: { x: number; y: number }): Pt => [(p.x - view.x) / view.size, (p.y - view.y) / view.size]
  const near = (a: Pt, p: { x: number; y: number }) => Math.hypot(a[0] * view.size + view.x - p.x, a[1] * view.size + view.y - p.y) <= HANDLE_REACH

  /** Finish the clicked points as a polygon or wall line, if there are enough. */
  function finishPoints(closed = false) {
    const pts = draft?.pts ?? []
    if ((tool === 'poly' && pts.length >= 3) || (tool === 'line' && pts.length >= 2)) onShape?.(shapeFromPoints(tool, pts, closed))
    setDraft(null)
  }

  // Enter finishes the clicked points, Escape drops them.
  const keyFns = useRef({ finishPoints })
  useEffect(() => { keyFns.current = { finishPoints } })
  useEffect(() => {
    if (tool !== 'poly' && tool !== 'line') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDraft(null)
      if (e.key === 'Enter') keyFns.current.finishPoints()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tool])

  const local = (e: { clientX: number; clientY: number }) => {
    const rect = canvas.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }
  const target = (x: number, y: number) => {
    const wx = x - view.x
    const wy = y - view.y
    return edgeTarget ? edgeAt(grid, wx, wy, view.size) : hexAt(grid, wx, wy, view.size)
  }

  function stroke(x: number, y: number) {
    const t = target(x, y)
    if (t !== null && t !== gesture.current.last) { gesture.current.last = t; onStroke(t) }
  }

  function onPointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    canvas.current?.setPointerCapture?.(e.pointerId)
    const p = local(e)
    pointers.current.set(e.pointerId, p)
    const g = gesture.current
    if (pointers.current.size === 2) {
      if (g.kind === 'paint') onStrokeEnd()
      gesture.current = { kind: 'pinch', startX: 0, startY: 0, moved: true, last: null }
      return
    }
    // A shape tool drags out a rectangle or ellipse; with Select, a press on the picked shape's handle drags it.
    if ((tool === 'rect' || tool === 'ellipse') && e.button === 0 && selectedId !== null && onShape) {
      gesture.current = { kind: 'shape', startX: p.x, startY: p.y, moved: false, last: null, from: toWorld(p) }
      return
    }
    if (tool === 'select' && e.button === 0 && editing && onShape) {
      const k = shapeHandles(editing).findIndex(h => near(h, p))
      if (k >= 0) { gesture.current = { kind: 'handle', startX: p.x, startY: p.y, moved: false, last: null, handle: k }; return }
    }
    const on = onOver && carry?.length && e.button === 0 ? hexAt(grid, p.x - view.x, p.y - view.y, view.size) : null
    if (on !== null && carry!.includes(on)) { gesture.current = { kind: 'carry', startX: p.x, startY: p.y, moved: false, last: on }; return }
    const painting = (tool === 'paint' || tool === 'erase') && e.button === 0 && selectedId !== null
    gesture.current = { kind: painting ? 'paint' : 'pan', startX: p.x, startY: p.y, moved: false, last: null }
    if (painting) stroke(p.x, p.y)
  }

  function onPointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    const prev = pointers.current.get(e.pointerId)
    // With no button down, a polygon or wall line being clicked out follows the pointer to show the next side.
    if (!prev) {
      if (draft?.pts?.length) { const w = toWorld(local(e)); setDraft(d => (d ? { ...d, hover: w } : d)) }
      if (onOver && e.pointerType === 'mouse') {
        const p = local(e)
        const hex = hexAt(grid, p.x - view.x, p.y - view.y, view.size)
        if (hex !== null && hex !== over.current) onOver(hex, false)
        over.current = hex
      }
      return
    }
    const p = local(e)
    pointers.current.set(e.pointerId, p)
    const g = gesture.current
    if (g.kind === 'pinch' && pointers.current.size === 2) {
      const other = [...pointers.current.entries()].find(([id]) => id !== e.pointerId)?.[1]
      // Everything the step needs is copied now: React runs the updater later, after more moves.
      if (other) { const o = { ...other }; setView(v => pinchStep(v, prev, p, o)) }
      return
    }
    if (Math.hypot(p.x - g.startX, p.y - g.startY) > TAP_SLOP) g.moved = true
    if (g.kind === 'pan') setView(v => panBy(v, p.x - prev.x, p.y - prev.y))
    else if (g.kind === 'paint') stroke(p.x, p.y)
    else if (g.kind === 'carry') {
      const hex = hexAt(grid, p.x - view.x, p.y - view.y, view.size)
      if (g.moved && hex !== null && hex !== g.last) { g.last = hex; onOver?.(hex, true) }
    }
    else if (g.kind === 'shape' && g.from && (tool === 'rect' || tool === 'ellipse')) setDraft({ shape: shapeFromDrag(tool, g.from, toWorld(p), e.shiftKey) })
    else if (g.kind === 'handle' && g.handle !== undefined && editing) setDraft({ shape: moveHandle(editing, g.handle, toWorld(p)) })
  }

  function onPointerUp(e: ReactPointerEvent<HTMLCanvasElement>) {
    const g = gesture.current
    const p = pointers.current.get(e.pointerId)
    pointers.current.delete(e.pointerId)
    if (pointers.current.size > 0) return
    if (g.kind === 'paint') onStrokeEnd()
    if ((g.kind === 'pan' || g.kind === 'carry') && !g.moved && tool === 'select' && p) {
      const hex = hexAt(grid, p.x - view.x, p.y - view.y, view.size)
      if (hex !== null) onPick(hex, toWorld(p), HANDLE_REACH / view.size)
    }
    if (g.kind === 'shape' && draft?.shape) { onShape?.(draft.shape); setDraft(null) }
    if (g.kind === 'handle' && draft?.shape) { if (selectedShape !== null) onShape?.(draft.shape, selectedShape); setDraft(null) }
    // A tap with the polygon or wall line tool adds a point; a tap on the first point closes the shape.
    if (g.kind === 'pan' && !g.moved && (tool === 'poly' || tool === 'line') && p && selectedId !== null && onShape) {
      const pts = draft?.pts ?? []
      if (pts.length >= 3 && near(pts[0], p)) finishPoints(true)
      else setDraft({ pts: [...pts, toWorld(p)] })
    }
    gesture.current = { ...g, kind: 'none' }
  }

  // Wheel zoom needs a non-passive listener to stop the page scrolling.
  useEffect(() => {
    const c = canvas.current
    if (!c) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const p = local(e)
      setView(v => zoomAt(v, e.deltaY < 0 ? 1.15 : 1 / 1.15, p.x, p.y))
    }
    c.addEventListener('wheel', onWheel, { passive: false })
    return () => c.removeEventListener('wheel', onWheel)
  }, [])

  const zoomBy = (f: number) => setView(v => zoomAt(v, f, box.width / 2, box.height / 2))

  return (
    <div className="map-canvas" ref={wrap}>
      <canvas
        ref={canvas}
        style={{ width: box.width, height: box.height, cursor: tool === 'select' ? 'grab' : 'crosshair' }}
        role="img"
        aria-label={`Hex map, ${map.width} by ${map.height}`}
        data-zoom={view.size.toFixed(2)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => { if (tool === 'poly' || tool === 'line') finishPoints() }}
        onContextMenu={e => e.preventDefault()}
      />
      <div className="map-tools">
        {scale && <p className="map-scale-tag">{scale.text}{scale.fights && <small>In a fight: {scale.fights}</small>}</p>}
        {onGrid && (
          <button type="button" className="account-btn map-grid" aria-pressed={gridOn} title="Keep the grid over the map" onClick={onGrid}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z" /></svg>
            Grid
          </button>
        )}
        <div className="map-zoom" role="group" aria-label="Zoom">
          <button type="button" className="account-btn" onClick={() => zoomBy(1.4)} aria-label="Zoom in">+</button>
          <button type="button" className="account-btn" onClick={() => zoomBy(1 / 1.4)} aria-label="Zoom out">−</button>
          <button type="button" className="account-btn" onClick={() => { fitted.current = fitView(grid, box.width, clearOf(wrap.current, box.height)); setView(fitted.current) }}>Fit</button>
        </div>
      </div>
    </div>
  )
}
