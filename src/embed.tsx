// Entry point for the embeddable IIFE bundle (npm run build:embed).
// A Cascade CMS page includes the emitted CSS + JS and provides:
//   <div id="tidewatch-dashboard"></div>
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import App from './App.tsx'

function mount() {
  const host = document.getElementById('tidewatch-dashboard')
  if (!host) {
    console.warn('Tidewatch dashboard: no #tidewatch-dashboard element found')
    return
  }
  host.classList.add('twd-root')
  createRoot(host).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount)
} else {
  mount()
}
