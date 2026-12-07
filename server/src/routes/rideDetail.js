import { Router } from 'express'
import mongoose from 'mongoose'
import Ride from '../models/Ride.js'
import User from '../models/User.js'
import HttpError from '../utils/HttpError.js'
import requireAuth from '../middleware/requireAuth.js'
import optionalAuth from '../middleware/optionalAuth.js'
import { seatCount } from '../../../src/data/seats.js'
import {
  ACTIVE,
  acceptCheck,
  closeIfFull,
  findConflict,
  hasDeparted,
  offerFreedSeats,
  serializeRide,
} from '../utils/rideRules.js'

const router = Router()

const MAX_MESSAGE = 140

// Loads a ride with its driver and the names of the riders, or answers 404.
// A malformed id is a 404 too: to the caller there is simply no such ride.
async function loadRide(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'That ride does not exist.')
  const ride = await Ride.findById(id)
    .populate({ path: 'driver', select: 'name', model: User })
    .populate({ path: 'requests.rider', select: 'name', model: User })
  // A ride whose driver's account was deleted is hidden everywhere, like the ride list does
  if (!ride || !ride.driver) throw new HttpError(404, 'That ride does not exist.')
  return ride
}

// The same ride without populating: the routes that change a ride compare ids, so they keep
// the plain ObjectIds (populating would turn rider and driver into documents).
async function loadPlainRide(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'That ride does not exist.')
  const ride = await Ride.findById(id)
  if (!ride) throw new HttpError(404, 'That ride does not exist.')
  return ride
}

// Two people changing the same ride at once: the second save is refused by Mongoose's version
// check instead of silently overwriting the first. Ask the browser to try again.
async function save(ride) {
  try {
    await ride.save()
  } catch (err) {
    if (err.name === 'VersionError') {
      throw new HttpError(409, 'This ride just changed. Reload the page and try again.')
    }
    throw err
  }
}

// Saves new request statuses in one database operation that only succeeds if no request changed
// since the ride was read. Two answers at the same moment (two tabs, a double click) cannot both
// take the last seat: the second finds the statuses changed and gets a 409.
// Same approach as PATCH /api/rides/:id in driving.js.
async function saveStatuses(ride, before) {
  const changes = {}
  ride.requests.forEach((r, i) => {
    if (r.status !== before[i]) changes[`requests.${i}.status`] = r.status
  })
  const { matchedCount } = await Ride.collection.updateOne(
    { _id: ride._id, cancelled: false, $expr: { $eq: ['$requests.status', before] } },
    { $set: { ...changes, updatedAt: new Date() }, $inc: { __v: 1 } },
  )
  if (!matchedCount) throw new HttpError(409, 'This ride just changed. Reload the page and try again.')
}

// GET /api/rides/:id  (token optional)
// One ride, as the person looking is allowed to see it. The driver also gets, per pending
// request, whether it can be accepted. A signed-in rider gets "conflictsWith" when they already
// hold a seat on a ride that leaves within three hours of this one.
router.get('/:id', optionalAuth, async (req, res) => {
  const ride = await loadRide(req.params.id)
  const viewerId = req.user?.id
  const body = serializeRide(ride, viewerId)

  // "Rides driven" is a count of finished rides, so a brand-new driver shows 0
  const finished = await Ride.find({ driver: ride.driver._id, cancelled: false, departsAt: { $lt: new Date() } }).select('_id')
  body.driver.ridesDriven = finished.length

  if (viewerId && ride.driver.id === viewerId) {
    // Driver: can each waiting request be accepted right now?
    const plain = await loadPlainRide(req.params.id)
    for (const request of body.requests) {
      if (request.status !== 'pending') continue
      request.canAccept = await acceptCheck(plain, plain.requests.id(request.id))
    }
  } else if (viewerId) {
    const mine = ride.requests.some((r) => r.rider?.id === viewerId && ACTIVE.includes(r.status))
    const clash = mine ? null : await findConflict(ride, viewerId)
    body.conflictsWith = clash ? { id: clash.id, departsAt: clash.departsAt } : null
  }

  res.json(body)
})

// POST /api/rides/:id/requests  (token required)  { seats, message }
// Ask for seats. On a full ride the request goes into the queue instead.
router.post('/:id/requests', requireAuth, async (req, res) => {
  const ride = await loadPlainRide(req.params.id)
  const { message = '' } = req.body ?? {}
  const seats = Number(req.body?.seats)

  if (ride.cancelled) throw new HttpError(409, 'This ride was cancelled.')
  if (hasDeparted(ride)) throw new HttpError(409, 'This ride has already left.')
  if (ride.driver.equals(req.user.id)) throw new HttpError(403, 'You cannot ask for a seat on your own ride.')

  const { left } = seatCount(ride)
  const most = left > 0 ? left : ride.seatsOffered
  if (!Number.isInteger(seats) || seats < 1 || seats > most) {
    throw new HttpError(400, `Choose between 1 and ${most} seat${most === 1 ? '' : 's'}.`)
  }
  if (typeof message !== 'string' || message.trim().length > MAX_MESSAGE) {
    throw new HttpError(400, `Keep the note under ${MAX_MESSAGE} characters.`)
  }

  if (ride.requests.some((r) => r.rider.equals(req.user.id) && ACTIVE.includes(r.status))) {
    throw new HttpError(409, 'You already have a request on this ride.')
  }
  if (await findConflict(ride, req.user.id)) {
    throw new HttpError(409, 'You already have a seat on a ride leaving within three hours of this one.')
  }

  ride.requests.push({ rider: req.user.id, seats, message: message.trim(), status: left === 0 ? 'waitlisted' : 'pending' })
  await save(ride)

  const request = ride.requests.at(-1)
  res.status(201).json({ request: { id: request.id, seats: request.seats, status: request.status, message: request.message } })
})

// PATCH /api/rides/:id/requests/:requestId  (token required)  { status: "accepted" | "declined" }
// Only the driver of the ride decides. Accepting is checked against the house rule here,
// because the page can be bypassed and this cannot.
router.patch('/:id/requests/:requestId', requireAuth, async (req, res) => {
  const ride = await loadPlainRide(req.params.id)
  const { status } = req.body ?? {}

  if (!['accepted', 'declined'].includes(status)) {
    throw new HttpError(400, 'Status must be "accepted" or "declined".')
  }
  // Ownership comes from the database, never from anything the browser sends
  if (!ride.driver.equals(req.user.id)) throw new HttpError(403, 'Only the driver can answer requests.')
  if (ride.cancelled) throw new HttpError(409, 'This ride was cancelled.')
  if (hasDeparted(ride)) throw new HttpError(409, 'This ride has already left.')

  const request = ride.requests.id(req.params.requestId)
  if (!request) throw new HttpError(404, 'That request does not exist.')
  if (request.status !== 'pending') throw new HttpError(409, 'This request is no longer waiting for an answer.')

  // Every request's status as read, so saveStatuses can tell if anything changed meanwhile
  const before = ride.requests.map((r) => r.status)

  if (status === 'accepted') {
    const check = await acceptCheck(ride, request)
    if (!check.ok) throw new HttpError(409, check.reason)
    request.status = 'accepted'
    closeIfFull(ride)
  } else {
    request.status = 'declined'
    offerFreedSeats(ride)
  }

  await saveStatuses(ride, before)
  res.json({ request: { id: request.id, seats: request.seats, status: request.status } })
})

// POST /api/rides/:id/cancel  (token required)
// The driver cancels their ride. It stays on record as cancelled so riders see why it is gone.
router.post('/:id/cancel', requireAuth, async (req, res) => {
  const ride = await loadPlainRide(req.params.id)

  if (!ride.driver.equals(req.user.id)) throw new HttpError(403, 'Only the driver can cancel this ride.')
  if (ride.cancelled) throw new HttpError(409, 'This ride is already cancelled.')
  if (hasDeparted(ride)) throw new HttpError(409, 'This ride has already left.')

  ride.cancelled = true
  await save(ride)
  res.json({ ride: { id: ride.id, cancelled: true } })
})

export default router
