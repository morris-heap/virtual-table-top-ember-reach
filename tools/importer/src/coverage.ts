import { propertyPath, typeOf, type Discovery } from './discover.ts'

/** The paths of values in `value` that the catalog doesn't account for. Empty means nothing was missed. */
export function uncovered(value: unknown, catalog: Discovery): string[] {
  const paths = new Set(catalog.properties.map((p) => p.path))
  const maps = new Map(catalog.groups.filter((g) => g.kind === 'map').map((g) => [g.path, new Set(g.keys)]))
  const missing = new Set<string>()

  function walk(path: string, node: unknown): void {
    if (!paths.has(path)) missing.add(path)
    if (Array.isArray(node)) {
      for (const item of node) walk(`${path}[]`, item)
    } else if (typeOf(node) === 'object') {
      const keys = maps.get(`${path}{}`)
      for (const [key, child] of Object.entries(node as object)) {
        walk(keys?.has(key) ? `${path}{}` : propertyPath(path, key), child)
      }
    }
  }

  walk('$', value)
  return [...missing]
}
