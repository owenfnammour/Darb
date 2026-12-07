import { Router } from 'express'
import mongoose from 'mongoose'
import Ride from '../models/Ride.js'
import User from '../models/User.js'
import HttpError from '../utils/HttpError.js'
import optionalAuth from '../middleware/optionalAuth.js'
import { serializeListRide } from '../utils/rideRules.js'

const router = Router()

// GET /api/drivers/:id  (token optional)
// A driver's public profile: who they are, what they have done, and their upcoming rides.
// Never includes an email or phone number. Those are for riders whose request was accepted.
router.get('/:id', optionalAuth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'There is no driver with that id.')
  const user = await User.findById(req.params.id)
  if (!user) throw new HttpError(404, 'There is no driver with that id.')

  const now = new Date()

  // Stats count finished rides only: a ride that has not happened yet is not "driven"
  const finished = await Ride.find({ driver: user._id, cancelled: false, departsAt: { $lt: now } }).select('seatsOffered requests')
  const seatsShared = finished.reduce(
    (total, ride) => total + ride.requests.filter((r) => r.status === 'accepted').reduce((n, r) => n + r.seats, 0),
    0,
  )

  const upcoming = await Ride.find({ driver: user._id, cancelled: false, departsAt: { $gte: now } })
    .select('-requests.message')
    .populate({ path: 'driver', select: 'name', model: User })
    .sort({ departsAt: 1 })

  res.json({
    driver: {
      id: user.id,
      name: user.name,
      initials: user.initials,
      major: user.major,
      routine: user.routine,
      memberSince: user.createdAt,
      ridesDriven: finished.length,
      seatsShared,
      // We do not record arrival times yet, so there is nothing honest to show here
      onTime: null,
    },
    upcoming: upcoming.map((ride) => serializeListRide(ride, req.user?.id)),
  })
})

export default router
