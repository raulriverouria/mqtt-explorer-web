/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Fecha de construcción AAAAMMDD; la define el Dockerfile */
  readonly VITE_BUILD_DATE?: string
}
