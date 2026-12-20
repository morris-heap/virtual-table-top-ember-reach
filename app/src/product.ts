// The product itself, not a game (VTTER-249): its name, and the names it gives its own things, from data/app.json.
// Shared code reads them here so it names no game (GameSet guard). Pure.
import app from '../../data/app.json'

/** What the app is called. */
export const PRODUCT_NAME: string = app.name

/** Where the app's source code is. */
export const REPOSITORY: string = app.repository

/** The GameSets with a one-device slice (`/slice/<id>`, VTTER-133). */
export const SLICE_GAMESETS: string[] = app.slices

/** A key in the browser's storage, or an event name: `<slug>.<name>`. The slug never changes, so stored values stay found. */
export const storageKey = (name: string, separator = '.') => `${app.slug}${separator}${name}`

/** A player ID as the API accepts it (api/src/profile.ts): the prefix, a dash, 5 or 6 characters with no 0 O 1 I L. */
export const PLAYER_ID = new RegExp(`^${app.playerIdPrefix}-[A-HJKMNP-Z2-9]{5,6}$`)

/** What a player ID looks like, for hints and placeholders. */
export const PLAYER_ID_EXAMPLE = `${app.playerIdPrefix}-7K2Q9F`
