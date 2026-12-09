import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, clearToken, getToken, setToken } from './api'
import { getErrorMessage } from './eventUtils'
import { AuthContext, EventCollectionContext, ToastContext } from './hooks'

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const nextId = useRef(0)
  const dismiss = useCallback((id) => setToasts((current) => current.filter((toast) => toast.id !== id)), [])
  const notify = useCallback((message, tone = 'success') => {
    const id = ++nextId.current
    setToasts((current) => [...current.slice(-3), { id, message, tone }])
    window.setTimeout(() => dismiss(id), tone === 'error' ? 6000 : 3500)
  }, [dismiss])
  const value = useMemo(() => ({ notify, dismiss }), [notify, dismiss])
  return <ToastContext.Provider value={value}>
    {children}
    <div className="toast-region" role="status" aria-live="polite">
      {toasts.map((toast) => <div key={toast.id} className={`toast ${toast.tone}`}>
        <span className="toast-icon" aria-hidden="true">{toast.tone === 'error' ? '!' : '✓'}</span>
        <span>{toast.message}</span>
        <button type="button" aria-label="Dismiss notification" onClick={() => dismiss(toast.id)}>×</button>
      </div>)}
    </div>
  </ToastContext.Provider>
}

export function AuthProvider({ children }) {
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
    api.get('/auth/me')
      .then((response) => { if (active) setUser(response.data) })
      .catch((error) => {
        if (!active) return
        if (error.response?.status === 401) clearToken()
        else setAuthError(getErrorMessage(error, 'Unable to verify your session.'))
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const completeSignIn = useCallback(async (accessToken) => {
    setToken(accessToken)
    try {
      const { data } = await api.get('/auth/me')
      setUser(data)
      setAuthError('')
      return data
    } catch (error) {
      clearToken()
      throw error
    }
  }, [])

  const value = useMemo(() => ({
    user,
    loading,
    authError,
    login: async (email, password) => completeSignIn((await api.post('/auth/login', { email, password })).data.access_token),
    register: async (payload) => completeSignIn((await api.post('/auth/register', payload)).data.access_token),
    logout: () => { clearToken(); setUser(null); setAuthError('') },
    updateUser: setUser,
  }), [user, loading, authError, completeSignIn])

  return <AuthContext.Provider value={value}>
    <EventCollectionProvider key={user?.id ?? 'anonymous'} user={user}>{children}</EventCollectionProvider>
  </AuthContext.Provider>
}

function EventCollectionProvider({ user, children }) {
  const userId = user?.id
  const [collections, setCollections] = useState({ saved: [], registered: [], loading: Boolean(userId), error: '' })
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
        setCollections({ saved: savedResponse.data, registered: registrationsResponse.data, loading: false, error: '' })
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
    await api.request({ method: active ? 'put' : 'delete', url: `/users/me/${collection}/${event.id}` })
    setCollections((current) => {
      const stateKey = collection === 'saved-events' ? 'saved' : 'registered'
      const events = current[stateKey]
      const updated = active
        ? (events.some((item) => item.id === event.id) ? events : [event, ...events])
        : events.filter((item) => item.id !== event.id)
      return { ...current, [stateKey]: updated }
    })
  }, [userId])

  const savedEventIds = useMemo(() => new Set(collections.saved.map((event) => event.id)), [collections.saved])
  const registeredEventIds = useMemo(() => new Set(collections.registered.map((event) => event.id)), [collections.registered])
  const value = useMemo(() => ({
    savedEvents: collections.saved,
    registeredEvents: collections.registered,
    savedEventIds,
    registeredEventIds,
    collectionsLoading: collections.loading,
    collectionsError: collections.error,
    refreshCollections,
    saveEvent: (event, saved) => updateMembership(event, 'saved-events', saved),
    registerInterest: (event, registered) => updateMembership(event, 'registrations', registered),
  }), [collections, savedEventIds, registeredEventIds, refreshCollections, updateMembership])

  return <EventCollectionContext.Provider value={value}>{children}</EventCollectionContext.Provider>
}
