import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import LampControlApp from './App'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LampControlApp />
  </StrictMode>,
)

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const swUrl = `${import.meta.env.BASE_URL}sw.js`
    void navigator.serviceWorker.register(swUrl)
  })
}
