import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { EmptyState, ErrorState, EventFields, Page, StatTile } from '../components'
import { emptyEventForm, eventFormToApi, formatDate, getErrorMessage, getEventTimeError, isPastEvent } from '../eventUtils'
import { usePageTitle, useToast } from '../hooks'

const STATUS_TABS = ['ALL', 'DRAFT', 'PUBLISHED', 'CANCELLED']
const COPY = {
  publisher: { title: 'Studio', eyebrow: 'PUBLISHER STUDIO', heading: <>Build something people<br /><em>will remember.</em></>, listTitle: 'My events', empty: 'No events yet. Create your first draft on the left.' },
  admin: { title: 'Admin', eyebrow: 'CONTROL ROOM', heading: <>Make the city<br /><em>come alive.</em></>, listTitle: 'All events', empty: 'No events exist yet. Create a draft on the left.' },
}

export default function EventStudio({ mode = 'publisher' }) {
  const copy = COPY[mode]
  usePageTitle(copy.title)
  const { notify } = useToast()
  const [events, setEvents] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [reload, setReload] = useState(0)
  const [form, setForm] = useState(() => emptyEventForm())
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [actionId, setActionId] = useState(null)
  const [tab, setTab] = useState('ALL')
  const [filter, setFilter] = useState('')

  useEffect(() => {
    let active = true
    api.get('/events/mine')
      .then(({ data }) => { if (active) { setEvents(data); setLoadError('') } })
      .catch((error) => { if (active) setLoadError(getErrorMessage(error, 'Unable to load events.')) })
    return () => { active = false }
  }, [reload])
  const refresh = () => setReload((value) => value + 1)

  const create = async (e) => {
    e.preventDefault()
    setFormError('')
    const timeError = getEventTimeError(form.start_time, form.end_time)
    if (timeError) { setFormError(timeError); return }
    setSaving(true)
    try {
      const { data } = await api.post('/events', eventFormToApi(form))
      setForm(emptyEventForm())
      setEvents((current) => [data, ...(current || [])])
      setTab('ALL')
      notify(`Draft “${data.title}” created. Publish it when you’re ready.`)
    } catch (error) {
      setFormError(getErrorMessage(error, 'Unable to create event.'))
    } finally { setSaving(false) }
  }

  const act = async (event, action) => {
    const prompts = {
      cancel: `Cancel “${event.title}”? It will disappear from search and attendees' lists. This cannot be undone.`,
      delete: `Delete “${event.title}” permanently? This cannot be undone.`,
    }
    if (prompts[action] && !window.confirm(prompts[action])) return
    setActionId(event.id)
    try {
      if (action === 'delete') {
        await api.delete(`/events/${event.id}`)
        setEvents((current) => current.filter((item) => item.id !== event.id))
        notify('Event deleted.')
      } else {
        const { data } = await api.post(`/events/${event.id}/${action}`)
        setEvents((current) => current.map((item) => (item.id === data.id ? data : item)))
        notify(action === 'publish' ? `“${data.title}” is live!` : 'Event cancelled.')
      }
    } catch (error) {
      notify(getErrorMessage(error, 'Unable to update event.'), 'error')
    } finally { setActionId(null) }
  }

  const counts = STATUS_TABS.reduce((acc, status) => ({ ...acc, [status]: (events || []).filter((event) => status === 'ALL' || event.status === status).length }), {})
  const needle = filter.trim().toLowerCase()
  const visible = (events || []).filter((event) => (tab === 'ALL' || event.status === tab) && (!needle || `${event.title} ${event.location || ''} ${event.category || ''}`.toLowerCase().includes(needle)))

  return <Page>
    <div className="admin-hero">
      <div><span className="eyebrow">{copy.eyebrow}</span><h1>{copy.heading}</h1></div>
      <div className="stat-row">
        <StatTile value={counts.DRAFT} label="Drafts" tone="lime" />
        <StatTile value={counts.PUBLISHED} label="Live" tone="orange" />
        <StatTile value={counts.CANCELLED} label="Cancelled" tone="violet" />
      </div>
    </div>

    <div className="publisher-layout">
      <form className="panel event-form" onSubmit={create}>
        <div><span className="eyebrow">NEW LISTING</span><h2>Create an event draft</h2><p className="muted small-print">Drafts are private until you publish them.</p></div>
        <EventFields form={form} setForm={setForm} />
        {formError && <ErrorState message={formError} />}
        <button className="button full" disabled={saving}>{saving ? 'Creating…' : 'Save draft →'}</button>
      </form>

      <section className="panel studio-list" aria-label={copy.listTitle}>
        <div className="section-heading"><div><span className="eyebrow">{mode === 'admin' ? 'ADMIN ACCESS · EVERY PUBLISHER' : 'YOUR LISTINGS'}</span><h2>{copy.listTitle}</h2></div></div>
        <div className="tabs" role="tablist">
          {STATUS_TABS.map((status) => <button type="button" role="tab" key={status} aria-selected={tab === status} className={tab === status ? 'active' : ''} onClick={() => setTab(status)}>{status === 'ALL' ? 'All' : status.charAt(0) + status.slice(1).toLowerCase()} <span>{counts[status]}</span></button>)}
        </div>
        <input className="studio-search" aria-label="Filter events" placeholder="Filter by title, location or category" value={filter} onChange={(e) => setFilter(e.target.value)} />
        {loadError && <ErrorState message={loadError} onRetry={refresh} />}
        {events === null && !loadError ? <div className="skeleton-list">{[0, 1, 2].map((index) => <div className="skeleton-line" key={index} />)}</div>
          : !loadError && (visible.length === 0
            ? <EmptyState title={events.length ? 'No events match' : 'No events yet'}>{events.length ? 'Try another tab or filter.' : copy.empty}</EmptyState>
            : <ul className="studio-events">{visible.map((event) => <li className="publisher-event" key={event.id}>
              <div>
                <div className="studio-title"><strong>{event.title}</strong><span className={`status ${event.status.toLowerCase()}`}>{event.status}</span>{isPastEvent(event) && event.status === 'PUBLISHED' && <span className="status">ENDED</span>}</div>
                <p className="event-meta">{formatDate(event.start_time)} · {event.location || 'Online'} · {event.category || 'Uncategorised'}{event.capacity ? ` · ${event.capacity} spots` : ''}{mode === 'admin' ? ` · Publisher #${event.publisher_id}` : ''}</p>
              </div>
              <div className="publisher-actions">
                {event.status === 'PUBLISHED' && <Link className="text-action" to={`/events/${event.id}`}>View</Link>}
                {event.status === 'DRAFT' && <Link className="text-action" to={`/${mode === 'admin' ? 'admin' : 'publisher'}/events/${event.id}/edit`}>Edit</Link>}
                {event.status === 'DRAFT' && <button type="button" className="button small" disabled={actionId === event.id} onClick={() => act(event, 'publish')}>Publish</button>}
                {event.status === 'PUBLISHED' && <button type="button" className="text-action" disabled={actionId === event.id} onClick={() => act(event, 'cancel')}>Cancel</button>}
                <button type="button" className="text-action danger" disabled={actionId === event.id} onClick={() => act(event, 'delete')}>Delete</button>
              </div>
            </li>)}</ul>)}
      </section>
    </div>
  </Page>
}
