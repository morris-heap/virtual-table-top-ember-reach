// One Game (VTTER-72), in two views on one live connection. The table (VTTER-259) is what people play on: the stage in the
// middle, with the sheet, chat, dice, fight and live table around it (TableScreen.tsx). The settings view, at
// /games/<id>/settings, has who is at the table and the GM's controls (invite, public or private, delete).
// Anyone who is not in the Game sees a Join button: it works for a public Game and is refused for a private one.
import { lazy, Suspense, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ApiError, friendsApi, gamesApi, mapsApi, profileApi } from './api/client.ts'
// Characters come from the offline-capable repository (VTTER-56), so the picker works offline too.
import { characterRepository, characters as charactersApi } from './characters/current.ts'
import { characterLine } from './engine/characterLine.ts'
import { inPlay } from './engine/leftPlay.ts'
import type { Game, GameDraft, GameMember, CharacterSummary } from './api/types.ts'
import type { Auth } from './auth/useAuth.ts'
import { normaliseScene, stageImageIds, stageMapOf } from './engine/adventure.ts'
import { PlayBar } from './AdventurePlay.tsx'
import { rollerOf } from './engine/roller.ts'
import { checkLooks } from './engine/tableCheck.ts'
import CallCheck from './CallCheck.tsx'
import StartCombat from './StartCombat.tsx'
import { useStartCombat } from './useStartCombat.ts'
import AddFighters from './AddFighters.tsx'
import { enterOf, leaveFight, useAddFighters } from './useAddFighters.ts'
import { CheckPrompts, type ReadyRoll } from './CheckRoll.tsx'
import { settingValues } from '../../api/src/game-settings.ts'
import { invitable, personName } from './engine/friends.ts'
import { cleanPlayerId, gameLink, GAME_LIMITS, memberName, partyWarning } from './engine/game.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import { mapChoiceLabel, mapChoices, type MapChoice } from './engine/mapModel.ts'
import { peopleAt } from './engine/people.ts'
import { withOnline } from './engine/presence.ts'
import { navigate } from './nav.ts'
import { pathFor } from './router.ts'
import Link from './Link.tsx'
import { withoutTokens } from './engine/tokenMenu.ts'
import { potOf, rowFor, rowsOf, tableRows } from './engine/others.ts'
import { bottomOf, layoutOf, NARROW, PHONE, SHORT } from './engine/tableScreen.ts'
import { actingNow, tokensOfFighters } from './engine/turnBar.ts'
import type { PlacingHere, TurnLights } from './maps/StageMap.tsx'
import type { Placing } from './MapEnemies.tsx'
import PlaySheet from './PlaySheet.tsx'
import Prompts from './Prompts.tsx'
import { FightBar, FightMoves } from './FightTracker.tsx'
import { aimedTokens } from './engine/aiming.ts'
import { pieceRulesOf } from './engine/pieces.ts'
import { mapAgainst, mapAim, mapPlace, sender, useAim } from './useAim.ts'
import GmPanel from './GmPanel.tsx'
import Others, { OthersToggle } from './Others.tsx'
import GameSettingFields, { GameSettingLines } from './GameSettingFields.tsx'
import Hand, { HandPeek } from './Hand.tsx'
import { tableDice } from '../../api/src/free-throws.ts'
import EmptyStage from './EmptyStage.tsx'
import StageImage from './StageImage.tsx'
import StageDice, { type DiceInHand } from './StageDice.tsx'
import type { TrayProps } from './StageTray.tsx'
import TableDice from './TableDice.tsx'
import TableScreen, { type GoTo } from './TableScreen.tsx'
import TurnStrip, { type Anchor, TurnSheet, type TurnSheetFor } from './TurnStrip.tsx'
import { stripOf } from './engine/turnOptions.ts'
import { tokensDefinition } from '../../api/src/tokens.ts'
import { PotStack, TokenPeek, TokenStacks } from './TokenStacks.tsx'
import { RestPrompt, SheetRests } from './Rests.tsx'
import TableLog from './TableLog.tsx'
import TablePanel from './TablePanel.tsx'
import People, { PeopleToggle } from './People.tsx'
import PeopleButton from './PeopleButton.tsx'
import PremadeCharacters from './PremadeCharacters.tsx'
import PresenceDot from './PresenceDot.tsx'
import { RulesButton } from './RulesButton.tsx'
import Shell, { LoadState } from './Shell.tsx'
import { useDiceMotion } from './useDiceMotion.ts'
import { loadStyles, saveStyles } from './dice/styles.ts'
import { useStageTray } from './useStageTray.ts'
import { useHandThrows } from './useHandThrows.ts'
import { useMedia } from './useMedia.ts'
import { useOthers } from './useOthers.ts'
import { useLoad } from './useLoad.ts'
import { useLiveTable, type LiveTable as Live } from './useLiveTable.ts'
import { NO_PORTRAITS, usePortraits, type Portraits } from './usePortraits.ts'
import { usePartyFaces } from './usePartyFaces.ts'
import { asPlayerSees, usePlayersView } from './usePlayersView.ts'
import { usePeopleRow } from './usePeopleRow.ts'
import { usePresence } from './usePresence.ts'
import { PLAYER_ID_EXAMPLE } from './product.ts'

// The canvas is only needed once a map is on the stage, so it stays out of the Game page's own bundle.
const StageMap = lazy(() => import('./maps/StageMap.tsx'))
// So is the sheet, until someone opens one.

/** The stage picker's choice for the current scene's own images. No map has this id. */
const SCENE_IMAGES = 'images'

type Found = { kind: 'game'; game: Game } | { kind: 'outsider' }

/** A Game you are not in answers 404, which means "not yours to read", so show the Join screen instead of an error. */
async function load(id: string): Promise<Found> {
  try {
    return { kind: 'game', game: await gamesApi.get(id) }
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return { kind: 'outsider' }
    throw e
  }
}

function draftOf(g: Game, patch: Partial<GameDraft> = {}): GameDraft {
  // Every field goes back, `listed` included: leaving one out would quietly unlist the Game on any save.
  return { name: g.name, adventure: g.adventure, visibility: g.visibility, solo: g.solo, listed: g.listed, ...patch }
}

/**
 * The stage (VTTER-222): what the GM put up, for every member, filling the middle of the table screen: a map, an image or a
 * slide deck (VTTER-223). Moving to a scene puts up that scene's map, or its images ready for the GM to show; the GM can put
 * up another of their maps, or none. The API sends each member the view they may see.
 */
export function Stage({ game, table, maps, diceMotion = false, hand = null, tray, portraits = NO_PORTRAITS, asPlayer = false, turn, placing, children }: {
  game: Game; table: Live; maps: Omit<MapChoice, 'gameSet'>[] | null
  /** Dice roll across it. */
  diceMotion?: boolean
  /** The dice you are about to throw onto it. */
  hand?: DiceInHand | null
  /** Your own dice, along its bottom. */
  tray?: TrayProps
  portraits?: Portraits
  /** The GM is looking at what players see (VTTER-233). */
  asPlayer?: boolean
  /** Who the turn bar lights, and who is acting (VTTER-262). */
  turn?: TurnLights
  /** Enemies the GM's next tap puts on the map (VTTER-305). */
  placing?: PlacingHere | null
  /** Over the stage, such as what you are asked to roll. */
  children?: ReactNode
}) {
  const looks = useMemo(() => checkLooks(rollerOf(game.gameSet ?? DEFAULT_GAME_SET)), [game.gameSet])
  const stage = table.live?.stage
  const isGm = game.role === 'gm'
  const scene = isGm ? game.adventureContent?.scenes.find(s => s.id === stage?.sceneId) : undefined
  const sceneImages = Boolean(stage?.slides || (scene && stageImageIds(normaliseScene(scene)).length))
  // A built-in map is offered only while the scene that uses it is current; the API refuses it otherwise.
  const sceneMap = scene ? stageMapOf(scene) : null
  const offered = (maps ?? []).filter(m => !m.builtIn || m.id === sceneMap)
  return (
    <section className="stage" aria-label="Stage">
      {isGm && stage && (
        <select
          className="stage-pick" aria-label="On the stage" value={stage.slides ? SCENE_IMAGES : stage.mapId ?? ''} disabled={table.busy}
          onChange={e => void table.change({ stage: { sceneId: stage.sceneId ?? null, ...(e.target.value === SCENE_IMAGES ? {} : { mapId: e.target.value || null }) } })}
        >
          <option value="">Nothing</option>
          {sceneImages && <option value={SCENE_IMAGES}>The scene's images</option>}
          {stage.mapId && !offered.some(m => m.id === stage.mapId) && <option value={stage.mapId}>The scene's map</option>}
          {offered.map(m => <option key={m.id} value={m.id}>{mapChoiceLabel(m)}</option>)}
        </select>
      )}
      {stage?.map
        ? <Suspense fallback={<p className="stage-empty muted">Loading the map…</p>}><StageMap gameId={game.id} rev={stage.rev} gm={isGm} asPlayer={asPlayer} pieces={table.live?.pieces} doors={table.live?.doors} walls={table.live?.walls} found={stage.found} change={table.change} busy={table.busy} portraits={portraits} turn={turn} placing={placing} /></Suspense>
        : stage?.image
        ? <StageImage gameId={game.id} rev={stage.rev} slides={stage.slides} solo={game.solo} change={table.change} busy={table.busy} asPlayer={asPlayer} />
        : stage
        ? <EmptyStage gameSet={game.gameSet ?? DEFAULT_GAME_SET} />
        : <p className="stage-empty muted">Loading the table…</p>}
      <StageDice
        fight={table.live ? table.live.fight ?? table.live.ended ?? null : undefined} throws={table.live?.throws} motion={diceMotion} hand={hand} tray={tray} looks={looks} busy={table.busy}
        onShare={isGm && !game.solo ? rolls => {
          const inFight = rolls.filter(n => n >= 0)
          // One that is over has nothing left to show anyone.
          if (inFight.length && table.live?.fight) void table.change({ fight: { do: 'share', rolls: inFight } })
          for (const n of rolls) if (n < 0) void table.change({ dice: { share: -n } })
        } : undefined}
      />
      {children}
      {table.error && <p className="notice error stage-error" role="alert">{table.error}</p>}
    </section>
  )
}

/** The table people play on. Each piece comes from the Game's GameSet, and one it doesn't have leaves no gap. */
export function PlayView({ game, table, maps, onChange }: {
  game: Game; table: Live; maps: Omit<MapChoice, 'gameSet'>[] | null; onChange: (g: Game) => void
}) {
  const isGm = game.role === 'gm'
  const [unread, setUnread] = useState(false)
  // Whose sheet is in the drawer: your own until you open another (VTTER-261).
  const [who, setWho] = useState<string | null>(null)
  const portraits = usePortraits(game.id, table.live)
  const faces = usePartyFaces(game.id, table.live)
  const fight = table.live?.fight
  // Between sessions the fight stays as it was left, and nobody plays on in it (VTTER-230).
  const status = table.live?.play?.status ?? 'running'
  const held: Live = status === 'running' ? table : { ...table, busy: true }
  const has = bottomOf(game, table.live)
  const own = game.members.find(m => m.mine)?.character?.id
  const mapName = (mapId: string) => maps?.find(m => m.id === mapId)?.name
  const [diceMotion, setDiceMotion] = useDiceMotion()
  const [byHand, setByHand] = useHandThrows()
  // A check's dice in your hand (VTTER-228). One that is no longer asked for is put away.
  const [ready, setReady] = useState<ReadyRoll | null>(null)
  const asked = ready && 'check' in ready.change && ready.change.check.do === 'roll' ? ready.change.check : null
  const taken = status === 'running' && ready && (!asked || table.live?.calls?.prompts.some(p => p.n === asked.n && p.characterId === asked.characterId)) ? ready : null
  const rollCheck = (roll: ReadyRoll) => { if (byHand && diceMotion) setReady(roll); else void table.change(roll.change) }
  // Moving on ends the scene unless the GM says otherwise, once (VTTER-156). Before the start and after the end there is none to end.
  const [endFirst, setEndFirst] = useState(true)
  const onMove = (sceneId: string) => {
    const end = endFirst && (status === 'running' || status === 'paused')
    setEndFirst(true)
    void table.change({ stage: { sceneId, ...(end ? { end } : {}) } })
  }
  // Nobody rolls between sessions (VTTER-230).
  const running = status === 'running' ? table.live : null
  const calls = running?.calls
  const prompts = running?.prompts ?? []
  const prompt = calls?.prompts.find(p => p.characterId === own)
  // A rest on offer that your character hasn't taken (VTTER-232).
  const restFor = running?.rest?.seats.some(s => s.characterId === own && s.can) ? running.rest.n : undefined
  const w = status === 'running' ? fight?.waiting : undefined
  const hand: DiceInHand | null = taken
    ? {
        key: taken.key, free: true, label: taken.label, dice: taken.dice,
        onThrow: async () => {
          const took = await table.change(taken.change)
          if (took) setReady(null)
          return took
        },
        onPutBack: () => setReady(null),
      }
    : w?.kind === 'throw'
      ? {
        // The last roll's number tells this throw from the same dice thrown just before.
        key: `fight ${fight!.rolls.at(-1)?.n} ${JSON.stringify(w.dice)}`, free: false, label: `${[w.entity, w.label].filter(Boolean).join(': ')}.`, dice: w.dice,
        onThrow: () => table.change({ fight: { do: 'throw' } }),
      }
      : null
  // The GM may look at the table as a player is sent it (VTTER-233). Dice to throw need the GM's own stage back.
  const [checking, setChecking] = useState(false)
  if (checking && hand) setChecking(false)
  const asPlayer = checking && isGm && !game.solo && !hand
  const theirTable = usePlayersView(game.id, table, asPlayer)
  const theirPortraits = usePortraits(game.id, theirTable.live, true)
  const seen = asPlayer ? { game: asPlayerSees(game), table: theirTable, portraits: theirPortraits } : { game, table, portraits }
  const seenFight = seen.table.live?.fight
  // What everyone holds (VTTER-264): beside the stage on a computer, without your own, which is along the bottom; on
  // the rows of the Table panel on a small screen, where an open panel hides the bottom.
  const small = layoutOf(useMedia(PHONE), useMedia(SHORT)) !== 'wide'
  const [othersOn, setOthersOn] = useOthers(small)
  // Everyone at the table, along the bottom (VTTER-348): the same for all, so the GM's look at the players' view keeps it.
  const [peopleOn, setPeopleOn] = usePeopleRow()
  // The GM calls for a check from the stage, whichever panel is open (VTTER-347). Being asked for one yourself puts it away.
  const [callOpen, setCallOpen] = useState(false)
  const callButton = useRef<HTMLButtonElement>(null)
  const promptKey = prompt && `${prompt.n} ${prompt.characterId}`
  const [asksOf, setAsksOf] = useState(promptKey)
  if (promptKey !== asksOf) {
    setAsksOf(promptKey)
    if (promptKey) setCallOpen(false)
  }
  const canCall = isGm && !!calls?.called && !hand && !asPlayer
  const callShown = callOpen && canCall
  // One button starts a fight (VTTER-352), or has the GM pick who is in it on the map first.
  const startButton = useRef<HTMLButtonElement>(null)
  const combat = useStartCombat(isGm && !hand && !asPlayer ? running : null, table, startButton)
  // And one adds to it while it runs (VTTER-353).
  const addButton = useRef<HTMLButtonElement>(null)
  const adding = useAddFighters(isGm && !hand && !asPlayer ? running : null, table, addButton)
  const picking = combat.picking !== null || adding.picking !== null
  // The GM ends a fight from the stage whenever they like (VTTER-360), even while it waits for someone's dice.
  const canEnd = isGm && !asPlayer && !!running?.fight
  // How it ended is told to whoever was watching.
  const [watched, setWatched] = useState(false)
  if (fight && !watched) setWatched(true)
  const [read, setRead] = useState<number | null>(null)
  const ended = watched && table.live?.ended && table.live.ended.n !== read ? table.live.ended : undefined
  // Who has rolled shows on the portraits while anyone still has to, and while the GM looks.
  const newest = canCall ? calls.called!.at(-1) : undefined
  const people = peopleAt(game, seenFight ? actingNow(seenFight) : [], newest && (callShown || newest.seats.some(s => !s.result)) ? newest : undefined)
  // Your own dice, on the stage at any time (VTTER-345): between sessions and on anyone's turn too.
  const [diceStyles, setDiceStyles] = useState(loadStyles)
  const { pool, onPool, folded, onFold } = useStageTray(useMedia(NARROW) || small)
  const rows = rowsOf(seen.game, seen.table.live).filter(r => small || !r.own)
  // The turn bar and the map point at each other (VTTER-262).
  const [lit, setLit] = useState<string[]>([])
  const [pickedToken, setPickedToken] = useState<string | null>(null)
  const acting = seenFight ? tokensOfFighters(seenFight, actingNow(seenFight)).join('\n') : ''
  // The fight's own tokens: it says which of them are out (VTTER-306).
  const fighting = Object.values(seenFight?.tokens ?? {}).join('\n')
  // An action is aimed from the moves along the bottom or on the map (VTTER-240). Everyone sees who the last one was aimed at.
  const throwsOwn = byHand && diceMotion
  const sendMove = sender(held, throwsOwn)
  const aiming = useAim(fight ?? null, held, sendMove)
  const holds = table.live && tokensDefinition(table.live.gameSet)
  const live = seen.table.live
  const aim = asPlayer || !live?.pieces ? undefined : mapPlace(fight ?? null, sendMove) ?? mapAim(fight ?? null, aiming, pieceRulesOf(live.gameSet)?.ranges ?? [], live.pieces)
  const line = seenFight ? aimedTokens(seenFight).join('\n') : ''
  const lights = useMemo(() => ({
    acting: acting ? acting.split('\n') : [], fighting: fighting ? fighting.split('\n') : [], lit, onPicked: setPickedToken,
    aimed: line ? line.split('\n') : [],
  }), [acting, fighting, lit, line, setPickedToken])
  // What your own tokens do is beside them, and in no other list (VTTER-374).
  const moves = fight && withoutTokens(fight, holds || undefined, own)
  // Your turn, along the bottom, and what opens over the map for whoever you tap (VTTER-311).
  const [sheetFor, setSheetFor] = useState<TurnSheetFor | null>(null)
  const [closed, setClosed] = useState<string | null>(null)
  const [release, setRelease] = useState(0)
  const [cover, setCover] = useState<HTMLElement | null>(null)
  const [anchor, setAnchor] = useState<Anchor | null>(null)
  const strip = asPlayer || status !== 'running' ? null : stripOf(fight)
  const taking = strip === 'turn' ? fight!.turn! : null
  const [takenBy, setTakenBy] = useState(taking?.entity)
  const letGo = () => { setSheetFor(null); setClosed(null); setAnchor(null); setPickedToken(null); setRelease(n => n + 1) }
  if (taking?.entity !== takenBy) {
    setTakenBy(taking?.entity)
    letGo()
  }
  if (closed !== null && closed !== pickedToken) setClosed(null)
  // What was opened to spend is spent, so its list is done with.
  if (sheetFor && 'spend' in sheetFor && !taking?.spends.some(s => s.id === sheetFor.spend && s.left > 0)) setSheetFor(null)
  const tokens = fight?.tokens ?? {}
  const pickedFighter = pickedToken !== null && pickedToken !== closed ? Object.keys(tokens).find(id => tokens[id] === pickedToken) : undefined
  const about: TurnSheetFor | null = !taking || fight!.waiting || aiming.action ? null : sheetFor ?? (pickedFighter === undefined ? null : { fighter: pickedFighter })
  // The GM keeps hold of the token, to mark it or move it.
  const closeSheet = () => { if (isGm && pickedToken !== null && !sheetFor) setClosed(pickedToken); else letGo() }
  const openSheet = (next: TurnSheetFor) => { letGo(); setSheetFor(next) }
  const spot = about ? { tokens: [taking!.entity, ...('fighter' in about ? [about.fighter] : [])].flatMap(id => tokens[id] ?? []), lid: small ? cover : null, ...(small || !('fighter' in about) ? {} : { onAt: setAnchor }) } : undefined
  const facing = asPlayer || taking ? undefined : mapAgainst(moves ?? null, aiming, pickedToken)
  // On a small screen your turn's own bar says what to tap, so nothing lies over the map (VTTER-375).
  const stripAim = small && taking && aiming.action && aim?.onMap ? aim : undefined
  const theAim = combat.aim ?? adding.aim ?? (stripAim ? { ...stripAim, says: null } : aim)
  const turn: TurnLights = {
    ...lights, ...(theAim ? { aim: theAim } : {}), ...(adding.joins ? { joins: adding.joins } : {}), ...(facing ? { against: facing } : {}),
    ...(taking ? { taking: { token: tokens[taking.entity], open: about !== null, release, ...(spot ? { spot } : {}) } } : {}),
  }
  // Enemies the GM is about to put on the map (VTTER-305): the next tap says where. A map taken down ends it.
  const [toPlace, setToPlace] = useState<{ what: Placing; n: number } | null>(null)
  if (toPlace && !table.live?.enemies) setToPlace(null)
  const placing: PlacingHere | null = adding.placing ?? (toPlace && !asPlayer
    ? {
      label: toPlace.what.count > 1 ? `${toPlace.what.count} × ${toPlace.what.name}` : toPlace.what.name,
      onPlace: at => {
        const { type, id, count, join } = toPlace.what
        setToPlace(null)
        void table.change(join ? { fight: enterOf({ foes: [{ id, count }], place: { type, at } }) } : { pieces: { do: 'add', type, id, count, at } })
      },
      onCancel: () => setToPlace(null),
    }
    : null)
  const toRow = (goTo: GoTo, fighters: string[]) => goTo('table', rowFor(tableRows(seen.game, seen.table.live), fighters))
  const others = (goTo: GoTo) => <Others rows={rows} fight={seenFight} onOpen={id => { setWho(id); goTo('sheet') }} />
  const asksRolls = table.live?.fight !== undefined || calls !== undefined
  const diceOf = table.live?.gameSet ?? game.gameSet
  const kinds = diceOf ? tableDice(diceOf) : []
  const hasDice = asksRolls || !diceOf || kinds.length > 0
  const tray: TrayProps | undefined = table.live && !asPlayer && kinds.length > 0
    ? { kinds, pool, onPool, styles: diceStyles, folded, onFold, onThrow: dice => table.change({ dice: { throw: dice } }) }
    : undefined
  const pot = potOf(seen.table.live) ? <PotStack game={seen.game} table={seen.table} /> : undefined
  const seenPrompts = asPlayer ? (status === 'running' ? theirTable.live?.prompts ?? [] : []) : prompts
  return (
    <TableScreen
      top={status !== 'running' || seenFight || seenPrompts.length || pot ? goTo => <><PlayBar game={seen.game} table={seen.table} />{seenFight && (
        <FightBar view={seenFight} live={seen.table.live!} portraits={seen.portraits} picked={pickedToken} onLight={setLit} onRow={id => toRow(goTo, [id])}
          onSheet={id => { setWho(id); goTo('sheet') }} onTap={small && othersOn ? who => toRow(goTo, who) : undefined}
          onLeave={isGm && !asPlayer && running?.joining ? id => leaveFight(seenFight, id, fight => void held.change({ fight })) : undefined}
          pot={pot}
          add={adding.offered && (
            <button
              ref={addButton} type="button" className="account-btn fight-add" aria-label="Add to the fight" aria-expanded={adding.picking !== null} disabled={table.busy}
              onClick={() => { if (adding.picking) return adding.cancel(); setCallOpen(false); setToPlace(null); letGo(); aiming.cancel(); adding.open() }}
            >
              Add
            </button>
          )}
        />
      )}{!seenFight && pot && <div className="fight-bar pot-bar">{pot}</div>}<Prompts prompts={seenPrompts} gm={isGm && !asPlayer} solo={game.solo} /></> : undefined}
      stage={<Stage key={asPlayer ? 'players' : 'own'} {...seen} maps={maps} diceMotion={diceMotion} hand={hand} tray={tray} asPlayer={asPlayer} turn={turn} placing={placing}>
        {adding.picking && !adding.placing && <AddFighters gameSet={running!.gameSet} adding={adding} busy={table.busy} waits={!!fight?.waiting} />}
        {combat.picking && <StartCombat gameSet={running!.gameSet} combat={combat} busy={table.busy} />}
        <div className="fight-ended" role="status">
          {ended && <p className="notice"><b>{ended.text}</b> <button type="button" className="chip" aria-label="Clear how the fight ended" onClick={() => setRead(ended.n)}>×</button></p>}
        </div>
        <div className="stage-view">
          {!picking && (
            <>
              {asPlayer && <span role="status">You see what players see.</span>}
              {combat.offered && (
                <div className="stage-start">
                  <button ref={startButton} type="button" className="account-btn primary" disabled={table.busy} onClick={() => { setCallOpen(false); setToPlace(null); combat.press() }}>Start combat</button>
                  {combat.hasScene && <button type="button" className="account-btn stage-who" aria-label="Choose who" title="Choose who" disabled={table.busy} onClick={() => { setCallOpen(false); setToPlace(null); combat.choose() }}><span aria-hidden="true">▾</span></button>}
                </div>
              )}
              {canEnd && (
                <button type="button" className="account-btn" disabled={table.busy} onClick={() => {
                  if (running!.fight!.over || window.confirm('End combat now? Everyone\'s values stay as they are.')) void table.change({ fight: { do: 'end' } })
                }}>
                  End combat
                </button>
              )}
              {canCall && <button ref={callButton} type="button" className="account-btn primary" aria-expanded={callShown} onClick={() => setCallOpen(!callShown)}>Call a check</button>}
            </>
          )}
          <PeopleButton game={seen.game} table={seen.table} faces={faces} portraits={seen.portraits} asked={promptKey} />
          {!picking && (
            <>
              {!small && rows.length > 0 && <OthersToggle on={othersOn} onChange={setOthersOn} />}
              {isGm && !game.solo && !hand && <button type="button" className="account-btn" onClick={() => setChecking(!asPlayer)}>{asPlayer ? 'Back to your view' : 'Players\' view'}</button>}
            </>
          )}
        </div>
        {callShown && !picking && <CallCheck game={game} view={running!} busy={table.busy} change={table.change} onRoll={roll => void table.change(roll.change)} onClose={() => { setCallOpen(false); callButton.current?.focus() }} />}
        {running && !asPlayer && !hand && <CheckPrompts view={running} own={own} busy={table.busy} change={table.change} onRoll={rollCheck} />}
        {running && !asPlayer && !hand && !prompt && !calls?.helps.length && <RestPrompt view={running} own={own} busy={table.busy} change={table.change} />}
      </Stage>}
      beside={othersOn && rows.length > 0 ? others : undefined}
      people={peopleOn && people.length > 0
        ? goTo => <People people={people} faces={faces} seats={(table.live?.characters ?? []).map(c => c.characterId)} onOpen={id => { setWho(id); goTo('sheet') }} />
        : undefined}
      clearStage={hand?.key ?? (placing ? `placing ${toPlace?.n ?? 'who joins'}` : prompt ? `asked ${prompt.n}` : calls?.helps[0] ? `help ${calls.helps[0].n}` : restFor !== undefined ? `rest ${restFor}` : about ? `turn ${JSON.stringify(about)}` : aim?.onMap ? `aim ${aiming.action?.action ?? 'where they go'}` : callShown ? 'a call' : picking ? 'who fights' : undefined)}
      unread={unread}
      panels={{
        sheet: open => <><PlaySheet game={game} table={table} open={open} who={who} onWho={setWho} faces={faces} running={!!running} byHand={byHand && diceMotion} onRoll={rollCheck} />{running && <SheetRests view={running} own={own} busy={table.busy} change={table.change} />}<MyCharacter game={game} onChange={onChange} /></>,
        chat: open => <TableLog gameId={game.id} isGm={isGm} tick={table.logTick} open={open} onUnread={setUnread} />,
        // A game with no dice of its own that never asks for a roll has no such tab.
        dice: hasDice ? () => table.live && (
          <TableDice
            kinds={kinds} styles={diceStyles} onStyles={s => { setDiceStyles(s); saveStyles(s) }} motion={diceMotion} onMotion={setDiceMotion}
            byHand={byHand} onByHand={setByHand} asks={asksRolls} fights={table.live.fight !== undefined}
            auto={isGm && !own ? undefined : table.live.autoRoll} onAuto={auto => void table.change({ rolling: { auto } })}
            autoDraw={own ? table.live.autoDraw : undefined} onAutoDraw={draw => void table.change({ rolling: { draw } })}
          />
        ) : undefined,
        table: (_, goTo) => (
          <TablePanel
            game={seen.game} table={seen.table} faces={faces} portraits={seen.portraits} holds={small && othersOn} mapName={mapName}
            onOpen={id => { setWho(id); goTo('sheet') }}
          >
            {small && rows.length > 0 && <OthersToggle on={othersOn} onChange={setOthersOn} />}
            {people.length > 0 && <PeopleToggle on={peopleOn} onChange={setPeopleOn} />}
          </TablePanel>
        ),
        gm: isGm ? () => (
          <GmPanel
            game={game} table={table} held={held} portraits={portraits} mapName={mapName}
            endFirst={endFirst} onEndFirst={setEndFirst} onMove={onMove} onRoll={roll => void table.change(roll.change)}
            onPlace={what => { setChecking(false); combat.cancel(); adding.cancel(); setToPlace(p => ({ what, n: (p?.n ?? 0) + 1 })) }}
          />
        ) : undefined,
      }}
      bottom={has.fight || has.tokens ? {
        summary: <HandPeek view={fight ?? null} own={own}>{has.tokens && <TokenPeek game={game} table={table} />}</HandPeek>,
        content: (
          <>
            <Hand view={fight ?? null} table={held} own={own} byHand={throwsOwn}>{has.tokens && <TokenStacks game={game} table={held} fight={fight} aiming={aiming} />}</Hand>
            {moves && !taking && <FightMoves view={moves} table={held} byHand={throwsOwn} aim={aiming} offMap={aim?.offMap} listed={!(small && strip)} />}
          </>
        ),
      } : undefined}
      strip={moves && (taking || (small && strip)) ? (
        <>
          <TurnStrip
            view={moves} busy={held.busy} send={sendMove} own={own} aiming={aiming} offMap={aim?.offMap} aim={stripAim} onMap={taking !== null && tokens[taking.entity] !== undefined}
            onOpen={openSheet}
          />
          {about && (
            <TurnSheet
              view={moves} live={table.live!} about={about} busy={held.busy} send={sendMove} own={own} aiming={aiming} portraits={portraits}
              anchor={!small && 'fighter' in about && anchor ? anchor : undefined} onCover={setCover} onOpen={openSheet} onClose={closeSheet} onDone={letGo}
            />
          )}
        </>
      ) : undefined}
      whole={taking !== null}
    />
  )
}

/** What a member brought to the table. Read-only for everyone: only the owner can change it, below. */
function CharacterLine({ member }: { member: GameMember }) {
  if (!member.character) return <span className="muted">No character yet</span>
  const h = member.character
  return <span className="muted">{h.name} · level {h.level} {characterLine(h)}</span>
}

/**
 * The signed-in member picks one of their own characters (VTTER-77). The API takes the player from the
 * token, so this can only ever change your own character.
 */
export function MyCharacter({ game, onChange }: { game: Game; onChange: (g: Game) => void }) {
  const characters = useLoad(charactersApi.list)
  const mine = game.members.find(m => m.mine)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!mine) return null

  function pick(characterId: string) {
    setBusy(true)
    setError(null)
    void (async () => {
      try {
        if (characterId === '') {
          onChange(await gamesApi.clearCharacter(game.id))
          return
        }
        // The character list is offline-capable (VTTER-56), so it can include a character the API has never
        // seen. Upload anything pending first, or the Game would reject an id that isn't there yet.
        await characterRepository().flush()
        onChange(await gamesApi.setCharacter(game.id, characterId))
      } catch (e) {
        const err = e as ApiError
        setError(err.status === 404
          ? "That character hasn't finished syncing yet. Wait for it to save, then try again."
          : err.message)
      } finally {
        setBusy(false)
      }
    })()
  }

  const all: CharacterSummary[] = characters.state.status === 'ready' ? characters.state.data : []
  // A character who died or was lost can't be brought to a Game; the API refuses it too (VTTER-159).
  const list = all.filter(inPlay)

  return (
    <section className="panel" aria-labelledby="my-character-title">
      <h2 id="my-character-title">Your character</h2>
      {characters.state.status === 'error'
        ? <p className="notice error" role="alert">Couldn't load your characters. {characters.state.message}</p>
        : list.length === 0 && !mine.character && characters.state.status === 'ready'
          ? (
            <>
              <p className="muted">
                {all.length === 0 ? 'You have no characters yet.' : 'None of your characters is still in play.'}{' '}
                <Link to="/characters/new">Create one</Link> to bring it to this Game.
              </p>
              {/* The copy joins the list before it is brought, so if bringing it fails it is there to pick. */}
              <PremadeCharacters gameSet={game.gameSet ?? DEFAULT_GAME_SET} open disabled={busy} onCreated={h => { characters.set([...all, h]); pick(h.id) }} />
            </>
          )
          : (
            <label className="field">
              <span>Bring a character to this Game</span>
              <select
                value={mine.character?.id ?? ''} disabled={busy || characters.state.status === 'loading'}
                onChange={e => pick(e.target.value)}
              >
                <option value="">No character</option>
                {/* A character deleted after being chosen is gone from this list, so keep the slot selectable. */}
                {mine.character && !list.some(h => h.id === mine.character!.id) && (
                  <option value={mine.character.id}>
                    {mine.character.name} ({all.some(h => h.id === mine.character!.id) ? 'no longer in play' : 'deleted'})
                  </option>
                )}
                {list.map(h => (
                  <option key={h.id} value={h.id}>{h.name} — level {h.level} {characterLine(h)}</option>
                ))}
              </select>
              <small className="muted">Only you can change this. The rest of the table sees it read-only.</small>
            </label>
          )}
      {error && <p className="notice error" role="alert">{error}</p>}
    </section>
  )
}

/**
 * The GM picks someone from their friends list (VTTER-73). It calls the same invite as typing a player ID,
 * so a friend is added right away: there is no pending state, and the picker is a convenience, not consent.
 */
export function InviteFriend({ members, busy, onInvite }: { members: GameMember[]; busy: boolean; onInvite: (playerId: string) => void }) {
  const friends = useLoad(friendsApi.list)
  const [picked, setPicked] = useState('')
  // A failed friends load just hides the picker: typing a player ID above still works.
  if (friends.state.status !== 'ready') return null
  const options = invitable(friends.state.data.friends, members)
  if (friends.state.data.friends.length === 0) {
    return <p className="muted">Add friends on your <Link to="/friends">Friends</Link> page to invite them from a list.</p>
  }
  return (
    <form className="form" onSubmit={e => { e.preventDefault(); if (picked) { onInvite(picked); setPicked('') } }}>
      <label className="field">
        <span>Invite a friend</span>
        <select value={picked} disabled={busy || options.length === 0} onChange={e => setPicked(e.target.value)}>
          <option value="">{options.length === 0 ? 'All your friends are at the table' : 'Pick a friend'}</option>
          {options.map(f => <option key={f.playerId} value={f.playerId}>{personName(f)} · {f.playerId}</option>)}
        </select>
      </label>
      <div className="form-actions">
        <button type="submit" className="account-btn primary" disabled={busy || picked === ''}>Invite friend</button>
      </div>
    </form>
  )
}

/** Everything about a Game that isn't play: who is in it, inviting people, who may join, its name, and deleting it. */
export function GameSettings({ game, myPlayerId, fighting = false, onChange, onGone }: {
  game: Game; myPlayerId: string; /** A fight is under way, so its settings can't change. */ fighting?: boolean; onChange: (g: Game) => void; onGone: () => void
}) {
  const isGm = game.role === 'gm'
  const [name, setName] = useState(game.name)
  const [invite, setInvite] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await work()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const save = (patch: Partial<GameDraft>) => run(async () => onChange(await gamesApi.save(game.id, draftOf(game, patch))))

  function onInvite(e: FormEvent) {
    e.preventDefault()
    const id = cleanPlayerId(invite)
    if (!id) return setError(`That is not a player ID. They look like ${PLAYER_ID_EXAMPLE}.`)
    void run(async () => {
      onChange(await gamesApi.addMember(game.id, id))
      setInvite('')
    })
  }

  const link = gameLink(window.location.origin, game.id)
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard blocked: the link is selectable on screen.
    }
  }

  const warning = partyWarning(game.members, game.gameSet)

  return (
    <>
      <header>
        <p className="eyebrow">{game.solo ? 'Solo Game' : isGm ? 'Game · you are the Game Master' : 'Game · you are a player'}</p>
        <h1>{game.name}: settings</h1>
        <p><Link to={pathFor({ name: 'game', id: game.id })} className="account-btn">Back to the table</Link></p>
      </header>

      {!game.solo && (
        <section className="panel" aria-labelledby="table-title">
          <h2 id="table-title">At the table</h2>
          <ul className="rows">
            {game.members.map(m => (
              <li key={m.playerId || m.displayName} className="row">
                <span className="friend-line">
                  <PresenceDot online={!!m.online} />
                  <b>{memberName(m)}</b>
                  {m.online && !m.mine && <span className="muted">here now</span>}
                </span>
                <span className="muted">{m.role === 'gm' ? 'Game Master' : 'Player'} · {m.playerId}</span>
                <CharacterLine member={m} />
                {m.role === 'player' && (isGm || m.playerId === myPlayerId) && (
                  <span className="row-actions">
                    <button
                      type="button" className="account-btn" disabled={busy}
                      onClick={() => void run(async () => {
                        await gamesApi.removeMember(game.id, m.playerId)
                        if (m.playerId === myPlayerId) onGone()
                        else onChange(await gamesApi.get(game.id))
                      })}
                    >
                      {m.playerId === myPlayerId ? 'Leave' : 'Remove'}
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
          {warning && <p className="notice" role="status">{warning}</p>}
          <p className="fine">Up to {GAME_LIMITS.maxMembers} people can join one Game.</p>
        </section>
      )}

      {(!isGm || game.solo) && <GameSettingLines game={game} />}

      {isGm && !game.solo && (
        <section className="panel" aria-labelledby="gm-title">
          <h2 id="gm-title">Game Master</h2>
          <form className="form" onSubmit={e => { e.preventDefault(); void save({ name: name.trim() || game.name }) }}>
            <label className="field">
              <span>Game name</span>
              <input value={name} maxLength={GAME_LIMITS.nameMax} onChange={e => setName(e.target.value)} />
            </label>
            <div className="form-actions">
              <button type="submit" className="account-btn" disabled={busy || name.trim() === game.name || name.trim() === ''}>Save name</button>
            </div>
          </form>

          <GameSettingFields
            gameSet={game.gameSet} values={settingValues(game, game.gameSet)} disabled={busy}
            note={fighting ? 'A fight is under way. You can change this once it ends.' : undefined}
            onChange={settings => void save({ settings })}
          />

          <form className="form" onSubmit={onInvite}>
            <label className="field">
              <span>Invite a player</span>
              <input value={invite} placeholder={PLAYER_ID_EXAMPLE} autoComplete="off" onChange={e => setInvite(e.target.value)} />
              <small className="muted">Ask them for the player ID on their Profile page. They are added right away.</small>
            </label>
            <div className="form-actions">
              <button type="submit" className="account-btn primary" disabled={busy || invite.trim() === ''}>Invite</button>
            </div>
          </form>

          <InviteFriend
            members={game.members} busy={busy}
            onInvite={playerId => void run(async () => onChange(await gamesApi.addMember(game.id, playerId)))}
          />

          <label className="check">
            <input
              type="checkbox" checked={game.visibility === 'public'} disabled={busy}
              onChange={e => void save({ visibility: e.target.checked ? 'public' : 'private' })}
            />
            <span>Public: anyone with the link can join</span>
          </label>
          {game.visibility === 'public' && (
            <>
              <div className="id-row">
                <code className="player-id">{link}</code>
                <button type="button" className="account-btn" onClick={() => void copyLink()}>{copied ? 'Copied' : 'Copy'}</button>
              </div>
              {/* Listing is a second, separate opt-in (VTTER-76): a public Game stays link-only until the GM asks for it. */}
              <label className="check">
                <input
                  type="checkbox" checked={game.listed} disabled={busy}
                  onChange={e => void save({ listed: e.target.checked })}
                />
                <span>List it on <Link to="/games">Browse games</Link> so anyone can find it</span>
              </label>
            </>
          )}
          <p className="muted">
            Private Games can only be joined by invitation. A public Game can be joined with its link;
            listing it as well puts it on the public browse list.
          </p>
        </section>
      )}

      {isGm && (
        <p>
          <button
            type="button" className="account-btn danger" disabled={busy}
            onClick={() => {
              if (window.confirm(`Delete “${game.name}”? Everyone in it loses access.`)) {
                void run(async () => { await gamesApi.remove(game.id); onGone() })
              }
            }}
          >
            Delete Game
          </button>
        </p>
      )}

      {error && <p className="notice error" role="alert">{error}</p>}
    </>
  )
}

function GameScreen({ auth, settings, game, myPlayerId, onChange, onGone }: {
  auth: Auth; settings: boolean; game: Game; myPlayerId: string; onChange: (g: Game) => void; onGone: () => void
}) {
  const isGm = game.role === 'gm'

  // Tell the table this player is here, and keep the dots current (VTTER-73).
  usePresence(game.id, online => onChange({ ...game, members: withOnline(game.members, online) }))

  // The live table (VTTER-87). When the Game itself changes (someone joins, leaves or picks a character), read it again; a 404
  // then means this player was removed or the Game was deleted.
  const table = useLiveTable(game.id, () => {
    gamesApi.get(game.id).then(onChange).catch(e => { if (e instanceof ApiError && e.status === 404) onGone() })
  })

  // The GM's maps, to put one on the stage and to name a scene's map (VTTER-222), and the built-in ones, which go up only
  // with a scene that uses them (VTTER-225). Only those made for this Game's GameSet (VTTER-141).
  const myMaps = useLoad(() => (isGm ? mapsApi.list().then(mapChoices) : Promise.resolve(null)), [isGm])
  const maps = myMaps.state.status === 'ready' ? myMaps.state.data?.filter(m => m.gameSet === (game.gameSet ?? DEFAULT_GAME_SET)) ?? null : null

  if (settings) {
    return (
      <Shell auth={auth} gameSet={game.gameSet ?? DEFAULT_GAME_SET}>
        <GameSettings game={game} myPlayerId={myPlayerId} fighting={!!table.live?.fight && !table.live.fight.over} onChange={onChange} onGone={onGone} />
      </Shell>
    )
  }
  return (
    <Shell
      auth={auth}
      gameSet={game.gameSet ?? DEFAULT_GAME_SET}
      bar={(
        <div className="table-bar">
          <h1>{game.name}</h1>
          <RulesButton />
          <Link to={pathFor({ name: 'gameSettings', id: game.id })} className="account-btn"><span className="game-word">Game </span><span className="settings-word">settings</span></Link>
        </div>
      )}
    >
      <PlayView game={game} table={table} maps={maps} onChange={onChange} />
    </Shell>
  )
}

function Outsider({ id, onJoined }: { id: string; onJoined: () => void }) {
  const [state, setState] = useState<'idle' | 'joining' | 'refused'>('idle')
  const [message, setMessage] = useState('')

  async function join() {
    setState('joining')
    try {
      const me = await profileApi.get()
      await gamesApi.addMember(id, me.playerId)
      onJoined()
    } catch (e) {
      setMessage(e instanceof ApiError && e.status === 404 ? 'That Game is private or no longer exists.' : (e as Error).message)
      setState('refused')
    }
  }

  return (
    <section className="panel">
      <h2>Join this Game?</h2>
      <p className="muted">You are not in this Game yet. If it is public, you can join it now.</p>
      <p>
        <button type="button" className="account-btn primary" disabled={state === 'joining'} onClick={() => void join()}>
          {state === 'joining' ? 'Joining…' : 'Join Game'}
        </button>
      </p>
      {state === 'refused' && <p className="notice error" role="alert">{message}</p>}
    </section>
  )
}

export default function GamePage({ auth, id, settings = false }: { auth: Auth; id: string; settings?: boolean }) {
  const found = useLoad(() => load(id), [id])
  const profile = useLoad(profileApi.get)

  if (found.state.status === 'ready' && profile.state.status === 'ready' && found.state.data.kind === 'game') {
    return (
      <GameScreen
        auth={auth}
        settings={settings}
        game={found.state.data.game}
        myPlayerId={profile.state.data.playerId}
        onChange={game => found.set({ kind: 'game', game })}
        onGone={() => navigate('/')}
      />
    )
  }
  return (
    <Shell auth={auth}>
      {found.state.status !== 'ready' || profile.state.status !== 'ready'
        ? <LoadState state={found.state.status !== 'ready' ? found.state : (profile.state as { status: 'loading' } | { status: 'error'; message: string })} reload={() => { found.reload(); profile.reload() }} what="the Game" />
        : <Outsider id={id} onJoined={found.reload} />}
      <p><Link to="/" className="account-btn">Back to Home</Link></p>
    </Shell>
  )
}
