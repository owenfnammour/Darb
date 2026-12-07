import { useState } from 'react'
import Avatar from './Avatar.jsx'
import Button from './Button.jsx'
import StatusPill from './StatusPill.jsx'
import { EmptyState } from './PageStates.jsx'
import { seatCount } from '../data/seats.js'
import { answerRequest } from '../lib/rideApi.js'

// Only the driver sees this: the people waiting on an answer. The server says whether each request
// can be accepted (canAccept), so a request that would overfill the car or double-book the rider
// can't be accepted, and the reason is shown instead.
export default function RequestList({ ride, onChanged }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = ride.requests.filter((r) => r.status === 'pending')
  const { left } = seatCount(ride)
  const filler = pending.find((r) => r.seats === left && r.canAccept?.ok)

  async function answer(request, status) {
    setBusy(true)
    setError('')
    try {
      await answerRequest(ride.id, request.id, status)
    } catch (err) {
      setError(err.message)
    }
    await onChanged()
    setBusy(false)
  }

  return (
    <section className="mt-6">
      <h2 className="font-display text-xl font-semibold tracking-tight text-brand-900">Requests waiting on you</h2>

      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}

      {pending.length === 0 ? (
        <div className="mt-3"><EmptyState title="No requests right now" text="When someone asks for a seat it will show up here." /></div>
      ) : (
        <ul className="mt-3 space-y-2">
          {pending.map((request) => {
            const check = request.canAccept ?? { ok: true }
            return (
              <li key={request.id} className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface px-4 py-3">
                <Avatar initials={request.rider.initials} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-brand-900">{request.rider.name}</span>
                  {request.message && <span className="block text-xs text-muted">&ldquo;{request.message}&rdquo;</span>}
                  {!check.ok && <span className="mt-0.5 block text-xs text-red-700">Can't accept: {check.reason}</span>}
                </span>
                <span className="flex w-full items-center gap-2 sm:w-auto">
                  <StatusPill tone="queue">{request.seats} seat{request.seats === 1 ? '' : 's'}</StatusPill>
                  <span className="flex-1 sm:flex-none"></span>
                  <Button size="sm" disabled={busy || !check.ok} onClick={() => answer(request, 'accepted')}>
                    Accept
                  </Button>
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => answer(request, 'declined')}>
                    Decline
                  </Button>
                </span>
              </li>
            )
          })}
        </ul>
      )}

      {filler && (
        <p className="mt-3 text-xs text-muted">
          Accepting {filler.rider.name.split(' ')[0]}'s {filler.seats === 1 ? 'seat' : `${filler.seats} seats`} would fill the car and close the ride to new requests.
        </p>
      )}
    </section>
  )
}
