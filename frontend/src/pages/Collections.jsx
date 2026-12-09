import { Link } from 'react-router-dom'
import { CollectionsError, EventGrid, Page, SkeletonGrid } from '../components'
import { isPastEvent } from '../eventUtils'
import { useEventCollections, usePageTitle } from '../hooks'

const COPY = {
  saved: { eyebrow: 'YOUR COLLECTION', title: 'Saved events.', emptyTitle: 'Nothing saved yet', empty: 'Tap the ♡ on any event to keep it here for later.' },
  registered: { eyebrow: 'YOUR PLANS', title: 'Events you’re interested in.', emptyTitle: 'No plans yet', empty: 'Register interest in an event and it will show up here.' },
}

export default function Collections({ collection }) {
  const copy = COPY[collection]
  usePageTitle(collection === 'saved' ? 'Saved' : 'Interested')
  const { savedEvents, registeredEvents, collectionsLoading, collectionsError } = useEventCollections()
  const events = collection === 'saved' ? savedEvents : registeredEvents
  const upcoming = events.filter((event) => !isPastEvent(event)).sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time))
  const past = events.filter((event) => isPastEvent(event))

  return <Page>
    <div className="page-heading"><div><span className="eyebrow">{copy.eyebrow}</span><h1>{copy.title}</h1></div>{!collectionsLoading && <span className="event-count">{events.length} {events.length === 1 ? 'event' : 'events'}</span>}</div>
    <CollectionsError />
    {collectionsLoading ? <SkeletonGrid /> : !collectionsError && <>
      <EventGrid events={upcoming} emptyTitle={copy.emptyTitle} empty={copy.empty} emptyAction={<Link className="button ghost" to="/explore">Find events</Link>} />
      {past.length > 0 && <section className="section"><div className="section-heading"><h2>Past events</h2></div><EventGrid events={past} /></section>}
    </>}
  </Page>
}
