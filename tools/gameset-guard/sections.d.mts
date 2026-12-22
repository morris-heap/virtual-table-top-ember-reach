/** Types for sections.mjs, which the importer reads (tools/importer/src/gameset/cli.ts). */
export const SECTIONS: string[]
export const POINTER: RegExp
export function gameSetIds(root: string): string[]
export function gather(root: string, id: string): Record<string, unknown>
export function latestVersion(root: string, id: string): Record<string, unknown> | null
export function unpublished(root: string, id: string): string[]
