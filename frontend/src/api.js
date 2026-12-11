import axios from 'axios'

// VITE_API_URL is compiled into the bundle at build time. Local development
// keeps a loopback fallback; production builds fail loudly instead of silently
// calling localhost.
const configuredApiUrl = import.meta.env.VITE_API_URL?.trim()
const API_URL = configuredApiUrl || (import.meta.env.DEV ? 'http://127.0.0.1:8000/api' : '')
if (!API_URL) {
  throw new Error(
    'VITE_API_URL is required for production builds. Set it in the deployment environment and rebuild.',
  )
}
const TOKEN_KEY = 'eventsphere_access_token'

export const api = axios.create({ baseURL: API_URL, timeout: 20_000 })
export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (token) => localStorage.setItem(TOKEN_KEY, token)
export const clearToken = () => localStorage.removeItem(TOKEN_KEY)

api.interceptors.request.use((config) => {
  const token = getToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    // Only an authenticated request that is rejected means the session expired.
    // A failed login (wrong password) also returns 401 but carries no token.
    if (error.response?.status === 401 && error.config?.headers?.Authorization) {
      clearToken()
      window.dispatchEvent(new Event('eventsphere:unauthorized'))
    }
    return Promise.reject(error)
  },
)

const PASSIVE_INTERACTIONS = ['VIEW', 'CLICK', 'SEARCH']

export async function recordInteraction(eventId, interactionType) {
  try {
    await api.post('/interactions', { event_id: eventId, interaction_type: interactionType })
  } catch (error) {
    // The API de-duplicates passive signals within five minutes; that is not a failure.
    if (error.response?.status === 409 && PASSIVE_INTERACTIONS.includes(interactionType)) return
    throw error
  }
}
