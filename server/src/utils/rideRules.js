import Ride from '../models/Ride.js'
// Same seat counting as the front end, so both sides agree on what "seats left" means
import { seatCount, queue } from '../../../src/data/seats.js'

const THREE_HOURS = 3 * 60 * 60 * 1000

// Requests that still matter to the rider and the driver
export const ACTIVE = ['pending', 'accepted', 'waitlisted']

export function hasDeparted(ride, now = new Date()) {
  return ride.departsAt <= now
}

// House rule: a rider cannot hold accepted seats on two rides leaving within three hours of each
// other. Returns the ride that is in the way, or null.
export async function findConflict(ride, riderId) {
  const start = ride.departsAt.getTime()
  return Ride.findOne({
    _id: { $ne: ride._id },
    cancelled: false,
    departsAt: { $gte: new Date(start - THREE_HOURS), $lte: new Date(start + THREE_HOURS) },
    requests: { $elemMatch: { rider: riderId, status: 'accepted' } },
  }).select('from to departsAt')
}

// Can the driver accept this request? { ok: true } or { ok: false, reason }
// The driver's screen shows the reason; the accept route refuses with it.
export async function acceptCheck(ride, request) {
  const { left } = seatCount(ride)
  if (request.seats > left) {
    return { ok: false, reason: left === 0 ? 'The car is full.' : `Only ${left} seat${left === 1 ? '' : 's'} left.` }
  }
  if (await findConflict(ride, request.rider)) {
    return { ok: false, reason: 'Already has a seat on a ride leaving within three hours.' }
  }
  return { ok: true }
}

// After seats free up (a decline, or an accepted rider leaving), offer them down the queue:
// everyone in line whose group still fits becomes "pending", so the driver still decides.
// Seats already on offer to someone else do not count as free.
export function offerFreedSeats(ride) {
  const { left, pending } = seatCount(ride)
  let available = left - pending
  for (const waiting of queue(ride)) {
    if (waiting.seats <= available) {
      waiting.status = 'pending'
      available -= waiting.seats
    }
  }
}

// Once the last seat is accepted the ride closes: whoever was still pending joins the queue
export function closeIfFull(ride) {
  if (seatCount(ride).left > 0) return
  for (const request of ride.requests) {
    if (request.status === 'pending') request.status = 'waitlisted'
  }
}

const publicUser = (user) => ({ id: user.id, name: user.name, initials: user.initials })

// A ride as the viewer is allowed to see it (viewerId is undefined when signed out).
// Needs ride.driver and requests.rider populated with at least the name.
//   - Messages to the driver: only the driver and the person who wrote it.
//   - Riders' names: the driver sees everyone, the viewer sees themself, and everyone sees the
//     queue (it is shown on the page). Other accepted or pending riders stay anonymous.
//   - Declined and withdrawn requests of other people are left out.
export function serializeRide(ride, viewerId) {
  const isOwner = Boolean(viewerId) && ride.driver.id === viewerId

  // r.rider is null when that rider's account was deleted: there is no one to show
  const requests = ride.requests
    .filter((r) => r.rider)
    .filter((r) => isOwner || r.rider.id === viewerId || ACTIVE.includes(r.status))
    .map((r) => {
      const own = Boolean(viewerId) && r.rider.id === viewerId
      const request = { id: r.id, seats: r.seats, status: r.status, rider: null }
      if (isOwner || own || r.status === 'waitlisted') request.rider = publicUser(r.rider)
      if (isOwner || own) request.message = r.message
      return request
    })

  return {
    id: ride.id,
    from: ride.from,
    to: ride.to,
    departsAt: ride.departsAt,
    price: ride.price,
    seatsOffered: ride.seatsOffered,
    pickup: ride.pickup,
    notes: ride.notes,
    cancelled: ride.cancelled,
    departed: hasDeparted(ride),
    driver: publicUser(ride.driver),
    requests,
  }
}

// The short version used in lists (a driver's upcoming rides): no names at all,
// only the viewer's own request carries their id so the page can show "you".
export function serializeListRide(ride, viewerId) {
  return {
    id: ride.id,
    from: ride.from,
    to: ride.to,
    departsAt: ride.departsAt,
    price: ride.price,
    seatsOffered: ride.seatsOffered,
    pickup: ride.pickup,
    notes: ride.notes,
    cancelled: ride.cancelled,
    driver: publicUser(ride.driver),
    requests: ride.requests
      .filter((r) => ACTIVE.includes(r.status))
      .map((r) => ({
        id: r.id,
        seats: r.seats,
        status: r.status,
        rider: viewerId && r.rider.toString() === viewerId ? viewerId : null,
      })),
  }
}
