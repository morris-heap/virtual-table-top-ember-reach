// Chosen dice for a test never have to say which chip a rule drew from the bag (VTTER-369): each draw takes the first token
// there is, the most common colour, and uses none of the test's dice. A bag holds more than any die has faces.
import { vi } from 'vitest'
import { Run } from './run.ts'

const BIGGEST_DIE = 20

const proto = Run.prototype as unknown as { die(this: Run, sides: number): number }
const roll = proto.die

/** Every draw from here on takes the first token in the bag. Returns the way back to drawing with the test's own dice. */
export function drawFirst(): () => void {
  const spy = vi.spyOn(proto, 'die').mockImplementation(function (this: Run, sides) {
    return sides > BIGGEST_DIE ? 1 : roll.call(this, sides)
  })
  return () => spy.mockRestore()
}
