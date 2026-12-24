import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import './styles.css'
import App from './App'
import type { InitialPage } from './seo/types'

const data = document.getElementById('rokai-initial')
const initial: InitialPage | undefined = data?.textContent
  ? JSON.parse(data.textContent)
  : undefined
const root = document.getElementById('root')!
const app = (
  <StrictMode>
    <App initial={initial} />
  </StrictMode>
)
if (initial) hydrateRoot(root, app)
else createRoot(root).render(app)
