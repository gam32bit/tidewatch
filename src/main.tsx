import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import App from './App.tsx'

const host = document.getElementById('tidewatch-dashboard')!
host.classList.add('twd-root')
createRoot(host).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
