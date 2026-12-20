/**
 * Publishing a version (docs/object-model/schema.md, "Publishing"): a draft version file holds the header, settings,
 * notes and the GameSet's own rules, and its shared definitions (tools/importer/labels/shared/<id>.json) are copied in,
 * without their labels. A version is whole, so editions and GameSets never share a definition. Only our own work is
 * published, so third-party data never reaches /data.
 */
import { OWN_WORK, sharedDefinition, type SharedFile } from '../rules/records.ts'
import { checkDefinition, type Context, type GameSetDefinition } from './schema.ts'

export interface Published {
  definition?: GameSetDefinition
  problems: string[]
  /** The check's warnings, which don't stop publishing. */
  warnings?: string[]
}

type Obj = Record<string, unknown>
const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * The version file a draft and its GameSet's shared definitions make, or the problems that stop it. `exists` says the
 * version is already published, since a published version never changes.
 */
export function publishVersion(draft: unknown, shared: SharedFile | null, context: Context & { exists: boolean }): Published {
  const problems: string[] = []
  if (!isObject(draft)) return { problems: ['the draft must be an object'] }
  if (shared && shared.license !== OWN_WORK) {
    problems.push(`${shared.sourceId} is not our own work, so it is never published: only labels are kept for it`)
  }
  if (shared && shared.sourceId !== draft.gameSet) problems.push(`the shared definitions are ${shared.sourceId}'s, but the draft is ${String(draft.gameSet)}`)
  if (context.exists) problems.push(`${String(draft.gameSet)} ${String(draft.version)} is already published, and a version never changes: publish a new one`)
  if (problems.length) return { problems }

  const definition: Obj = structuredClone(draft)
  for (const [section, entries] of Object.entries(shared ? sharedDefinition(shared) : {})) {
    if (!isObject(entries)) continue
    const into = isObject(definition[section]) ? definition[section] : {}
    for (const [name, entry] of Object.entries(entries)) {
      if (Object.hasOwn(into, name)) problems.push(`${section}.${name} is in the draft and in the shared definitions: name it once`)
      else into[name] = entry
    }
    definition[section] = into
  }
  if (problems.length) return { problems }
  const checked = checkDefinition(definition, context)
  if (checked.problems.length) return { problems: checked.problems }
  return { definition: definition as GameSetDefinition, problems: [], warnings: checked.warnings }
}
