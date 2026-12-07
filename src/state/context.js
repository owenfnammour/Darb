import { createContext, useContext } from 'react'

export const ViewerContext = createContext({ viewer: null, setViewerId: () => {} })

// { viewer, setViewerId } viewer is null when signed out
export function useViewer() {
  return useContext(ViewerContext)
}
