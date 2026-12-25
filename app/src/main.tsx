import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import Boundary from './Boundary.tsx'
import Toaster from './Toaster.tsx'

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
    // Editing in an open tab still works offline when shell caching is unavailable.
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* The Toaster sits outside, so notifications still show when the screen itself has broken. */}
    <Boundary label="this page" whole>
      <App />
    </Boundary>
    <Toaster />
  </StrictMode>,
)
