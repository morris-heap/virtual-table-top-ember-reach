# ADR 0014: GameSets and property tables

- **Status:** Accepted as a direction (2026-11-29). The JSON schema and the points marked *proposed* are drafts.
  Nothing is built.
  *Update 2026-12-03 (VTTER-132):* the JSON schema is settled and checked in CI
  ([schema](../decisions/2026-12-03-gameset-schema.md), [schema.md](../object-model/schema.md)), and point 5 is settled
  as editions and patches: a Game names an edition and runs its latest patch ([versions](../decisions/2026-12-03-gameset-versions.md)).
  Points 6 and 14 stay proposed. The rest of this record stays as written.
  *Update 2026-12-04 (VTTER-133):* the slice runs Fissionbreak 0.1.0 from its tables in the app's table engine
  ([decision](../decisions/2026-12-04-dice-pools-and-hex-facing.md)), and the cost of table rules is measured below.
  *Update 2026-12-20 (VTTER-134):* one Emberreach attack and one dodge run from a draft of its tables
  (`tools/importer/drafts/emberreach.json`) and match today's Test and the combat simulator, with no rule changed. The
  engine gained three generic features: a row added to a table Property, `count` by column, and dice held by a name.
- **Jira:** VTTER-130. Amends the scope lock (VTTER-92). Touches [ADR 0003](0003-backend-dynamodb-lambda.md) (storage),
  [ADR 0006](0006-games.md) (Games) and [ADR 0011](0011-layered-map-objects.md) (maps, fog of war).

## Context

The app was scoped to one game. It now has to run others, starting with Emberreach (an RPG) and
[Fissionbreak](../../rules/fissionbreak.md) (a mech battle game), so that a new game is mostly data and not a new app.
The objects are in the [object model](../object-model/README.md).

Today `/data` holds most of Emberreach's numbers, and map Properties already work as data with one stacking rule each.
But the hero sheet (`api/src/sheet.ts`, `app/src/engine/sheet.ts` and its screens) has fixed fields, and the d20 and the
natural 1 and 20 are in `app/src/engine/dice.ts`.

## Decision

1. **Three layers.** Building blocks (Property, PropertyTable, GameSet) are JSON definitions. Game objects are a small
   fixed header plus PropertyTables. Platform objects (Player, Profile, Friendship, Chat Message, Game, GM, Roll
   Log) keep fixed fields in code, because they carry access control.
2. **A GameSet is data we ship**, like a built-in adventure. Users can't make or upload one for now, so there is no
   editor, sharing or moderation to build.
3. **A GameSet is only PropertyTables, its rules included** ([effects](../object-model/effects.md)). An effect is a table
   of steps, each one of a small fixed set of basic actions our code carries out. Values come from formulas. There are no
   loops, no effect that applies itself, and a cap on steps, so user scripting stays out of scope. Turn orders and movement types are
   settings our code offers.
4. **The API validates against the definition**, rebuilding each value field by field as `parseSheet` and `parseMap` do.
   It never stores a spread of the request.
5. **Games pin a GameSet version** *(proposed)*. A Game gains `gameSet` and `version`, and its `adventure` reference
   becomes a reference to an Adventure **or** a Scenario. An existing Game reads as Emberreach with its adventure.
6. **Host and GM are separate** *(proposed)*. The Host owns the Game (`ownerId`, as the GM does now) and invites people.
   GM is an optional role. In a Game with no GM the Host is a competitor, so **owning a Game must not grant GM-only
   data**. Visibility is filtered by Side, in the API, as ADR 0011 requires for fog of war.
7. **A Side is not an object.** It is a `side` Property on an Entity and a `sides` PropertyTable on a Scenario, with
   default Sides from the GameSet when there is no Scenario. Which Players control a Side is a fixed field on the Game,
   and the API refuses a player's edit to `side` during a Game, because both decide who may move and see units.
8. **Battles use server-rolled dice.** The GameSet chooses; a co-op game may trust a player's device.
9. **Every log entry, roll and total has an audience**, filtered in the API by Side and GM role. Filtering the map alone
   would leak hidden units.
10. **Live state is stored with the Game**, apart from saved objects, and each change is numbered so a stale one is
    refused. Transport is VTTER-87's decision.
11. **Performance:** GameSet versions are immutable, free ones are shipped with the app and API (point 14), formulas are read once, and only
    changed Properties are recalculated and saved. Sight, pathfinding and map drawing stay in code.
12. **The rules files stay the source of truth.** A GameSet must match its rules file, as `/data` must today.
13. **Emberreach's rules don't change.** Its pillars (players roll all dice, side-based turns) become settings of its
   GameSet, not limits on every game.
14. **A GameSet that isn't free can't ship inside the app** *(proposed)*. Anything in the app's public files can be read by
    anyone, so such a GameSet would be served by the API after an access check. The loader must allow both sources, so
    VTTER-132 shouldn't assume every GameSet is bundled. Which Players may use a GameSet would be a platform record in
    code, never a Property.

**Not decided:** whether game packages are ever sold, and if so by store, subscription or both (VTTER-101). Until then the
scope lock's "no content marketplace" stands. Joining a Game stays free, so under any model only the Host could need
access, and members would use the GameSet through that Game.

## Consequences

- **Table rules are slightly slower than code**, which shouldn't show in turn-based play: the network dominates. This is
  reasoned, not measured. The slice will measure it.
  *Measured by VTTER-133* (`npm run sim` in `app/`, Node 26 on a Windows laptop, no network): one Fire, from checking
  the offer to the Break check it may cause, takes **about 25 µs**; one activation's pull of 5 Rods **about 10 µs**. A
  scripted battle averages **67 µs per request**, including the offers it reads between requests (13.2 million requests
  in 879 s). Every request copies the whole state, so this is an upper bound for two to a dozen Entities. A network
  round trip is tens of milliseconds, about a thousand times more, so table rules don't show in turn-based play.
- **The slice reproduced §10's dice and hitting, not all of its battles.** The rolling table (200,000 activations a
  cell) agrees within a point, and the Break-check and hitting odds exactly. Of the battle tables, four agree within 6
  points, but run from the rules as written the Neutron lamp's Flux makes 8 Isotope beat 3 Monolith 98% of the time
  (§10: 48%), and overpulling by 2 or 3 beats overpulling by 1 (§10: it loses). §10's battle policy was never written
  down; it is a [Fissionbreak open question](../../rules/fissionbreak.md#open-questions), not a rules change.
- **A typo in a table is a rules bug**, so CI checks every GameSet and compares Emberreach's tables with its engine.
- The [paper tests](../object-model/paper-tests.md) wrote Emberreach's Wounds and Fissionbreak's Break check as tables.
  Both work, and they added `pick`, table rows, `count` and one-shot `changed` events to the design.
- **The biggest risk is building an engine nobody can play.** A thin slice comes before live play.
- Rules automation must be generic, so it takes longer than Emberreach-only automation. VTTER-36 (combat tracker) and
  VTTER-89 (roll from the sheet) should be built on GameSets, not converted to them afterwards.
- Heroes need a migration from fixed fields, and the sheet screen has to draw itself from the definition. These are the
  two largest pieces.
- ADR 0011's reader table gives the GM of a Game the whole map. With point 6, that right moves from the owner to the GM
  role. Existing Games always have one or are solo, so nothing changes for them.
- A second GameSet is what proves the model. Fissionbreak differs on purpose: no GM, a Scenario, two or more Sides,
  alternating turns and a different die.

**Order of work:** settle events, stacking, pausing and undo; define the schema; a Fissionbreak slice (two Cadmium, no
network); one Emberreach attack matching today's engine; VTTER-87; express the rest of Emberreach as a GameSet and move
heroes; VTTER-36 and VTTER-89; then the rest of Fissionbreak.

## Related work

| Work | How it fits |
|---|---|
| VTTER-101, 102 game set importer | Produces GameSet files for this schema. Internal tool only. Its later milestone, a package store, is still refused by the scope lock's "no content marketplace", and would need its own decision |
| VTTER-103 rule format spike | Tests the [effects](../object-model/effects.md) draft against real rules, so there is **one** format. VTTER-131 settles it from the results, before VTTER-132 |
| VTTER-104 combat simulator | Emberreach's combat rules in code. Keep it as the independent reference VTTER-134 compares the tables with |
| VTTER-33, 39 structured data and consistency checks | Overlap VTTER-132. Build the schema and checks once |
| VTTER-36, 88, 89 tracker, roll log, sheet rolls | Built on GameSets, after VTTER-134 |
| VTTER-110 to 114, 125 map play | Same triggers, events and movement settings. Phases, zones and start spots come from the GameSet |
| VTTER-111, 136 fog and visibility | Same filter, by Side and GM role |
| VTTER-127 Materials | Built first: a map names its GameSet, which holds its map Properties and what each Material does. Looks ship with the app. Not yet the full schema (VTTER-132) |

## Alternatives considered

- **Side as a platform object.** It only needs a Property, a table and one field on the Game.
- **Stay Emberreach-only (VTTER-92).** Deeper automation sooner, but every other game would be a new app. Overturned.
- **Store everything as PropertyTables, access control included.** Simplest model, but a wrong definition could expose
  private data.
- **Built-in effects in code, switched on by a GameSet.** Faster to start, but every new effect is an app change.
- **User scripting for game logic.** Most flexible, but it runs users' code and is still locked out of scope.
- **Scenario as another word for Adventure.** They end differently, and a battle has no Scenes or GM, so one object would
  be half empty either way.
