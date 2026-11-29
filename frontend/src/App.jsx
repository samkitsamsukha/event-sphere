import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, clearToken, getToken, setToken } from './api'
import { getEventTimeError, toApiDateTime, toLocalDateTimeInput } from './eventUtils'
import './App.css'

const formatDate = (value) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
const getErrorMessage = (error, fallback) => {
  const detail = error?.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) return detail.map((item) => item.msg).filter(Boolean).join('. ') || fallback
  return error?.message || fallback
}
async function recordInteraction(eventId, interactionType) {
  try {
    await api.post('/interactions', { event_id: eventId, interaction_type: interactionType })
  } catch (error) {
    if (error.response?.status === 409 && ['VIEW', 'CLICK', 'SEARCH'].includes(interactionType)) return
    throw error
  }
}

function LoadingSpinner() { return <div className="spinner" role="status" aria-label="Loading" /> }
function EmptyState({ children }) { return <div className="empty-state">{children}</div> }
function ErrorState({ message }) { return <div className="error-state" role="alert">{message || 'Something went wrong.'}</div> }
function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(Boolean(getToken()))
  const [authError, setAuthError] = useState('')
  useEffect(() => {
    const handleUnauthorized = () => { setUser(null); setAuthError('Your session expired. Please log in again.') }
    window.addEventListener('eventsphere:unauthorized', handleUnauthorized)
    return () => window.removeEventListener('eventsphere:unauthorized', handleUnauthorized)
  }, [])
  useEffect(() => {
    if (!getToken()) return
    let active = true
    api.get('/auth/me').then((response) => { if (active) setUser(response.data) }).catch((error) => {
      if (!active) return
      if (error.response?.status === 401) clearToken()
      else setAuthError(getErrorMessage(error, 'Unable to verify your session.'))
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password })
    setToken(data.access_token)
    try { setUser((await api.get('/auth/me')).data); setAuthError('') } catch (error) { clearToken(); throw error }
  }
  const register = async (payload) => {
    const { data } = await api.post('/auth/register', payload)
    setToken(data.access_token)
    try { setUser((await api.get('/auth/me')).data); setAuthError('') } catch (error) { clearToken(); throw error }
  }
  const logout = () => { clearToken(); setUser(null); setAuthError('') }
  const updateUser = (updatedUser) => setUser(updatedUser)
  return <AuthContext.Provider value={{ user, loading, authError, login, register, logout, updateUser }}><EventCollectionProvider key={user?.id ?? 'anonymous'} user={user}>{children}</EventCollectionProvider></AuthContext.Provider>
}

const AuthContext = createContext(null)
const useAuth = () => useContext(AuthContext)
const EventCollectionContext = createContext(null)
const useEventCollections = () => useContext(EventCollectionContext)

function EventCollectionProvider({ user, children }) {
  const userId = user?.id
  const [collections, setCollections] = useState({
    saved: [],
    registered: [],
    loading: Boolean(userId),
    error: '',
  })
  const requestId = useRef(0)

  const refreshCollections = useCallback(async () => {
    if (!userId) {
      setCollections({ saved: [], registered: [], loading: false, error: '' })
      return
    }
    const activeRequest = ++requestId.current
    setCollections((current) => ({ ...current, loading: true, error: '' }))
    try {
      const [savedResponse, registrationsResponse] = await Promise.all([
        api.get('/users/me/saved-events'),
        api.get('/users/me/registrations'),
      ])
      if (activeRequest === requestId.current) {
        setCollections({
          saved: savedResponse.data,
          registered: registrationsResponse.data,
          loading: false,
          error: '',
        })
      }
    } catch (error) {
      if (activeRequest === requestId.current) {
        setCollections((current) => ({
          ...current,
          loading: false,
          error: getErrorMessage(error, 'Unable to load your saved and interested events.'),
        }))
      }
    }
  }, [userId])

  useEffect(() => { refreshCollections() }, [refreshCollections])

  const updateMembership = useCallback(async (event, collection, active) => {
    if (!userId) throw new Error('Log in to update your events.')
    await api.request({
      method: active ? 'put' : 'delete',
      url: `/users/me/${collection}/${event.id}`,
    })
    setCollections((current) => {
      const stateKey = collection === 'saved-events' ? 'saved' : 'registered'
      const events = current[stateKey]
      const updated = active
        ? (events.some((item) => item.id === event.id) ? events : [...events, event])
        : events.filter((item) => item.id !== event.id)
      return { ...current, [stateKey]: updated }
    })
  }, [userId])

  const savedEventIds = useMemo(() => new Set(collections.saved.map((event) => event.id)), [collections.saved])
  const registeredEventIds = useMemo(() => new Set(collections.registered.map((event) => event.id)), [collections.registered])
  return <EventCollectionContext.Provider value={{
    savedEvents: collections.saved,
    registeredEvents: collections.registered,
    savedEventIds,
    registeredEventIds,
    collectionsLoading: collections.loading,
    collectionsError: collections.error,
    refreshCollections,
    saveEvent: (event, saved) => updateMembership(event, 'saved-events', saved),
    registerInterest: (event, registered) => updateMembership(event, 'registrations', registered),
  }}>{children}</EventCollectionContext.Provider>
}

function Navbar() {
  const { user, logout } = useAuth()
  return <header className="navbar"><Link className="brand" to="/">Event<span>Sphere</span></Link><nav>
    <Link to="/explore">Explore</Link>{user && <Link to="/home">Home</Link>}{user?.role === 'PUBLISHER' && <Link to="/publisher">Publisher</Link>}{user?.role === 'ADMIN' && <Link className="admin-link" to="/admin">Admin</Link>}
    {user ? <><Link to="/saved">Saved</Link><Link to="/registered">Interested</Link><Link to="/profile">{user.name}</Link><button className="link-button" onClick={logout}>Log out</button></> : <><Link to="/login">Log in</Link><Link className="button small" to="/register">Join free</Link></>}
  </nav></header>
}

function ProtectedRoute({ children, role }) {
  const { user, loading, authError } = useAuth()
  if (loading) return <LoadingSpinner />
  if (authError) return <main className="page"><ErrorState message={authError} /><Link className="button" to="/login">Log in</Link></main>
  if (!user) return <Navigate to="/login" replace />
  if (role && user.role !== role) return <Navigate to="/home" replace />
  return children
}

function EventCard({ event }) {
  const { user } = useAuth()
  const {
    savedEventIds,
    registeredEventIds,
    collectionsLoading,
    collectionsError,
    saveEvent,
    registerInterest,
  } = useEventCollections()
  const navigate = useNavigate()
  const saved = savedEventIds.has(event.id)
  const registered = registeredEventIds.has(event.id)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const toggleSave = async () => {
    if (!user) { navigate('/login'); return }
    if (collectionsLoading || collectionsError) return
    setBusy(true)
    setMessage('')
    try {
      await saveEvent(event, !saved)
      setMessage(saved ? 'Removed from saved events.' : 'Saved to your account.')
    } catch (error) {
      setMessage(getErrorMessage(error, 'Unable to update saved events.'))
    } finally { setBusy(false) }
  }
  const toggleRegistration = async () => {
    if (!user) { navigate('/login'); return }
    if (collectionsLoading || collectionsError) return
    setBusy(true)
    setMessage('')
    try {
      await registerInterest(event, !registered)
      setMessage(registered ? 'Interest cancelled.' : 'Your interest has been recorded.')
    } catch (error) {
      setMessage(getErrorMessage(error, 'Unable to record your interest.'))
    } finally { setBusy(false) }
  }
  return <article className="event-card">
    <div className="card-top"><span className="eyebrow">{event.category || 'Community'}</span><button className={`save ${saved ? 'saved' : ''}`} aria-label={saved ? 'Remove from saved events' : 'Save event'} aria-pressed={saved} disabled={busy || (user && (collectionsLoading || Boolean(collectionsError)))} onClick={toggleSave}>{saved ? '♥' : '♡'}</button></div>
    <Link to={`/events/${event.id}`} onClick={() => { if (user) recordInteraction(event.id, 'CLICK').catch((error) => setMessage(getErrorMessage(error, 'Unable to record this activity.'))) }}><h3>{event.title}</h3></Link>
    <p className="muted">{event.description}</p><p className="event-meta">◷ {formatDate(event.start_time)}</p><p className="event-meta">⌖ {event.location || 'Online'}</p>
    <div className="card-footer"><span className="tag">{event.tags?.[0] || 'Event'}</span><button className="text-action" disabled={busy || (user && (collectionsLoading || Boolean(collectionsError)))} onClick={toggleRegistration}>{registered ? 'Interested ✓ · Cancel' : 'Register interest →'}</button></div>
    {message && <p className="action-feedback" role="status">{message}</p>}
  </article>
}

function EventGrid({ events, empty = 'No events found.' }) {
  if (!events.length) return <EmptyState>{empty}</EmptyState>
  return <div className="event-grid">{events.map((event) => <EventCard key={event.id} event={event} />)}</div>
}

function SearchBar({ initial = '', onSearch }) {
  const [value, setValue] = useState(initial)
  return <form className="search-bar" onSubmit={(e) => { e.preventDefault(); onSearch(value.trim()) }}><span className="search-icon" aria-hidden="true">⌕</span><input aria-label="Search events" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Try “AI workshops in Bangalore” or “live music”" /><button className="button">{value ? 'Discover' : 'Search'}</button>{value && <button type="button" className="text-action" onClick={() => { setValue(''); onSearch('') }}>Clear</button>}</form>
}

function Filters({ params, setParams }) {
  return <div className="filters"><label>Category<select aria-label="Category" value={params.get('category') || ''} onChange={(e) => setParams({ category: e.target.value })}><option value="">All categories</option><option>Technology</option><option>Music</option><option>Design</option><option>Education</option><option>Community</option></select></label><label>Location<input aria-label="Location" value={params.get('location') || ''} placeholder="Any location" onChange={(e) => setParams({ location: e.target.value })} /></label><label>Starting after<input aria-label="Start date" type="date" value={(params.get('start_date') || '').slice(0, 10)} onChange={(e) => setParams({ start_date: e.target.value ? `${e.target.value}T00:00:00Z` : '' })} /></label></div>
}

function Explore() {
  const { user } = useAuth()
  const { collectionsError, refreshCollections } = useEventCollections()
  const [params, setSearchParams] = useSearchParams()
  const [events, setEvents] = useState([])
  const [history, setHistory] = useState([])
  const [historyError, setHistoryError] = useState('')
  const [state, setState] = useState({ filterKey: null, page: 0, error: '' })
  const [hasMore, setHasMore] = useState(false)
  const [retryCount, setRetryCount] = useState(0)
  const [retrying, setRetrying] = useState(false)
  const loadedPage = useRef({ filterKey: null, page: 0 })
  const setParams = (values, resetPage = true) => {
    const next = new URLSearchParams(params)
    if (resetPage && !Object.prototype.hasOwnProperty.call(values, 'page')) next.delete('page')
    Object.entries(values).forEach(([key, value]) => value ? next.set(key, value) : next.delete(key))
    setSearchParams(next)
  }
  const query = params.toString()
  const keyword = params.get('keyword')
  const requestedPage = Number(params.get('page') || 1)
  const page = user && keyword ? 1 : Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1
  const filterParams = new URLSearchParams(query)
  filterParams.delete('page')
  const filterKey = user && keyword ? `semantic:${user.id}:${keyword}` : filterParams.toString()
  useEffect(() => {
    if (user && keyword) return
    let active = true
    const filters = Object.fromEntries(new URLSearchParams(query))
    const loadEvents = async () => {
      try {
        const response = await api.get('/events', { params: { ...filters, page, page_size: 24 } })
        const more = response.data.length === 24
        if (active) {
          const append = page > 1 && loadedPage.current.filterKey === filterKey && loadedPage.current.page === page - 1
          setEvents((current) => append ? [...current, ...response.data] : response.data)
          setHasMore(more)
          loadedPage.current = { filterKey, page }
          setState({ filterKey, page, error: '' })
          setRetrying(false)
        }
      } catch (error) {
        if (active) {
          if (page === 1) { setEvents([]); setHasMore(false) }
          setState({ filterKey, page, error: getErrorMessage(error, 'Unable to load events.') })
          setRetrying(false)
        }
      }
    }
    loadEvents()
    return () => { active = false }
  }, [query, filterKey, keyword, page, retryCount, user])
  useEffect(() => {
    if (!user || !keyword) return
    let active = true
    api.get('/recommendations/search', { params: { q: keyword, limit: 50 } })
      .then(({ data }) => {
        if (!active) return
        setEvents(data)
        setHasMore(false)
        loadedPage.current = { filterKey, page: 1 }
        setState({ filterKey, page: 1, error: '' })
        setRetrying(false)
      })
      .catch((error) => {
        if (!active) return
        setEvents([])
        setHasMore(false)
        setState({ filterKey, page: 1, error: getErrorMessage(error, 'Unable to search events.') })
        setRetrying(false)
      })
    return () => { active = false }
  }, [filterKey, keyword, retryCount, user])
  useEffect(() => {
    if (!user) return
    let active = true
    api.get('/recommendations/search/history', { params: { limit: 6 } })
      .then(({ data }) => { if (active) { setHistory(data); setHistoryError('') } })
      .catch((error) => { if (active) setHistoryError(getErrorMessage(error, 'Unable to load search history.')) })
    return () => { active = false }
  }, [keyword, user])
  const popular = ['AI and machine learning', 'Live music', 'Design workshops', 'Startup events', 'Creative community']
  const loading = state.filterKey !== filterKey || state.page !== page || retrying
  const loadingFirstPage = loading && (state.filterKey !== filterKey || events.length === 0)
  const retryPage = !retrying && !loading && Boolean(state.error) && page > 1
  const retrySearch = !retrying && !loading && Boolean(state.error) && page === 1
  const loadMore = () => {
    if (retryPage || retrySearch) {
      setRetrying(true)
      setRetryCount((count) => count + 1)
    } else {
      setParams({ page: String(page + 1) }, false)
    }
  }
  const visibleEvents = user && keyword ? events.filter((event) => {
    const category = params.get('category')
    const location = params.get('location')
    const startDate = params.get('start_date')
    const categoryMatches = !category || event.category?.toLowerCase() === category.toLowerCase()
    const locationMatches = !location || event.location?.toLowerCase().includes(location.toLowerCase())
    const dateMatches = !startDate || new Date(event.start_time) >= new Date(startDate)
    return categoryMatches && locationMatches && dateMatches
  }) : events
  return <Page><div className="discover-hero"><div><span className="eyebrow">DISCOVER WITH CONTEXT</span><h1>Find your next <em>great moment.</em></h1><p>Search with natural language. EventSphere learns from what you explore and gets smarter over time.</p></div><div className="discovery-orb"><strong>{history.length}</strong><span>searches<br />remembered</span></div></div><SearchBar key={keyword || 'empty'} initial={keyword || ''} onSearch={(value) => setParams({ keyword: value })} /><div className="discovery-chips"><span>Try</span>{popular.map((item) => <button key={item} onClick={() => setParams({ keyword: item })}>{item}</button>)}</div>{user && history.length > 0 && <aside className="history-strip"><div><span className="eyebrow">FROM YOUR SEARCH HISTORY</span>{history.slice(0, 4).map((item) => <button key={item.id} onClick={() => setParams({ keyword: item.query })}>{item.query}</button>)}</div></aside>}{user && historyError && <ErrorState message={historyError} />}{user && collectionsError && <div><ErrorState message={collectionsError} /><button className="text-action" onClick={refreshCollections}>Retry loading your event lists</button></div>}<Filters params={params} setParams={setParams} />{loadingFirstPage ? <LoadingSpinner /> : <><div className="results-heading"><div><span className="eyebrow">{keyword ? (user ? 'SEMANTIC MATCHES' : 'MATCHING EVENTS') : 'EXPLORE ALL'}</span><h2>{keyword ? `Results for “${keyword}”` : 'Moments happening near you'}</h2></div><span className="event-count">{visibleEvents.length} events found</span></div>{state.error && !loading && <ErrorState message={state.error} />}<EventGrid events={visibleEvents} empty="No close matches yet. Try a broader topic or clear the filters." />{loading && <div className="load-more"><LoadingSpinner /></div>}{(hasMore || retryPage || retrySearch) && <div className="load-more"><button className="button ghost" disabled={loading} onClick={loadMore}>{retrySearch ? 'Retry search' : retryPage ? 'Retry loading events' : 'Load more events'}</button></div>}</>}</Page>
}

function EventDetails() {
  const { id } = useParams()
  const { user } = useAuth()
  const {
    savedEventIds,
    registeredEventIds,
    collectionsLoading,
    collectionsError,
    refreshCollections,
    saveEvent,
    registerInterest,
  } = useEventCollections()
  const [eventState, setEventState] = useState({ id: null, event: null, error: '' })
  const [activityState, setActivityState] = useState({ id: null, error: '' })
  const [busy, setBusy] = useState(false)
  const event = eventState.id === id ? eventState.event : null
  const error = eventState.id === id ? eventState.error : ''
  const activityError = activityState.id === id ? activityState.error : ''
  const saved = event && savedEventIds.has(event.id)
  const registered = event && registeredEventIds.has(event.id)
  useEffect(() => {
    let active = true
    api.get(`/events/${id}`).then(({ data }) => {
      if (!active) return
      setEventState({ id, event: data, error: '' })
      setActivityState({ id, error: '' })
      if (user) recordInteraction(data.id, 'VIEW').catch((activityFailure) => { if (active) setActivityState({ id, error: getErrorMessage(activityFailure, 'Unable to record this view.') }) })
    }).catch((requestError) => { if (active) setEventState({ id, event: null, error: getErrorMessage(requestError, 'Event not found.') }) })
    return () => { active = false }
  }, [id, user])
  const toggleMembership = async (collection, active) => {
    if (!event || collectionsLoading || collectionsError) return
    setBusy(true)
    setActivityState({ id, error: '' })
    try {
      if (collection === 'saved') await saveEvent(event, active)
      else await registerInterest(event, active)
    } catch (requestError) {
      setActivityState({ id, error: getErrorMessage(requestError, 'Unable to record your interest.') })
    } finally { setBusy(false) }
  }
  if (error) return <Page><ErrorState message={error} /></Page>
  if (!event) return <Page><LoadingSpinner /></Page>
  return <Page><Link className="back" to="/explore">← Back to explore</Link><div className="detail"><span className="eyebrow">{event.category || 'Event'}</span><h1>{event.title}</h1><p className="lead">{event.description}</p><div className="detail-facts"><span>◷ {formatDate(event.start_time)}</span><span>⌖ {event.location || 'Online'}</span><span>Capacity: {event.capacity ?? 'Open'}</span></div>{user ? <div className="detail-actions"><button className="button ghost" disabled={busy || collectionsLoading || Boolean(collectionsError)} aria-pressed={Boolean(saved)} onClick={() => toggleMembership('saved', !saved)}>{saved ? 'Saved ♥' : 'Save event ♡'}</button><button className="button" disabled={busy || collectionsLoading || Boolean(collectionsError)} onClick={() => toggleMembership('registered', !registered)}>{registered ? 'Interested ✓ · Cancel interest' : 'Register interest'}</button></div> : <Link className="button" to="/login">Log in to save or register interest</Link>}{collectionsError && <div><ErrorState message={collectionsError} /><button className="text-action" onClick={refreshCollections}>Retry loading your event lists</button></div>}{activityError && <ErrorState message={activityError} />}<div className="detail-copy"><h2>About this event</h2><p>{event.description}</p><div className="tags">{event.tags?.map((tag) => <span className="tag" key={tag}>{tag}</span>)}</div></div></div></Page>
}

function AuthForm({ register = false }) {
  const { login, register: signup } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'CUSTOMER' })
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try { register ? await signup(form) : await login(form.email, form.password); navigate('/home') } catch (requestError) { setError(getErrorMessage(requestError, 'Unable to continue.')) } finally { setSubmitting(false) }
  }
  return <Page narrow><div className="auth-card"><span className="eyebrow">{register ? 'WELCOME IN' : 'WELCOME BACK'}</span><h1>{register ? 'Create your account.' : 'Sign in to explore.'}</h1><form onSubmit={submit}>{register && <label>Full name<input required minLength="2" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>}<label>Email address<input required type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label><label>Password<input required minLength="8" type="password" autoComplete={register ? 'new-password' : 'current-password'} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>{register && <label>Account type<select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="CUSTOMER">I want to discover events</option><option value="PUBLISHER">I want to publish events</option></select></label>}{error && <ErrorState message={error} />}<button className="button full" disabled={submitting}>{submitting ? 'Please wait…' : register ? 'Create account →' : 'Log in →'}</button></form><p className="muted">{register ? 'Already a member?' : 'New to EventSphere?'} <Link to={register ? '/login' : '/register'}>{register ? 'Log in' : 'Create an account'}</Link></p></div></Page>
}

function Home() {
  const { collectionsError, refreshCollections } = useEventCollections()
  const [recommended, setRecommended] = useState([])
  const [upcoming, setUpcoming] = useState([])
  const [recommendationError, setRecommendationError] = useState('')
  const [upcomingError, setUpcomingError] = useState('')
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let active = true
    Promise.allSettled([
      api.get('/recommendations'),
      api.get('/events', { params: { page_size: 6 } }),
    ]).then(([recommendationResult, upcomingResult]) => {
      if (!active) return
      if (recommendationResult.status === 'fulfilled') setRecommended(recommendationResult.value.data)
      else setRecommendationError(getErrorMessage(recommendationResult.reason, 'Unable to load recommendations.'))
      if (upcomingResult.status === 'fulfilled') setUpcoming(upcomingResult.value.data)
      else setUpcomingError(getErrorMessage(upcomingResult.reason, 'Unable to load upcoming events.'))
      setLoading(false)
    })
    return () => { active = false }
  }, [])
  return <Page><div className="hero-copy"><div><span className="eyebrow">YOUR EVENT UNIVERSE</span><h1>Good things happen<br /><em>when you show up.</em></h1><p>Discover gatherings shaped around your interests, your city, and what you want to explore next.</p><Link className="button" to="/explore">Explore events →</Link></div><div className="hero-orbit"><span>UP NEXT</span><strong>{upcoming.length}</strong><small>events loaded<br />for you</small></div></div>{collectionsError && <div><ErrorState message={collectionsError} /><button className="text-action" onClick={refreshCollections}>Retry loading your event lists</button></div>}<Section title="Recommended for you" action={recommended.length ? null : 'Choose interests to personalize'}>{loading ? <LoadingSpinner /> : recommendationError ? <ErrorState message={recommendationError} /> : <EventGrid events={recommended} empty="We’re warming up your recommendations. Explore an event or choose interests to get started." />}</Section><Section title="Upcoming events">{loading ? <LoadingSpinner /> : upcomingError ? <ErrorState message={upcomingError} /> : <EventGrid events={upcoming} />}</Section></Page>
}
function Section({ title, action, children }) { return <section className="section"><div className="section-heading"><h2>{title}</h2>{action && <Link to="/profile">{action} →</Link>}</div>{children}</section> }

function Profile() {
  const { user, updateUser } = useAuth()
  const [interests, setInterests] = useState([])
  const [name, setName] = useState(user.name)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    api.get('/users/me/interests')
      .then(({ data }) => { if (active) setInterests(data) })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError, 'Unable to load your interests.')) })
    return () => { active = false }
  }, [])
  const save = async (e) => {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      const { data } = await api.put('/users/me', { name })
      updateUser(data)
      setName(data.name)
      setSaved(true)
      setTimeout(() => setSaved(false), 1800)
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Unable to save profile.'))
    } finally { setSaving(false) }
  }
  const toggleInterest = async (interest) => {
    const existing = interests.find((item) => item.name.toLowerCase() === interest.name.toLowerCase())
    setError('')
    try {
      if (existing) {
        await api.delete(`/users/me/interests/${existing.id}`)
        setInterests((current) => current.filter((item) => item.id !== existing.id))
      } else {
        const { data } = await api.post('/users/me/interests', interest)
        setInterests((current) => [...current, data])
      }
    } catch (requestError) { setError(getErrorMessage(requestError, 'Unable to update interests.')) }
  }
  const presets = [
    { name: 'Technology', category: 'Technology' }, { name: 'Music', category: 'Music' },
    { name: 'Design', category: 'Design' }, { name: 'Education', category: 'Education' },
    { name: 'Community', category: 'Community' }, { name: 'Startups', category: 'Technology' },
  ]
  return <Page><div className="page-heading"><div><span className="eyebrow">YOUR PERSONAL UNIVERSE</span><h1>Profile & interests.</h1></div><span className="event-count">{interests.length} interests active</span></div><div className="profile-layout"><form className="panel" onSubmit={save}><span className="eyebrow">ABOUT YOU</span><h2>Profile</h2><label>Name<input required minLength="2" maxLength="100" value={name} onChange={(e) => setName(e.target.value)} /></label><label>Email<input disabled value={user.email} /></label>{error && <ErrorState message={error} />}<button className="button full" disabled={saving}>{saving ? 'Saving…' : saved ? 'Changes saved ✓' : 'Save changes'}</button></form><div className="panel interest-panel"><span className="eyebrow">YOUR TASTE</span><h2>What should we surface?</h2><p className="muted">Choose as many interests as you like. Your picks shape semantic recommendations and search ranking.</p><div className="interest-picker">{presets.map((item) => { const selected = interests.some((selectedItem) => selectedItem.name.toLowerCase() === item.name.toLowerCase()); return <button type="button" key={item.name} className={selected ? 'selected' : ''} aria-pressed={selected} onClick={() => toggleInterest(item)}><span>{item.name}</span><b>{selected ? '✓' : '+'}</b></button> })}</div></div></div></Page> }

const emptyEventForm = () => ({ title: '', description: '', category: '', location: '', start_time: '', end_time: '', capacity: '' })
const eventFormFromApi = (event) => ({
  ...event,
  category: event.category || '',
  location: event.location || '',
  capacity: event.capacity ?? '',
  start_time: toLocalDateTimeInput(event.start_time),
  end_time: toLocalDateTimeInput(event.end_time),
})
const eventFormToApi = (form) => ({
  title: form.title,
  description: form.description,
  category: form.category || null,
  location: form.location.trim() || null,
  start_time: toApiDateTime(form.start_time),
  end_time: toApiDateTime(form.end_time),
  capacity: form.capacity ? Number(form.capacity) : null,
})

function EventFields({ form, setForm }) {
  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }))
  return <>
    <label>Event title<input required maxLength="255" value={form.title} onChange={update('title')} /></label>
    <label>Description<textarea required rows="5" value={form.description} onChange={update('description')} /></label>
    <label>Category<select value={form.category} onChange={update('category')}><option value="">Choose a category</option><option>Technology</option><option>Music</option><option>Design</option><option>Education</option><option>Community</option></select></label>
    <label>Location<input value={form.location} onChange={update('location')} placeholder="Online or a venue" /></label>
    <label>Starts<input required type="datetime-local" value={form.start_time} onChange={update('start_time')} /></label>
    <label>Ends<input required type="datetime-local" value={form.end_time} onChange={update('end_time')} min={form.start_time || undefined} /></label>
    <label>Capacity <span className="muted">(optional)</span><input type="number" min="1" value={form.capacity} onChange={update('capacity')} /></label>
  </>
}

function Publisher() {
  const [events, setEvents] = useState([])
  const [form, setForm] = useState(emptyEventForm)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [actionId, setActionId] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const load = useCallback(async () => {
    try { setEvents((await api.get('/events/mine')).data); setError('') } catch (requestError) { setError(getErrorMessage(requestError, 'Unable to load your events.')) } finally { setLoading(false) }
  }, [])
  useEffect(() => { load() }, [load])
  const create = async (e) => {
    e.preventDefault()
    setError('')
    setNotice('')
    const timeError = getEventTimeError(form.start_time, form.end_time)
    if (timeError) { setError(timeError); return }
    setSaving(true)
    try {
      await api.post('/events', { ...eventFormToApi(form), tags: [] })
      setForm(emptyEventForm())
      setNotice('Draft created.')
      await load()
    } catch (requestError) { setError(getErrorMessage(requestError, 'Unable to create event.')) } finally { setSaving(false) }
  }
  const transition = async (id, action) => {
    setActionId(id)
    setError('')
    setNotice('')
    try {
      await api.post(`/events/${id}/${action}`)
      setNotice(action === 'publish' ? 'Event published.' : 'Event cancelled.')
      await load()
    } catch (requestError) { setError(getErrorMessage(requestError, 'Unable to update event.')) } finally { setActionId(null) }
  }
  const remove = async (id) => {
    if (!window.confirm('Delete this event permanently?')) return
    setActionId(id)
    setError('')
    setNotice('')
    try { await api.delete(`/events/${id}`); setNotice('Event deleted.'); await load() } catch (requestError) { setError(getErrorMessage(requestError, 'Unable to delete event.')) } finally { setActionId(null) }
  }
  return <Page><div className="page-heading"><div><span className="eyebrow">PUBLISHER STUDIO</span><h1>Build something people<br /><em>will remember.</em></h1></div></div>{error && <ErrorState message={error} />}{notice && <p className="success-state" role="status">{notice}</p>}<div className="publisher-layout"><form className="panel event-form" onSubmit={create}><h2>Create event draft</h2><EventFields form={form} setForm={setForm} /><button className="button full" disabled={saving}>{saving ? 'Creating…' : 'Save draft →'}</button></form><div className="panel"><h2>My events</h2>{loading ? <LoadingSpinner /> : events.map((event) => <div className="publisher-event" key={event.id}><div><strong>{event.title}</strong><span className={`status ${event.status.toLowerCase()}`}>{event.status}</span><p className="event-meta">{formatDate(event.start_time)} · {event.location || 'Online'}</p></div><div className="publisher-actions">{event.status === 'DRAFT' && <Link className="text-action" to={`/publisher/events/${event.id}/edit`}>Edit</Link>}{event.status === 'DRAFT' && <button className="text-action" disabled={actionId === event.id} onClick={() => transition(event.id, 'publish')}>Publish</button>}{event.status === 'PUBLISHED' && <button className="text-action" disabled={actionId === event.id} onClick={() => transition(event.id, 'cancel')}>Cancel</button>}<button className="text-action danger" disabled={actionId === event.id} onClick={() => remove(event.id)}>Delete</button></div></div>)}{!loading && !events.length && <EmptyState>No events yet. Create a draft to get started.</EmptyState>}</div></div></Page>
}

function Admin() {
  const [events, setEvents] = useState([])
  const [form, setForm] = useState(() => ({ ...emptyEventForm(), category: 'Technology', capacity: '100' }))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [actionId, setActionId] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const load = useCallback(async () => {
    try { setEvents((await api.get('/events/mine')).data); setError('') } catch (requestError) { setError(getErrorMessage(requestError, 'Unable to load events.')) } finally { setLoading(false) }
  }, [])
  useEffect(() => { load() }, [load])
  const create = async (e) => {
    e.preventDefault()
    setError('')
    setNotice('')
    const timeError = getEventTimeError(form.start_time, form.end_time)
    if (timeError) { setError(timeError); return }
    setSaving(true)
    try {
      await api.post('/events', { ...eventFormToApi(form), tags: [form.category.toLowerCase(), 'featured'].filter(Boolean) })
      setForm({ ...emptyEventForm(), category: 'Technology', capacity: '100' })
      setNotice('Draft created.')
      await load()
    } catch (requestError) { setError(getErrorMessage(requestError, 'Unable to create event.')) } finally { setSaving(false) }
  }
  const transition = async (id, action) => {
    setActionId(id)
    setError('')
    setNotice('')
    try { await api.post(`/events/${id}/${action}`); setNotice(action === 'publish' ? 'Event published.' : 'Event cancelled.'); await load() } catch (requestError) { setError(getErrorMessage(requestError, 'Unable to update event.')) } finally { setActionId(null) }
  }
  const remove = async (id) => {
    if (!window.confirm('Delete this event permanently?')) return
    setActionId(id)
    setError('')
    setNotice('')
    try { await api.delete(`/events/${id}`); setNotice('Event deleted.'); await load() } catch (requestError) { setError(getErrorMessage(requestError, 'Unable to delete event.')) } finally { setActionId(null) }
  }
  return <Page><div className="admin-hero"><div><span className="eyebrow">CONTROL ROOM</span><h1>Make the city<br /><em>come alive.</em></h1><p>Manage events across EventSphere.</p></div><div className="admin-stats"><strong>{events.length}</strong><span>events<br />managed</span></div></div>{error && <ErrorState message={error} />}{notice && <p className="success-state" role="status">{notice}</p>}<div className="admin-layout"><form className="panel admin-form event-form" onSubmit={create}><div><span className="eyebrow">NEW LISTING</span><h2>Create an event</h2></div><EventFields form={form} setForm={setForm} /><button className="button full" disabled={saving}>{saving ? 'Creating…' : 'Create draft →'}</button></form><div className="panel admin-events"><div className="section-heading"><div><span className="eyebrow">LIVE INVENTORY</span><h2>All events</h2></div><span className="status published">ADMIN ACCESS</span></div>{loading ? <LoadingSpinner /> : events.map((event) => <div className="admin-event" key={event.id}><div><strong>{event.title}</strong><span className="muted">{event.category || 'Community'} · {new Date(event.start_time).toLocaleDateString()}</span></div><span className={`status ${event.status.toLowerCase()}`}>{event.status}</span><div className="admin-actions">{event.status === 'DRAFT' && <button className="text-action" disabled={actionId === event.id} onClick={() => transition(event.id, 'publish')}>Publish</button>}{event.status === 'PUBLISHED' && <button className="text-action" disabled={actionId === event.id} onClick={() => transition(event.id, 'cancel')}>Cancel</button>}{event.status !== 'CANCELLED' && <button className="text-action danger" disabled={actionId === event.id} onClick={() => remove(event.id)}>Delete</button>}</div></div>)}{!loading && !events.length && <EmptyState>No events are available. Create a draft above.</EmptyState>}</div></div></Page>
}

function EditEvent() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [form, setForm] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    api.get('/events/mine').then(({ data }) => {
      if (!active) return
      const event = data.find((item) => item.id === Number(id))
      if (!event) setError('Event not found or you do not have permission to edit it.')
      else if (event.status !== 'DRAFT') setError('Only draft events can be edited.')
      else setForm(eventFormFromApi(event))
    }).catch((requestError) => { if (active) setError(getErrorMessage(requestError, 'Unable to load this event.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id])
  const save = async (e) => {
    e.preventDefault()
    setError('')
    const timeError = getEventTimeError(form.start_time, form.end_time)
    if (timeError) { setError(timeError); return }
    setSaving(true)
    try {
      await api.put(`/events/${id}`, { ...eventFormToApi(form), tags: form.tags || [] })
      navigate('/publisher')
    } catch (requestError) { setError(getErrorMessage(requestError, 'Unable to save event.')) } finally { setSaving(false) }
  }
  return <Page><div className="panel narrow event-form"><span className="eyebrow">PUBLISHER STUDIO</span><h2>Edit draft</h2>{loading ? <LoadingSpinner /> : error ? <ErrorState message={error} /> : <form onSubmit={save}><EventFields form={form} setForm={setForm} />{error && <ErrorState message={error} />}<button className="button full" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button></form>}</div></Page>
}

function UserEventList({ collection, title, empty }) {
  const {
    savedEvents,
    registeredEvents,
    collectionsLoading,
    collectionsError,
    refreshCollections,
  } = useEventCollections()
  const events = collection === 'saved' ? savedEvents : registeredEvents
  return <Page><div className="page-heading"><div><span className="eyebrow">YOUR COLLECTION</span><h1>{title}</h1></div></div>{collectionsError && <><ErrorState message={collectionsError} /><button className="text-action" onClick={refreshCollections}>Retry</button></>}{collectionsLoading ? <LoadingSpinner /> : <EventGrid events={events} empty={empty} />}</Page>
}

function Page({ children, narrow = false }) { return <><Navbar /><main className={narrow ? 'page narrow' : 'page'}>{children}</main><footer>EventSphere · Find your people, places, and moments.</footer></> }
function Landing() { return <Page><div className="landing"><span className="eyebrow">THE WORLD IS FULL OF MOMENTS</span><h1>Meet your next<br /><em>favorite thing.</em></h1><p>EventSphere makes it easier to find meaningful events, communities, and experiences tailored to you.</p><div><Link className="button" to="/explore">Start exploring →</Link><Link className="button ghost" to="/register">Create account</Link></div></div></Page> }

export default function App() {
  return <BrowserRouter><AuthProvider><Routes><Route path="/" element={<Landing />} /><Route path="/login" element={<AuthForm />} /><Route path="/register" element={<AuthForm register />} /><Route path="/explore" element={<Explore />} /><Route path="/events/:id" element={<EventDetails />} /><Route path="/home" element={<ProtectedRoute><Home /></ProtectedRoute>} /><Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} /><Route path="/saved" element={<ProtectedRoute><UserEventList collection="saved" title="Saved events." empty="Save events from explore to find them here." /></ProtectedRoute>} /><Route path="/registered" element={<ProtectedRoute><UserEventList collection="registered" title="Events you're interested in." empty="Mark interest in an event to find it here." /></ProtectedRoute>} /><Route path="/publisher" element={<ProtectedRoute role="PUBLISHER"><Publisher /></ProtectedRoute>} /><Route path="/publisher/events/:id/edit" element={<ProtectedRoute role="PUBLISHER"><EditEvent /></ProtectedRoute>} /><Route path="/admin" element={<ProtectedRoute role="ADMIN"><Admin /></ProtectedRoute>} /><Route path="*" element={<Navigate to="/" replace />} /></Routes></AuthProvider></BrowserRouter>
}
