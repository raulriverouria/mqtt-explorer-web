import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { useThemeStore, applyTheme } from './store/themeStore'
// Fuentes servidas por la propia app: sin peticiones a terceros
import '@fontsource/inter/300.css'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import './index.css'

// Apply initial theme before React mounts to prevent flickering
applyTheme(useThemeStore.getState().themeMode)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
