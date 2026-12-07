import { Router } from 'express'
import Ride from '../models/Ride.js'
import User from '../models/User.js'
import HttpError from '../utils/HttpError.js'
import requireAuth from '../middleware/requireAuth.js'
// Same seat rules as the front end (Phase 1), so both sides count seats the same way
import { seatCount, queue } from '../../../src/data/seats.js'

const router = Router()

// Requests a rider can still leave
const ACTIVE = ['pending', 'accepted', 'waitlisted']

// GET /api/me/requests  (token required)
// Every upcoming ride the signed-in user asked to join, cancelled ones included,
// so the Riding tab can show "Cancelled". Soonest first.
router.get('/me/requests', requireAuth, async (req, res) => {
  const rides = await Ride.find({
    departsAt: { $gte: new Date() },
    requests: { $elemMatch: { rider: req.user.id, status: { $in: [...ACTIVE, 'declined'] } } },
  })
    .select('-requests.message') // other riders' notes to the driver are not ours to read
    .populate({ path: 'driver', select: 'name', model: User })
    .sort({ departsAt: 1 })

  const mine = rides
    .filter((ride) => ride.driver)
    .map((ride) => {
      const json = ride.toJSON()
      json.requests = json.requests.map((request) =>
        request.rider.toString() === req.user.id ? request : { ...request, rider: null },
      )
      return json
    })

  res.json(mine)
})

// DELETE /api/rides/:rideId/requests/:requestId  (token required)
// Leave a ride: withdraw a pending request, give up a seat, or leave the queue.
// The request is kept with status "withdrawn" so the driver's history stays right.
router.delete('/rides/:rideId/requests/:requestId', requireAuth, async (req, res) => {
  const ride = await Ride.findById(req.params.rideId)
  if (!ride) throw new HttpError(404, 'That ride does not exist.')

  const request = ride.requests.id(req.params.requestId)
  if (!request) throw new HttpError(404, 'That request does not exist.')

  // Authorisation: the owner saved in the database must be the user in the token.
  // Nothing the browser sends is trusted for this.
  if (!request.rider.equals(req.user.id)) {
    throw new HttpError(403, 'You can only leave your own requests.')
  }

  if (!ACTIVE.includes(request.status)) {
    throw new HttpError(409, 'This request is already closed.')
  }
  if (ride.departsAt < new Date()) {
    throw new HttpError(409, 'This ride has already left.')
  }

  const wasAccepted = request.status === 'accepted'
  request.status = 'withdrawn'

  // House rule: a freed seat is offered to the queue, in order.
  // They become "pending" so the driver still decides who rides.
  if (wasAccepted) {
    const { left, pending } = seatCount(ride)
    let available = left - pending
    for (const waiting of queue(ride)) {
      if (waiting.seats <= available) {
        waiting.status = 'pending'
        available -= waiting.seats
      }
    }
  }

  await ride.save()
  res.json({ request })
})

export default router
