import { createContext, useContext, useEffect } from 'react'

export const AuthContext = createContext(null)
export const EventCollectionContext = createContext(null)
export const ToastContext = createContext(null)

export const useAuth = () => useContext(AuthContext)
export const useEventCollections = () => useContext(EventCollectionContext)
export const useToast = () => useContext(ToastContext)

const DEFAULT_TITLE = 'EventSphere | Discover your next great moment'

export function usePageTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · EventSphere` : DEFAULT_TITLE
    return () => { document.title = DEFAULT_TITLE }
  }, [title])
}
