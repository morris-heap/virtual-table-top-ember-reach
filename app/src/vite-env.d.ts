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

/** The commit this build was made from, short (vite.config.ts). */
declare const __APP_VERSION__: string

/** Each GameSet's books by `<GameSet>/<book>`, built by app/vite/books.ts (VTTER-315). */
declare module 'virtual:books' {
  const books: Record<string, () => Promise<{ default: import('../../tools/importer/src/gameset/books.ts').Book }>>
  export default books
}
