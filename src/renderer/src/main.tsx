import './assets/main.css'
import './assets/motion.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { Backdrop } from './components/Backdrop'
import { startLook } from './look/look'
import { savedLanguage } from './utils/preferences'
import { setLang } from '../../shared/i18n'

setLang(savedLanguage())
startLook()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Backdrop />
    <App />
  </StrictMode>
)
