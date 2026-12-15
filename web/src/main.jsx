import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource/plus-jakarta-sans/latin-400.css'
import '@fontsource/plus-jakarta-sans/latin-500.css'
import '@fontsource/plus-jakarta-sans/latin-600.css'
import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import { guardNoteHistory } from './app/noteNavigation.js'
import { App } from './app/App.jsx'
import { startSerifFonts } from './app/serifFonts.js'
import './styles/tokens.css'
import './styles/base.css'
import './styles/paper.css'
import './styles/components.css'
import './styles/layout.css'
import './styles/ink-cut.css'

window.addEventListener('popstate', guardNoteHistory, true)
const root = document.getElementById('root')
startSerifFonts(root)
createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
document.documentElement.classList.add('is-loaded')
