/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_AUTH_DOMAIN?: string
  readonly VITE_AUTH_CLIENT_ID?: string
  readonly VITE_API_URL?: string
  readonly VITE_AUTH_PROVIDERS?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** Each GameSet's rulebook, built from rules/ by app/build/rulebooks.ts (VTTER-315). */
declare module 'virtual:rulebooks' {
  const books: Record<string, () => Promise<{ default: import('../../tools/importer/src/gameset/rulebook.ts').Rulebook }>>
  export default books
}
