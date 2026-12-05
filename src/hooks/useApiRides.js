import { useEffect, useState } from 'react'
import { getRides } from '../lib/api.js'


export default function useApiRides() {
  const [rides, setRides] = useState([])
  const [status, setStatus] = useState('loading') // status: 'loading', 'error' or 'ready'.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    getRides(controller.signal)
      .then((data) => {
        setRides(data)
        setStatus('ready')
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {setStatus('error')}
      })
    return () => controller.abort()
  }, [attempt])

  function retry() {
    setStatus('loading')
    setAttempt((a) => a + 1)
  }

  return { rides, status, retry }
}
