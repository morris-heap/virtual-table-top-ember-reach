// The physics of dice, shared by the tray (VTTER-79) and the stage (VTTER-234): the world, a die's body and the felt.
import * as CANNON from 'cannon-es'
import type { Solid } from '../engine/polyhedra'

const GRAVITY = -55
export const CEILING = 16
/** One step of the simulation, in seconds. */
export const STEP = 1 / 75

export type Wall = 'floor' | 'side'

export interface DiceWorld {
  world: CANNON.World
  /** The floor, the ceiling and the walls. */
  fixed: Map<CANNON.Body, Wall>
  /** Puts the walls around a table of these half-sizes, in place of the last ones. */
  setWalls(hx: number, hz: number): void
  createBody(solid: Solid): CANNON.Body
}

export function createWorld(): DiceWorld {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, GRAVITY, 0) })
  world.allowSleep = true
  world.broadphase = new CANNON.SAPBroadphase(world)
  world.defaultContactMaterial.friction = 0.35
  const dieMat = new CANNON.Material('die')
  const floorMat = new CANNON.Material('floor')
  const wallMat = new CANNON.Material('side')
  world.addContactMaterial(new CANNON.ContactMaterial(dieMat, floorMat, { friction: 0.42, restitution: 0.32 }))
  world.addContactMaterial(new CANNON.ContactMaterial(dieMat, wallMat, { friction: 0.12, restitution: 0.55 }))
  world.addContactMaterial(new CANNON.ContactMaterial(dieMat, dieMat, { friction: 0.3, restitution: 0.4 }))
  const fixed = new Map<CANNON.Body, Wall>()
  const addPlane = (kind: Wall, material: CANNON.Material, at: [number, number, number], euler: [number, number, number]) => {
    const b = new CANNON.Body({ mass: 0, material, shape: new CANNON.Plane() })
    b.position.set(...at)
    b.quaternion.setFromEuler(...euler)
    world.addBody(b)
    fixed.set(b, kind)
    return b
  }
  addPlane('floor', floorMat, [0, 0, 0], [-Math.PI / 2, 0, 0])
  addPlane('side', wallMat, [0, CEILING, 0], [Math.PI / 2, 0, 0])
  let walls: CANNON.Body[] = []
  return {
    world,
    fixed,
    setWalls(hx, hz) {
      for (const b of walls) { world.removeBody(b); fixed.delete(b) }
      walls = [
        addPlane('side', wallMat, [-hx, 0, 0], [0, Math.PI / 2, 0]),
        addPlane('side', wallMat, [hx, 0, 0], [0, -Math.PI / 2, 0]),
        addPlane('side', wallMat, [0, 0, -hz], [0, 0, 0]),
        addPlane('side', wallMat, [0, 0, hz], [0, Math.PI, 0]),
      ]
    },
    createBody(solid) {
      const shape = new CANNON.ConvexPolyhedron({
        vertices: solid.vertices.map(v => new CANNON.Vec3(...v)),
        faces: solid.faces.map(f => [...f.indices]),
      })
      return new CANNON.Body({
        mass: solid.radius ** 3 * 0.5,
        material: dieMat,
        shape,
        allowSleep: true,
        sleepSpeedLimit: 0.8,
        sleepTimeLimit: 0.4,
        linearDamping: 0.2,
        angularDamping: 0.4,
      })
    },
  }
}

/**
 * Rolling friction: felt stops a die that has slowed down on the table (a round d20 would roll for far too long). A fast
 * die is left alone, so a hard throw carries across the table before it starts to settle.
 */
export function feltDrag(body: CANNON.Body, radius: number, dt: number) {
  if (body.position.y > radius * 1.05) return
  const v = Math.hypot(body.velocity.x, body.velocity.z)
  const w = Math.min(1, Math.max(0, (9 - v) / 4)) // none above 9 units/s, full below 5
  if (w === 0) return
  body.angularVelocity.scale(Math.pow(0.02, dt * w), body.angularVelocity)
  const slide = Math.pow(0.12, dt * w)
  body.velocity.x *= slide
  body.velocity.z *= slide
}

export const isStill = (body: CANNON.Body) => body.sleepState === CANNON.Body.SLEEPING
  || (body.velocity.length() < 0.35 && body.angularVelocity.length() < 0.5)
