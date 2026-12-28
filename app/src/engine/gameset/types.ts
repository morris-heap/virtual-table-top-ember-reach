// The table engine's data (VTTER-133): a battle's state, what a person is asked, and how the map answers questions about
// places. Nothing here names any one game: every word of a game comes from its GameSet file.

import type { Sum } from '../rollCard.ts'
import type { GameSetDefinition } from '../../../../tools/importer/src/gameset/schema.ts'

export type { GameSetDefinition }

/** A random number in [0, 1). Injected, so tests and replays are exact. */
export type Rng = () => number

export type Scalar = number | boolean | string
/** A row a rule added to a table Property, by column. */
export type RowValues = Record<string, Scalar>
/** A stored Property value: a scalar, a pool of die faces, a list of row ids or of added rows, or nothing yet. */
export type Value = Scalar | number[] | string[] | RowValues[] | null

/** A local holding one row of a table, as an action's `each` binds it. */
export interface RowRef { kind: 'row'; table: string; id: string }
/** A local holding a roll: its total, its kept dice before anything was added, the total minus `against`, and how many dice `again` added. */
export interface RollRef { kind: 'roll'; total: number; natural: number; margin: number; again: number; dice: number[]; sides: number }
export type Local = Value | RowRef | RollRef

export interface ConditionState {
  name: string
  /** The event that ends it on its holder. */
  until?: string
  /** That event is let pass once first: it lasts until the end of its holder's next turn, and was given during a turn of theirs. */
  passes?: true
  /** The values handed in with `with`, read as `condition.<name>`. */
  carried: Record<string, Value>
}

export interface Entity {
  /** Unique in the battle. */
  id: string
  /** The Entity table it is a row of, and that row. */
  table: string
  row: string
  /** Values that differ from the row: live state, and anything play has changed. */
  values: Record<string, Value>
  conditions: ConditionState[]
  /** Its hex, and the hexside it faces (0–5, clockwise from north) under `hex-facing` movement. */
  at: number
  facing: number
  /** False once its table's `removedWhen` is true. */
  inPlay: boolean
}

export interface TurnState {
  round: number
  /** The Sides in seat order. */
  sides: string[]
  /** The Side whose turn it is to start one of its Entities' turns. */
  side: string | null
  /** The Entity taking its turn. */
  active: string | null
  /** Entities that have taken their turn this round. */
  acted: string[]
  /** Set while the active Entity may take one action only, one with this trait (`card-hands`). */
  only?: { trait: string; spent: boolean }
  /** Who joined during the round and waits for the next one (VTTER-353). */
  joined?: string[]
}

/** One hand under `card-hands`: an Entity's, or the one identical Entities share. */
export interface Hand {
  key: string
  side: string
  members: string[]
  /** Cards to play this round. */
  cards: string[]
  /** Cards held back, which carry over. */
  sleeved: string[]
  drawn: boolean
  /** Cards played this round. */
  played: number
  /** Entities that have taken their turn this round. */
  acted: string[]
  /** Drawn jokers still to use this round. */
  jokers: number
  extraUsed: boolean
}

/** A card being played. The last of a list is the one in play; those under it were interrupted. */
export interface CardPlay {
  hand: string
  /** null for a further turn bought at the end of a round. With a combo, the card it is played at. */
  card: string | null
  /** A pair played together: the finisher first, and each one's card. */
  combo?: { members: [string, string]; cards: [string, string] }
  sleeved: boolean
  /** Set while its Entity takes turns in a row: no other card breaks in, and nobody else on this one goes before (VTTER-359). */
  again?: true
  /** Entities still to take their turn on it. */
  waiting: string[]
  /** A bonus action is still to be had. */
  bonus: boolean
  /** The turn this card interrupted, to resume. */
  paused: { active: string | null; uses: Record<string, number>; only?: { trait: string; spent: boolean } }
}

export interface CardState {
  deck: string[]
  discard: string[]
  hands: Record<string, Hand>
  plays: CardPlay[]
  /** The Side surprised this round. */
  surprised: string | null
}

/** One turn left in the round, whatever the turn order (order.ts). */
export interface Turn {
  /** Whose turn it is. With `oneOf`, any one of them may take it. */
  who: string[]
  /** Those of them with a whole turn still to take on it: none on a card that only gives a bonus action. */
  due: string[]
  oneOf?: true
  /** It has begun: it is under way, or was interrupted and goes on later. */
  playing?: true
  /** The card it is played on, or two for a combo; null is face down. Absent where turns aren't cards, and on an `extra` one. */
  cards?: (string | null)[]
  /** Bought at the end of the round, with no card. */
  extra?: true
  /** What is left of it is a bonus action. */
  bonus?: true
}

/** The rest of the round. */
export interface TurnOrder {
  turns: Turn[]
  /** Who has still to draw, a list for each hand, before anyone can act. */
  toDraw: string[][]
  /** Who came in during the round and has no turn until the next (VTTER-353). Absent with nobody. */
  joining?: string[]
}

export type LogEntry =
  | { kind: 'round'; round: number; first?: string }
  | { kind: 'draw'; hand: string; count: number }
  | { kind: 'card'; hand: string; card: string | null; sleeved?: boolean }
  | { kind: 'combo'; members: [string, string]; cards: [string, string] }
  | { kind: 'passed'; from: string; to: string; card: string }
  | { kind: 'turn'; entity: string }
  /**
   * `by` is there when the rule has the GM roll it, not the Entity's player. `sides` is there when real dice were rolled, not
   * a pick out of so many things. `look` is the GameSet's name for dice that should stand out. `waves` is there when a die
   * was rolled again: for each die, how many rolls came before it. `shared` is a GM's roll shown to the table. `open` lets
   * everyone read what it was against (VTTER-333).
   */
  | {
    kind: 'roll'; entity: string; by?: 'gm'; check?: string; dice: number[]; add: number; total: number; against?: number; margin?: number
    sides?: number; look?: string; waves?: number[]; shared?: true; open?: true
  }
  | { kind: 'change'; entity: string; property: string; from: Value; to: Value }
  | { kind: 'condition'; entity: string; name: string; applied: boolean }
  | { kind: 'pick'; entity: string; outcome: string }
  /** Text a rule shows whoever runs the table, to apply by hand. */
  /**
   * With a `degree` it is how the Entity's last check came out (VTTER-333): the GameSet's id for it, by how much, and the number
   * to meet when that isn't the check's own. `{@id}` in the text names an Entity. `open` is as on a roll.
   * `sum` is how a number in the text adds up.
   */
  | { kind: 'note'; entity: string; text: string; degree?: string; margin?: number; against?: number; open?: true; sum?: Sum }
  | { kind: 'action'; entity: string; action: string; row?: string; target?: string; die?: number }
  /** `facing` is absent for one whose place is kept outside the battle. */
  | { kind: 'move'; entity: string; from: number; to: number; facing?: number }
  /** An action raised a wall on the map (VTTER-372): what it is comes from the GameSet's `aims`. */
  | { kind: 'raised'; entity: string; action: string; cells: number[]; round: number }
  | { kind: 'removed'; entity: string }
  | { kind: 'returned'; entity: string }
  | { kind: 'pass'; side: string }
  /** A line of an action the GM took back (VTTER-337). It keeps the line's number and says nothing of it. */
  | { kind: 'undone' }
  | { kind: 'over'; winner: string | null }

export interface BattleState {
  entities: Entity[]
  /** Game Properties that play has changed. */
  game: Record<string, Value>
  turn: TurnState
  /** Uses of each limited action this turn, by `<entity>|<action>|<row>`. */
  uses: Record<string, number>
  /** Uses of actions limited per something longer than a turn, by that word, then as `uses`. */
  used?: Record<string, Record<string, number>>
  log: LogEntry[]
  /** The deck and hands, under the `card-hands` turn order. */
  cards?: CardState
  /** Set once fewer than two Sides have Entities in play. */
  over: { winner: string | null } | null
}

/** What a rule asks a person, and the answer it needs. */
export type Question =
  | { kind: 'number'; entity: string; as: string; min: number; max: number }
  | { kind: 'option'; entity: string; as: string; options: string[] }
  | { kind: 'move'; entity: string; distance: number; reach: Record<number, number> }
  /** Where a token goes, on a map kept outside the battle (VTTER-359): `by` says who picks the hex, or "stay". */
  | { kind: 'place'; entity: string; by: string; goes: Goes }
  /** Dice to throw by hand (VTTER-301). It takes no answer: a throw is allowed, and the dice are then rolled. */
  | { kind: 'throw'; entity: string; dice: ThrownDice }

/** How far a rule moves someone: a number of zones, or anywhere inside one of the map's bands. */
export interface Goes {
  zones?: number
  within?: string
  /** Straight there, whatever lies between. */
  jumps?: true
  /** Someone else moves them, so slow ground doesn't hold them back. */
  thrown?: true
  /** Only farther from this Entity than they are. */
  away?: string
}

/** The dice of one roll, as they are picked up. Dice rolled again come later and aren't counted. */
export interface ThrownDice { sides: number; count: number; look?: string; check?: string }

/**
 * Someone throws their own dice (VTTER-301): the run stops at each roll of theirs until `thrown` allows it. A roll that turns
 * out not to be the one allowed stops it too. `only` lists instead: nothing stops, and the dice of each roll go in there.
 */
export interface ByHand {
  theirs: (entity: string, by: 'gm' | undefined) => boolean
  thrown: readonly ThrownDice[]
  only?: ThrownDice[]
}

export type Answer = number | string | { to: number; facing: number }

/** A request to take an action: which, for which row of an `each`, at whom, paying with which die of the pool. */
export interface ActionRequest {
  entity: string
  action: string
  row?: string
  target?: string
  /** The targets of an action that takes several (`many`). */
  targets?: string[]
  /** Index into the pool, when the action pays with a die. */
  die?: number
}

/** Places on the map. Sight, distance and paths stay in code (ADR 0014, point 11). */
export interface Space {
  distance(state: BattleState, a: Entity, b: Entity): number
  /** Whether b is in a's front or rear arc. */
  arc(state: BattleState, a: Entity, b: Entity): 'front' | 'rear'
  sees(state: BattleState, a: Entity, b: Entity): boolean
  /** Whether a map Property holds in the Entity's hex. */
  terrain(state: BattleState, a: Entity, property: string): boolean
  /** Entities in play within n hexes of a, a left out. */
  within(state: BattleState, a: Entity, n: number): Entity[]
  /** The hexes the mover can end in with this much movement, and what reaching each costs. */
  reach(state: BattleState, mover: Entity, distance: number): Map<number, number>
  /**
   * Set where the hexes are kept outside the battle, as a live table keeps its tokens (VTTER-359): the hex an Entity is in, or
   * undefined for one with no token there, which whoever runs the table moves by hand.
   */
  hexOf?(id: string): number | undefined
}

/** The outcome of a request: the new state, or a question to answer first (the state is then unchanged). */
export type Outcome =
  | { state: BattleState; pending?: undefined }
  /** `log` is what the request has logged so far, which its state doesn't hold yet. */
  | { state: BattleState; pending: Question; draws: number[]; log: LogEntry[] }
