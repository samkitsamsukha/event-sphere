import { useEffect, useState } from 'react'
import { Link, Navigate, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { recordInteraction } from './api'
import { CATEGORIES, formatDate, getDateBadge, getErrorMessage, getInitials, isPastEvent } from './eventUtils'
import { useAuth, useEventCollections, useToast } from './hooks'

export function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo({ top: 0 }) }, [pathname])
  return null
}

export function LoadingSpinner({ label = 'Loading' }) {
  return <div className="spinner" role="status" aria-label={label} />
}

export function SkeletonGrid({ count = 3 }) {
  return <div className="event-grid" aria-busy="true" aria-label="Loading events">
    {Array.from({ length: count }, (_, index) => <div className="event-card skeleton" key={index}>
      <div className="skeleton-block media" /><div className="skeleton-line short" /><div className="skeleton-line" /><div className="skeleton-line" /><div className="skeleton-line short" />
    </div>)}
  </div>
}

export function EmptyState({ icon = '✦', title, children, action }) {
  return <div className="empty-state">
    <span className="empty-icon" aria-hidden="true">{icon}</span>
    {title && <strong>{title}</strong>}
    {children && <p>{children}</p>}
    {action}
  </div>
}

export function ErrorState({ message, onRetry, retryLabel = 'Try again' }) {
  return <div className="error-state" role="alert">
    <span>{message || 'Something went wrong.'}</span>
    {onRetry && <button type="button" className="text-action" onClick={onRetry}>{retryLabel}</button>}
  </div>
}

export function CollectionsError() {
  const { collectionsError, refreshCollections } = useEventCollections()
  if (!collectionsError) return null
  return <ErrorState message={collectionsError} onRetry={refreshCollections} retryLabel="Reload my lists" />
}

function Navbar() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const handleLogout = () => { logout(); navigate('/') }
  const closeOnNavigate = (event) => { if (event.target.closest('a, button')) setOpen(false) }
  return <header className="navbar">
    <Link className="brand" to={user ? '/home' : '/'} aria-label="EventSphere home"><span className="brand-mark" aria-hidden="true" /><span>Event<em>Sphere</em></span></Link>
    <button type="button" className="menu-toggle" aria-expanded={open} aria-controls="main-nav" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((value) => !value)}>
      <span /><span /><span />
    </button>
    <nav id="main-nav" className={open ? 'open' : ''} onClick={closeOnNavigate}>
      {user && <NavLink to="/home">Home</NavLink>}
      <NavLink to="/explore">Explore</NavLink>
      {user && <NavLink to="/saved">Saved</NavLink>}
      {user && <NavLink to="/registered">Interested</NavLink>}
      {user?.role === 'PUBLISHER' && <NavLink className="role-link" to="/publisher">Studio</NavLink>}
      {user?.role === 'ADMIN' && <NavLink className="role-link admin" to="/admin">Admin</NavLink>}
      {user
        ? <>
          <NavLink to="/profile" className="nav-user" aria-label={`Profile for ${user.name}`}><span className="avatar" aria-hidden="true">{getInitials(user.name)}</span><span className="nav-user-name">{user.name}</span></NavLink>
          <button type="button" className="link-button" onClick={handleLogout}>Log out</button>
        </>
        : <>
          <NavLink to="/login">Log in</NavLink>
          <Link className="button small" to="/register">Join free</Link>
        </>}
    </nav>
  </header>
}

export function Page({ children, narrow = false }) {
  return <>
    <a className="skip-link" href="#main">Skip to content</a>
    <Navbar />
    <main id="main" className={narrow ? 'page narrow' : 'page'}>{children}</main>
    <footer>
      <span className="brand small"><span>Event<em>Sphere</em></span></span>
      <span>Find your people, places, and moments.</span>
    </footer>
  </>
}

export function ProtectedRoute({ children, roles }) {
  const { user, loading, authError } = useAuth()
  const location = useLocation()
  if (loading) return <Page><LoadingSpinner label="Checking your session" /></Page>
  if (!user) {
    if (authError) return <Page narrow><div className="auth-card"><ErrorState message={authError} /><Link className="button full" to="/login" state={{ from: location.pathname }}>Log in again</Link></div></Page>
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  if (roles && !roles.includes(user.role)) return <Navigate to="/home" replace />
  return children
}

const categoryClass = (category) => `cat-${(category || 'community').toLowerCase().replace(/[^a-z]+/g, '-')}`

export function EventCard({ event }) {
  const { user } = useAuth()
  const { notify } = useToast()
  const { savedEventIds, registeredEventIds, collectionsLoading, collectionsError, saveEvent, registerInterest } = useEventCollections()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const saved = savedEventIds.has(event.id)
  const registered = registeredEventIds.has(event.id)
  const past = isPastEvent(event)
  const badge = getDateBadge(event.start_time)
  const blocked = busy || (user && (collectionsLoading || Boolean(collectionsError)))

  const run = async (action, success, failure) => {
    if (!user) { navigate('/login', { state: { from: `/events/${event.id}` } }); return }
    if (collectionsLoading || collectionsError) return
    setBusy(true)
    try { await action(); notify(success) } catch (error) { notify(getErrorMessage(error, failure), 'error') } finally { setBusy(false) }
  }
  const toggleSave = () => run(() => saveEvent(event, !saved), saved ? `Removed “${event.title}” from saved.` : `Saved “${event.title}”.`, 'Unable to update saved events.')
  const toggleRegistration = () => run(() => registerInterest(event, !registered), registered ? 'Interest cancelled.' : `You're interested in “${event.title}”.`, 'Unable to record your interest.')
  const trackClick = () => { if (user) recordInteraction(event.id, 'CLICK').catch(() => {}) }

  return <article className={`event-card ${categoryClass(event.category)} ${past ? 'is-past' : ''}`}>
    <div className="card-media">
      <div className="date-badge" aria-label={formatDate(event.start_time)}><span>{badge.month}</span><strong>{badge.day}</strong></div>
      <button type="button" className={`save ${saved ? 'saved' : ''}`} aria-label={saved ? `Remove ${event.title} from saved events` : `Save ${event.title}`} aria-pressed={saved} disabled={blocked} onClick={toggleSave}>{saved ? '♥' : '♡'}</button>
    </div>
    <div className="card-body">
      <div className="card-kicker"><span className="eyebrow">{event.category || 'Community'}</span>{past && <span className="status cancelled">Ended</span>}</div>
      <h3><Link className="stretched-link" to={`/events/${event.id}`} onClick={trackClick}>{event.title}</Link></h3>
      <p className="card-description">{event.description}</p>
      <p className="event-meta"><span aria-hidden="true">◷</span> {badge.weekday}, {new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(new Date(event.start_time))}</p>
      <p className="event-meta"><span aria-hidden="true">⌖</span> {event.location || 'Online'}</p>
    </div>
    <div className="card-footer">
      <div className="tags compact">{(event.tags?.length ? event.tags : ['event']).slice(0, 2).map((tag) => <span className="tag" key={tag}>#{tag}</span>)}</div>
      {!past && <button type="button" className={`pill-action ${registered ? 'active' : ''}`} disabled={blocked} aria-pressed={registered} onClick={toggleRegistration}>{registered ? 'Interested ✓' : 'I’m interested'}</button>}
    </div>
  </article>
}

export function EventGrid({ events, empty = 'No events found.', emptyTitle = 'Nothing here yet', emptyAction }) {
  if (!events.length) return <EmptyState title={emptyTitle} action={emptyAction}>{empty}</EmptyState>
  return <div className="event-grid">{events.map((event) => <EventCard key={event.id} event={event} />)}</div>
}

export function SearchBar({ initial = '', onSearch, semantic }) {
  const [value, setValue] = useState(initial)
  return <form className="search-bar" role="search" onSubmit={(e) => { e.preventDefault(); onSearch(value.trim()) }}>
    <span className="search-icon" aria-hidden="true">⌕</span>
    <input aria-label="Search events" value={value} onChange={(e) => setValue(e.target.value)} placeholder={semantic ? 'Describe what you feel like… “hands-on AI workshop”' : 'Search by title or description'} />
    {value && <button type="button" className="clear-search" aria-label="Clear search" onClick={() => { setValue(''); onSearch('') }}>×</button>}
    <button className="button">Search</button>
  </form>
}

const SORT_OPTIONS = [
  { value: 'start_time:asc', label: 'Soonest first' },
  { value: 'start_time:desc', label: 'Latest first' },
  { value: 'created_at:desc', label: 'Newly added' },
  { value: 'title:asc', label: 'Title A–Z' },
]

export function Filters({ params, setParams, showSort = true }) {
  const sort = `${params.get('sort_by') || 'start_time'}:${params.get('sort_order') || 'asc'}`
  const active = ['category', 'location', 'start_date', 'sort_by'].some((key) => params.get(key))
  return <div className="filters">
    <label>Category<select value={params.get('category') || ''} onChange={(e) => setParams({ category: e.target.value })}><option value="">All categories</option>{CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select></label>
    <label>Location<input value={params.get('location') || ''} placeholder="Any location" onChange={(e) => setParams({ location: e.target.value })} /></label>
    <label>Starting after<input type="date" value={(params.get('start_date') || '').slice(0, 10)} onChange={(e) => setParams({ start_date: e.target.value ? `${e.target.value}T00:00:00Z` : '' })} /></label>
    {showSort && <label>Sort by<select value={sort} onChange={(e) => { const [sortBy, sortOrder] = e.target.value.split(':'); setParams({ sort_by: sortBy === 'start_time' && sortOrder === 'asc' ? '' : sortBy, sort_order: sortBy === 'start_time' && sortOrder === 'asc' ? '' : sortOrder }) }}>{SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>}
    {active && <button type="button" className="text-action clear-filters" onClick={() => setParams({ category: '', location: '', start_date: '', sort_by: '', sort_order: '' })}>Clear filters</button>}
  </div>
}

export function EventFields({ form, setForm }) {
  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }))
  return <div className="form-grid">
    <label className="span-2">Event title<input required maxLength="255" value={form.title} onChange={update('title')} placeholder="e.g. Hands-on AI Workshop" /></label>
    <label className="span-2">Description<textarea required rows="5" value={form.description} onChange={update('description')} placeholder="What will people experience? Who is it for?" /><small className="hint">A clear description improves semantic search and recommendations.</small></label>
    <label>Category<select value={form.category} onChange={update('category')}><option value="">Choose a category</option>{CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select></label>
    <label>Location<input maxLength="255" value={form.location} onChange={update('location')} placeholder="Online or a venue" /></label>
    <label>Starts<input required type="datetime-local" value={form.start_time} onChange={update('start_time')} /></label>
    <label>Ends<input required type="datetime-local" value={form.end_time} onChange={update('end_time')} min={form.start_time || undefined} /></label>
    <label>Tags <span className="optional">(comma-separated)</span><input value={form.tags} onChange={update('tags')} placeholder="ai, workshop, beginners" /></label>
    <label>Capacity <span className="optional">(optional)</span><input type="number" min="1" value={form.capacity} onChange={update('capacity')} placeholder="Unlimited" /></label>
  </div>
}

export function StatTile({ label, value, tone = '' }) {
  return <div className={`stat-tile ${tone}`}><strong>{value}</strong><span>{label}</span></div>
}
