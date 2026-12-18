import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/plus-jakarta-sans/latin-400.css'
import '@fontsource/plus-jakarta-sans/latin-500.css'
import '@fontsource/plus-jakarta-sans/latin-600.css'
import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import { guardHistory } from './app/leaveGuard.js'
import { App } from './app/App.jsx'
import { AppRouter } from './app/AppRouter.jsx'
import { startSerifFonts } from './app/serifFonts.js'
import './styles/tokens.css'
import './styles/base.css'
import './styles/paper.css'
import './styles/components.css'
import './styles/layout.css'
import './styles/ink-cut.css'

window.addEventListener('popstate', guardHistory, true)
const root = document.getElementById('root')
startSerifFonts(root)
createRoot(root).render(
  <StrictMode>
    <AppRouter>
      <App />
    </AppRouter>
  </StrictMode>,
)
document.documentElement.classList.add('is-loaded')
