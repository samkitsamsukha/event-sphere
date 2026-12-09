import { Link } from 'react-router-dom'
import { Page } from '../components'
import { usePageTitle } from '../hooks'

export default function NotFound() {
  usePageTitle('Page not found')
  return <Page>
    <div className="not-found">
      <span className="eyebrow">404 · LOST IN THE CROWD</span>
      <h1>This page wandered<br /><em>off the map.</em></h1>
      <p className="muted">The link may be broken, or the page may have moved.</p>
      <div className="hero-actions"><Link className="button" to="/explore">Explore events →</Link><Link className="button ghost" to="/">Go home</Link></div>
    </div>
  </Page>
}
