import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// No <StrictMode>: LAM_WebRender's GaussianSplatRenderer is an app-lifetime
// singleton that doesn't survive StrictMode's dev-only double-mount (the scene
// gets disposed between the two mounts → "Scene disposed", blank canvas).
// Production never double-mounts, so this only affects dev.
createRoot(document.getElementById('root')!).render(<App />)
