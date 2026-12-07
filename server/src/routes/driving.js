// Post a ride and My rides: Driving.
// Accepting, declining and cancelling live in rideDetail.js; this file only creates, edits and
// lists the driver's own rides.
import { Router } from 'express'
import mongoose from 'mongoose'
import Ride from '../models/Ride.js'
import User from '../models/User.js'
import HttpError from '../utils/HttpError.js'
import requireAuth from '../middleware/requireAuth.js'
import { seatCount } from '../../../src/data/seats.js'
// Same validation as the Post a ride form, so the page and the API give the same messages
import { campusDateTime, departureInstant, passengerCapacity, validateRide } from '../../../src/lib/rideForm.js'
import { acceptCheck, closeIfFull, findConflict, hasDeparted, offerFreedSeats, serializeRide } from '../utils/rideRules.js'

const router = Router()

const MAX_PLACE = 100
const MAX_NOTES = 2000

// The API speaks { from, to, departsAt, seatsOffered, price, notes }; the shared validator reads
// the form's fields, so convert, validate, and answer with one message per form field.
// Returns { fields } (one message per form field) or { ride } (the clean values to store).
function checkRide(body, { capacity, acceptedSeats = 0, existingDestination } = {}) {
  const { from, to, departsAt, seatsOffered, price, notes = '' } = body ?? {}
  const instant = typeof departsAt === 'string' ? new Date(departsAt) : null
  const when = instant && !Number.isNaN(instant.getTime()) ? campusDateTime(instant) : { date: '', time: '' }
  const values = {
    origin: typeof from === 'string' ? from : '',
    destination: typeof to === 'string' ? to : '',
    date: when.date,
    time: when.time,
    offeredSeats: numberField(seatsOffered),
    price: numberField(price),
  }

  const fields = validateRide(values, capacity, acceptedSeats, new Date(), existingDestination)
  if (values.origin.trim().length > MAX_PLACE) fields.origin = `Keep it under ${MAX_PLACE} characters.`
  if (typeof notes !== 'string') fields.notes = 'Notes must be text.'
  else if (notes.trim().length > MAX_NOTES) fields.notes = `Keep the notes under ${MAX_NOTES} characters.`

  if (Object.keys(fields).length) return { fields }

  return { ride: {
    from: values.origin.trim(),
    to: values.destination,
    departsAt: new Date(departureInstant(values.date, values.time)),
    seatsOffered: Number(values.offeredSeats),
    price: Number(values.price),
    notes: notes.trim(),
  } }
}

// Seats and price must arrive as JSON numbers; "3", [3] or true are refused like any bad value
function numberField(value) {
  if (value == null) return ''
  return typeof value === 'number' ? String(value) : 'not a number'
}

const invalid =(res, fields) => res.status(400).json({ error: 'Check the highlighted fields.', fields })

// A ride the way its driver sees it: every rider's name and note, and for each waiting
// request whether it can be accepted right now (the same shape GET /api/rides/:id gives the driver).
async function forDriver(rides, driverId) {
  const checks = new Map()
  for (const ride of rides) {
    for (const request of ride.requests) {
      if (request.status === 'pending') checks.set(request.id, await acceptCheck(ride, request))
    }
  }
  await Ride.populate(rides, [
    { path: 'driver', select: 'name', model: User },
    { path: 'requests.rider', select: 'name', model: User },
  ])
  return rides.map((ride) => {
    const body = serializeRide(ride, driverId)
    for (const request of body.requests) {
      if (checks.has(request.id)) request.canAccept = checks.get(request.id)
    }
    return body
  })
}

// GET /api/me/rides  (token required)
// The signed-in driver's upcoming rides that are not cancelled, soonest first.
router.get('/me/rides', requireAuth, async (req, res) => {
  const rides = await Ride.find({ driver: req.user.id, cancelled: false, departsAt: { $gte: new Date() } })
    .sort({ departsAt: 1 })
  res.json(await forDriver(rides, req.user.id))
})

// POST /api/rides  (token required)  { from, to, departsAt, seatsOffered, price, notes }
// Post a ride. The driver is always the user in the token, never anything in the body.
router.post('/rides', requireAuth, async (req, res) => {
  const driver = await User.findById(req.user.id)
  if (!driver) throw new HttpError(401, 'Your session has ended. Sign in again.')

  const { fields, ride: values } = checkRide(req.body, { capacity: passengerCapacity(null) })
  if (fields) return invalid(res, fields)
  const ride = await Ride.create({ ...values, pickup: values.from, driver: driver._id, requests: [] })

  const [body] = await forDriver([ride], req.user.id)
  res.status(201).json(body)
})

// PATCH /api/rides/:id  (token required)  same body as POST
// Edit your own ride before it leaves. Accepted riders keep their seats, so the seats offered
// cannot drop below them, and a new time must not clash with another ride an accepted rider holds.
router.patch('/rides/:id', requireAuth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'That ride does not exist.')
  const ride = await Ride.findById(req.params.id)
  if (!ride) throw new HttpError(404, 'That ride does not exist.')

  if (!ride.driver.equals(req.user.id)) throw new HttpError(403, 'You can only edit your own rides.')
  if (ride.cancelled) throw new HttpError(409, 'This ride was cancelled.')
  if (hasDeparted(ride)) throw new HttpError(409, 'This ride has already left.')

  const { fields, ride: values } = checkRide(req.body, {
    capacity: passengerCapacity(null, ride),
    acceptedSeats: seatCount(ride).taken,
    existingDestination: ride.to,
  })
  if (fields) return invalid(res, fields)

  if (values.departsAt.getTime() !== ride.departsAt.getTime()) {
    const moved = { _id: ride._id, departsAt: values.departsAt }
    for (const request of ride.requests) {
      if (request.status === 'accepted' && (await findConflict(moved, request.rider))) {
        throw new HttpError(409, 'One of your riders has a seat on another ride within three hours of the new time. Choose another time.')
      }
    }
  }

  const before = ride.requests.map((r) => r.status)
  ride.set(values)
  // More seats: offer them down the queue. Exactly full: whoever is still waiting joins the queue.
  closeIfFull(ride)
  offerFreedSeats(ride)

  // Save only if no request changed since the ride was read, so an accept or a new request at the
  // same moment cannot oversell the car or be undone. Bumping the version makes a stale accept fail too.
  const changes = { ...values }
  ride.requests.forEach((r, i) => {
    if (r.status !== before[i]) changes[`requests.${i}.status`] = r.status
  })
  // Straight to the driver: Mongoose would try to cast the $expr array, and the values are already clean
  const { matchedCount } = await Ride.collection.updateOne(
    { _id: ride._id, cancelled: false, $expr: { $eq: ['$requests.status', before] } },
    { $set: { ...changes, updatedAt: new Date() }, $inc: { __v: 1 } },
  )
  if (!matchedCount) throw new HttpError(409, 'This ride just changed. Reload the page and try again.')

  const [body] = await forDriver([ride], req.user.id)
  res.json(body)
})

export default router
