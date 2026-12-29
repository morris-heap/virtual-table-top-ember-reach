// Shapes the API sends and receives (api/src/sheet.ts, profile.ts, adventure.ts).

export interface CharacterSummary {
  id: string
  name: string
  level: number
  updatedAt: string
  /** Absent means the default GameSet. The API stores none on a character yet (VTTER-143). */
  gameSet?: string
  /** Set when the character has left play: why, and when (VTTER-159). Absent or null: in play. */
  leftPlay?: import('../../../api/src/left-play.ts').LeftPlay | null
  /** The fields its GameSet's summary names (data/gamesets/<id>/sheet.json), shown by `characterLine`. */
  [field: string]: unknown
}

/** The shared API sheet plus public record metadata. Owner identity never leaves the API. */
export type Character = import('../../../api/src/sheet.ts').CharacterSheet & {
  id: string; createdAt: string; updatedAt: string
  /** What the end of the latest adventure changed on this sheet (VTTER-229). Only the owner reads it. */
  lastWriteBack?: import('../../../api/src/write-back.ts').LastWriteBack
}

export interface Profile {
  /** Empty until the user sets one: show their sign-in name instead. */
  displayName: string
  gameMaster: boolean
  /** Whether other players can find you by display name when adding a friend (VTTER-108). Off until turned on. */
  findable?: boolean
  /** The game you are looking at (VTTER-343). Missing until you pick one. */
  gameSet?: string
  /** Public, shareable, never changes. For example EMBER-7K2Q9F. New IDs are 6 characters; older ones are 5. */
  playerId: string
}

/** The API accepts `private` and `friends` (VTTER-73). `public` is in the model but still refused. */
export type Visibility = 'private' | 'friends' | 'public'

/** A scene (VTTER-222): read-aloud text, GM notes, checks, rewards, foes and NPCs by id, and one stage item. */
export type Scene = import('../../../api/src/adventure.ts').Scene
export type SceneEnemy = import('../../../api/src/adventure.ts').SceneEnemy
export type SceneCheck = import('../../../api/src/adventure.ts').SceneCheck
export type SceneReward = import('../../../api/src/adventure.ts').SceneReward
export type StageItem = import('../../../api/src/adventure.ts').StageItem

export type Enemy = import('../../../api/src/adventure.ts').Enemy
export type Npc = import('../../../api/src/adventure.ts').Npc
export type FoeAttributes = import('../../../api/src/adventure.ts').FoeAttributes

export interface AdventureDraft {
  /** The GameSet it is written for (VTTER-248), fixed once made. The API fills the default on one saved before. */
  gameSet: string
  title: string
  summary: string
  levelMin: number
  levelMax: number
  visibility: Visibility
  scenes: Scene[]
  hooks: string[]
  enemies: Enemy[]
  npcs: Npc[]
  /** What the adventure counts for the GM (VTTER-232). */
  counters?: import('../../../api/src/adventure.ts').AdventureCounter[]
  /** Rules of its own that show when they matter (VTTER-231). */
  prompts?: import('../../../api/src/adventure.ts').AdventurePrompt[]
}

/** The part of an adventure the table plays from: scenes, foes and NPCs (with their secrets). Only a GM receives it. */
export type AdventureContent = Pick<AdventureDraft, 'title' | 'summary' | 'levelMin' | 'levelMax' | 'scenes' | 'hooks' | 'enemies' | 'npcs'>

/** What a player at a GM's table sees of the adventure (VTTER-237). */
export type AdventureInfo = Pick<AdventureDraft, 'title' | 'summary' | 'levelMin' | 'levelMax'>

/** A built-in adventure before anyone opens the spoilers (`GET /built-ins`). */
export interface BuiltInSummary {
  id: string
  /** The GameSet it is written for (VTTER-248). */
  gameSet: string
  title: string
  summary: string
  levelMin: number
  levelMax: number
  hours: string
  /** Its poster, as a path in the app (VTTER-320). */
  image?: string
  soloPlayable: boolean
}

/** A built-in adventure in full (`GET /built-ins/:slug?spoilers=1`). */
export type BuiltInAdventure = BuiltInSummary & AdventureContent

export interface Adventure extends AdventureDraft {
  id: string
  updatedAt: string
}

export type AdventureSummary = Pick<Adventure, 'id' | 'title' | 'summary' | 'levelMin' | 'levelMax' | 'visibility' | 'updatedAt'> & { /** Absent means the default GameSet. */ gameSet?: string }

/** Where a Game's adventure comes from: one that ships with the app, or one of the GM's own. */
export interface AdventureRef {
  source: 'builtin' | 'own'
  id: string
}

/** A Saga as its author writes it (VTTER-236): an ordered series of references to adventures. */
export interface SagaDraft {
  title: string
  summary: string
  /** Set when the Saga is made, and never changes. */
  gameSet: string
  visibility: Visibility
  adventures: AdventureRef[]
  /** The world it takes place in (VTTER-239): one of your Mythoi, or null. */
  mythosId: string | null
}

/** A Saga's world as the API names it. `missing` once the Mythos was deleted after it was picked. */
export type SagaWorld = { id: string; title: string; missing?: undefined } | { id: string; missing: true }

/** What an adventure in a Saga shows: its title and recommended level. */
export type SagaEntryInfo = Pick<Adventure, 'title' | 'summary' | 'levelMin' | 'levelMax'>

/** One adventure in the author's Saga. `missing` once an own adventure was deleted; `visibility` only on own ones. */
export type SagaEntry =
  | (AdventureRef & SagaEntryInfo & { visibility?: Visibility; missing?: undefined })
  | (AdventureRef & { missing: true })

export interface SagaSummary {
  id: string
  title: string
  summary: string
  gameSet: string
  visibility: Visibility
  adventureCount: number
  updatedAt: string
}

export interface Saga extends SagaSummary {
  createdAt: string
  adventures: SagaEntry[]
  mythosId: string | null
  mythos: SagaWorld | null
}

/** One of your Sagas on the Sagas page (VTTER-319). `mythosId` stays when that Mythos was deleted. */
export interface SagaOnShelf extends SagaSummary {
  adventures: SagaEntry[]
  mythosId: string | null
}

/** All your Sagas, and the Mythoi they are grouped by. */
export interface SagaShelf { sagas: SagaOnShelf[]; mythos: MythosSummary[] }

/** A friend's Saga: an adventure that isn't shared with you is a bare placeholder, with no id or title. */
export type FriendSagaEntry = (AdventureRef & SagaEntryInfo & { hidden?: undefined }) | { hidden: true }

export interface FriendSaga extends Omit<SagaSummary, 'adventureCount'> {
  adventures: FriendSagaEntry[]
  /** Null unless the friend shared its Mythos with friends too. */
  mythosId: string | null
  mythos: { id: string; title: string } | null
}

/** One entry in a Mythos (VTTER-239). `text` is for players; `gmNotes` only ever reaches the author. */
export interface MythosEntry {
  /** A stable slug, unique in the Mythos. */
  id: string
  type: string
  name: string
  text: string
  gmNotes: string
}

/** A Mythos as its author writes it: the world a Saga takes place in. Prose only. */
export interface MythosDraft {
  title: string
  summary: string
  /** Set when the Mythos is made, and never changes. */
  gameSet: string
  visibility: Visibility
  entries: MythosEntry[]
}

export interface MythosSummary {
  id: string
  title: string
  summary: string
  gameSet: string
  visibility: Visibility
  entryCount: number
  updatedAt: string
}

/** A Saga listed under its Mythos (VTTER-341). `levels` has one entry for each adventure you may see. */
export interface ShelfSaga { id: string; title: string; levels: Pick<Adventure, 'levelMin' | 'levelMax'>[] }

/** A Mythos as the Mythos page lists it. */
export interface MythosShelf extends MythosSummary {
  sagas: ShelfSaga[]
  adventureCount: number
}

/** One of your own, with its adventures in order (VTTER-320). */
export interface OwnShelfSaga extends ShelfSaga { adventures: (AdventureRef & Pick<Adventure, 'title' | 'levelMin' | 'levelMax'>)[] }

/** What you have that no Mythos leads to: Sagas in none, and adventures in no Saga (VTTER-320). */
export interface LooseEnds {
  sagas: number
  adventures: number
  /** The same, for each GameSet that has any (VTTER-343). */
  byGameSet?: Record<string, { sagas: number; adventures: number }>
}

export interface OwnMythosShelf extends MythosShelf {
  sagas: OwnShelfSaga[]
  mapCount: number
  /** One of its maps, for the picture. */
  mapId: string | null
}

/** One a friend shared. What they didn't share isn't mentioned. */
export interface FriendMythosShelf extends MythosShelf { by: Person }

export interface Mythos extends MythosSummary {
  createdAt: string
  entries: MythosEntry[]
}

/** A friend's Mythos: the API never sends its GM notes. */
export interface FriendMythos extends Omit<MythosSummary, 'entryCount'> {
  entries: Omit<MythosEntry, 'gmNotes'>[]
}

export interface GameDraft {
  name: string
  adventure: AdventureRef
  visibility: 'private' | 'public'
  /** One player on a built-in adventure: no GM, no invites. */
  solo: boolean
  /**
   * Show this Game in the public browse list (VTTER-76). Only meaningful while `visibility` is
   * public: a private Game is never listed, whatever this says.
   */
  listed: boolean
  /** What the GM picked of the GameSet's settings, by id (VTTER-220). Left out of a save, they stay as they are. */
  settings?: Record<string, string>
}

/** Another player as you may see them: the public player ID and display name, never an account id. */
export interface Person {
  playerId: string
  displayName: string
}

/** A friend, and whether their chat has messages you haven't opened (VTTER-109). */
export interface Friend extends Person {
  unread?: boolean
  /** How many messages wait, and the chat's last one, cut to a line (VTTER-342). `last` is null for an empty chat. */
  unreadCount?: number
  last?: Pick<ChatMessage, 'mine' | 'text' | 'createdAt'> | null
  /** Has a Game page open right now (VTTER-73). Only ever true for a mutual friend. Absent means offline. */
  online?: boolean
  /** The Game they have open, named only if you are at that table too. */
  game?: { id: string; name: string } | null
}

/** One message in a chat with a friend. The API says only whether it is yours, never who sent it. */
export interface ChatMessage {
  /** `<ISO time>#<8 hex>`. Sorts by time, and is the cursor for `before` and `after`. */
  id: string
  mine: boolean
  text: string
  createdAt: string
}

export interface ChatPage {
  messages: ChatMessage[]
  /** More messages exist beyond this page (older for the newest page and `before`, newer for `after`). */
  hasMore: boolean
}

/** One entry in a Game's table log (VTTER-88): a member's message, or something that happened at the table. */
export interface LogEntry {
  /** `<ISO time>#<8 hex>`. Sorts by time, and is the cursor for `before`. */
  id: string
  type: 'message' | 'event' | 'roll'
  mine: boolean
  author: string
  /** Empty for a player when the GM has hidden the message. */
  text: string
  createdAt: string
  hidden?: boolean
  /** Only the GM is sent this entry, such as a roll they haven't shown. */
  gmOnly?: boolean
  /** A roll's card (VTTER-228, VTTER-333), with what this member may know of how it came out. */
  roll?: import('../engine/rollCard.ts').RollCardView
}

export interface LogPage {
  entries: LogEntry[]
  /** Older entries exist before this page. */
  hasMore: boolean
}

/** Your friends, requests that wait on you (`incoming`) and requests that wait on them (`outgoing`) (VTTER-73). */
export interface FriendLists {
  friends: Friend[]
  incoming: Person[]
  outgoing: Person[]
}

export type GameRole = 'gm' | 'player'

export interface GameSummary extends GameDraft {
  id: string
  role: GameRole
  memberCount: number
  updatedAt: string
  /** Absent means the default GameSet. */
  gameSet?: string
}

/** Where a Game stands now, for Home (VTTER-320). */
export interface GameNow {
  status: 'new' | 'running' | 'paused' | 'finished'
  /** When the GM paused it. Null when it isn't paused, or was before Games kept this. */
  pausedAt: string | null
  /** The character you brought. */
  characterId: string | null
  /** Everyone else at the table now. Only for a Game that is running. */
  online: Person[]
  /** Whether you may see an image on its stage. */
  image: boolean
}
export type HomeGame = GameSummary & { now: GameNow }

/** The character a member brought, as the table sees it: read-only for everyone but its owner (VTTER-77). */
export type GameCharacter = Pick<CharacterSummary, 'id' | 'name' | 'level'> & { [field: string]: unknown }

export interface GameMember {
  playerId: string
  displayName: string
  role: GameRole
  /** Null until they pick one, or if they deleted the character they had chosen. */
  character: GameCharacter | null
  /** True for the signed-in member, who is the only one who can change this character. */
  mine: boolean
  /** Has this Game open right now (VTTER-73). Seen by everyone at the table. Absent means offline. */
  online?: boolean
}

/**
 * One row of the public browse list (VTTER-76). Deliberately not a `GameSummary`: a browser is not a
 * member, so there is no `role`, and the GM appears only as a player ID and display name.
 */
export interface PublicGame {
  id: string
  name: string
  adventure: AdventureRef
  /** A built-in adventure's title. Null for a GM's own adventure, which stays private. */
  adventureTitle: string | null
  gm: { playerId: string; displayName: string }
  memberCount: number
  /** Characters brought, which is what the party-size advice counts (VTTER-77). */
  characterCount: number
  full: boolean
  /** True when the signed-in player is already in: the UI offers Open instead of Join. */
  joined: boolean
  updatedAt: string
  /** Absent means the default GameSet. */
  gameSet?: string
}

export interface PublicGamePage {
  games: PublicGame[]
  /** Pass back as `cursor` for the next page. Null at the end of the list. */
  cursor: string | null
}

/** A live value, of one of the shared property types (api/src/live-props.ts). */
export type LiveValue = import('../../../api/src/live-props.ts').LiveValue

/**
 * One character's live state in one Game (VTTER-87, decision 2026-12-06): a value for each live property the Game's GameSet
 * lists (data/gamesets/<id>/character.json). The rest of the character is the live sheet.
 */
/** A character's sheet as someone at its table reads it (VTTER-233). `keptBack` names the fields only its owner is sent. */
export type TableSheet = ReturnType<typeof import('../../../api/src/sheet.ts').sharedSheet>

export interface LiveCharacter {
  characterId: string
  /** True for your own character, and for every character if you are the GM. */
  canEdit: boolean
  /** On your own character: the properties only the GM sets by hand (VTTER-374). */
  gmSets?: string[]
  /** The sheet maximum of each property held to one, by property id (null: none). */
  max: Record<string, number | null>
  state: Record<string, LiveValue>
  /** Numbers the Game's settings add, from the sheet (VTTER-220): shown, never set. Null until the sheet says enough. */
  numbers?: { label: string; value: number | null }[]
  /** The numbers the GameSet's play layout shows (VTTER-261). Absent with no layout, or from an API older than this. */
  stats?: import('../engine/playSheet.ts').PlayStats
}

/** A Game's live state as one member sees it (`GET /games/:id/live`, ADR 0017). `rev` numbers every change. */
/** With rests, attitudes, allies and counters (VTTER-232), each only with a GameSet or adventure that has them, and for the GM alone the scenes they made up (VTTER-156). */
export interface LiveView extends Partial<import('../../../api/src/story.ts').StoryView>, Partial<ReturnType<typeof import('../../../api/src/scenes.ts').scenesView>> {
  rev: number
  /** Where the Game is in its adventure, and those it has played (VTTER-230). Absent from an API older than this. */
  play?: ReturnType<typeof import('../../../api/src/play.ts').playView>
  /** The GameSet whose live properties `table` and each character's `state` hold. */
  gameSet: string
  /** The table's own values (the GameSet's table properties). Only the GM sets them. */
  table: Record<string, LiveValue>
  canSetTable: boolean
  /**
   * What the stage shows (VTTER-222). Every member learns whether there is a map to open; only the GM gets the scene and
   * map ids. `image` is there with an image to open (VTTER-223): for a player only once the GM shows it. Only the GM gets
   * `slides`: how many the scene has, which one is up (from 0), and whether the players see it.
   */
  stage: { map: boolean; rev: number; /** Goes up when something hidden on the map is found, so the page reads it again (VTTER-209). */ found?: number; sceneId?: string | null; mapId?: string | null; image?: boolean; slides?: { count: number; at: number; shown: boolean } }
  characters: LiveCharacter[]
  /** What is left in the bag, what the pot holds by colour, and how many the GM holds apart (VTTER-217), and what was used this adventure (VTTER-281). Only with tokens. */
  tokens?: { bag: Record<string, number>; lost: Record<string, number>; apart: number; used?: import('../../../api/src/tokens.ts').Once[]; /** Why your own character can't do each thing its tokens are for now, by its key (VTTER-374). One not here can be done. */ menu?: { characterId: string; why: Record<string, string>; /** What it asks outside a fight, by its key: the lists of answers to pick from. */ ways?: Record<string, string[][]> } }
  lastChange: { playerId: string; what: string; at: string } | null
  /** The tokens on the stage map (VTTER-112), as you may see them. Only with a map up. */
  pieces?: import('../../../api/src/live-pieces.ts').PieceView[]
  /** What opens on the stage map, and what you can do to it now (VTTER-209). Only with a map up. */
  doors?: import('../../../api/src/doors.ts').DoorView[]
  /** Walls raised on it that still stand (VTTER-372). */
  walls?: import('../../../api/src/walls.ts').WallView[]
  /**
   * The NPCs in the current scene, and those met earlier, that you may see (VTTER-224, VTTER-350): a player only those the GM has shown. Only the GM gets `personId`
   * and `shown`. Absent from an API older than this.
   */
  people?: LivePerson[]
  /** The fight under way as you may see it (VTTER-36), or null. Absent for a GameSet with no fights. */
  fight?: FightView | null
  /** The newest dice thrown freely that you may see (VTTER-266). Absent from an API older than this. */
  throws?: import('../../../api/src/free-throws.ts').ThrowView[]
  /** Checks the GM called for (VTTER-228): the rolls asked of you, and for the GM all of them. Only with a GameSet that has them. */
  calls?: import('../../../api/src/table-checks.ts').ChecksView
  /** Whether your dice roll as soon as the GM calls for a check (VTTER-347). Only with a GameSet that has them. */
  autoRoll?: boolean
  /** Whether your hand is drawn for you as a round starts (VTTER-360). Only with a GameSet that lets each player choose. */
  autoDraw?: boolean
  /** How the last fight ended, with its last dice (VTTER-360). Absent with one on, or once the table has moved on. */
  ended?: NonNullable<ReturnType<typeof import('../../../api/src/fight.ts').fightEndView>>
  /** Rules of the adventure's own that matter now, for you (VTTER-231). */
  prompts?: import('../../../api/src/prompts.ts').PromptView[]
  /**
   * GM only, with a map up (VTTER-305): the kinds of token and the adventure's foes that may be added to it, how many more, the
   * map's own that were taken off, and those on it who aren't in the fight under way. Absent from an API older than this.
   */
  enemies?: {
    types: { id: string; label: string }[]
    foes: { id: string; name: string }[]
    room: number
    removed: { id: string; name: string }[]
    toBring: NonNullable<FightSetup['tokens']>
  }
  /** GM only (VTTER-337): the last action of the fight, to take back, or null with nothing left. Absent with no fight, between sessions, or from an API older than this. */
  undo?: { n: number; label: string } | null
  /** GM only (VTTER-353): who may be added to the fight under way, and when they first act. Absent with none, between sessions, or from an API older than this. */
  joining?: {
    when: 'next-round' | 'this-round'
    foes: { id: string; name: string }[]
    /** Characters at the table and allies who aren't in it. */
    who: { id: string; name: string; ally?: true }[]
    /** Foes on the stage map who aren't in it. Absent with no map up. */
    tokens?: NonNullable<FightSetup['tokens']>
  }
  /** GM only, with no fight under way: what a fight may start with. */
  fightSetup?: FightSetup
}

/** Links to the portraits you can see at the table (VTTER-224), by the token's, fighter's or person's id in `LiveView`. */
export interface TablePortraits {
  pieces: Record<string, string>
  fighters: Record<string, string>
  people: Record<string, string>
  expiresIn: number
}

/** An NPC as one member sees them. `away` is one met earlier who isn't known to be in this scene (VTTER-350). */
export interface LivePerson {
  key: string; name: string; attitude?: string; away?: boolean
  /** The GM's alone: the adventure's id, whether players see them in this scene, and whether players met them earlier. */
  personId?: string; shown?: boolean; met?: boolean
}

/** A fight as one member sees it (app/src/engine/gameset/fight.ts, built by the API). */
export type FightView = import('./../engine/gameset/fight.ts').FightView
/** A fight change: start or end one, or a request the table engine runs (api/src/fight.ts). */
export type FightBody = import('../../../api/src/fight.ts').FightBody

/** What the GM may start a fight with: the setup choices, the adventure's foes, and the foes of the scene on the stage. */
export interface FightSetup {
  setup: { game: string; label: string; options: { id: string; label: string }[] }[]
  foes: { id: string; name: string }[]
  scene: { id: string; count: number }[]
  /**
   * The foes standing on the stage map, each by its token, with its id in the adventure (VTTER-306). Absent with no map up. `skip` is why one isn't
   * ticked at first: it is out already, GM-only on the map, or fights for a character.
   */
  tokens?: { id: string; entry: string; name: string; shown: boolean; skip?: 'out' | 'concealed' | 'ally' }[]
}

/** What ending the adventure wrote back to one character (VTTER-229), by property. */
export interface WriteBackRow {
  characterId: string
  name: string
  changes: import('../../../api/src/write-back.ts').WriteBackChange[]
}

/** `POST /games/:id/live/end`: what was written back, and the table's fresh state. */
export interface EndResult { characters: WriteBackRow[]; live: LiveView }

/** The GM's steps through an adventure that answer with the table (VTTER-230). Its end answers with what was written back. */
export type TableStep = Exclude<import('../../../api/src/play.ts').PlayStep, 'end'>

/** A direct change: the GM sets table values, or a character's owner (or the GM) sets some of its values. */
export type LiveChange =
  | { table: Record<string, LiveValue> }
  | { character: { id: string; set: Record<string, LiveValue> } }
  | { tokens: import('../../../api/src/tokens.ts').TokenAction | import('../../../api/src/tokens.ts').TokenUse }
  /** GM only. Without `mapId` the stage shows the scene's own map; null clears it; a map id is the GM's pick. */
  | { stage: { sceneId: string | null; mapId?: string | null; /** Ends the scene the table is in first (VTTER-156). */ end?: boolean } }
  /** GM only (VTTER-156): end the scene, or make one up at the table, reword it or delete it. */
  | { scene: import('../../../api/src/scenes.ts').SceneRequest }
  /** GM only: show or hide the scene's image, or put up another slide, counted from 0 (VTTER-223). */
  | { slide: { at?: number; shown?: boolean } }
  /** Tokens on the stage map (VTTER-112): the GM moves any, a player their own character. */
  | { move: { piece: string; to: number } }
  | { show: { pieces: string[]; shown: boolean } }
  | { mark: { piece: string; mark: string; value: boolean | string | null } }
  /** GM only: add enemies to the stage map, take one off, put some back, or all as the map was saved (VTTER-305). */
  | { pieces: import('../../../api/src/live.ts').PiecesRequest }
  /** A door on the stage map (VTTER-209). For a player, by their own character standing beside it. */
  | { openable: import('../../../api/src/doors.ts').DoorRequest }
  | { raised: import('../../../api/src/walls.ts').WallRequest }
  /** GM only: show an NPC of the current scene to the players, or hide them (VTTER-224). */
  | { person: { id: string; shown: boolean } }
  /** A fight change (VTTER-36). What it does is the API's to say. */
  | { fight: FightBody }
  /** GM only: take back the last action of the fight, by the number it was shown with (VTTER-337). */
  | { undo: { n: number } }
  /** Dice thrown freely (VTTER-266): which dice, never what they show. `share` is the GM showing one of theirs. */
  | { dice: { throw: import('../../../api/src/free-throws.ts').Picked } | { share: number } }
  /** A check (VTTER-228): called for, rolled or settled. What the dice show is the API's to say. */
  | { check: import('../../../api/src/table-checks.ts').CheckRequest }
  /** Whether your own dice roll by themselves when the GM calls for a check (VTTER-347), and as your hand is drawn (VTTER-360). */
  | { rolling: { auto?: boolean; draw?: boolean } }
  /** GM only (VTTER-232): how an NPC or foe feels, whether the players know, and whom they stand with. */
  | { cast: import('../../../api/src/story.ts').CastRequest }
  /** GM only: set one of the adventure's counters. */
  | { counter: { id: string; value: number } }
  /** A rest offered, taken or closed, or a roll between fights. What it restores is the API's to say. */
  | { rest: import('../../../api/src/story.ts').RestRequest }

export interface Game extends GameDraft {
  id: string
  /** The GameSet the Game plays (fixed once made). */
  gameSet?: string
  role: GameRole
  members: GameMember[]
  /** Title, level range and summary, for every member. Null if the adventure is gone. */
  adventureInfo: AdventureInfo | null
  /** The whole adventure, only for the GM (and the player of a solo Game, who owns it). Null for everyone else. */
  adventureContent: AdventureContent | null
  createdAt: string
  updatedAt: string
}
