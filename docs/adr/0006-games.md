# ADR 0006: Games

- **Status:** Accepted (2026-11-22). Amended 2026-11-23 for heroes in a Game (VTTER-77), 2026-12-06 for a hero's live state (VTTER-158), and 2026-12-15 for moving on to the next adventure (VTTER-230).
- **Jira:** VTTER-72 (in VTTER-46, UI / UX). Builds on [ADR 0005](0005-profile-and-adventures.md). Follow-ups: VTTER-73 friends list.

## Context

A **Game** is the table people play an adventure from: a GM, some players, and one adventure. A GM creates one from the
Home screen by picking an adventure (built-in, or one of their own). Anyone can also start a **solo** Game on a built-in
adventure, with no GM. This change is the data, the API and the screens for creating, joining and leaving Games.
Choosing a hero was added by VTTER-77 (below). Playing the scenes themselves comes later.

## Decision

- **Same table, three more item kinds**, with no new table and no new IAM action (only Get, Query, Update, Delete):

  | Item | `ownerId` | `id` | `kind` | Holds |
  |---|---|---|---|---|
  | Game | the GM's `sub` | `game#<uuid>` | `game` | name, adventure ref, visibility, solo, `memberIds` (string set, includes the GM) |
  | Member pointer | each member's `sub` (GM too) | `gm#<uuid>` | `membership` | `gmId`, `gameId`, `heroId` (VTTER-77) |
  | Game lookup | `_game` | `<uuid>` | `game-lookup` | `gmId` |

- **Membership is the access check, on every read.** A Game sits in the GM's partition, so a member reaches it through
  their own pointer item: `getForMember` reads the pointer, then the Game. No pointer means 404 (not 403, so a private
  Game's existence isn't confirmed). Removing someone deletes the pointer first, which is what revokes access, and then
  drops them from the roster. Deleting a Game deletes the Game first, then every pointer and the lookup.
- **Routes:** `GET /games` (`?now=1` adds where each one stands, for Home: status, when it was paused, who else is at a running one, your character, and whether an image you may see is on the stage; VTTER-320), `GET|PUT|DELETE /games/:uuid`, `PUT|DELETE /games/:uuid/members/:playerId`,
  `PUT|DELETE /games/:uuid/character`. The owner is from the verified token, as always. Cognito ids never leave the API:
  members are shown as player ID and display name.
- **A member's hero lives on their own pointer item** (VTTER-77), not on the Game. The pointer is already one item per
  member, written on join and deleted on leave, so the choice is scoped to the member who made it, can't be written by
  anyone else, and is cleaned up with their membership. `PUT /games/:uuid/character` takes `{characterId}` (`/hero` and `{heroId}` before VTTER-253; the stored name stays) and checks the hero
  belongs to the caller before storing it; `DELETE` withdraws it. The roster shows every member's hero read-only (name,
  level, ancestry, calling), and a hero deleted after being chosen reads back as an empty slot rather than a dangling id.
- **Who may do what.**
  - Create or change a Game: its GM. A table with other people needs the Game Master flag on the profile. A **solo**
    Game doesn't, but it must use a built-in adventure, be private, and takes no one else.
  - A Game made from the GM's own adventure reads that adventure through the Game, so members see it without any
    sharing of the adventure itself. Adventures stay private.
    *Update 2026-12-18 (VTTER-237):* **only the GM reads the whole adventure through the Game.** Every Game response
    carries `adventureInfo` (title, level range, summary, built field by field by `playerViewOfAdventure`) for every
    member, and `adventureContent` (scenes, hooks, NPCs with their secrets, foes) for the GM alone; in a solo Game the
    player owns the Game and so is the GM here. Built-in adventures are served the same way and no longer ship in the
    app bundle: `GET /built-ins` lists their summaries, and the full text comes only from
    `GET /built-ins/:slug?spoilers=1`. A scene's title and text never reach a
    player at a GM's table: they see what is on the stage ([decision](../decisions/2026-12-22-players-see-the-stage.md)).
  - Invite: the GM, by player ID. Leave: any player. Remove a player: the GM. The GM can't leave, only delete.
- **Public or private.** Private is invitation only. **Public means anyone with the link can join**, as themselves. The link is
  the Game's UUID, so the `_game` lookup is what lets someone who isn't a member find the GM's partition. There is no
  browse list of public Games yet: that needs an index and is a follow-up.
- **Limits** are in `data/game.json`: 80 characters of name, 20 people per Game (an abuse cap, not a game rule), 20 Games per
  GM and 50 per player. The party size of 5 is advice only: the app shows a warning past `core.party.recommendedMax`
  and never blocks. The warning counts **heroes**, not people, because each turn belongs to a hero
  (so spectators and a hero-less GM don't trip it). The member cap is a conditional write (`size(memberIds) < :max`), so two joins at once can't pass it.
- **Game ids are the client's UUID.** A new Game whose id already belongs to another GM is refused with 409, so nobody can
  repoint another Game's join link by reusing its id.

## Consequences

- **An invite adds the player immediately.** There is no accept step, so a GM could add someone who didn't ask. Players can leave
  at any time, a GM needs the GM flag, and a GM is capped at 20 Games. A real invite (pending until accepted) belongs with the
  friends list in VTTER-73. *Update 2026-11-26: VTTER-73 added an invite picker from the friends list
  ([ADR 0009](0009-friends.md)), but it still adds the player right away. A pending invite is not built.*
- **Two writes aren't atomic** (roster and pointer). Both orders are safe: a pointer without a roster entry is repaired by
  retrying the same call, and a roster entry without a pointer gives that person no access. Using `TransactWriteItems`
  would need a new IAM action, which isn't worth it at this size.
- A deleted GM account leaves its Games behind. Account deletion isn't built yet.
- **A hero in a Game is a reference, not a copy** (VTTER-77), so sheet edits show up at the table at once and there is no
  sync. The flip side: the hero is the live sheet, so a Game can't hold a hero "as it was" at a session, and a player can
  still edit mid-session. Snapshots belong with playing scenes. *Update 2026-12-06 (VTTER-158): the hero's live state
  belongs to the Game instead. See below.*

- *Update 2026-12-06 ([decision](../decisions/2026-12-06-hero-live-state.md), VTTER-158), not built:* **a hero's live
  state is the Game's, not the hero's.** Current Grit, Ember, Wounds, conditions, Down and the Supply die are table state
  stored with the Game, in the Game owner's partition, keyed by hero id. They are never stored on the hero item or the
  member pointer, and VTTER-87 picks the item layout. The state starts from the sheet at maximum. Everything else is
  still read from the live sheet. The hero's owner and the GM may set values, the engine changes them through rules,
  and no other member can (403; a non-member gets 404). A hero in two Games has two states, and a withdrawn hero keeps
  its state until the adventure ends. When the GM ends the adventure, the API writes the changes to Wounds, the Supply
  die, the Oath and death back to the hero record. It is the only write to a hero that isn't the owner's. Grit and Ember
  go back to maximum. Leaving or being removed ends the adventure for that hero, and deleting the Game writes nothing.
  *Built 2026-12-16 ([ADR 0017](0017-live-shared-table.md), VTTER-87):* one `live#<gameId>` item in the GM's partition,
  numbered per change, read and changed through `/games/:id/live`. Conditions and the write-back are still to come.
- Turn order and playing scenes are still not here. Maps (VTTER-74) and chapters (VTTER-75) will hang off the
  adventure, so a Game keeps pointing at an adventure by `{source, id}` and not at a copy.

- *Update 2026-11-29 ([ADR 0014](0014-gamesets-and-property-tables.md)), not built:* a Game will name its GameSet and be
  played from an Adventure or a Scenario, and owning a Game (Host) will be separate from the optional GM role.

- *Update 2026-12-15 ([decision](../decisions/2026-12-15-game-moves-on.md), VTTER-230):* **a Game moves on
  to the next adventure.** It still plays one adventure at a time, so the Game item's `{source, id}` becomes the
  *current* adventure, and a history of played adventures (with start and end times) is kept with the Game. When the GM
  ends an adventure (after the write-back above), they can pick the next one; members, their heroes, settings and the
  table log carry over, and the adventure state and each hero's live state start fresh. Only the GM moves a Game on, and
  a solo Game only to a built-in adventure. *Built 2026-12-22 ([ADR 0017](0017-live-shared-table.md), VTTER-230):* the
  Game item still holds the one current adventure. The history is on the `live#<gameId>` item (`play.played`: title, start and
  end, the newest 50), because it changes in the same numbered write that ends an adventure. Once an adventure has started,
  `PUT /games/:uuid` can't change it (409): `POST /games/:uuid/live/next` does, after the end.

- *Update 2026-12-22 (VTTER-220):* **a Game has `settings`**, the GM's picks from what its GameSet offers (`gameSettings`), such as
  Emberreach's GM style. They are saved with the Game and sent to every member. A Game stored before a setting existed, one
  whose option has gone, and every solo Game read as the default, so nothing is migrated.

## Alternatives considered

- **A roster item per member under the Game** (`ownerId: game#<uuid>`): lets us list members with one Query, but then the
  Game needs its own partition and every member list needs a reverse index for "my Games".
- **Putting the whole Game in each member's partition:** reads are trivial, but every rename and setting change fans out.
- **Join codes instead of links:** friendlier to read out loud, and a possible addition on top of the lookup item.
