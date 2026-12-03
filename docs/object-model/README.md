# The universal object model (VTTER-130)

What every game in the app is made of. The app runs more than one game: a **GameSet** defines a game, and almost
everything in it is a **PropertyTable**. Emberreach is the first GameSet and [Fissionbreak](../../rules/fissionbreak.md)
is the second. The decision is [2026-11-29](../decisions/2026-11-29-universal-gamesets.md), and the architecture is
[ADR 0014](../adr/0014-gamesets-and-property-tables.md). The same list is the *Emberreach VTT Design* whiteboard in
Confluence. Change both together.

**Nothing here is built yet.** A Status of *Live* means the app has the object today in Emberreach's fixed form.

| Document | Contains |
|---|---|
| This page | The objects, how they relate, Sides, Groups, GameSet settings and the JSON shape |
| [effects.md](effects.md) | Rules as PropertyTables: basic actions, events, stacking, pausing, undo, dice, hidden information, performance. Settled by VTTER-131 |
| [paper-tests.md](paper-tests.md) | Emberreach's Wounds, death rolls and Last Stand, and Fissionbreak's Break check, written as tables, and what they changed |
| [rule-format.md](rule-format.md) | The effects draft made precise, with the rubric used to rate real rules (VTTER-103) |
| [formulas.md](formulas.md) | The formula language, and the evaluators and designs it was compared with |
| [rule-format-results.md](rule-format-results.md) | How much of 250 real rules from four games the format can write |
| [design-round2.md](design-round2.md) | The format changes the second spot-check led to, split across VTTER-131, VTTER-132, VTTER-147 and VTTER-148 |
| [coverage-test.md](coverage-test.md) | Emberreach's character sheet, terrain and spells written whole, and what is missing |

## Three layers

| Layer | Objects | Stored as |
|---|---|---|
| **Building blocks** | Property, PropertyTable, GameSet | JSON definitions |
| **Game objects** | Adventure, Chapter, Scene, Encounter, Scenario, Map, Surface, Enclosure, Route, Portal, Static Object, Entity, Group, DiceCheck, Effect / Condition, Combat Tracker | A small fixed header (id, type, name, links, material) plus PropertyTables |
| **Platform objects** | Player, Profile, Friendship, Chat Message, Game, GM, Roll Log | Fixed fields in code |

Platform objects decide **who may see and change what**, so they are never editable Properties.

## The objects

### Building blocks

| Object | Description | Examples | Purpose | Status |
|---|---|---|---|---|
| **Property** | Atomic data item: a name, a type and a value | string, int, boolean, reference (a row id and its table), image, audio file, pdf, a table, formula, dice, card. `mesh` is reserved for Materials' 3D look and not yet a type ([2026-12-03](../decisions/2026-12-03-gameset-effect-rules.md)) | The smallest piece everything is built from | Map Properties live |
| **PropertyTable** | Property which contains multiple properties, including other tables | Spells, encounters, skills, classes, equipment, visibility, rosters | Builds any game object without new code | Planned |
| **GameSet** | All data, logic and elements associated to a specific game | Emberreach (RPG), Fissionbreak (mech battles) | Tells the app which tables, rolls, roles and movement a Game uses | Planned |

### People

| Object | Description | Examples | Purpose | Status |
|---|---|---|---|---|
| **Player** | A real person with an account | Someone with three heroes who GMs on Fridays | Owns heroes, rosters, adventures, maps and Games | Live |
| **Profile** | Display name, Game Master switch, findable switch, public player ID | EMBER-7K2Q9F, findable off | Lets others recognize and find a Player without exposing their account | Live |
| **Friendship** | A mutual link that both Players accepted | A request sent to EMBER-7K2Q9F | Gates chat, presence and shared adventures | Live |
| **Chat Message** | Plain text between two friends, kept 90 days | "Game at 7?" | Lets friends plan a session. Not a chat platform | Live |

### Story

| Object | Description | Examples | Purpose | Status |
|---|---|---|---|---|
| **Adventure** | A written story of Chapters and Scenes, with Entities, checks and endings | The Soot King's Hearth | What an RPG Game is played from. Holds no play progress | Live |
| **Chapter** | An ordered group of Scenes sharing up to one Map | Chapter 1: The village | Organizes long Adventures and branching paths | VTTER-75 |
| **Scene** | The current situation players are in, from an Adventure | The cold village (social), The vent (exploration) | The unit of RPG play | Live |
| **Encounter** | One challenge inside a Scene: Entities, DiceChecks, rewards | 2 Ash Rat swarms + 1 Cinder Goblin | Sets how hard a Scene is | Foe list live, rest VTTER-75 |
| **Scenario** | A self-contained battle: Sides, forces, setup, objectives, length, victory conditions | Hold the Spillway, Three-Way Salvage | What a battle Game is played from. Decides who wins | Planned |

### Place

| Object | Description | Examples | Purpose | Status |
|---|---|---|---|---|
| **Map** | One saved grid and the objects on it. The GameSet names the movement type | A 30 × 30 hex shrine map | The place play happens | Hex live |
| **Surface** | Hexes that share area Properties | Forest, swamp, ice | Terrain | Live |
| **Enclosure** | A group of Surfaces with a boundary | Village, building, room | Defines areas and nests places | Live |
| **Route** | A line through hexes or along their edges | River, road, wall | Paths and barriers | Live |
| **Portal** | A way through or across an Enclosure edge or a Route | Door, gate, window, bridge | Connects places | Live |
| **Static Object** | A fixed thing, which may offer actions | Chair, lever, trap, pressure plate | Plot devices, detail and things to use | Live |
| **Entity** | Controllable object. Anything that acts on a turn. May have a `side` | PC, NPC, creature, vehicle, Frame, airplane | What players and the GM control | On maps VTTER-112 |
| **Group** | A named set of Entities with its own Properties. Never acts ([Groups](#groups)) | A Blades crew with its coin and heat | Holds what belongs to several Entities together, once | Planned |

### Play

| Object | Description | Examples | Purpose | Status |
|---|---|---|---|---|
| **Game** | One table playing one Adventure or Scenario in one GameSet | "Friday Night", a listed public Game, a solo Game | Where people play. Holds who is there and, later, live state | Live; live state VTTER-87 |
| **GM** | Optional role: runs the story and sees hidden content. Not the same as the Host | You GM one Game and play in another | Runs Entities no Player controls | Live |
| **Roll Log** | The table's shared record of DiceChecks | Attack 17 vs 14: hit | Everyone sees every result | VTTER-88 |
| **DiceCheck** | A roll or draw that decides something. Its form comes from the GameSet | Attack, skill check, defense, damage (dice, cards, lots, coins) | Resolves uncertainty | Emberreach Test live |
| **Effect / Condition** | A named state on an Entity with a fixed rule | On fire, dazed, Prone, Flux | Changes what an Entity can do until it ends | Rules only |
| **Combat Tracker** | Determines Order of Battle and holds the live state of a fight | Heroes' Phase then Foes' Phase; alternating Frames | Runs turns by the GameSet's turn order | VTTER-36 |

### Not objects

The first five were on the whiteboard and are retired.

| Object | Use instead |
|---|---|
| Campaign | A long-running Game, until travel and downtime (VTTER-24) need more |
| Built-in Adventure | Adventure with source `builtin` |
| Public Game | Game with visibility `public`, and the separate listing opt-in |
| Game Lookup | Storage only: [ADR 0006](../adr/0006-games.md) |
| Player ID Lookup | Storage only: [ADR 0005](../adr/0005-profile-and-adventures.md) |
| Material | Two PropertyTables a map object's header names (VTTER-127): its look (color, texture, and later image and mesh), shipped with the cartography app, and what it does in a GameSet, by use. A material's Properties apply under the object's type and own values |
| Side | A Property of an Entity, and a PropertyTable on a Scenario ([Sides](#sides)) |

## How they relate

The same diagram is on the whiteboard.

```mermaid
flowchart TD
  Player --> Profile
  Player --> Friendship --> Chat[Chat Message]
  Player -->|hosts or joins| Game
  GameSet -->|defines| Game
  GameSet --> PropertyTable --> Property
  Game --> GM["GM (optional)"]
  Game --> RollLog[Roll Log]
  Game --> Tracker[Combat Tracker]
  Game -->|one of| Adventure
  Game -->|one of| Scenario
  Adventure --> Chapter --> Scene --> Encounter --> Entity
  Chapter -->|up to one| Map
  Scenario --> Map
  Scenario -->|rosters| Entity
  Map --> Entity
  Map --> Surface
  Map --> Enclosure
  Map --> Route
  Map --> Portal
  Map --> Static[Static Object]
  Tracker --> DiceCheck
  RollLog -->|records| DiceCheck
  DiceCheck -->|can cause| Effect[Effect / Condition]
  Entity -->|has| Effect
  Entity -->|member of| Group
  Game --> Group
```

A Player also owns the Adventures and Maps they write. PropertyTables hold the data of every game object.

## Adventure or Scenario

A Game is played from one or the other. The GameSet says which it allows.

| | Adventure | Scenario | Encounter |
|---|---|---|---|
| **Is** | A whole story | A whole battle | One challenge inside a Scene |
| **Made of** | Chapters, Scenes | Sides, objectives, one Map | Entities, DiceChecks, rewards |
| **Run by** | GM, or solo | The Players | GM, or solo |
| **Ends when** | The story reaches an ending | A victory condition or the length limit is met | The challenge is resolved |

## Sides

A Side is Entities that win or lose together. It isn't an object. It is stored in four places:

| Where | Holds |
|---|---|
| **Entity** | An optional `side` Property in every GameSet. Empty means none yet, like an NPC before a fight |
| **Scenario** | A `sides` PropertyTable, two or more rows: name, points limit, deployment |
| **GameSet** | Default Sides when there is no Scenario (Emberreach: Heroes and Foes), and the Side each Entity type starts on |
| **Game** | Which Players control which Side (a fixed field, because it decides who may move and see units), and the score (live state) |

| | Scenario (Fissionbreak) | Adventure (Emberreach) |
|---|---|---|
| **Who defines the Sides** | The Scenario's author | The GameSet, once |
| **How an Entity gets its Side** | From its roster | From its type. The GM can change it |
| **Used for** | Turn order, victory, score, hidden units | Heroes' Phase and Foes' Phase, and party vision |
| **Who controls it** | The Players the Game assigns | Each player their own heroes, the GM the rest |

A Side with no Entities left still exists and keeps its score. During a Game **the API refuses a player's edit to
`side`**, or a player could take control of a unit or see through it. Only the GM, or the GameSet's own rules (a captured
unit), can change it.

## Groups

A Group is a named set of Entities with its own PropertyTable, such as a Blades crew and its coin and heat. The decision
is [2026-12-03](../decisions/2026-12-03-groups.md).

| Where | Holds |
|---|---|
| **GameSet** | Its group types in `groups`, each with its Properties, as an Entity type has |
| **Entity** | One `reference` Property per group type it can join, named after the type (`crew`). Empty means no group |
| **Game** | Each group's values. A group belongs to its Game and lasts as long as it does |

- **At most one group of each type** per Entity, because membership is one Property. A formula reads the group through
  it: `crew.coin`, `target.crew.heat`.
- **A step writes to it with `target: "group:<type>"`**, once. `side` still reaches each member.
- **It never acts.** No turn, position, side or material. Its members act.
- **It isn't a Side.** Joining one gives no control and no vision. Only the GM, or the GameSet's own rules, change who is
  in it. The GM and its members' Players may edit its Properties. A group with no members left keeps its values.
- **`game` keeps what belongs to the whole Game:** Emberreach's Momentum and Dread, and Blades' phase and clocks.

| | Group | Side | `game` |
|---|---|---|---|
| **Is** | Some Entities that share Properties | Entities that win or lose together | The whole table |
| **How many** | Any number, of each type the GameSet declares | Two or more | One |
| **Decides control and vision** | No | Yes | No |
| **Example** | Blades crew: coin, heat | Heroes, Foes; Red crew, Blue crew | Momentum, Dread, faction clocks |

## What a GameSet chooses

| Setting | Emberreach | Fissionbreak |
|---|---|---|
| `playedFrom` | `adventure` | `scenario` |
| `gm` | `required-unless-solo` | `none` |
| `sides` | Fixed: Heroes, Foes | 2 or more, from the Scenario |
| `groups` | None | None |
| `turnOrder` | `side-phases` | `alternate-entities` |
| `movement` | `hex` (1 hex = 1 zone) | `hex` (1 hex = 1 space) |
| Core DiceCheck | d20 + Attribute + Skill vs DC | d10 + Aim vs Guard |
| Who rolls | Players only | The Player controlling the Entity |
| Dice | Trusted device | Server-rolled |

Each setting picks from options the app has built. `movement` may later be `square` or `free`; the app builds one when a
GameSet first needs it.

## JSON shape (draft)

The **definition** is stored once, in the GameSet:

```json
{
  "gameSet": "fissionbreak",
  "version": "0.1",
  "playedFrom": ["scenario"],
  "gm": "none",
  "sides": { "from": "scenario", "min": 2 },
  "turnOrder": "alternate-entities",
  "movement": "hex",
  "tables": {
    "weapon": {
      "properties": {
        "name":   { "type": "string", "max": 40 },
        "charge": { "type": "int", "min": 1, "max": 6 },
        "range":  { "type": "int", "min": 1 },
        "aim":    { "type": "int" },
        "damage": { "type": "int", "min": 0 }
      },
      "rows": {
        "rivet-gun": { "name": "Rivet gun", "charge": 2, "range": 4, "aim": 2, "damage": 4 }
      }
    },
    "frame": {
      "object": "entity",
      "properties": {
        "name":        { "type": "string", "max": 40 },
        "side":        { "type": "string", "live": true },
        "points":      { "type": "int", "min": 1 },
        "containment": { "type": "int", "min": 1 },
        "flux":        { "type": "int", "min": 0, "default": 0, "live": true },
        "guard":       { "type": "int", "min": 1 },
        "overload":    { "type": "formula", "value": "max(0, flux - containment)" },
        "weapons":     { "type": "table", "table": "weapon", "max": 4 }
      }
    }
  },
  "diceChecks": {
    "attack": { "dice": "1d10", "add": "weapon.aim", "against": "target.guard" },
    "break":  { "dice": "1d6", "add": "overload", "bands": [[4, "scram"], [6, "breach"], [null, "meltdown"]] }
  }
}
```

An **instance** holds only values. Formulas are worked out, never stored:

```json
{ "type": "frame", "gameSet": "fissionbreak", "version": "0.1",
  "values": { "name": "Old Reliable", "points": 5, "containment": 6, "guard": 7, "weapons": ["rivet-gun"] } }
```

A GameSet with groups declares each type, and the Entity types that join one carry a `reference` to it. Blades:

```json
"groups": {
  "crew": { "properties": {
    "name": { "type": "string", "max": 40 },
    "coin": { "type": "int", "min": 0, "max": 4, "default": 0, "live": true },
    "heat": { "type": "int", "min": 0, "max": 9, "default": 0, "live": true } } }
},
"tables": {
  "scoundrel": { "object": "entity", "properties": {
    "crew": { "type": "reference", "group": "crew", "live": true } } }
}
```

Rules for the shape:

- Stored as native DynamoDB lists and maps, never JSON strings ([ADR 0003](../adr/0003-backend-dynamodb-lambda.md)).
- The API rebuilds every value field by field against the GameSet's definition. An unknown Property is refused.
- A Game and an instance name the GameSet **version** they use, so a later edit can't break a game in progress.
- `live: true` means table state that belongs to the Game, never to the saved object.

A Scenario's `sides` is a PropertyTable like any other:

```json
{ "type": "scenario", "gameSet": "fissionbreak", "version": "0.1",
  "values": { "name": "Hold the Spillway", "sides": [
    { "id": "red", "name": "Red crew", "points": 20, "deploy": "north" },
    { "id": "blue", "name": "Blue crew", "points": 20, "deploy": "south" } ] } }
```

## Open questions

1. Is a saved roster a Player's own object, or part of a Game?
2. When a Game has no GM, what may its Host see? Proposed: only what their own Side sees.
3. Should a Scene be able to run a Scenario, such as a siege in the middle of an Adventure?
4. In Emberreach, how does a foe or NPC that joins the heroes act in the Heroes' Phase? That is a rule for the core rules.
