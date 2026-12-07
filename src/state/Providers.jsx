import { useMemo } from 'react'
import { ViewerContext } from './context.js'
import { useAuth } from '../context/authContext.js'

// The viewer is whoever is signed in (see context/AuthProvider.jsx).
// Rides now come from the API, so this is the only app-wide state left.
// useViewer() stays the same for every page.
export function ViewerProvider({ children }) {
  const { user, status, signInAs } = useAuth()
  const value = useMemo(
    () => ({
      viewer: user,
      // The dev "Viewing as" switch signs in as that person for real
      setViewerId: (id) => signInAs?.(id),
    }),
    [user, signInAs],
  )

  // Wait until we know who is signed in, so no page flashes its signed-out version on refresh
  if (status === 'loading') return null

  return <ViewerContext.Provider value={value}>{children}</ViewerContext.Provider>
}
