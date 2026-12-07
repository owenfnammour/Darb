import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

// Loads one thing from the API for a page.
//   load(signal) returns a promise; key says what is being loaded (the ride id, who is looking...)
//   so the page goes back to "loading" when it changes.
// status is 'loading', 'ready', 'notfound' (the API said 404) or 'error'.
// reload() fetches again quietly, keeping the old data on screen, for after the user did something.
// retry() is for the "Try again" button. Add ?state=loading or ?state=error to the address to see
// those states on purpose.
export default function useApi(load, key) {
  const [params, setParams] = useSearchParams()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState({ key: null, status: 'loading', data: null })

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
      .then((data) => setResult({ key, status: 'ready', data }))
      .catch((err) => {
        if (err.name === 'AbortError') return
        setResult({ key, status: err.status === 404 ? 'notfound' : 'error', data: null })
      })
    return () => controller.abort()
    // load is a new function on every render; the key and the attempt say when to fetch again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt])

  let { status, data } = result.key === key ? result : { status: 'loading', data: null }
  const forced = params.get('state')
  if (forced === 'loading') status = 'loading'
  if (forced === 'error') status = 'error'

  function reload() {
    setAttempt((a) => a + 1)
  }

  function retry() {
    const next = new URLSearchParams(params)
    next.delete('state')
    setParams(next, { replace: true })
    setResult({ key: null, status: 'loading', data: null })
    reload()
  }

  return { data, status, reload, retry }
}
