import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { api, recordInteraction } from '../api'
import { CollectionsError, Page } from '../components'
import { buildIcs, formatTimeRange, getDateBadge, getErrorMessage, getSpotsLeft, isPastEvent } from '../eventUtils'
import { useAuth, useEventCollections, usePageTitle, useToast } from '../hooks'

function downloadCalendarFile(event) {
  const blob = new Blob([buildIcs(event, window.location.href)], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${event.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'event'}.ics`
  link.click()
  URL.revokeObjectURL(url)
}

export default function EventDetails() {
  const { id } = useParams()
  const { user } = useAuth()
  const { notify } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const { savedEventIds, registeredEventIds, collectionsLoading, collectionsError, saveEvent, registerInterest } = useEventCollections()
  const [eventState, setEventState] = useState({ id: null, event: null, error: '' })
  const [busy, setBusy] = useState(false)
  const event = eventState.id === id ? eventState.event : null
  const error = eventState.id === id ? eventState.error : ''
  usePageTitle(event?.title || 'Event')

  useEffect(() => {
    let active = true
    api.get(`/events/${id}`).then(({ data }) => {
      if (!active) return
      setEventState({ id, event: data, error: '' })
      if (user) recordInteraction(data.id, 'VIEW').catch(() => {})
    }).catch((requestError) => {
      if (active) setEventState({ id, event: null, error: getErrorMessage(requestError, 'Event not found.') })
    })
    return () => { active = false }
  }, [id, user])

  if (error) return <Page><div className="not-found"><span className="eyebrow">EVENT UNAVAILABLE</span><h1>We couldn’t find<br /><em>that moment.</em></h1><p className="muted">{error} It may have been cancelled or unpublished.</p><Link className="button" to="/explore">Browse events →</Link></div></Page>
  if (!event) return <Page><div className="detail-skeleton" aria-busy="true"><div className="skeleton-line short" /><div className="skeleton-line title" /><div className="skeleton-line" /><div className="skeleton-line" /></div></Page>

  const saved = savedEventIds.has(event.id)
  const registered = registeredEventIds.has(event.id)
  const past = isPastEvent(event)
  const spotsLeft = getSpotsLeft(event.capacity, event.registered_count)
  const full = spotsLeft === 0 && !registered
  const fillPercent = event.capacity ? Math.min(100, Math.round(((event.registered_count || 0) / event.capacity) * 100)) : 0
  const badge = getDateBadge(event.start_time)
  const blocked = busy || collectionsLoading || Boolean(collectionsError)

  const toggle = async (collection) => {
    if (!user) { navigate('/login', { state: { from: location.pathname } }); return }
    setBusy(true)
    try {
      if (collection === 'saved') {
        await saveEvent(event, !saved)
        notify(saved ? 'Removed from your saved events.' : 'Saved — find it any time under Saved.')
      } else {
        await registerInterest(event, !registered)
        setEventState((current) => ({ ...current, event: { ...current.event, registered_count: Math.max(0, (current.event.registered_count || 0) + (registered ? -1 : 1)) } }))
        notify(registered ? 'Your interest has been cancelled.' : 'You’re in! We’ve added this to your Interested list.')
      }
    } catch (requestError) {
      notify(getErrorMessage(requestError, 'Unable to update this event.'), 'error')
    } finally { setBusy(false) }
  }

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: event.title, url: window.location.href })
      else { await navigator.clipboard.writeText(window.location.href); notify('Link copied to clipboard.') }
    } catch (shareError) {
      if (shareError?.name !== 'AbortError') notify('Could not share this link.', 'error')
    }
  }

  return <Page>
    <button type="button" className="back" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/explore'))}>← Back</button>
    <div className="detail-layout">
      <article className="detail">
        <div className="card-kicker"><span className="eyebrow">{event.category || 'Event'}</span>{past && <span className="status cancelled">This event has ended</span>}</div>
        <h1>{event.title}</h1>
        <p className="lead">{event.description}</p>
        {event.tags?.length > 0 && <div className="tags">{event.tags.map((tag) => <Link className="tag" key={tag} to={`/explore?keyword=${encodeURIComponent(tag)}`}>#{tag}</Link>)}</div>}
      </article>

      <aside className="detail-panel" aria-label="Event details and actions">
        <div className="detail-when">
          <div className="date-badge large"><span>{badge.month}</span><strong>{badge.day}</strong></div>
          <div><strong>{badge.weekday}</strong><span className="muted">{formatTimeRange(event.start_time, event.end_time)}</span></div>
        </div>
        <div className="detail-fact"><span aria-hidden="true">⌖</span><div><strong>{event.location || 'Online'}</strong><span className="muted">{event.location ? 'Venue' : 'Join from anywhere'}</span></div></div>
        <div className="detail-fact"><span aria-hidden="true">◎</span><div>
          <strong>{event.capacity ? (spotsLeft === 0 ? 'Fully booked' : `${spotsLeft} of ${event.capacity} spots left`) : 'Open capacity'}</strong>
          <span className="muted">{event.registered_count || 0} {event.registered_count === 1 ? 'person is' : 'people are'} interested</span>
          {event.capacity && <div className="capacity-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={fillPercent} aria-label="Capacity filled"><span style={{ width: `${fillPercent}%` }} /></div>}
        </div></div>

        {!past && <div className="detail-actions">
          <button type="button" className={`button full ${registered ? 'secondary' : ''}`} disabled={(user && blocked) || full} aria-pressed={registered} onClick={() => toggle('registered')}>
            {!user ? 'Log in to register interest' : registered ? 'Interested ✓ · Cancel' : full ? 'Event is full' : 'Register interest'}
          </button>
          <button type="button" className="button ghost full" disabled={user && blocked} aria-pressed={saved} onClick={() => toggle('saved')}>{saved ? '♥ Saved' : '♡ Save for later'}</button>
        </div>}
        <div className="detail-secondary">
          <button type="button" className="text-action" onClick={() => downloadCalendarFile(event)}>＋ Add to calendar</button>
          <button type="button" className="text-action" onClick={share}>↗ Share</button>
        </div>
        <CollectionsError />
      </aside>
    </div>
  </Page>
}
