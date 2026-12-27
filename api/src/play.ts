// Where a Game is in its adventure (VTTER-230, decision 2026-12-15 "a Game moves on"): not started, in a session, paused
// between two, or finished, and the adventures it has played. Pure: it is part of the live state, so every step is numbered
// with it, and the handler decides who may take one.
import type { LiveChangeRequest, LiveState } from './live.ts'

export const PLAY_STATUSES = ['new', 'running', 'paused', 'finished'] as const
export type PlayStatus = (typeof PLAY_STATUSES)[number]

/** An adventure this Game has finished. Its title is kept as it was, so it stays readable once the adventure is gone. */
export interface Played { title: string; startedAt: string | null; endedAt: string }

export interface Play {
  status: PlayStatus
  /** Sessions started in this adventure. */
  session: number
  /** Null before it starts, and for one already under way when Games began to keep it. */
  startedAt: string | null
  /** When the GM last paused it. Absent on one paused before Games kept this (VTTER-320). */
  pausedAt?: string
  /** Oldest first. */
  played: Played[]
}

/** The newest adventures a Game remembers: a bound on the stored item, not a game rule. */
export const KEPT_PLAYED = 50

/** The steps the GM can take, each a route: `/games/:id/live/<step>`. */
export const PLAY_STEPS = ['start', 'pause', 'resume', 'end', 'next'] as const
export type PlayStep = (typeof PLAY_STEPS)[number]
export const isPlayStep = (s: string): s is PlayStep => (PLAY_STEPS as readonly string[]).includes(s)

const FROM: Record<PlayStep, PlayStatus[]> = {
  start: ['new'], pause: ['running'], resume: ['paused'], end: ['running', 'paused'], next: ['new', 'finished'],
}

/** A table saved before Games kept this has characters on it only while its adventure is under way. */
export function playOf(state: Pick<LiveState, 'play' | 'characters'> | null): Play {
  if (state?.play) return state.play
  const under = Object.keys(state?.characters ?? {}).length > 0
  return { status: under ? 'running' : 'new', session: under ? 1 : 0, startedAt: null, played: [] }
}

const STANDING: Record<PlayStatus, string> = {
  new: "The adventure hasn't started yet.",
  running: 'A session is already under way.',
  paused: 'Paused until the Game Master resumes.',
  finished: 'The adventure is over.',
}

/** Why a step can't be taken now, or null. */
export const stepProblem = (play: Play, step: PlayStep): string | null => {
  if (FROM[step].includes(play.status)) return null
  if (step === 'next') return 'End this adventure before you choose the next one.'
  return play.status === 'paused' ? 'No session is under way.' : STANDING[play.status]
}

/** What the GM may set up before an adventure starts or after it ends. Everything else is put back to its start then. */
const SET_UP: LiveChangeRequest['kind'][] = ['stage', 'person', 'slide', 'move', 'show', 'mark', 'pieces', 'openable']

/**
 * Why a change can't be made to the table now, or null. Between sessions the table keeps: only the GM changes it, and a
 * fight, a check or a rest waits. Dice thrown freely change nothing, so anyone may throw them at any time.
 */
export function lockedReason(play: Play, kind: LiveChangeRequest['kind'], gm: boolean): string | null {
  if (play.status === 'running' || kind === 'dice' || kind === 'rolling') return null
  if (!gm) return STANDING[play.status]
  if (play.status === 'paused') return kind === 'fight' || kind === 'check' || kind === 'rest' || kind === 'undo' ? 'Resume the session first.' : null
  return SET_UP.includes(kind) ? null : STANDING[play.status]
}

/** The adventure that ended, added to those the Game has played. */
export const finished = (play: Play, title: string, at: string): Play => ({
  ...play, status: 'finished', played: [...play.played, { title, startedAt: play.startedAt, endedAt: at }].slice(-KEPT_PLAYED),
})

/** What every member sees, built field by field. */
export const playView = (play: Play) => ({
  status: play.status, session: play.session,
  played: play.played.map(p => ({ title: p.title, startedAt: p.startedAt, endedAt: p.endedAt })),
})
