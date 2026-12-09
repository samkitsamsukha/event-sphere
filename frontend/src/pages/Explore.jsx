import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { CollectionsError, ErrorState, EventGrid, Filters, LoadingSpinner, Page, SearchBar, SkeletonGrid } from '../components'
import { getErrorMessage } from '../eventUtils'
import { useAuth, usePageTitle } from '../hooks'

const PAGE_SIZE = 24
const POPULAR = ['AI and machine learning', 'Live music', 'Design workshops', 'Startup events', 'Creative community']

export default function Explore() {
  const { user } = useAuth()
  const [params, setSearchParams] = useSearchParams()
  const [events, setEvents] = useState([])
  const [history, setHistory] = useState([])
  const [state, setState] = useState({ filterKey: null, page: 0, error: '' })
  const [hasMore, setHasMore] = useState(false)
  const [retryCount, setRetryCount] = useState(0)
  const [retrying, setRetrying] = useState(false)
  const loadedPage = useRef({ filterKey: null, page: 0 })

  const setParams = (values, resetPage = true) => {
    const next = new URLSearchParams(params)
    if (resetPage && !Object.prototype.hasOwnProperty.call(values, 'page')) next.delete('page')
    Object.entries(values).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)))
    setSearchParams(next)
  }

  const query = params.toString()
  const keyword = params.get('keyword')
  const semantic = Boolean(user && keyword)
  usePageTitle(keyword ? `“${keyword}”` : 'Explore')
  const requestedPage = Number(params.get('page') || 1)
  const page = semantic ? 1 : Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1
  const filterParams = new URLSearchParams(query)
  filterParams.delete('page')
  const filterKey = semantic ? `semantic:${user.id}:${keyword}` : filterParams.toString()

  // Browsing and anonymous keyword search use the paginated catalogue endpoint.
  useEffect(() => {
    if (semantic) return
    let active = true
    const filters = Object.fromEntries(new URLSearchParams(query))
    delete filters.page
    api.get('/events', { params: { ...filters, upcoming: true, page, page_size: PAGE_SIZE } })
      .then((response) => {
        if (!active) return
        const append = page > 1 && loadedPage.current.filterKey === filterKey && loadedPage.current.page === page - 1
        setEvents((current) => (append ? [...current, ...response.data] : response.data))
        setHasMore(response.data.length === PAGE_SIZE)
        loadedPage.current = { filterKey, page }
        setState({ filterKey, page, error: '' })
        setRetrying(false)
      })
      .catch((error) => {
        if (!active) return
        if (page === 1) { setEvents([]); setHasMore(false) }
        setState({ filterKey, page, error: getErrorMessage(error, 'Unable to load events.') })
        setRetrying(false)
      })
    return () => { active = false }
  }, [query, filterKey, semantic, page, retryCount])

  // Signed-in keyword search is semantic and personalised.
  useEffect(() => {
    if (!semantic) return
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
  }, [filterKey, keyword, semantic, retryCount])

  useEffect(() => {
    if (!user) return
    let active = true
    api.get('/recommendations/search/history', { params: { limit: 8 } })
      .then(({ data }) => { if (active) setHistory(data) })
      .catch(() => { if (active) setHistory([]) })
    return () => { active = false }
  }, [keyword, user])

  const loading = state.filterKey !== filterKey || state.page !== page || retrying
  const loadingFirstPage = loading && (state.filterKey !== filterKey || events.length === 0)
  const failed = !retrying && !loading && Boolean(state.error)
  const retry = () => { setRetrying(true); setRetryCount((count) => count + 1) }

  const visibleEvents = semantic ? events.filter((event) => {
    const category = params.get('category')
    const location = params.get('location')
    const startDate = params.get('start_date')
    return (!category || event.category?.toLowerCase() === category.toLowerCase())
      && (!location || event.location?.toLowerCase().includes(location.toLowerCase()))
      && (!startDate || new Date(event.start_time) >= new Date(startDate))
  }) : events
  const uniqueHistory = [...new Map(history.map((item) => [item.query.toLowerCase(), item])).values()].slice(0, 5)

  return <Page>
    <div className="discover-hero">
      <div>
        <span className="eyebrow">DISCOVER WITH CONTEXT</span>
        <h1>Find your next <em>great moment.</em></h1>
        <p>{user ? 'Search in plain language. EventSphere understands meaning and learns from what you explore.' : 'Browse upcoming events, or log in to unlock semantic search that understands what you mean.'}</p>
      </div>
      {user && <div className="discovery-orb" aria-label={`${history.length} recent searches remembered`}><strong>{history.length}</strong><span>searches<br />remembered</span></div>}
    </div>

    <SearchBar key={keyword || 'empty'} initial={keyword || ''} semantic={Boolean(user)} onSearch={(value) => setParams({ keyword: value })} />
    <div className="discovery-chips"><span>Try</span>{POPULAR.map((item) => <button type="button" key={item} className={keyword === item ? 'active' : ''} onClick={() => setParams({ keyword: item })}>{item}</button>)}</div>
    {uniqueHistory.length > 0 && <aside className="history-strip" aria-label="Recent searches">
      <span className="eyebrow">RECENT</span>
      {uniqueHistory.map((item) => <button type="button" key={item.id} onClick={() => setParams({ keyword: item.query })}>↺ {item.query}</button>)}
    </aside>}
    {!user && keyword && <p className="hint-banner">Showing exact keyword matches. <Link to="/login" state={{ from: `/explore?${query}` }}>Log in</Link> for semantic, personalised search.</p>}
    <CollectionsError />
    <Filters params={params} setParams={setParams} showSort={!semantic} />

    <div className="results-heading">
      <div><span className="eyebrow">{keyword ? (semantic ? 'SEMANTIC MATCHES · RANKED BY RELEVANCE' : 'KEYWORD MATCHES') : 'UPCOMING EVENTS'}</span><h2>{keyword ? `Results for “${keyword}”` : 'Moments happening soon'}</h2></div>
      {!loadingFirstPage && <span className="event-count">{visibleEvents.length}{hasMore ? '+' : ''} {visibleEvents.length === 1 ? 'event' : 'events'}</span>}
    </div>
    {loadingFirstPage ? <SkeletonGrid count={6} /> : <>
      {failed && <ErrorState message={state.error} onRetry={retry} />}
      {!(failed && !visibleEvents.length) && <EventGrid events={visibleEvents} emptyTitle="No close matches yet" empty="Try a broader topic, or clear the filters to see everything." emptyAction={(keyword || query) ? <button type="button" className="button ghost" onClick={() => setSearchParams(new URLSearchParams())}>Reset search</button> : null} />}
      {loading && <div className="load-more"><LoadingSpinner /></div>}
      {hasMore && !loading && !failed && <div className="load-more"><button type="button" className="button ghost" onClick={() => setParams({ page: String(page + 1) }, false)}>Load more events</button></div>}
    </>}
  </Page>
}
