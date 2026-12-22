# Inventory of the cartography program (VTTER-86)

Everything the cartography program defines, mapped to the Emberreach model and marked:

- **keep:** use as is, as a type in Emberreach's `data/gamesets/emberreach/map.json`
- **fix:** use, after the change in the Notes column (a new kind, a spelling, a rename, a duplicate removed)
- **later:** fits the model but waits for a later phase or another era
- **drop:** not a map type (a folder heading, a duplicate, or outside the setting)

Sources, read on 2026-11-26 from the program's Drive folder `SDE/graphics`: `rpgc/SceneTypes.xml` (place types and
their *Substance*), `rpgc/SceneElements.cs` (the element list), `rpgc/Styles.xml` (marker styles).
Back to the [map model](README.md).

**Originality (open question 9):** every entry is a generic real-world noun (castle, river, nebula) or a generic
label (Team, Hostile). Nothing comes from another game's names, monsters, spells or setting. Only the room names are
renamed, because "family room" and "living room" are modern words that don't fit the setting.

**Surface** means two things here. In the Program column, and in brackets after a program's place name, it is the
program's own *Surface*, which did two jobs. In the Model column it is our kind, which is ground conditions only
(called Environment space until 2026-11-29).

## Elements

| Program | Model | Mark | Notes |
|---|---|---|---|
| Surface | Surface / Enclosure | fix | Split: ground conditions → Surface; regions and storeys → Enclosure |
| Enclosure | Enclosure | keep | |
| Route | Route | keep | Any line, patrol paths included (`line: fill` or `edge`) |
| Portal | Portal | keep | |
| Markers | Entity | fix | Renamed. Static props get their own kind, Static Object (from Heath's notes) |
| Meta Data | object fields (`name`, `note`, `gmOnly`) | fix | |
| Materials (Substance) | Surface **type** + default properties | fix | See *Substances* below |
| Grids: Hex | hex grid | keep | 1 hex = 1 zone |
| Grids: Square | — | later | Maybe tier |
| Eras: Fantasy | the setting | keep | |
| Eras: Modern, Future | — | later | Maybe tier |
| Scene media: Audio, Video, Image, Document, Description, Tool, Cue | — | drop | Story-scene handouts, not map objects. Candidates for the chapter designer (VTTER-75) |

## Place types (`SceneTypes.xml`)

### Building

| Program (kind) | Model kind | Mark | Notes |
|---|---|---|---|
| Building (Enclosure) | Enclosure | keep | Substance *concrete* → `stone` |
| Floor (Surface) | Enclosure | fix | A storey: `z` = its level. Its floor is a Surface |
| Stairs (Route) | Route `fill` | keep | Connects storeys (`ends` on two `z` levels) |
| Elevator (Route) | Route `fill` | later | Modern. A fantasy **lift** (a rope-and-pulley platform) can reuse it |
| Escalator (Route) | — | drop | Modern only |
| Room (Enclosure) | Enclosure | keep | |
| Bed Rooom (×2) | Enclosure | fix | Spelling (*Bedroom*); listed twice in the source, keep one |
| Family Rooom | Enclosure | fix | Rename **Hall** |
| Living Rooom | Enclosure | fix | Rename **Common room** |
| Bath Rooom | Enclosure | fix | Rename **Bathhouse** |
| Kitchen | Enclosure | keep | |
| Door (Portal) | Portal | keep | `blocks: move+sight` while shut |
| Secret Door | Portal | keep | `hidden` |
| Trap Door (×2) | Portal | fix | Listed under both Door and Opening; keep one |
| Gate | Portal | keep | `blocks: move` (you see through it) |
| Portculis | Portal | fix | Spelling (*Portcullis*). `blocks: move` |
| Opening (Portal) | Portal | keep | No `blocks` |
| Hole | Portal | keep | |
| Arrow Slit | Portal | keep | `blocks: move` only |
| Window | Portal | keep | Substance *glass*. `blocks: move` |

### Buildings and Civil

| Program (kind) | Model kind | Mark | Notes |
|---|---|---|---|
| Buildings (Enclosure) | — | drop | A folder heading, not a place |
| Castle, Fortress, House, Hut | Enclosure | keep | |
| Civil (Surface) | — | drop | A folder heading |
| Building (under Civil) | — | drop | Duplicate of Building |
| Road (Route) | Route `fill` | keep | Substance *asphalt* → `packed-earth` |
| Trail (Route) | Route `fill` | keep | |
| Highway (Route) | Route `fill` | fix | Rename **Highroad** |
| Freeway (Route) | — | later | Modern |
| Parking Lot (Surface) | — | later | Modern |

### Regions

| Program (kind) | Model kind | Mark | Notes |
|---|---|---|---|
| Country (Surface) | Enclosure | fix | Rename **Realm**. No wall: a border |
| State (Surface) | Enclosure | fix | Rename **Province** |
| County (Surface) | Enclosure | fix | |
| City (Surface) | Enclosure | fix | Kind change |
| Villiage (Surface) | Enclosure | fix | Spelling (*Village*); kind change |
| Continent (Surface) | Enclosure | later | World maps |
| Island (Surface) | Enclosure | keep | Its ground is a Surface |

### Terrain

| Program (kind) | Model kind | Mark | Notes |
|---|---|---|---|
| Terrain (Surface) | — | drop | A folder heading |
| Desert | Surface | keep | `sand` |
| Forest | Surface | keep | `difficult`, `cover`; dense forest also `blocks-sight` |
| Jungle | Surface | keep | `difficult`, `cover`, `obscured` |
| Swamp | Surface | keep | `difficult` |
| Mountain | Surface | keep | `difficult`; height on the map's height grid |
| Valley | Surface | keep | |
| Lake | Surface | keep | `deep-water` |
| Pond (Route) | Surface | fix | Wrong kind in the source: a pond is an area, not a line |
| Canyon (Route) | Route `fill` | keep | Height on the height grid |
| River (Route) | Route `fill` | keep | `deep-water`, `ends` |
| Underground (Surface) | Enclosure | fix | Kind change; `z` below 0 |
| Cavern (Surface) | Enclosure | fix | Kind change; its floor is a Surface (`rock`) |
| Tunnel (Route) | Route `fill` | keep | |
| Planet Surface (Surface) | Enclosure | later | World maps |
| Ice Cap | Surface | keep | `ice` |
| Ocean | Surface | keep | `deep-water` |
| Sea | Surface | keep | `deep-water` |

### Sky and space (Maybe)

| Program | Mark | Notes |
|---|---|---|
| Terrestrial, High Orbit, Low Orbit, Upper Atmosphere, Lower Atmosphere | later | Maybe tier. Enclosures with `z` |
| Universe, Galaxy, Nebula, Solar System, Black Hole | later | Maybe tier. Enclosures |
| Star, Red Giant, White Dwarf, Pulsar, Quasar, Gas Giant | later | Maybe tier. Static Objects with `burning` |
| Planet, Moon, Asteroid, Comet, Meteor | later | Maybe tier. Enclosures (you can land) or Static Objects (you can't) |
| Asteroid Belt (Route) | later | Maybe tier. Route `fill`, `difficult` |
| Satelite (Route) | later | Spelling (*Satellite*). In the source it groups the bodies that orbit; as a type it is an orbit Route |

## Substances

Each becomes a **Surface type** with default properties the author can change.

| Program | Type | Mark | Default properties |
|---|---|---|---|
| dirt | `earth` | fix | — |
| rock | `rock` | keep | — |
| sand | `sand` | keep | `difficult` (deep sand) |
| forest | `forest` | keep | `difficult`, `cover` |
| jungle | `jungle` | keep | `difficult`, `cover`, `obscured` |
| swamp | `swamp` | keep | `difficult` |
| ice | `ice` | keep | `difficult` |
| snow | `snow` | keep | `difficult` |
| water | `water` | keep | `deep-water` (shallow water is `difficult` instead) |
| sea | `water` | fix | Merged with water |
| fire | `fire` | keep | `burning` |
| concrete | `stone` | fix | Fantasy setting |
| steel | `iron` | fix | Fantasy setting |
| glass | `glass` | keep | For Portals (windows) |
| asphalt | `packed-earth` | fix | Fantasy setting |
| clear | — | drop | Means "no substance"; an object without a type has none |
| sky, space | — | later | Maybe tier |

## Marker styles (`Styles.xml`)

| Program | Model | Mark | Notes |
|---|---|---|---|
| Team (blue) | Entity side **Hero** | fix | Renamed to the rules' word |
| Hostile (red) | Entity side **Foe** | fix | Renamed to the rules' word |
| Friendly (green) | Entity side **Friendly** (NPC) | keep | |
| Neutral (grey) | Entity side **Neutral** (NPC) | keep | |

The app keeps the colour idea and takes the actual colours from its own theme.

## Traps (added 2026-11-27, VTTER-129)

Not from the cartography program: added at the author's request. Each is a **Static Object** type that brings `hazard`
and `hidden` as defaults (a trap that fires on a trigger is a property, layered model §10). The numbers are in
`data/gamesets/emberreach/map.json`, anchored on the GM guide's steam vent (Notice DC 12, dodge DC 12, 2d6).

| Type | Hidden (Notice DC) | Hazard: damage · dodge DC · trigger · frequency |
|---|---|---|
| Pressure plate | 12 | 1d6 · 12 · enter · each (link it to what it sets off) |
| Spike pit | 12 | 2d6 · 12 · enter · each |
| Snare | 12 | 1d4 · 12 · enter · once |
| Dart trap | 12 | 1d6 · 12 · enter · each |
| Falling block | 16 | 3d6 · 16 · enter · once |

They fire during play once map triggers (VTTER-110) are built. Until then they are placed, configured and kept out of
a player's view.

## Map editor refinements (added 2026-12-15, VTTER-207)

Not from the cartography program: added at the author's request ([decision](../decisions/2026-12-15-map-editor-refinements.md)).

| Type or field | Kind | What it is |
|---|---|---|
| Boss room | Enclosure | A larger room; the Dungeon generator makes the room farthest from the Start one |
| Magic portal | Portal (hex, marker) | Linked with one other: step in at one, out at the other |
| Patrol | Route (`fill`, GM-only by default) | Carries `patrol`; Entities that link to it walk it |
| Wildlife | Entity | An animal from the Animal list (deer, rabbit, fox, bird, fish, horse). No stats; never joins combat; players see it |
| Puddle | Surface (Liquid) | A shallow pool, no depth |
| `variant` | anything made of a material with `variants`, and Wildlife | Looks only, and it follows the material, not the type. Liquid, water, sea water and shallow water: the liquids, grouped as Liquid elements, Pure compounds, Solutions, Emulsions, suspensions & colloids, Liquid metals & alloys, Molten rock. Stone, rock and rubble: Igneous (intrusive, extrusive), Sedimentary, Metamorphic (a stone altar can be marble). Wood and foliage: Broadleaf & shade, Evergreens & conifers, Fruit & nut, Flowering, tropical & distinct (a wooden table can be oak). Wildlife: its Animal list |
| `size` | Static Object | Small and Medium cover one hex; Large 7, Huge 19, Giant 37, drawn as one |

The **Dungeon** generator (was *Rooms and corridors*) grows its dungeon from its rooms (VTTER-213,
[decision](../decisions/2026-12-15-dungeon-layout.md)): the Boss room and antechamber at one end, the entrance at the
other, a trunk of Halls between them, side Halls as districts, then rooms of the kinds that belong with each (guard
room, barracks, mess, kitchen, shrine, library, cell block, crypt, store, study, armory), named for what they are.
A room shares a wall with the room it grows from, with a door in it, or is joined to it by a straight hallway, 1 hex
wide (2 between the entrance, Halls and antechamber) and mostly 3 to 6 long. A hallway has one door, at the room it
serves (a double door onto a wide one, across the four edges of the wall beside two room hexes, VTTER-208), and an
open archway at its other end. A hex of rock lies between anything not joined. The size of the map sets the plan: more
rooms and Halls on a bigger map, never longer hallways, and a bigger Boss room, whose only public way in is a double
door from the antechamber. Cells open by gates. **Secret rooms** share a wall with a public room and are Hidden behind
a secret door in it. Each room and hallway holds its own walls, and each door sits on its room. Room walls get a seeded
material (ice, flesh, bone…), and grottos hold underground lakes of a seeded liquid (water, lava, blood…), down a
doorless tunnel. Every trap type's `hazard` now has a name and a damage type.

## Drawn shapes (added 2026-12-15, VTTER-216)

Not from the cartography program, which drew every place from its hexes ([decision](../decisions/2026-12-15-stored-map-shapes.md)).

| Field | Kind | What it is |
|---|---|---|
| `shapes` `rect`, `ellipse`, `poly` | Surface, Enclosure, fill Route | An area drawn exactly: a rectangle, a circle or ellipse, an L-shaped room or an octagonal shrine. It covers the hexes whose centres are inside it |
| `shapes` `line` | edge Route (wall, fence) | A wall drawn exactly, at any angle, in one or more pieces. It blocks the hex edges it crosses |

A layer holds as many as its points allow since VTTER-269, and overlapping areas draw as one.

The **Dungeon** generator stores the rectangle of each room and straight hallway, and each of their walls as a line
along it. Grottos, their tunnels, caves and mazes keep their hexes' natural look.
