/** The data source manifest (`data-sources.json`) and the rules the importer enforces on it. See README.md. */

export interface Source {
  id: string
  name: string
  status: string
  license: string
  attribution?: string | null
  url?: string | null
  reason?: string
  conditions?: string[]
  aiTraining?: string
}

export interface Manifest {
  sources: Source[]
}

/** The importer won't use this source or this run. The message says why. */
export class Refusal extends Error {
  override name = 'Refusal'
}

const filled = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''

export function parseManifest(text: string): Manifest {
  const data = JSON.parse(text) as { sources?: unknown } | null
  if (!Array.isArray(data?.sources)) throw new Refusal('The manifest has no list of sources')
  return { sources: data.sources as Source[] }
}

/** The listed source with this id, if the importer may use it. Otherwise throws a Refusal. */
export function approvedSource(manifest: Manifest, id: string): Source {
  const matches = manifest.sources.filter((source) => source?.id === id)
  if (matches.length === 0) throw new Refusal(`Source "${id}" is not listed in data-sources.json`)
  if (matches.length > 1) throw new Refusal(`Source "${id}" is listed more than once in data-sources.json`)
  const source = matches[0]!
  // The id names the output folder.
  if (!/^[a-z0-9][a-z0-9.-]*$/.test(source.id)) throw new Refusal(`Source id "${id}" is not a safe folder name`)
  if (source.status !== 'approved') {
    const reason = source.reason ? `: ${source.reason}` : ''
    throw new Refusal(`Source "${id}" is "${source.status}", not "approved"${reason}`)
  }
  if (!filled(source.attribution)) {
    throw new Refusal(`Source "${id}" has no attribution. Copy the publisher's exact credit text into the manifest first`)
  }
  if (!filled(source.license)) throw new Refusal(`Source "${id}" has no license`)
  return source
}
