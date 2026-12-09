import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { EventGrid, Page, SkeletonGrid } from '../components'
import { useAuth, usePageTitle } from '../hooks'

const FEATURES = [
  { icon: '⌕', title: 'Search the way you talk', text: 'Describe the vibe — “beginner-friendly AI meetup” — and semantic search finds events that match the meaning, not just the words.' },
  { icon: '✦', title: 'Recommendations that learn', text: 'Every view, save and sign-up shapes a personal taste profile, so your home feed gets sharper the more you explore.' },
  { icon: '◎', title: 'Built for organisers', text: 'Publishers draft, polish and publish events in a dedicated studio, then watch the community show up.' },
]

export default function Landing() {
  usePageTitle('')
  const { user } = useAuth()
  const [events, setEvents] = useState(null)
  useEffect(() => {
    let active = true
    api.get('/events', { params: { upcoming: true, page_size: 3 } })
      .then(({ data }) => { if (active) setEvents(data) })
      .catch(() => { if (active) setEvents([]) })
    return () => { active = false }
  }, [])

  return <Page>
    <section className="landing">
      <div className="landing-copy">
        <span className="eyebrow">THE WORLD IS FULL OF MOMENTS</span>
        <h1>Meet your next<br /><em>favorite thing.</em></h1>
        <p>EventSphere makes it easier to find meaningful events, communities, and experiences tailored to you.</p>
        <div className="hero-actions">
          <Link className="button" to="/explore">Start exploring →</Link>
          {user ? <Link className="button ghost" to="/home">Go to your feed</Link> : <Link className="button ghost" to="/register">Create free account</Link>}
        </div>
      </div>
      <div className="landing-art" aria-hidden="true">
        <div className="orb orb-lime"><strong>∞</strong><span>moments</span></div>
        <div className="orb orb-orange" />
        <div className="orb orb-violet" />
      </div>
    </section>

    <section className="feature-grid" aria-label="Why EventSphere">
      {FEATURES.map((feature) => <article className="feature" key={feature.title}>
        <span className="feature-icon" aria-hidden="true">{feature.icon}</span>
        <h2>{feature.title}</h2>
        <p>{feature.text}</p>
      </article>)}
    </section>

    <section className="section">
      <div className="section-heading"><div><span className="eyebrow">HAPPENING SOON</span><h2>Fresh on EventSphere</h2></div><Link to="/explore">See all events →</Link></div>
      {events === null ? <SkeletonGrid /> : <EventGrid events={events} emptyTitle="No upcoming events yet" empty="Publishers are warming up. Check back soon." />}
    </section>
  </Page>
}
