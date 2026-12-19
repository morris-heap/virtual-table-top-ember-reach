// Types for guard.mjs, so the API's and the app's TypeScript tests can import it.
export const ROOT: string
export const SCOPE: string[]
export const EXEMPT: RegExp[]
export interface GameSetWords { id: string; words: string[]; ids: string[]; data: string[] }
export function gameSets(root?: string): GameSetWords[]
export function gameWords(root?: string): { word: string; gameSet: string }[]
export function gameIds(root?: string): string[]
export function commonIn(root?: string): Map<string, string[]>
export function idsIn(src: string, ids?: string[]): string[]
export function stripComments(src: string): string
export function wordsIn(src: string, words?: string[]): string[]
export function dataIn(src: string, files?: string[]): string[]
export function inScope(rel: string): boolean
export function scopeFiles(root?: string): string[]
export const ALLOW_PATH: string
export interface AllowEntry { ticket: string; words?: string[]; data?: string[] }
export function readAllow(path?: string): Record<string, AllowEntry>
export function offences(rel: string, src: string, allow?: Record<string, AllowEntry>, words?: string[], files?: string[], ids?: string[], elsewhere?: Map<string, string[]>): { words: string[]; data: string[] }
export function check(root?: string, allow?: Record<string, AllowEntry>): {
  offences: { file: string; words: string[]; data: string[] }[]
  stale: { file: string; words: string[]; data: string[]; gone?: boolean }[]
  bad: { file: string; why: string }[]
}
export function relPath(abs: string, root?: string): string
export const RULE: string
