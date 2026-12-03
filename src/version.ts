// Versión que se muestra junto al título: "v.AAAAMMDD".
//
// En la imagen Docker la fecha es la del día en que se construye: la pone el
// Dockerfile en VITE_BUILD_DATE. Fuera de Docker (npm run dev / build) se usa
// MANUAL_DATE, la fecha del último cambio en el código.
const MANUAL_DATE = '20261203'

export const APP_VERSION = `v.${import.meta.env.VITE_BUILD_DATE || MANUAL_DATE}`
