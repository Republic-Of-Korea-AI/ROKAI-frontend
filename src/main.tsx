import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import './styles.css'
import App from './App'
import type { InitialPage } from './seo/types'
import { readRoute } from './seo/routes'
import { registerServiceWorker } from './pwa/register'
import { clearPushDevice } from './pwa/push'

const data = document.getElementById('rokai-initial')
let initial: InitialPage | undefined = data?.textContent ? JSON.parse(data.textContent) : undefined
const root = document.getElementById('root')!
let hydrate = !!initial
if (initial?.staticShell) {
  // Pages serves directories with a trailing slash and dynamic paths through 404.html.
  // Keep clean history URLs, query parameters and OAuth results without a hash router.
  let pathname = window.location.pathname.replace(/\/+$/, '') || '/'
  if (pathname === '/following') pathname = '/boards/friends'
  const url = pathname + window.location.search
  if (window.location.pathname !== pathname) {
    window.history.replaceState(null, '', url + window.location.hash)
  }
  hydrate = initial.url === url
  initial = { ...initial, url, status: readRoute(url).notFound ? 404 : 200 }
}
const app = (
  <StrictMode>
    <App initial={initial} />
  </StrictMode>
)
if (hydrate) hydrateRoot(root, app)
else createRoot(root).render(app)
registerServiceWorker()
window.addEventListener('rokai-session-invalid', () => {
  void clearPushDevice().catch(() => {})
})
