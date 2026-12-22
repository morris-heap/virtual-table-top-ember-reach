// Dice thrown to land on results fixed beforehand (VTTER-234). The whole throw is simulated first, off screen, and its
// path kept; then each die is drawn turned so that the face the physics brought to rest on top is the one it was given
// (faceTurn in ../engine/sharedDice.ts). Nothing here draws, so a test can run it.
import * as CANNON from 'cannon-es'
import { readDie, rotate, type Quat } from '../engine/diceReading'
import { freeSpot } from '../engine/diceThrow'
import type { ImpactKind } from '../engine/diceSound'
import { solidFor, type Solid, type SolidKind } from '../engine/polyhedra'
import { faceTurn, type StageDie } from '../engine/sharedDice'
import { createWorld, feltDrag, isStill, STEP } from './physics'

/** Half the table's width and depth, in the dice's own units. */
export interface Area { hx: number; hz: number }

export interface Landing {
  /** Steps of the simulation (STEP seconds each) until the last die lies still. */
  steps: number
  /** By die: the step it is thrown at, its place and turn (x, y, z, then a quaternion) at each step from there, how it is drawn turned, and the number the physics rolled. */
  paths: { from: number; at: number[]; turn: Quat; landed: number }[]
  /** What was hit, when (by step) and how hard, for the sound. */
  hits: { step: number; kind: ImpactKind; speed: number }[]
}

/** How a die leaves the hand: its place and turn, then its speed and spin. */
export interface Launch { at: readonly number[]; velocity: readonly [number, number, number]; spin: readonly [number, number, number] }

interface Options {
  /** Dice thrown by hand, one for each die, in place of the throw made here. It is tried once: what the hand did is what happens. */
  launch?: readonly Launch[]
  /** Dice already lying there. These ones then drop in where there is room. */
  on?: readonly { solid: SolidKind; at: readonly number[] }[]
}

/** The longest one wave of dice may roll, in steps, before it is laid flat. */
const MAX_WAVE = 6 / STEP
/** Throws tried for one in which every die comes to rest flat, before the crooked ones are eased flat. */
const TRIES = 4
/** The steps over which a crooked die is eased flat. */
const EASE = 18
const STILL = 0.25 / STEP

const quat = (b: CANNON.Body): Quat => [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w]

/** The nearest turn to `q` in which the die lies flat, and how high its middle is then. */
function flat(solid: Solid, q: Quat): { q: CANNON.Quaternion; y: number } {
  const face = solid.faces.find(f => f.value === readDie(solid, q).value)!
  const down = solid.kind === 'd4'
  const n = rotate(q, face.normal)
  const tilt = new CANNON.Quaternion().setFromVectors(new CANNON.Vec3(...n), new CANNON.Vec3(0, down ? -1 : 1, 0))
  return { q: tilt.mult(new CANNON.Quaternion(...q)), y: Math.hypot(...face.center) }
}

/**
 * Simulates a throw. It yields every few steps, so a page can spread the work over frames. `rand` gives numbers from 0 up
 * to 1: the same ones give the same throw. What it yields is the throw so far, which grows as it goes on: a page may
 * play one thrown by hand from the first step, before the end is known.
 */
export function* landDice(dice: readonly StageDie[], area: Area, rand: () => number, { launch, on = [] }: Options = {}): Generator<Landing, Landing> {
  const between = (a: number, b: number) => a + rand() * (b - a)
  const { hx, hz } = area
  const waves = [...new Set(dice.map(d => d.wave))].sort((a, b) => a - b)

  for (let attempt = 1; ; attempt++) {
    const { world, fixed, setWalls, createBody } = createWorld()
    setWalls(hx, hz)
    const paths: Landing['paths'] = dice.map(() => ({ from: 0, at: [], turn: [0, 0, 0, 1], landed: 0 }))
    const lying: { x: number; z: number; r: number }[] = []
    let step = 0
    const landing: Landing = { steps: 0, paths, hits: [] }
    for (const { solid, at: [x, y, z, ...q] } of on) {
      const body = createBody(solidFor(solid))
      body.position.set(x, y, z)
      body.quaternion.set(...q as unknown as Quat)
      rest(body)
      world.addBody(body)
      lying.push({ x, z, r: solidFor(solid).radius })
    }
    let crooked = false
    // The whole throw comes from one side.
    const side = rand() < 0.5 ? -1 : 1

    for (const wave of waves) {
      const thrown = dice.flatMap((d, i) => (d.wave === wave ? [{ i, solid: solidFor(d.solid), body: createBody(solidFor(d.solid)) }] : []))
      thrown.forEach(({ i, solid, body }, k) => {
        const r = solid.radius
        const hand = launch?.[i]
        if (wave === waves[0] && !on.length && !hand) {
          const row = Math.max(1, Math.floor((2 * hz - 2) / 3.2))
          const z = thrown.length === 1 ? between(-hz / 3, hz / 3) : ((k % row) + 0.5) * (2 * hz - 2) / Math.min(row, thrown.length) - hz + 1
          body.position.set(side * (hx - r - 0.3 - (Math.floor(k / row) % 2) * 3.1), 2.5 + Math.floor(k / row / 2) * 3.2, z)
          body.velocity.set(-side * hx * between(1.6, 2.4), between(2, 5), between(-6, 6))
          body.angularVelocity.set(between(-16, 16), between(-16, 16), between(-16, 16))
        } else if (!hand) {
          // A die rolled again drops where there is room.
          const spot = freeSpot(lying, hx, hz, r + 0.6, rand)
          lying.push({ x: spot.x, z: spot.z, r })
          body.position.set(spot.x, 6, spot.z)
          body.velocity.set(between(-2.5, 2.5), 0, between(-2.5, 2.5))
          body.angularVelocity.set(between(-14, 14), between(-14, 14), between(-14, 14))
        }
        body.quaternion.setFromEuler(between(0, 6.28), between(0, 6.28), between(0, 6.28))
        if (hand) {
          const [x, y, z, ...q] = hand.at
          body.position.set(x, y, z)
          body.quaternion.set(...q as unknown as Quat)
          body.velocity.set(...hand.velocity)
          body.angularVelocity.set(...hand.spin)
        }
        body.addEventListener('collide', (e: { body: CANNON.Body; contact: CANNON.ContactEquation }) => {
          const wall = fixed.get(e.body)
          // A pair of dice counts once.
          if (wall || body.id < e.body.id) landing.hits.push({ step, kind: wall ?? 'dice', speed: Math.abs(e.contact.getImpactVelocityAlongNormal()) })
        })
        world.addBody(body)
        paths[i].from = step
      })
      let still = 0
      for (let n = 0; n < MAX_WAVE && still < STILL; n++, step++) {
        for (const t of thrown) feltDrag(t.body, t.solid.radius, STEP)
        world.step(STEP)
        for (const { i, solid, body } of thrown) {
          const p = body.position
          // Never let a die leave the table.
          p.x = Math.min(hx - solid.radius / 2, Math.max(solid.radius / 2 - hx, p.x))
          p.z = Math.min(hz - solid.radius / 2, Math.max(solid.radius / 2 - hz, p.z))
          p.y = Math.max(0, p.y)
          paths[i].at.push(p.x, p.y, p.z, ...quat(body))
        }
        still = thrown.every(t => isStill(t.body)) ? still + 1 : 0
        if (n % 8 === 7) yield landing
      }
      crooked ||= still < STILL
      for (const { i, solid, body } of thrown) {
        const landed = readDie(solid, quat(body))
        crooked ||= landed.cocked
        paths[i].landed = landed.value
        paths[i].turn = faceTurn(solid, landed.value, dice[i].face)
        lying.push({ x: body.position.x, z: body.position.z, r: solid.radius })
        // What has landed stays put, whatever is thrown next.
        rest(body)
      }
    }
    if (crooked && attempt < TRIES && !launch) continue

    dice.forEach((d, i) => ease(solidFor(d.solid), paths[i].at))
    landing.steps = step
    return landing
  }
}

function rest(body: CANNON.Body) {
  body.type = CANNON.Body.STATIC
  body.mass = 0
  body.updateMassProperties()
  body.velocity.setZero()
  body.angularVelocity.setZero()
}

/** Ends a path with the die lying quite flat. Nearly always it already does, and nothing can be seen. */
function ease(solid: Solid, at: number[]) {
  const steps = at.length / 7
  const last = at.slice(-7)
  const end = flat(solid, last.slice(3) as Quat)
  const q = new CANNON.Quaternion()
  for (let k = Math.max(0, steps - EASE); k < steps; k++) {
    const t = (k - (steps - EASE) + 1) / EASE
    const o = k * 7
    at[o + 1] += (end.y - last[1]) * t
    new CANNON.Quaternion(at[o + 3], at[o + 4], at[o + 5], at[o + 6]).slerp(end.q, t, q)
    ;[at[o + 3], at[o + 4], at[o + 5], at[o + 6]] = [q.x, q.y, q.z, q.w]
  }
}
