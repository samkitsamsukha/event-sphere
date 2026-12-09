import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { CollectionsError, ErrorState, EventGrid, Page, SkeletonGrid, StatTile } from '../components'
import { getErrorMessage } from '../eventUtils'
import { useAuth, useEventCollections, usePageTitle } from '../hooks'

function greeting(date = new Date()) {
  const hour = date.getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

function Section({ eyebrow, title, action, children }) {
  return <section className="section">
    <div className="section-heading"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2>{title}</h2></div>{action}</div>
    {children}
  </section>
}

export default function Home() {
  usePageTitle('Your feed')
  const { user } = useAuth()
  const { savedEvents, registeredEvents } = useEventCollections()
  const [feed, setFeed] = useState({ loading: true, recommended: [], upcoming: [], recommendationError: '', upcomingError: '' })
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    Promise.allSettled([
      api.get('/recommendations', { params: { limit: 6 } }),
      api.get('/events', { params: { upcoming: true, page_size: 6 } }),
    ]).then(([recommendations, upcoming]) => {
      if (!active) return
      setFeed({
        loading: false,
        recommended: recommendations.status === 'fulfilled' ? recommendations.value.data : [],
        upcoming: upcoming.status === 'fulfilled' ? upcoming.value.data : [],
        recommendationError: recommendations.status === 'rejected' ? getErrorMessage(recommendations.reason, 'Unable to load recommendations.') : '',
        upcomingError: upcoming.status === 'rejected' ? getErrorMessage(upcoming.reason, 'Unable to load upcoming events.') : '',
      })
    })
    return () => { active = false }
  }, [reload])

  const retry = () => { setFeed((current) => ({ ...current, loading: true })); setReload((value) => value + 1) }
  const interestCount = user.interests?.length || 0
  const firstName = user.name.split(' ')[0]

  return <Page>
    <div className="hero-copy">
      <div>
        <span className="eyebrow">YOUR EVENT UNIVERSE</span>
        <h1>{greeting()}, <em>{firstName}.</em></h1>
        <p>Here’s what’s happening around your interests, your city, and what you want to explore next.</p>
        <div className="hero-actions"><Link className="button" to="/explore">Explore events →</Link>{user.role !== 'CUSTOMER' && <Link className="button ghost" to={user.role === 'ADMIN' ? '/admin' : '/publisher'}>{user.role === 'ADMIN' ? 'Open admin' : 'Open studio'}</Link>}</div>
      </div>
      <div className="stat-row">
        <Link to="/saved"><StatTile value={savedEvents.length} label="Saved" tone="lime" /></Link>
        <Link to="/registered"><StatTile value={registeredEvents.length} label="Interested" tone="orange" /></Link>
        <Link to="/profile"><StatTile value={interestCount} label="Interests" tone="violet" /></Link>
      </div>
    </div>
    <CollectionsError />
    {interestCount === 0 && <div className="callout"><div><strong>Teach EventSphere what you love.</strong><span>Pick a few interests and your recommendations will sharpen instantly.</span></div><Link className="button small" to="/profile">Choose interests</Link></div>}

    <Section eyebrow="PICKED FOR YOU" title="Recommended for you">
      {feed.loading ? <SkeletonGrid /> : feed.recommendationError ? <ErrorState message={feed.recommendationError} onRetry={retry} /> : <EventGrid events={feed.recommended} emptyTitle="Warming up your recommendations" empty="Explore a few events or choose interests and we’ll start tailoring this feed." emptyAction={<Link className="button ghost" to="/explore">Start exploring</Link>} />}
    </Section>
    <Section eyebrow="COMING UP" title="Upcoming events" action={<Link to="/explore">See all →</Link>}>
      {feed.loading ? <SkeletonGrid /> : feed.upcomingError ? <ErrorState message={feed.upcomingError} onRetry={retry} /> : <EventGrid events={feed.upcoming} emptyTitle="No upcoming events" empty="Nothing is scheduled yet. Check back soon." />}
    </Section>
  </Page>
}
