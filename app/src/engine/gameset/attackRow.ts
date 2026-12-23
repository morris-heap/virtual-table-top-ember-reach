// On its own, so the Game page can match a sheet's line to a fight's row without loading the table engine (VTTER-261).
/** The row one of a sheet's attacks gets: its character and its place on the sheet. */
export const lineRow = (character: string, at: number) => `${character}-${at + 1}`
